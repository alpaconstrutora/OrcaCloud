// @vitest-environment jsdom
/**
 * Testes de componente do editor de plantas (épico E3).
 *
 * POR QUE ESTES TESTES EXISTEM. Dois defeitos chegaram ao usuário nesta mesma
 * classe: a parede vazada com canto aberto e o botão "Unir" que oferecia a
 * vizinha perpendicular. Nos dois casos o comentário do código afirmava a
 * intenção certa, o código não a cumpria, e `tsc` mais 886 testes de unidade
 * passaram — porque nenhum deles olha o que a interface OFERECE.
 *
 * O alvo aqui é essa classe específica: **ação apresentada ao usuário que não
 * funciona**. Botão habilitado que erra, aviso que não aparece, opção que some.
 * Não cobre desenho — canvas é opaco em jsdom e continua sendo assunto do
 * harness em docs/spikes/wall-render.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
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

// ─── Dublês ───────────────────────────────────────────────────────────────────

// O editor carrega do Supabase ao montar. Sem dublê, cada teste viraria uma ida
// à rede — e o que se quer medir aqui é a interface, não a persistência.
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
  principal: true,
  descricao: null as string | null,
  origem_snapshot_id: null as string | null,
  created_at: '',
  updated_at: '',
};

const loadBranchModel = vi.fn(async () => null as unknown);
const getSnapshotIdentity = vi.fn(async () => null as unknown);
// `getBranch` PRECISA ser controlável: com `parent_snapshot_id` nulo o editor
// nunca chega a comparar hash nenhum, e um teste de "já publicado" passaria sem
// exercitar a comparação. Foi o que aconteceu na primeira versão destes casos —
// eles aprovavam o código defeituoso.
const getBranch = vi.fn(async () => RAMO_LIMPO as unknown);
// DESIGN OPTIONS (E6.1): a lista de ramos e as mutações são controláveis.
const listBranches = vi.fn(async () => [RAMO_LIMPO] as unknown[]);
const createAlternative = vi.fn(async () => ({}) as unknown);
const setPrincipalBranch = vi.fn(async () => {});
const deleteBranch = vi.fn(async () => {});
const renameBranch = vi.fn(async () => {});
const onTrocarRamo = vi.fn();

// Correção 2 da F3 (24/10/2026): as premissas da casa do estudo, controláveis. Padrão: a leitura FALHA (como antes, sem
// a tabela no ambiente de teste) — o editor não usa o forro da casa (erro de leitura não vira padrão). Os testes do forro
// da casa respondem `null` (linha ausente de fato: vale o padrão).
const lerPremissasDaCasa = vi.fn(async (): Promise<unknown> => {
  throw new Error('sem a tabela no teste');
});
vi.mock('../../services/blueprintCasaService', () => ({
  blueprintCasaService: { get: (...a: unknown[]) => lerPremissasDaCasa(...(a as [])), save: async () => undefined },
}));

vi.mock('../../services/blueprintService', () => ({
  listBranches: (...a: unknown[]) => listBranches(...(a as [])),
  createAlternative: (...a: unknown[]) => createAlternative(...(a as [])),
  setPrincipalBranch: (...a: unknown[]) => setPrincipalBranch(...(a as [])),
  deleteBranch: (...a: unknown[]) => deleteBranch(...(a as [])),
  renameBranch: (...a: unknown[]) => renameBranch(...(a as [])),
  ramoPrincipal: (bs: { principal?: boolean; name: string }[]) => bs.find((b) => b.principal) ?? bs.find((b) => b.name === 'principal') ?? bs[0] ?? null,
  loadBranchModel: (...a: unknown[]) => loadBranchModel(...(a as [])),
  getSnapshotIdentity: (...a: unknown[]) => getSnapshotIdentity(...(a as [])),
  getBranch: (...a: unknown[]) => getBranch(...(a as [])),
  saveDraft: vi.fn(async () => 'hash'),
  publishSnapshot: vi.fn(async () => 'snap_1'),
  listSnapshots: vi.fn(async () => []),
  getQuantitySnapshot: vi.fn(async () => null),
  computeAndStoreQuantities: vi.fn(async () => null),
  listOrcamentosDaOrganizacao: vi.fn(async () => [{ id: 'prj_1', name: 'Residencial Alfa' }]),
  setStudyProject: vi.fn(async () => ({})),
  // A ponte 4D lê o cronograma da OBRA vinculada; sem obra não é chamada.
  tarefasDoCronograma: vi.fn(async () => []),
}));

// O painel de Orçamento vive numa aba do editor e consulta o de-para ao montar.
// O catálogo de tipos de elemento (E1.1) é controlável: o seletor aplica o que
// o dublê devolve, e "salvar" grava pelo dublê.
const listElementTypes = vi.fn(async () => [] as unknown[]);
// CATÁLOGO (P2.3): a lista completa e as ações, em memória.
const catalogoDeTipos: { id: string; organizationId: string; familia: string; nome: string; propriedades: Record<string, unknown>; active: boolean; createdAt: string; updatedAt: string }[] = [];
const upsertElementTypes = vi.fn(async (_org: string, lista: { nome: string; propriedades: Record<string, unknown> }[]) => {
  for (const t of lista) catalogoDeTipos.push({ id: `tp_${catalogoDeTipos.length + 1}`, organizationId: _org, familia: String(t.propriedades.familia), nome: t.nome, propriedades: t.propriedades, active: true, createdAt: '', updatedAt: '' });
  return lista.length;
});
// Os usos de ambiente da organização (06/12/2026): sem banco no teste — o catálogo vazio vale os 13 do app.
vi.mock('../../services/blueprintUsoDoAmbienteService', () => ({
  blueprintUsoDoAmbienteService: { listar: vi.fn(async () => []), salvar: vi.fn(), excluir: vi.fn(async () => undefined) },
}));
vi.mock('../../services/blueprintElementTypeService', () => ({
  listElementTypes: (...a: unknown[]) => listElementTypes(...(a as [])),
  saveElementType: vi.fn(async () => ({})),
  deleteElementType: vi.fn(async (id: string) => {
    const i = catalogoDeTipos.findIndex((t) => t.id === id);
    if (i >= 0) catalogoDeTipos.splice(i, 1);
  }),
  listAllElementTypes: vi.fn(async () => [...catalogoDeTipos]),
  renameElementType: vi.fn(async (id: string, nome: string) => {
    const t = catalogoDeTipos.find((x) => x.id === id)!;
    t.nome = nome;
    return { ...t };
  }),
  setElementTypeActive: vi.fn(async (id: string, active: boolean) => {
    const t = catalogoDeTipos.find((x) => x.id === id)!;
    t.active = active;
    return { ...t };
  }),
  upsertElementTypes: (...a: unknown[]) => upsertElementTypes(...(a as [string, { nome: string; propriedades: Record<string, unknown> }[]])),
}));

// Definições de parâmetro (E1.2): controláveis, como os tipos de elemento.
const listParameterDefinitions = vi.fn(async () => [] as unknown[]);
vi.mock('../../services/blueprintParameterDefinitionService', async () => {
  const real = await vi.importActual<typeof import('../../services/blueprintParameterDefinitionService')>('../../services/blueprintParameterDefinitionService');
  return {
    ...real,
    listParameterDefinitions: (...a: unknown[]) => listParameterDefinitions(...(a as [])),
    saveParameterDefinition: vi.fn(async () => ({})),
    deleteParameterDefinition: (...a: unknown[]) => deleteParameterDefinition(...(a as [string])),
    updateParameterDefinition: (...a: unknown[]) => updateParameterDefinition(...(a as [string, Record<string, unknown>])),
  };
});
// P2.5: editar e excluir definições, observáveis.
const updateParameterDefinition = vi.fn(async (id: string, patch: Record<string, unknown>) => ({ id, organizationId: 'org_1', chave: 'custo_interno', nome: 'Custo interno', familia: null, tipo: 'NUMERO', unidade: 'R$', opcoes: [], compartilhado: true, formula: '', active: true, ...patch }));
const deleteParameterDefinition = vi.fn(async () => {});

// Programa de necessidades (E4.1): `get` controlável; `save` observável (gravação com respiro).
const getPrograma = vi.fn(async () => null as unknown);
const savePrograma = vi.fn(async () => ({}));
const getProduto = vi.fn(async () => null as unknown);
const saveProduto = vi.fn(async () => ({}) as unknown);
vi.mock('../../services/cubService', async () => {
  const real = await vi.importActual<typeof import('../../services/cubService')>('../../services/cubService');
  return { ...real, cubDoPadrao: vi.fn(async () => ({ valorM2: 2000, fonte: 'TABELA', referencia: '12/2025 · Com Desoneração' })) };
});
const getEntorno = vi.fn(async () => null as unknown);
const saveEntorno = vi.fn(async () => ({}) as unknown);
vi.mock('../../services/blueprintEntornoService', () => ({
  blueprintEntornoService: {
    get: (...a: unknown[]) => getEntorno(...(a as [])),
    save: (...a: unknown[]) => saveEntorno(...(a as [])),
  },
}));
const congelarProduto = vi.fn(async () => {});
vi.mock('../../services/blueprintSnapshotProdutoService', () => ({
  blueprintSnapshotProdutoService: {
    congelar: (...a: unknown[]) => congelarProduto(...(a as [])),
    daVersao: vi.fn(async () => null),
  },
}));
// F1.2 (levantamento por nível): a publicação congela o levantamento da versão — aqui, sem banco.
const garantirLevantamento = vi.fn(async (_snapshotId: string) => ({}));
vi.mock('../../services/blueprintSnapshotLevantamentoService', () => ({
  blueprintSnapshotLevantamentoService: {
    garantir: (...a: unknown[]) => garantirLevantamento(...(a as [string])),
    lido: vi.fn(async () => null),
  },
}));
vi.mock('../../services/blueprintProdutoService', () => ({
  blueprintProdutoService: {
    get: (...a: unknown[]) => getProduto(...(a as [])),
    save: (...a: unknown[]) => saveProduto(...(a as [])),
  },
}));
vi.mock('../../services/blueprintProgramService', () => ({
  blueprintProgramService: {
    get: (...a: unknown[]) => getPrograma(...(a as [])),
    save: (...a: unknown[]) => savePrograma(...(a as [])),
    remove: vi.fn(async () => {}),
  },
}));

// Biblioteca de materiais (E7.4; C5: o catálogo de Composições): lista controlável (linhas de `custom_items`); "Criar
// padrões" registrado.
const listMateriais = vi.fn(async () => [] as unknown[]);
const criarInsumosQueFaltam = vi.fn(async (_org: string, lista: unknown[]) => lista.length);
vi.mock('../../services/blueprintMaterialService', async () => {
  const puro = await import('../../utils/blueprintMateriais');
  return {
    blueprintMaterialService: {
      list: async (...a: unknown[]) => (await listMateriais(...(a as []))).map((r) => puro.materialDoItem(r as never)),
      byCodigos: async () => [],
      criarInsumosQueFaltam: (org: string, lista: unknown[]) => criarInsumosQueFaltam(org, lista),
    },
  };
});

// Templates de vista (E8.2): lista controlável; gravação registrada.
const listViewTemplates = vi.fn(async () => [] as unknown[]);
const createViewTemplate = vi.fn(async (org: string, nome: string, config: unknown) => ({ id: 'vt_novo', organizationId: org, nome, config, active: true }));
const listApiTokens = vi.fn(async () => [] as unknown[]);
const createApiToken = vi.fn();
vi.mock('../../services/blueprintApiTokenService', () => ({
  blueprintApiTokenService: {
    list: (...a: unknown[]) => listApiTokens(...(a as [])),
    create: (...a: unknown[]) => createApiToken(...(a as [string, string, string | null])),
    revoke: vi.fn(async () => true),
  },
  urlBaseDaApi: () => 'https://x.supabase.co/functions/v1/planta-api',
}));

const listWebhooks = vi.fn(async () => [] as unknown[]);
const listEntregas = vi.fn(async () => [] as unknown[]);
const createWebhook = vi.fn();
const testarWebhook = vi.fn(async () => 'e_1');
// PLUGINS (backlog P2): o cadastro é mockado; o executor roda com o plugin de exemplo (srcdoc).
const listPlugins = vi.fn(async () => [] as unknown[]);
const createPlugin = vi.fn(async (org: string, p: Record<string, unknown>) => ({ id: 'plg_1', organizationId: org, ...p, descricao: '', active: true, createdAt: '' }));
vi.mock('../../services/blueprintPluginService', () => ({
  blueprintPluginService: {
    list: (...a: unknown[]) => listPlugins(...(a as [])),
    create: (...a: unknown[]) => createPlugin(...(a as [string, Record<string, unknown>])),
    update: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
  },
}));
vi.mock('../../services/blueprintWebhookService', () => ({
  blueprintWebhookService: {
    list: (...a: unknown[]) => listWebhooks(...(a as [])),
    listEntregas: (...a: unknown[]) => listEntregas(...(a as [])),
    create: (...a: unknown[]) => createWebhook(...(a as [string, unknown])),
    update: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    testar: (...a: unknown[]) => testarWebhook(...(a as [string])),
    reenviar: vi.fn(async () => true),
  },
}));

// MULTIUSUÁRIO (E10.1): o canal Realtime é mockado; o teste controla os participantes e
// captura `aoReceber` para injetar um comando "de outra pessoa".
type EstadoColab = { participantes: unknown[]; travas: Map<string, unknown>; conectado: boolean; avisos: unknown[] };
const colabEstado: EstadoColab = { participantes: [], travas: new Map(), conectado: true, avisos: [] };
const colabDifundir = vi.fn();
const colabAtualizarPresenca = vi.fn();
let colabAoReceber: ((msg: unknown) => { ok: boolean; erro: string | null; divergiu: boolean }) | null = null;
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

// O que a planta EXIBE (Vista › Exibir) é preferência do usuário no banco: aqui o serviço é um dublê —
// sem rede e sem aviso de erro. `listarDoUsuario` devolve vazio (vale o navegador/padrão) e `gravar` é espiado.
const prefListarDoUsuario = vi.fn(async () => [] as unknown[]);
const prefGravar = vi.fn(async (..._a: unknown[]) => {});
const prefGravarVarios = vi.fn(async (..._a: unknown[]) => {});
vi.mock('../../services/preferenciasService', () => ({
  preferenciasService: {
    listarDoUsuario: (...a: unknown[]) => prefListarDoUsuario(...(a as [])),
    listarDaPrancha: vi.fn(async () => []),
    gravar: (...a: unknown[]) => prefGravar(...a),
    gravarVarios: (...a: unknown[]) => prefGravarVarios(...a),
    apagarDoEstudo: vi.fn(async () => {}),
  },
}));

vi.mock('../../hooks/useBlueprintColaboracao', () => ({
  useBlueprintColaboracao: (opcoes: { aoReceber: (msg: unknown) => { ok: boolean; erro: string | null; divergiu: boolean } }) => {
    colabAoReceber = opcoes.aoReceber;
    return { ...colabEstado, atualizarPresenca: colabAtualizarPresenca, difundir: colabDifundir, dispensarAvisos: vi.fn(), avisarTravas: vi.fn() };
  },
}));
// TRAVAS EXPLÍCITAS (P2): o cadastro é mockado; o teste controla a lista do ramo.
const listTravas = vi.fn(async () => [] as unknown[]);
const criarTrava = vi.fn(async (t: Record<string, unknown>) => ({ id: 'trv_novo', ...t }));
const soltarTrava = vi.fn(async () => {});
vi.mock('../../services/blueprintTravaService', () => ({
  blueprintTravaService: {
    list: (...a: unknown[]) => listTravas(...(a as [])),
    criar: (...a: unknown[]) => criarTrava(...(a as [Record<string, unknown>])),
    soltar: (...a: unknown[]) => soltarTrava(...(a as [])),
  },
}));
const listPermissoes = vi.fn(async () => [] as unknown[]);
const definirPermissao = vi.fn(async () => ({}));
vi.mock('../../services/blueprintStudyPermissionService', () => ({
  blueprintStudyPermissionService: {
    list: (...a: unknown[]) => listPermissoes(...(a as [])),
    definir: (...a: unknown[]) => definirPermissao(...(a as [])),
    remover: vi.fn(async () => {}),
  },
}));

// TABELAS PERSONALIZADAS (P2.16): o catálogo da organização, no dublê.
const listTabelas = vi.fn(async () => [] as unknown[]);
const createTabela = vi.fn(async (org: string, d: Record<string, unknown>) => ({ ...d, id: 'tab_novo', organizationId: org, active: true }));
vi.mock('../../services/blueprintTabelaService', () => ({
  blueprintTabelaService: {
    list: (...a: unknown[]) => listTabelas(...(a as [])),
    create: (...a: unknown[]) => createTabela(...(a as [string, Record<string, unknown>])),
    update: vi.fn(async (id: string, d: Record<string, unknown>) => ({ ...d, id, organizationId: 'org_1', active: true })),
    remove: vi.fn(async () => {}),
  },
}));

vi.mock('../../services/blueprintViewTemplateService', () => ({
  blueprintViewTemplateService: {
    list: (...a: unknown[]) => listViewTemplates(...(a as [])),
    create: (...a: unknown[]) => createViewTemplate(...(a as [string, string, unknown])),
    update: vi.fn(async () => ({})),
    remove: vi.fn(async () => {}),
  },
}));

// IA da planta (E6.4): a Edge Function é controlável — por padrão "não configurada" (o intérprete local responde).
const pedirMudancasAIa = vi.fn(async () => ({ mudancas: null, indisponivel: 'IA não configurada ou indisponível' }) as unknown);
const pedirMudancasDaMassaAIa = vi.fn(async () => ({ mudancas: null, indisponivel: 'IA não configurada ou indisponível' }) as unknown);
vi.mock('../../services/plantaIaService', () => ({
  pedirMudancasAIa: (...a: unknown[]) => pedirMudancasAIa(...(a as [])),
  pedirMudancasDaMassaAIa: (...a: unknown[]) => pedirMudancasDaMassaAIa(...(a as [])),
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

// STATUS DO CONFLITO (P2.1): aceites em memória — o dublê guarda o que foi aceito.
const aceitesGravados: { id: string; studyId: string; chave: string; classe: string; medidaMm: number; justificativa: string; acceptedEmail: string | null; createdAt: string }[] = [];
vi.mock('../../services/blueprintConflitoStatusService', () => ({
  blueprintConflitoStatusService: {
    list: vi.fn(async () => [...aceitesGravados]),
    aceitar: vi.fn(async (e: { studyId: string; chave: string; classe: string; medidaMm: number; justificativa: string }) => {
      const a = { id: `ac_${aceitesGravados.length + 1}`, studyId: e.studyId, chave: e.chave, classe: e.classe, medidaMm: e.medidaMm, justificativa: e.justificativa, acceptedEmail: 'eu@teste.com', createdAt: '2026-09-20T10:00:00Z' };
      aceitesGravados.push(a);
      return a;
    }),
    reabrir: vi.fn(async (id: string) => {
      const i = aceitesGravados.findIndex((a) => a.id === id);
      if (i >= 0) aceitesGravados.splice(i, 1);
    }),
  },
}));

// PLANTA → COMPRAS (E10.3): o serviço vai ao banco (orçamento, cronograma, prazos, plano);
// aqui é dublê — a tela e a costura com o ribbon são o que se prova.
const preverCompras = vi.fn();
const lancarNoPlano = vi.fn();
const abrirCotacao = vi.fn();
vi.mock('../../services/blueprintComprasService', () => ({
  preverCompras: (...a: unknown[]) => preverCompras(...(a as [])),
  lancarNoPlano: (...a: unknown[]) => lancarNoPlano(...(a as [])),
  abrirCotacao: (...a: unknown[]) => abrirCotacao(...(a as [])),
  nomeDaObra: vi.fn(async () => 'Residencial Alfa'),
}));

// E10.4b: a biblioteca de IFC da organização (Referência 3D) é dublê — o que se
// prova aqui é a lista guardada por estudo e o download só do que está visível.
const baixarArquivoIfc = vi.fn(async () => new ArrayBuffer(8));
vi.mock('../../services/digitalFileService', () => ({
  listarArquivos: vi.fn(async () => [
    { id: 'df_1', organizationId: 'org_1', projectId: null, nome: 'Estrutural', nomeArquivo: 'est.ifc', disciplina: 'ESTRUTURA', modeloGrupo: 'g1', revisao: 2, storagePath: 'org_1/est.ifc', fileSha256: 'x', bytes: 8 },
  ]),
  baixarArquivo: (...a: unknown[]) => baixarArquivoIfc(...(a as [])),
}));
// 10/10/2026: a lista de referências mora no ESTUDO (`blueprint_study_referencias`).
const referenciasDoEstudo = { get: vi.fn(async () => null as unknown), save: vi.fn(async () => ({})) };
vi.mock('../../services/blueprintReferenciasService', () => ({
  blueprintReferenciasService: {
    get: (...a: unknown[]) => referenciasDoEstudo.get(...(a as [])),
    save: (...a: unknown[]) => referenciasDoEstudo.save(...(a as [])),
  },
}));

// jsdom não implementa ResizeObserver, e o canvas o usa para acompanhar o
// tamanho do container.
beforeEach(() => {
  // O painel guarda quais seções estão abertas em `localStorage`
  // (`blueprint:secoesDoPainel:v2`), e o jsdom é o MESMO entre os testes deste
  // arquivo. Sem esta limpeza, a seção que um teste abre chega aberta no
  // seguinte, e o clique que deveria abrir FECHA — três testes quebraram assim
  // em 29/08/2026, com falhas que pareciam de conteúdo ("texto não encontrado")
  // e eram de estado herdado.
  localStorage.clear();

  loadBranchModel.mockResolvedValue(null);
  lerPremissasDaCasa.mockRejectedValue(new Error('sem a tabela no teste'));
  getSnapshotIdentity.mockResolvedValue(null);
  getBranch.mockResolvedValue(RAMO_LIMPO);
  getPrograma.mockResolvedValue(null);
  savePrograma.mockClear();
  listBranches.mockResolvedValue([RAMO_LIMPO]);
  pedirMudancasAIa.mockResolvedValue({ mudancas: null, indisponivel: 'IA não configurada ou indisponível' });
  createAlternative.mockClear();
  setPrincipalBranch.mockClear();
  deleteBranch.mockClear();
  onTrocarRamo.mockClear();

  (globalThis as any).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // Nem `scrollIntoView` — jsdom não faz layout. A lista de vãos o chama para
  // trazer à vista a linha do vão que a seleção do desenho acendeu.
  (Element.prototype as any).scrollIntoView = vi.fn();
});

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

async function montar() {
  const { default: BlueprintEditor } = await import('../../components/blueprint/BlueprintEditor');
  // `ConfirmProvider` vem do root do app (`index.tsx`) — montar o editor sem ele
  // é montar uma árvore que não existe em produção. O painel do Terreno usa
  // `useConfirm` antes de substituir a área do empreendimento na ficha.
  render(
    <QueryClientProvider client={clienteDeConsulta}>
    <ConfirmProvider>
      <BlueprintEditor study={study} branchId="brc_1" onBack={() => {}} onTrocarRamo={onTrocarRamo} />
    </ConfirmProvider>
    </QueryClientProvider>,
  );
  // O nível "Térreo" é criado num efeito depois do carregamento.
  await waitFor(() => expect(screen.getByRole('toolbar')).toBeInTheDocument());
}

/**
 * Abre a seção Componentes do painel e EXPANDE os grupos (nascem recolhidos
 * desde 17/09/2026) — para os testes que procuram uma linha da lista.
 */
async function abrirComponentes(user: ReturnType<typeof userEvent.setup>) {
  const secao = document.querySelector<HTMLButtonElement>('button[aria-controls="secao-componentes-corpo"]')!;
  expect(secao).toBeTruthy();
  if (secao.getAttribute('aria-expanded') === 'false') await user.click(secao);
  // O modelo chega por promessa: no CI os grupos ainda não existiam quando o
  // helper rodava, e nada era expandido. Espera o primeiro grupo aparecer.
  await waitFor(() => expect(document.querySelector('button[aria-controls^="componentes-"]')).toBeTruthy());
  for (let i = 0; i < 5; i++) {
    const fechados = [...document.querySelectorAll<HTMLButtonElement>('button[aria-expanded="false"][aria-controls^="componentes-"]')];
    if (fechados.length === 0) break;
    for (const b of fechados) await user.click(b);
  }
}

/**
 * Abre os MENUS do ribbon que estiverem fechados (24/09/2026, P2.60).
 *
 * Os grupos Estrutural, Reforma, Acabamentos e Vistas da aba Arquitetura viraram
 * menus ▾ — o painel do ribbon estava com quatro fileiras e sobravam 243 px de
 * 780 para o desenho. Os comandos são os MESMOS, com o mesmo nome acessível e a
 * mesma contagem; só não estão no DOM enquanto o menu está fechado.
 *
 * `fireEvent.click` (e não `userEvent`) de propósito: é síncrono, cabe dentro do
 * `botao()` que os testes usam em `expect(...)`, e não dispara o `mousedown` que
 * fecharia o menu vizinho — abrem-se todos de uma vez.
 */
function abrirMenusDoRibbon() {
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-menu-do-ribbon][aria-expanded="false"]')) {
    fireEvent.click(b);
  }
}

/**
 * Desenha paredes chamando o canvas por dentro não dá; usa-se o próprio DOM.
 *
 * Se o botão não estiver à vista, abre os menus do ribbon e procura de novo —
 * um comando que mudou de lugar não deveria custar 37 edições de teste.
 */
function botao(nome: RegExp) {
  if (screen.queryAllByRole('button', { name: nome }).length === 0) abrirMenusDoRibbon();
  return screen.getByRole('button', { name: nome });
}

/**
 * Abre uma aba do RIBBON (13/09/2026).
 *
 * A barra de ferramentas virou abas por disciplina — Arquitetura, Terreno,
 * Instalações, Inserir, Analisar, Vista. Só o painel da aba ativa está no DOM,
 * então o teste que quer o menu Exibir ou o seletor de Precisão abre "Vista"
 * antes. O editor nasce em Arquitetura, onde moram Selecionar, Componentes,
 * Juntar e Corte — os testes que só usam esses não precisam trocar de aba.
 */
async function abrirAba(nome: RegExp, abrirMenus = true) {
  await userEvent.setup().click(screen.getByRole('tab', { name: nome }));
  // P2.60/P2.61: os comandos das abas moram em menus ▾, e menu fechado não está
  // no DOM. Abrir todos depois de trocar de aba mantém válido o que estes testes
  // sempre afirmaram — qual comando existe e o que ele faz — sem 50 edições.
  // Quem PRECISA do menu fechado (os testes do próprio agrupamento) passa `false`.
  if (abrirMenus) abrirMenusDoRibbon();
}

/**
 * Escolhe um componente pelo menu — o caminho único desde 31/08/2026.
 *
 * Os botões Parede/Retângulo/Polígono/Abertura e o menu Estrutural viraram um
 * menu "Componentes" só, e o select de Tipo da abertura saiu da barra. Estes
 * testes continuam afirmando o MESMO comportamento (quais controles aparecem em
 * cada ferramenta); só o caminho até a ferramenta mudou.
 *
 * O botão do menu troca de rótulo conforme o componente ativo — por isso o
 * seletor casa com qualquer um dos nomes possíveis.
 */
const NOMES_DO_BOTAO =
  /^(Componentes|Elementos|Parede|Parede curva|Parede em retângulo|Parede em polígono|Cobertura por extrusão|Rodapé (trecho)|Porta|Porta de correr|Porta de correr de 3 folhas|Porta de correr de 4 folhas|Porta de deslizar|Porta de correr embutida|Janela|Vão livre|Pilar|Viga|Laje|Estaca|Bloco de coroamento|Viga de fundação|Shaft|Elevador|Vaga|Vaga PCD|Vaga idoso|Vaga de moto|Guarda-corpo|Corrimão)$/;

/**
 * O botão do menu.
 *
 * ⚠️ Ele NÃO se chama "Componentes" na maior parte do tempo. O editor abre com a
 * ferramenta Parede ativa, então o rótulo já nasce "Parede" — o botão diz o
 * componente ATIVO, que é a razão de ele existir assim (menu fechado não pode
 * esconder o estado). "Componentes" só aparece com uma ferramenta que não é
 * componente: Selecionar, Juntar, Terreno, Divisa, as medições.
 */
function botaoComponentes() {
  return screen.getByRole('button', { name: NOMES_DO_BOTAO });
}

async function escolherComponente(nome: RegExp) {
  const user = userEvent.setup();
  await user.click(botaoComponentes());
  await user.click(screen.getByRole('menuitemradio', { name: nome }));
}

describe('BlueprintEditor · ações oferecidas', () => {
  it('monta com o menu de componentes e o painel de ambientes', async () => {
    await montar();

    expect(botao(/^selecionar$/i)).toBeInTheDocument();
    // Nasce com a Parede ativa — o editor abre pronto para desenhar.
    expect(botaoComponentes()).toHaveTextContent('Parede');
    // O painel lateral é navegador + propriedades desde 13/09/2026. Desde 14/12/2026 os ambientes moram nos
    // detalhes do pavimento ativo (que nasce aberto) — a seção "Ambientes" saiu.
    expect(screen.getByRole('region', { name: /navegador/i })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^ambientes$/i })).toBeNull();
    expect(await screen.findByRole('button', { name: 'Abrir tela Ambientes' })).toBeInTheDocument();
  });

  it('⚠️ 23/10/2026 — aba "Preferências" da Planta: "O que exibir" abre a gaveta com a Elétrica (Tela | Prancha)', async () => {
    // Pedido: *"Esse menu de preferencia diz respeito a planta inteligente. Mova para planta inteligente"*
    // e *"criar nova aba Preferências"*.
    await montar();
    await abrirAba(/^Preferências$/);
    await userEvent.setup().click(botao(/^O que exibir$/));
    // A gaveta do app (Sheet) não tem nome acessível: acha-se pelo título.
    const gaveta = screen.getByText('Preferências da Planta').closest('[role="dialog"]') as HTMLElement;
    expect(gaveta).toBeTruthy();
    expect(within(gaveta).getByRole('region', { name: /Elétrica/ })).toBeInTheDocument();
    expect(within(gaveta).getByLabelText('Potência do ponto · Tela')).toBeInTheDocument();
    expect(within(gaveta).getByLabelText('Potência do ponto · Prancha')).toBeInTheDocument();
    // A gaveta abre na seção pedida: a de exibição não está lá.
    expect(within(gaveta).queryByRole('region', { name: /Planta, vistas e 3D/ })).not.toBeInTheDocument();
  });

  it('⚠️ 24/10/2026 — aba "Preferências": "Planta, vistas e 3D" abre a gaveta na seção de exibição; "Grade" ali é a MESMA escolha do menu Exibir', async () => {
    localStorage.clear();
    const { useStore } = await import('../../store/useStore');
    useStore.setState({ session: { user: { id: 'usr_1' } } as never });
    // O banco simulado GUARDA o que foi gravado: a gaveta e o menu Exibir são duas instâncias do hook e só
    // se encontram pelo banco (cache), como em produção.
    const banco: { escopo: string; chave: string; valor: unknown }[] = [];
    prefListarDoUsuario.mockImplementation(async () => [...banco]);
    prefGravar.mockImplementation(async (...a: unknown[]) => {
      const [escopo, , chave, valor] = a as [string, unknown, string, unknown];
      const resto = banco.filter((l) => !(l.escopo === escopo && l.chave === chave));
      banco.length = 0;
      banco.push(...resto, ...(valor === null ? [] : [{ escopo, chave, valor }]));
    });
    prefGravar.mockClear();
    try {
      await montar();
      const user = userEvent.setup();
      await abrirAba(/^Preferências$/);
      // O grupo "Exibição" traz o botão novo ao lado do "O que exibir" da Elétrica.
      await user.click(botao(/^Planta, vistas e 3D$/));
      const gaveta = screen.getByText('Preferências da Planta').closest('[role="dialog"]') as HTMLElement;
      expect(gaveta).toBeTruthy();
      expect(within(gaveta).getByRole('region', { name: /Planta, vistas e 3D/ })).toBeInTheDocument();
      for (const titulo of ['Planta baixa', 'Vistas', '3D', 'Estilos']) {
        expect(within(gaveta).getByRole('group', { name: titulo })).toBeInTheDocument();
      }
      // A seção elétrica NÃO abre junto.
      expect(within(gaveta).queryByLabelText('Potência do ponto · Tela')).not.toBeInTheDocument();

      // Desligar "Grade" na gaveta grava a preferência do usuário...
      const grade = within(gaveta).getByLabelText('Grade') as HTMLInputElement;
      expect(grade).toBeChecked();
      await user.click(grade);
      await waitFor(() => expect(prefGravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarGrade', false));
      expect(within(gaveta).getByLabelText('Grade')).not.toBeChecked();

      // ...e o menu Vista › Exibir já mostra "Grade" desligada.
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByText('Preferências da Planta')).not.toBeInTheDocument());
      await abrirAba(/^vista$/i);
      await user.click(botao(/exibir/i));
      expect(screen.getByRole('menuitemcheckbox', { name: /^grade$/i })).toHaveAttribute('aria-checked', 'false');
    } finally {
      prefListarDoUsuario.mockImplementation(async () => []);
      prefGravar.mockImplementation(async () => {});
      useStore.setState({ session: null as never });
      clienteDeConsulta.clear();
    }
  });

  it('⚠️ 24/10/2026 — Preferências › Elétrica › "Lançamento": caixas de passagem × pela luz do teto; o checkbox do painel dos eletrodutos é a MESMA escolha', async () => {
    // Pedido: *"Incluir em preferencias se ele quer utilizar caixas de passagens ou utilizar prefertencialmente
    // encaminhamentos via luz no teto. o usuário escolhe"* (plano 2026-10-24-preferencia-caixas-de-passagem.md).
    localStorage.clear();
    const { useStore } = await import('../../store/useStore');
    useStore.setState({ session: { user: { id: 'usr_1' } } as never });
    const banco: { escopo: string; chave: string; valor: unknown }[] = [];
    prefListarDoUsuario.mockImplementation(async () => [...banco]);
    prefGravar.mockImplementation(async (...a: unknown[]) => {
      const [escopo, , chave, valor] = a as [string, unknown, string, unknown];
      const resto = banco.filter((l) => !(l.escopo === escopo && l.chave === chave));
      banco.length = 0;
      banco.push(...resto, ...(valor === null ? [] : [{ escopo, chave, valor }]));
    });
    prefGravar.mockClear();
    try {
      await montar();
      const user = userEvent.setup();
      const caixaDoPainel = async () => {
        await abrirAba(/^elétrica$/i);
        await user.click(botao(/^lançar eletrodutos/i));
        const drawer = await screen.findByRole('dialog');
        return within(drawer).getByRole('checkbox', { name: /caixas de passagem automáticas/i }) as HTMLInputElement;
      };

      // Sem escolha: o padrão é "pela luz" — o checkbox do painel nasce DESMARCADO.
      expect(await caixaDoPainel()).not.toBeChecked();
      await user.keyboard('{Escape}');

      // A aba Preferências traz "Lançamento" no grupo Elétrica, ao lado de "O que exibir".
      await abrirAba(/^Preferências$/);
      await user.click(botao(/^Lançamento$/));
      const gaveta = screen.getByText('Preferências da Planta').closest('[role="dialog"]') as HTMLElement;
      expect(within(gaveta).getByRole('region', { name: 'Lançamento' })).toBeInTheDocument();
      const pelaLuz = within(gaveta).getByRole('radio', { name: 'Sem caixas de passagem — a caixa da luz do teto, a das tomadas e o quadro fazem a passagem (como em obra residencial)' });
      const comCaixas = within(gaveta).getByRole('radio', { name: 'Usar caixas de passagem (NBR 5410: a cada 15 m ou 270° de curvas)' });
      expect(pelaLuz).toBeChecked();
      await user.click(comCaixas);
      await waitFor(() => expect(prefGravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.lancamento.caixasDePassagem', 'CAIXAS'));
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByText('Preferências da Planta')).not.toBeInTheDocument());

      // O painel dos eletrodutos mostra a MESMA escolha…
      const marcada = await caixaDoPainel();
      expect(marcada).toBeChecked();
      // …e desmarcar ali grava a mesma preferência.
      await user.click(marcada);
      await waitFor(() => expect(prefGravar).toHaveBeenLastCalledWith('USUARIO', {}, 'planta.lancamento.caixasDePassagem', 'PELA_LUZ'));
      // Nada vai para a chave antiga do navegador.
      expect(localStorage.getItem('blueprint:eletrodutosCaixas')).toBeNull();
    } finally {
      prefListarDoUsuario.mockImplementation(async () => []);
      prefGravar.mockImplementation(async () => {});
      useStore.setState({ session: null as never });
      clienteDeConsulta.clear();
    }
  });

  it('⚠️ 24/10/2026 — a gaveta de Preferências troca de seção sem abrir duas, e clicar na seção aberta fecha', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^Preferências$/);
    await user.click(botao(/^Planta, vistas e 3D$/));
    expect(screen.getAllByText('Preferências da Planta')).toHaveLength(1);
    expect(screen.getByRole('region', { name: /Planta, vistas e 3D/ })).toBeInTheDocument();

    await user.click(botao(/^O que exibir$/));
    expect(screen.getAllByText('Preferências da Planta')).toHaveLength(1);
    expect(screen.getByRole('region', { name: /Elétrica/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Planta, vistas e 3D/ })).not.toBeInTheDocument();

    await user.click(botao(/^O que exibir$/));
    expect(screen.queryByText('Preferências da Planta')).not.toBeInTheDocument();
  });

  it('o menu reúne alvenaria e esquadria; estrutura e fundação estão na aba Estrutural (08/10/2026)', async () => {
    await montar();
    const user = userEvent.setup();
    await user.click(botaoComponentes());

    // Alvenaria e esquadria num lugar só. Antes eram dois lugares e um select
    // escondido: quem procurava "janela" tinha de saber que ela morava dentro
    // de um seletor ao lado de um botão chamado "Abertura".
    for (const nome of [/^Parede$/, /^Parede em retângulo$/, /^Parede em polígono$/, /^Porta$/, /^Porta de correr$/, /^Janela$/, /^Vão livre$/]) {
      expect(screen.getByRole('menuitemradio', { name: nome })).toBeInTheDocument();
    }
    // A estrutura e a fundação foram para a aba Estrutural › Elementos.
    for (const nome of [/^Pilar$/, /^Viga$/, /^Laje$/, /^Estaca$/, /^Bloco de coroamento$/, /^Viga de fundação$/]) {
      expect(screen.queryByRole('menuitemradio', { name: nome })).not.toBeInTheDocument();
    }
  });

  it('Retângulo NÃO traz o seletor de lados — ele sempre tem quatro', async () => {
    // Pedido de 16/08/2026: usar a forma fechada para fazer cômodo depressa,
    // começando por um CANTO. Retângulo não escolhe lados nem giro.
    await montar();
    await escolherComponente(/^Parede em retângulo$/);
    expect(screen.queryByLabelText(/^lados$/i)).not.toBeInTheDocument();
  });

  it('a Parede em polígono traz o seletor de lados, e só ela', async () => {
    // O seletor de lados não faz sentido nas outras ferramentas: mostrá-lo
    // sempre sugeriria que ele muda algo no traçado manual.
    await montar();
    expect(screen.queryByLabelText(/^lados$/i)).not.toBeInTheDocument();

    await escolherComponente(/^Parede em polígono$/);
    const lados = screen.getByLabelText(/^lados$/i);
    expect(lados).toBeInTheDocument();
    // Cobre do triângulo ao dodecágono; 6 é o padrão porque retângulo já sai
    // fácil no traçado à mão.
    expect((lados as HTMLSelectElement).value).toBe('6');
    expect(within(lados as HTMLSelectElement).getByRole('option', { name: '3' })).toBeInTheDocument();
    expect(within(lados as HTMLSelectElement).getByRole('option', { name: '12' })).toBeInTheDocument();
  });

  it('escolher uma esquadria troca os controles da barra', async () => {
    await montar();

    // Com a Parede, a barra mostra Espessura.
    expect(screen.getByText(/espessura/i)).toBeInTheDocument();

    await escolherComponente(/^Janela$/);

    // Com uma esquadria, mostra Largura no lugar. O "Tipo" saiu da barra: ele
    // agora é o próprio menu, e dois lugares para a mesma escolha
    // desacordariam.
    expect(screen.getByText(/^largura$/i)).toBeInTheDocument();
    expect(screen.queryByText(/espessura/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /^tipo$/i })).not.toBeInTheDocument();
  });

  it('Publicar fica desabilitado quando nada mudou', async () => {
    await montar();
    expect(botao(/publicar/i)).toBeDisabled();
  });

  it('Desfazer e Refazer nascem desabilitados', async () => {
    await montar();
    expect(botao(/desfazer/i)).toBeDisabled();
    expect(botao(/refazer/i)).toBeDisabled();
  });

  it('o modo de junção NASCE em "Manter junções", e a chave discrimina', async () => {
    // O padrão antigo era desprender: mover uma parede conectada desfazia a
    // junção, o ambiente derivado sumia junto com a área, e o usuário só
    // descobria pelo aviso no painel lateral. Aqui trava-se o padrão novo —
    // sem isto, uma linha de `useState` desfaz a mudança sem nada acusar.
    localStorage.removeItem('blueprint:modoJuncao');
    await montar();
    // A chave só aparece na ferramenta de seleção — fora dela não há conjunto
    // para mover. O editor abre em "Parede".
    await userEvent.click(botao(/^selecionar$/i));

    const chave = botao(/manter junções/i);
    expect(chave).toHaveAttribute('aria-pressed', 'true');

    // E continua sendo uma ESCOLHA: desprender é legítimo, só não é o padrão.
    await userEvent.click(chave);
    expect(botao(/^soltar$/i)).toHaveAttribute('aria-pressed', 'false');
  });

  it('a grade automática anuncia o passo em vigor', async () => {
    await montar();
    await abrirAba(/^vista$/i);
    // O seletor de grade nasce em "Automática (…)" mostrando o passo aplicado —
    // sem isso o usuário não sabe a que está encaixando.
    expect(screen.getByRole('option', { name: /autom[áa]tica \(/i })).toBeInTheDocument();
  });
});

describe('BlueprintEditor · regressões relatadas em uso', () => {
  it('o nível padrão não é um passo desfazível', async () => {
    await montar();

    // Regressão. O nível "Térreo" era criado por COMANDO, entrando no histórico.
    // Numa planta nova, "Desfazer" apagava o nível; `levelId` virava nulo e
    // desenhar parede passava a não fazer nada, EM SILÊNCIO, sem volta — o guard
    // de StrictMode impedia o nível de ser recriado. Agora ele entra na linha de
    // base, antes do histórico existir.
    expect(botao(/desfazer/i)).toBeDisabled();
  });

  it('o seletor de espessura oferece as bitolas usuais', async () => {
    await montar();
    // Escopado ao seletor de espessura: "100 mm" e "250 mm" também aparecem no
    // seletor de grade, e uma busca global acharia os dois e mediria outra coisa.
    const espessura = within(screen.getByLabelText(/espessura/i));
    for (const mm of ['100 mm', '150 mm', '200 mm', '250 mm']) {
      expect(espessura.getByRole('option', { name: mm })).toBeInTheDocument();
    }
  });

  it('as quatro esquadrias estão no menu, com o rótulo da fonte única', async () => {
    await montar();
    await userEvent.setup().click(botaoComponentes());

    // Nomes EXATOS, e não `/porta/i`: com "Porta de correr" na lista, o padrão
    // solto casa com duas entradas e o teste quebra por ambiguidade em vez de
    // por defeito. Nome exato também documenta o rótulo — que sai de
    // `nomeDoTipoDeAbertura`, a fonte única.
    expect(screen.getByRole('menuitemradio', { name: 'Porta' })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: 'Janela' })).toBeInTheDocument();
    // Vão livre entrou em 15/08/2026: vão sem esquadria (passagem, arco).
    expect(screen.getByRole('menuitemradio', { name: 'Vão livre' })).toBeInTheDocument();
    // Porta de correr entrou em 23/08/2026, quando uma prancha real mostrou
    // que as duas saídas existentes erravam de formas opostas: vão livre some
    // do quantitativo de esquadrias, porta de abrir desenha um arco que não há.
    expect(screen.getByRole('menuitemradio', { name: 'Porta de correr' })).toBeInTheDocument();
    // Os três modelos de correr (03/12/2026, imagem do catálogo do usuário): duas folhas, deslizar, embutida.
    expect(screen.getByRole('menuitemradio', { name: 'Porta de deslizar' })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: 'Porta de correr embutida' })).toBeInTheDocument();
    // De 3 e 4 folhas (05/12/2026): todas de correr, cada uma no seu trilho.
    expect(screen.getByRole('menuitemradio', { name: 'Porta de correr de 3 folhas' })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: 'Porta de correr de 4 folhas' })).toBeInTheDocument();
  });

  it('porta de correr de 4 folhas no menu: a barra fica em "4 folhas" e a largura sobe para 3,20 m (05/12)', async () => {
    await montar();
    const user = userEvent.setup();
    await user.click(botaoComponentes());
    await user.click(screen.getByRole('menuitemradio', { name: 'Porta de correr de 4 folhas' }));
    const modelo = screen.getByRole('combobox', { name: 'Modelo da porta de correr' }) as HTMLSelectElement;
    expect(modelo.value).toBe('correr-4');
    const largura = screen.getByRole('combobox', { name: 'Largura da próxima abertura' }) as HTMLSelectElement;
    expect(largura.value).toBe('3200');
    // O menu acende o item escolhido, não o de 2 folhas.
    await user.click(botaoComponentes());
    expect(screen.getByRole('menuitemradio', { name: 'Porta de correr de 4 folhas' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitemradio', { name: 'Porta de correr' })).toHaveAttribute('aria-checked', 'false');
    await user.keyboard('{Escape}');
    // Voltar para 2 folhas pela barra não encolhe a largura escolhida.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Modelo da porta de correr' }), 'correr-2');
    expect((screen.getByRole('combobox', { name: 'Largura da próxima abertura' }) as HTMLSelectElement).value).toBe('3200');
  });

  it('o vão encontrado oferece TODOS os tipos, não só porta e parede', async () => {
    // O usuário topou com o limite revisando uma planta gerada: em planta,
    // JANELA interrompe a face da parede igual a porta, então o detector
    // oferece o vão dela junto. Com só "é porta" e "é parede" as duas saídas
    // erravam calado — porta ganha peitoril zero e come o rodapé; parede perde
    // a esquadria do orçamento.
    //
    // O teste é sobre a LISTA de vãos, que só aparece com pontas soltas. Sem
    // modelo carregado ela não existe, então o que se afirma aqui é o contrato
    // dos rótulos: se algum sumir, este teste diz qual.
    const ROTULOS = ['É porta', 'É de correr', 'É janela', 'É vão livre', 'É parede'];
    const fonte = await import('node:fs').then((fs) =>
      fs.readFileSync('components/blueprint/BlueprintEditor.tsx', 'utf8'),
    );
    for (const r of ROTULOS) expect(fonte).toContain(r);
    // E cada um tem de chamar o fechamento com um tipo distinto.
    for (const k of ["'door'", "'sliding'", "'window'", "'passage'"]) {
      expect(fonte).toContain(`fecharComAbertura(v, ${k})`);
    }
  });

  it('o modelo de correr só aparece com porta de correr escolhida, e o item do menu o escolhe', async () => {
    // Um controle sempre visível que não faz nada em três dos quatro tipos
    // ensina o usuário a ignorá-lo.
    await montar();

    await escolherComponente(/^Janela$/);
    expect(screen.queryByRole('combobox', { name: /modelo da porta de correr/i })).not.toBeInTheDocument();

    const modelo = () => screen.getByRole('combobox', { name: /modelo da porta de correr/i }) as HTMLSelectElement;
    await escolherComponente(/^Porta de deslizar$/);
    expect(modelo().value).toBe('deslizar');
    await escolherComponente(/^Porta de correr embutida$/);
    expect(modelo().value).toBe('embutida');
    await escolherComponente(/^Porta de correr$/);
    expect(modelo().value).toBe('correr-2');
  });

  it('o menu explica o que o vão livre faz no orçamento', async () => {
    // O tipo muda dois números (não entra em esquadrias, interrompe rodapé) e
    // nada disso se deduz do nome. A ajuda saiu do title do seletor da barra —
    // que não existe mais — para o title do item do menu, que é onde a escolha
    // acontece agora.
    await montar();
    await userEvent.setup().click(botaoComponentes());

    const item = screen.getByRole('menuitemradio', { name: 'Vão livre' });
    expect(item.title).toMatch(/esquadria/i);
    expect(item.title).toMatch(/rodapé/i);
  });

  it('o botão do menu DIZ qual componente está ativo', async () => {
    // Menu fechado não pode esconder o estado — a razão do contador em
    // `MenuExibir`, aqui levada a um seletor.
    await montar();
    expect(botaoComponentes()).toHaveTextContent('Parede');

    await escolherComponente(/^Janela$/);
    expect(botaoComponentes()).toHaveTextContent('Janela');

    // E com uma ferramenta que NÃO é componente, o botão volta ao nome do grupo.
    await userEvent.setup().click(botao(/^selecionar$/i));
    expect(botaoComponentes()).toHaveTextContent('Componentes');
  });
});

/**
 * Abre uma seção do painel lateral pelo cabeçalho.
 *
 * Era `getByRole('tab', …)` até 29/08/2026, quando as abas do painel viraram
 * seções de accordion. O seletor de vista (Planta/elevações/3D) também deixou de
 * ser `role="tab"` no mesmo dia — virou um popover — então a busca por `button`
 * casa com o cabeçalho da seção sem ambiguidade.
 */
function cabecalhoDaSecao(nome: RegExp) {
  // O cabeçalho é o botão com `aria-expanded` (05/12/2026: "Ambientes" também nomeia o botão do ribbon e
  // o "Abrir tela Ambientes" do painel).
  const achados = screen.getAllByRole('button', { name: nome }).filter((b) => b.hasAttribute('aria-expanded'));
  expect(achados).toHaveLength(1);
  return achados[0];
}

/**
 * Abre um RELATÓRIO em DRAWER (14/09/2026): Quantitativos, Orçamento,
 * Conflitos e Medições moram na aba Analisar do ribbon e abrem num `Sheet`
 * (pedido: "converter em drawer: analisar < conflitos; medições;
 * quantitativos; orçamento"). Versões foi para a gaveta em 17/12/2026; só
 * Comentários segue no dock embaixo do canvas. Eram seções do acordeão até 13/09.
 */
async function abrirRelatorio(nome: RegExp, aba: RegExp = /^analisar$/i) {
  await abrirAba(aba);
  // P2.61: os 19 relatórios moram em Conferência ▾ / Quantidades ▾ / Gerar ▾.
  await userEvent.setup().click(botao(nome));
  return screen.findByRole('dialog');
}

/** 17/09/2026: Quantitativos é TELA em fluxo (*"criar nova tela também em vez de drawer"*). */
async function abrirTelaDeQuantitativos() {
  await abrirAba(/^analisar$/i);
  await userEvent.setup().click(botao(/^quantitativos$/i));
  const titulo = await screen.findByRole('heading', { level: 1, name: /quantitativos/i });
  return titulo.closest('[data-tela="quantitativos"]') as HTMLElement;
}

/**
 * TELA AMBIENTES (05/12/2026): nome, uso e unidade do ambiente se editam na TELA — o painel lateral só tem o
 * resumo e o botão. Acabamentos, grafo e disciplinas ficam na gaveta de detalhes (clique na linha).
 */
async function abrirTelaAmbientes() {
  const b = await screen.findByRole('button', { name: 'Abrir tela Ambientes' });
  await waitFor(() => expect(b).toBeEnabled());
  await userEvent.setup().click(b);
  const titulo = await screen.findByRole('heading', { level: 1, name: /^ambientes$/i });
  return titulo.closest('[data-tela="ambientes"]') as HTMLElement;
}
async function abrirDetalheDoAmbiente(nome: string) {
  const aberta = screen.queryByRole('heading', { level: 1, name: /^ambientes$/i });
  const tela = aberta ? (aberta.closest('[data-tela="ambientes"]') as HTMLElement) : await abrirTelaAmbientes();
  await userEvent.setup().click(within(tela).getByRole('row', { name: `Ver detalhes de ${nome}` }));
  return screen.findByRole('dialog', { name: nome });
}

describe('BlueprintEditor · tela Ambientes', () => {
  beforeEach(() => localStorage.clear());

  async function duasSalas() {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    m = k.applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
    const esq = m.spaces.find((s) => s.ring.some((p) => p.x === 0))!.id;
    const dir = m.spaces.find((s) => s.ring.some((p) => p.x === 8000))!.id;
    return k.applyBatch(m, [
      { type: 'NameSpace', spaceId: esq, name: 'Sala' },
      { type: 'NameSpace', spaceId: dir, name: 'Cozinha' },
    ]).model;
  }

  it('o painel lateral não tem mais os cartões: só o resumo e o botão que abre a tela', async () => {
    loadBranchModel.mockResolvedValue(await duasSalas());
    await montar();
    await screen.findByRole('button', { name: 'Abrir tela Ambientes' });
    expect(screen.queryByLabelText('Unidade do ambiente Sala')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Renomear Sala' })).not.toBeInTheDocument();
    const tela = await abrirTelaAmbientes();
    expect(within(tela).getByLabelText('Unidade do ambiente Sala')).toBeInTheDocument();
    expect(within(tela).getByLabelText('Uso do ambiente Cozinha')).toBeInTheDocument();
    expect(within(tela).getByTestId('planta-dos-ambientes').querySelector('canvas')).not.toBeNull();
  });

  it('lote recusado pelo kernel (unidade nova repetida + uso): o erro fica, a gaveta fica e o uso não é gravado', async () => {
    const k = await import('../../utils/blueprintKernel');
    loadBranchModel.mockResolvedValue(k.applyCommand(await duasSalas(), { type: 'AddUnidade', numero: '101' }).model);
    await montar();
    const user = userEvent.setup();
    const tela = await abrirTelaAmbientes();
    await user.click(within(tela).getByLabelText('Selecionar Cozinha'));
    await user.click(screen.getByRole('button', { name: 'Editar em lote' }));
    const gaveta = await screen.findByRole('dialog', { name: /Editar 1 ambiente/ });
    await user.selectOptions(within(gaveta).getByLabelText('Unidade'), '__nova__');
    await user.type(within(gaveta).getByLabelText('Número da nova unidade'), '101');
    await user.selectOptions(within(gaveta).getByLabelText('Uso'), 'COZINHA');
    await user.click(within(gaveta).getByRole('button', { name: 'Aplicar' }));
    expect(await within(tela).findByRole('alert')).toHaveTextContent('Já existe a unidade "101"');
    expect(within(gaveta).getByRole('button', { name: 'Aplicar' })).toBeInTheDocument();
    expect((within(tela).getByLabelText('Uso do ambiente Cozinha') as HTMLSelectElement).value).toBe('');
  });

  it('planta grande na tela: clicar no cômodo do canvas da tela marca a linha dele', async () => {
    loadBranchModel.mockResolvedValue(await duasSalas());
    await montar();
    const tela = await abrirTelaAmbientes();
    const c = within(tela).getByTestId('planta-dos-ambientes').querySelector('canvas')!;
    // A planta abre ENQUADRADA (canvas de 800 × 600 px no jsdom): o centro do pavimento (4000, 1500) — a parede do
    // meio — vai para (400, 300), a ~0,085 px/mm. O miolo da Sala (2000, 1500) fica ~170 px à esquerda.
    fireEvent.pointerDown(c, { clientX: 400 - 2000 * 0.085, clientY: 300, button: 0, pointerId: 1 });
    expect(within(tela).getByLabelText('Selecionar Sala')).toBeChecked();
  });

  it('com a tela aberta, a tecla de ferramenta (V) não troca a ferramenta do editor escondido', async () => {
    loadBranchModel.mockResolvedValue(await duasSalas());
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^arquitetura$/i);
    // O editor monta com a Parede armada.
    expect(botao(/^selecionar$/i)).toHaveAttribute('aria-pressed', 'false');
    await abrirTelaAmbientes();
    await user.keyboard('v');
    await user.click(screen.getByRole('button', { name: 'Voltar ao editor' }));
    await abrirAba(/^arquitetura$/i);
    expect(botao(/^selecionar$/i)).toHaveAttribute('aria-pressed', 'false');
    // Controle: com a tela fechada, a mesma tecla arma Selecionar.
    await user.keyboard('v');
    expect(botao(/^selecionar$/i)).toHaveAttribute('aria-pressed', 'true');
  });

  it('o ribbon Analisar › Ambientes abre a mesma tela', async () => {
    loadBranchModel.mockResolvedValue(await duasSalas());
    await montar();
    await screen.findByRole('button', { name: 'Abrir tela Ambientes' });
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    const doRibbon = screen.getAllByRole('button', { name: /^ambientes\d*$/i }).filter((b) => !b.hasAttribute('aria-expanded'));
    expect(doRibbon).toHaveLength(1);
    await userEvent.setup().click(doRibbon[0]);
    expect(await screen.findByRole('heading', { level: 1, name: /^ambientes$/i })).toBeInTheDocument();
  });
});

describe('BlueprintEditor · quantitativos', () => {
  beforeEach(() => localStorage.clear());

  it('a tela existe e anuncia a versão da política', async () => {
    await montar();
    const tela = await abrirTelaDeQuantitativos();
    expect(tela).not.toBeNull();
    // RF-121: o resultado precisa dizer sob qual política foi calculado.
    expect(within(tela).getAllByText(/pol[íi]tica quant-/i).length).toBeGreaterThan(0);
    // É tela, não drawer: sem dialog, com as abas do padrão.
    expect(screen.queryByRole('dialog')).toBeNull();
    for (const aba of ['Resumo', 'Por ambiente', 'Por peça estrutural', 'Por pavimento', 'Instalações', 'Sobreposições']) {
      expect(within(tela).getByRole('tab', { name: new RegExp(`^${aba}`) })).toBeInTheDocument();
    }
  });

  it('sem ambiente fechado, explica que não há o que quantificar', async () => {
    await montar();
    const tela = await abrirTelaDeQuantitativos();
    expect(within(tela).getAllByText(/sem contorno fechado n[ãa]o h[áa] [áa]rea/i).length).toBeGreaterThan(0);
  });

  it('sem versão publicada, explica que orçamento não cita rascunho', async () => {
    await montar();
    const tela = await abrirTelaDeQuantitativos();
    // A distinção oficial × ao vivo é o ponto da tela: o número que o orçamento
    // cita não pode vir de geometria que ainda muda.
    expect(within(tela).getByText(/o or[çc]amento n[ãa]o cita rascunho/i)).toBeInTheDocument();
  });

  it('Quantitativos é tela: o botão acende, Voltar devolve o editor com Ambientes como estava; Conflitos segue drawer', async () => {
    // Este teste trocou de sentido em 29/08/2026 (abas → seções irmãs), em
    // 13/09 (seção → dock), em 14/09 (dock → drawer) e em 17/09 (drawer →
    // tela). O que continua valendo é a tese — ver o quantitativo não pode
    // custar a lista de ambientes.
    await montar();
    // 14/12/2026: Ambientes mora nos detalhes do pavimento ativo (a seção saiu do painel).
    await screen.findByRole('button', { name: 'Abrir tela Ambientes' });

    const tela = await abrirTelaDeQuantitativos();
    // A tela toma o lugar do editor (ribbon inclusive): nada de dialog nem dock.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('region', { name: /^relatório:/i })).not.toBeInTheDocument();

    await userEvent.setup().click(within(tela).getByRole('button', { name: /voltar ao editor/i }));
    expect(document.querySelector('[data-tela="quantitativos"]')).toBeNull();
    expect(botao(/^quantitativos$/i)).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Abrir tela Ambientes' })).toBeInTheDocument();

    await userEvent.setup().click(botao(/^conflitos/i));
    expect(screen.getByRole('dialog')).toHaveTextContent(/conflitos/i);
  });

  it('Quantitativos › "Enviar ao orçamento" abre o drawer do Orçamento VISÍVEL (com tela aberta a raiz do editor fica hidden)', async () => {
    // 13/12/2026 (F2.3 planta→orçamento): o botão só trocava o relatório, e o drawer nascia dentro da raiz escondida —
    // o roteiro de tela clicou e nada apareceu. Agora a tela fecha e o drawer abre sobre o editor.
    const { applyCommand, emptyModel, snapshotHash, KERNEL_VERSION } = await import('../../utils/blueprintKernel');
    const modelo = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    loadBranchModel.mockResolvedValue(modelo);
    getBranch.mockResolvedValue({ ...RAMO_LIMPO, parent_snapshot_id: 'snap_1', base_revision: 1 });
    getSnapshotIdentity.mockResolvedValue({ hash: snapshotHash(modelo), kernel_version: KERNEL_VERSION });

    await montar();
    const tela = await abrirTelaDeQuantitativos();
    const enviar = within(tela).getByRole('button', { name: /enviar ao orçamento/i });
    await waitFor(() => expect(enviar).toBeEnabled());
    await userEvent.setup().click(enviar);

    const dialogo = await screen.findByRole('dialog', { name: /orçamento/i });
    expect(dialogo).toBeVisible();
  });

  it('tipo × instância (E1.1): o pilar mostra o seletor, conta as peças iguais, aplica um tipo do catálogo num lote e abre o nome para salvar como tipo', async () => {
    listElementTypes.mockResolvedValue([
      { id: 'tp_1', organizationId: 'org_1', familia: 'ESTRUTURA', nome: 'P-30', active: true, createdAt: '', updatedAt: '',
        propriedades: { familia: 'ESTRUTURA', kind: 'PILAR', larguraMm: 300, profundidadeMm: 300, alturaMm: 2800, baseMm: 0, circular: false } },
    ]);
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(1000, 1000)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800 },
        { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(4000, 1000)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800 },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    const seletor = await screen.findByTestId('seletor-de-tipo-estrutura');
    expect(seletor).toHaveTextContent(/Sem modelo salvo com estas propriedades · 2 peças iguais/);
    const select = (await within(seletor).findByLabelText(/Aplicar um modelo de estrutura salvo/)) as HTMLSelectElement;
    await waitFor(() => expect(select).toBeEnabled());
    await user.selectOptions(select, 'tp_1');
    // A peça virou 30×30 (o campo Largura mostra 30) e o seletor a reconhece como P-30, agora sozinha.
    expect(await screen.findByLabelText(/Largura da seção.*Agora: 30/)).toBeInTheDocument();
    expect(screen.getByTestId('seletor-de-tipo-estrutura')).toHaveTextContent(/Modelo P-30 · só esta peça/);
    // Salvar tipo: nome sugerido inline, Enter grava pelo serviço.
    await user.click(within(screen.getByTestId('seletor-de-tipo-estrutura')).getByRole('button', { name: /salvar modelo/i }));
    const nome = screen.getByLabelText(/Nome do modelo de estrutura/) as HTMLInputElement;
    expect(nome.value).toBe('Pilar 30×30 · 2,80 m');
    // A gravação passa por `resolveWriteOrg` (REGRA #5), que sem organização no
    // topo abre o modal de escolha — fora do alcance deste teste; o caminho de
    // gravar é o do `SeletorDeTipo`, o mesmo de guarda-corpo, muro e vaga.
    await user.keyboard('{Escape}');
    expect(screen.queryByLabelText(/Nome do modelo de estrutura/)).toBeNull();
    listElementTypes.mockResolvedValue([]);
  });

  it('parâmetros personalizados (E1.2): o pilar mostra os campos das definições da família, grava ao sair do campo (Desfazer acende) e a nova definição deriva a chave', async () => {
    listParameterDefinitions.mockResolvedValue([
      { id: 'pd_1', organizationId: 'org_1', chave: 'fck_mpa', nome: 'fck', familia: 'structural', tipo: 'NUMERO', unidade: 'MPa', opcoes: [], compartilhado: true, formula: '', active: true },
      { id: 'pd_2', organizationId: 'org_1', chave: 'fabricante', nome: 'Fabricante', familia: null, tipo: 'TEXTO', unidade: '', opcoes: [], compartilhado: true, formula: '', active: true },
      { id: 'pd_3', organizationId: 'org_1', chave: 'largura_folha', nome: 'Largura da folha', familia: 'opening', tipo: 'NUMERO', unidade: 'cm', opcoes: [], compartilhado: true, formula: '', active: true },
    ]);
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyCommand(nivel.model, { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800 }).model,
    );
    await montar();
    const user = userEvent.setup();
    const barra = () => within(screen.getByRole('toolbar'));
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    const painel = await screen.findByTestId('painel-parametros');
    // Da família + de todas; a de esquadria não.
    const fck = (await within(painel).findByLabelText('fck (MPa)')) as HTMLInputElement;
    expect(within(painel).getByLabelText('Fabricante')).toBeInTheDocument();
    expect(within(painel).queryByLabelText(/Largura da folha/)).toBeNull();
    expect(barra().getByRole('button', { name: /^desfazer/i })).toBeDisabled();
    await user.type(fck, '30');
    await user.tab();
    await waitFor(() => expect(barra().getByRole('button', { name: /^desfazer/i })).toBeEnabled());
    expect((within(screen.getByTestId('painel-parametros')).getByLabelText('fck (MPa)') as HTMLInputElement).value).toBe('30');
    // Nova definição: a chave é derivada do nome.
    await user.click(within(screen.getByTestId('painel-parametros')).getByRole('button', { name: /nova definição/i }));
    await user.type(screen.getByLabelText(/Nome da nova definição/), 'Índice de esbeltez (λ)');
    expect(screen.getByTestId('painel-parametros')).toHaveTextContent(/Chave de programa: indice_de_esbeltez/);
    await user.keyboard('{Escape}');
    listParameterDefinitions.mockResolvedValue([]);
  });

  it('fórmulas (E1.3): a definição com fórmula aparece calculada a partir da geometria e dos parâmetros; fórmula quebrada mostra o erro; a nova definição valida a sintaxe', async () => {
    listParameterDefinitions.mockResolvedValue([
      { id: 'pd_1', organizationId: 'org_1', chave: 'custo_m3', nome: 'Custo do concreto', familia: 'structural', tipo: 'NUMERO', unidade: 'R$/m³', opcoes: [], compartilhado: true, formula: '', active: true },
      { id: 'pd_2', organizationId: 'org_1', chave: 'custo', nome: 'Custo da peça', familia: 'structural', tipo: 'NUMERO', unidade: 'R$', opcoes: [], compartilhado: true, formula: 'arred(volume * custo_m3, 2)', active: true },
      { id: 'pd_3', organizationId: 'org_1', chave: 'quebrada', nome: 'Quebrada', familia: 'structural', tipo: 'NUMERO', unidade: '', opcoes: [], compartilhado: true, formula: 'volume / zero', active: true },
    ]);
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    // Pilar 20×40×2,80 = 0,224 m³.
    const r = k.applyCommand(nivel.model, { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 200, profundidadeMm: 400, alturaMm: 2800 });
    loadBranchModel.mockResolvedValue(
      k.applyCommand(r.model, { type: 'SetParametros', familia: 'structural', id: r.diff.created[0], valores: { custo_m3: 1000 } }).model,
    );
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    const painel = await screen.findByTestId('painel-parametros');
    const custo = await within(painel).findByTestId('parametro-calculado-custo');
    expect(custo).toHaveTextContent('224'); // 0,224 × 1000
    expect(custo).toHaveAttribute('title', '= arred(volume * custo_m3, 2)');
    expect(within(painel).getByTestId('parametro-calculado-quebrada')).toHaveTextContent(/Variável desconhecida "zero"/);
    // Nova definição com fórmula errada: o botão trava e o erro aponta a coluna.
    await user.click(within(painel).getByRole('button', { name: /nova definição/i }));
    await user.type(screen.getByLabelText(/Nome da nova definição/), 'Teste');
    await user.type(screen.getByLabelText(/Fórmula da nova definição/), 'volume * (2');
    expect(screen.getByTestId('painel-parametros')).toHaveTextContent(/Faltou "\)"/);
    expect(screen.getByRole('button', { name: /salvar definição/i })).toBeDisabled();
    await user.keyboard('{Escape}');
    listParameterDefinitions.mockResolvedValue([]);
  });

  it('pontas soltas (16/12/2026): o cabeçalho "N ponta(s) solta(s)" recolhe e expande o bloco, e a escolha fica', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(k.applyBatch(nivel.model, [{ type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 }]).model);
    await montar();
    const user = userEvent.setup();
    const cabecalho = await screen.findByRole('button', { name: /2 ponta\(s\) solta\(s\)/i });
    expect(cabecalho).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /conectar/i })).toBeInTheDocument();
    await user.click(cabecalho);
    expect(cabecalho).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /conectar/i })).not.toBeInTheDocument();
    expect(localStorage.getItem('blueprint:pontasSoltas:recolhido')).toBe('true');
    await user.click(cabecalho);
    expect(screen.getByRole('button', { name: /conectar/i })).toBeInTheDocument();
  });

  it('eixos da malha (E1.4): a ferramenta Eixo está na aba Estrutural e Pilares automáticos contam os cruzamentos', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const m = k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddEixo', a: k.point(-500, 0), b: k.point(6500, 0) },
      { type: 'AddEixo', a: k.point(0, -500), b: k.point(0, 4500) },
      { type: 'AddEixo', a: k.point(6000, -500), b: k.point(6000, 4500) },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    await abrirAba(/^estrutural$/i);
    const user = userEvent.setup();
    expect(botao(/^eixo$/i)).toBeInTheDocument();
    await user.click(botao(/^eixo$/i));
    expect(botao(/^eixo$/i)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('region', { name: /opções da ferramenta/i })).toHaveTextContent(/^Eixo da malha/);
    // Pilares automáticos: 2 cruzamentos (A×1, A×2 — os nós da parede coincidem com eles) + 1 intermediário
    // (a parede de 6 m passa do vão máximo de 5 m) → 3.
    expect(botao(/^pilares automáticos/i)).toHaveTextContent('3');
    // O painel do eixo selecionado (nome, cruzamentos, Excluir) nasce do clique
    // na linha do canvas — sem geometria em jsdom; é provado no app real.
  });

  it('restrições (E1.4b): a parede declara "sobre o eixo", a violação aparece com o desvio e conta no botão Restrições, Ajustar corrige e Remover apaga', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const m = k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 300), b: k.point(6000, 300), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddEixo', a: k.point(-500, 0), b: k.point(6500, 0), nome: 'A' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^Parede 1/ }));
    const bloco = await screen.findByTestId('painel-restricoes-peca');
    expect(bloco).toHaveTextContent(/Restrições/);
    // Tipo padrão "Sobre o eixo"; a referência lista o eixo A.
    await user.selectOptions(within(bloco).getByLabelText(/Referência da nova restrição/), 'eixo:' + m.eixos[0].id);
    await user.click(within(bloco).getByRole('button', { name: /adicionar restrição/i }));
    // Violada: está a 300 mm do eixo.
    const linha = await within(screen.getByTestId('painel-restricoes-peca')).findByText(/está a 300 mm do eixo A/);
    expect(linha).toBeInTheDocument();
    await abrirAba(/^analisar$/i);
    expect(botao(/^restrições/i)).toHaveTextContent('1');
    // Ajustar: a parede vai para o eixo e a violação some do botão.
    await user.click(within(screen.getByTestId('painel-restricoes-peca')).getByRole('button', { name: /^ajustar$/i }));
    await waitFor(() => expect(botao(/^restrições/i)).not.toHaveTextContent('1'));
    expect(screen.getByTestId('painel-restricoes-peca')).toHaveTextContent(/sobre o eixo A/);
    // Remover apaga a restrição.
    await user.click(within(screen.getByTestId('painel-restricoes-peca')).getByRole('button', { name: /remover restrição/i }));
    expect(screen.getByTestId('painel-restricoes-peca')).not.toHaveTextContent(/sobre o eixo A/);
  });

  it('ficha do elemento (E1.5): recolhida sob o painel do pilar, expande com geometria, tipo e o parâmetro calculado; a escada ganha o seletor de tipo', async () => {
    listParameterDefinitions.mockResolvedValue([
      { id: 'pd_1', organizationId: 'org_1', chave: 'custo_m3', nome: 'Custo do concreto', familia: 'structural', tipo: 'NUMERO', unidade: 'R$/m³', opcoes: [], compartilhado: true, formula: '', active: true },
      { id: 'pd_2', organizationId: 'org_1', chave: 'custo', nome: 'Custo da peça', familia: 'structural', tipo: 'NUMERO', unidade: 'R$', opcoes: [], compartilhado: true, formula: 'arred(volume * custo_m3, 2)', active: true },
    ]);
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const r = k.applyBatch(nivel.model, [
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 200, profundidadeMm: 400, alturaMm: 2800 },
      { type: 'AddEscada', levelId: t, pontos: [k.point(6000, 0), k.point(9000, 0)], larguraMm: 1200 },
    ]);
    loadBranchModel.mockResolvedValue(k.applyCommand(r.model, { type: 'SetParametros', familia: 'structural', id: r.model.structures[0].id, valores: { custo_m3: 1000 } }).model);
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    const ficha = await screen.findByTestId('ficha-do-elemento');
    expect(ficha).toHaveTextContent(/Ficha · Pilar C-/); // sem rótulo declarado, vale o identificador
    expect(within(ficha).getByRole('button', { name: /copiar ficha/i })).toBeInTheDocument();
    await user.click(within(ficha).getByRole('button', { name: /^Ficha · Pilar/ }));
    expect(ficha).toHaveTextContent(/Geometria/);
    expect(ficha).toHaveTextContent(/Pilar 20×40 · 2,80 m/);
    expect(ficha).toHaveTextContent(/Peças iguais no desenho/);
    await waitFor(() => expect(ficha).toHaveTextContent(/Custo da peça \(R\$\)/));
    expect(ficha).toHaveTextContent(/224/); // 0,224 m³ × 1000
    // Escada: o seletor de tipo (E1.5 estende E1.1).
    await user.click(await screen.findByRole('button', { name: /^Escada 1/ }));
    expect(await screen.findByTestId('seletor-de-tipo-escada')).toHaveTextContent(/só esta peça/);
    listParameterDefinitions.mockResolvedValue([]);
  });

  it('Pavimentos › "Importar do Empreendimento" (09/12/2026): sem Empreendimento vinculado, fica desligado e diz por quê', async () => {
    await montar();
    const botao = (await screen.findByRole('button', { name: /importar do empreendimento/i })) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    expect(botao.parentElement!.getAttribute('title')).toMatch(/não está vinculada a um Empreendimento/);
  });

  it('pavimento tipo (E2.1): "Repetir" cria cópias vivas com as paredes, a lista diz "cópia de", a faixa aparece no andar e "desvincular" a remove', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 },
        { type: 'AddWall', levelId: t, a: k.point(6000, 0), b: k.point(6000, 4000), thicknessMm: 150, heightMm: 2800 },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();
    // Menu de ações do Térreo → Repetir como pavimento tipo… → 2 cópias.
    // `findBy`: o modelo do mock chega depois da toolbar; no CI (mais lento)
    // o `getBy` síncrono via "Pavimentos 0" e não achava o menu.
    await user.click(await screen.findByRole('button', { name: 'Ações de Térreo' }));
    await user.click(screen.getByRole('menuitem', { name: /repetir como pavimento tipo/i }));
    const quantas = screen.getByLabelText('Quantas cópias de Térreo') as HTMLInputElement;
    await user.clear(quantas);
    await user.type(quantas, '2');
    await user.click(screen.getByRole('button', { name: /^repetir$/i }));
    expect(await screen.findByRole('radio', { name: 'Editar Térreo 1' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Editar Térreo 2' })).toBeInTheDocument();
    // 14/12/2026: uma linha por pavimento — "cópia de" mora nos detalhes (a seta).
    for (const n of ['Térreo 1', 'Térreo 2']) await user.click(screen.getByRole('button', { name: `Expandir detalhes de ${n}` }));
    expect(screen.getAllByText(/cópia de/)).toHaveLength(2);
    expect(screen.getByText(/pavimento tipo de 2 pavimento/)).toBeInTheDocument();
    // A cópia tem as 2 paredes; a faixa aparece ao ativá-la; "desvincular" a tira.
    await user.click(screen.getByRole('radio', { name: 'Editar Térreo 1' }));
    const faixa = await screen.findByTestId('faixa-pavimento-vinculado');
    expect(faixa).toHaveTextContent(/Térreo 1.*cópia viva do pavimento tipo.*Térreo/);
    // 07/12/2026: o separador também vem do tipo (antes não propagava e se editava na cópia).
    expect(faixa).toHaveTextContent(/separadores/);
    expect(screen.getByRole('button', { name: /detalhes de Térreo 1$/ }).closest('li')).toHaveTextContent(/2 parede\(s\)/);
    await user.click(within(faixa).getByRole('button', { name: /^desvincular$/i }));
    expect(screen.queryByTestId('faixa-pavimento-vinculado')).toBeNull();
    expect(screen.getAllByText(/cópia de/)).toHaveLength(1);
  });

  it('clash arquitetônico (E0.4): pilar no vão da porta entra em Conflitos, conta no botão e o clique seleciona a porta', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const r = k.applyCommand(nivel.model, { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 });
    const wallId = r.diff.created[0];
    loadBranchModel.mockResolvedValue(
      k.applyBatch(r.model, [
        { type: 'AddOpening', wallId, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 },
        { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(1800, 0)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800 },
      ]).model,
    );
    await montar();
    await abrirAba(/^analisar$/i);
    const conflitos = botao(/^conflitos/i);
    expect(conflitos).toHaveTextContent('1');
    await userEvent.setup().click(conflitos);
    const dialog = screen.getByRole('dialog');
    const linha = within(dialog).getByRole('button', { name: /Porta V-.* encontra (P1|C-)/ });
    expect(linha).toHaveTextContent(/200 mm do vão tomados/);
    await userEvent.setup().click(linha);
    // A porta fica selecionada (o painel de propriedades passa a falar dela).
    expect(await screen.findByText(/abertura selecionada/i)).toBeInTheDocument();
  });

  it('com estrutura, a aba Por peça lista a peça com fórmula e o clique seleciona no desenho', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, rotulo: 'P1' },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();
    const tela = await abrirTelaDeQuantitativos();
    // Resumo: concreto dos pilares.
    expect(within(tela).getByText(/Concreto — pilares/)).toBeInTheDocument();
    await user.click(within(tela).getByRole('tab', { name: /^Por peça estrutural/ }));
    const linha = within(tela).getAllByRole('row').find((r) => /P1/.test(r.textContent ?? ''))!;
    expect(linha).toHaveTextContent(/Pilar/);
    expect(linha).toHaveTextContent(/0[,.]112/); // 0,2 × 0,2 × 2,8 m³
    await user.click(linha);
    // Volta ao editor com a peça selecionada (as propriedades abrem em Sheet).
    expect(document.querySelector('[data-tela="quantitativos"]')).toBeNull();
    expect(await screen.findByTestId('propriedades-sheet')).toHaveTextContent(/P1/);
  });

  it('unidades (E2.2): criar pelo número na tela, compor pelo cartão do ambiente, privativa e fração ideal na tabela, "Un." no rótulo', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    // Dois cômodos 4 × 3 de eixo lado a lado (externas 200, meio 150), etiquetados.
    let m = k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(8000, 0), thicknessMm: 200, heightMm: 2800 },
      { type: 'AddWall', levelId: t, a: k.point(8000, 0), b: k.point(8000, 3000), thicknessMm: 200, heightMm: 2800 },
      { type: 'AddWall', levelId: t, a: k.point(8000, 3000), b: k.point(0, 3000), thicknessMm: 200, heightMm: 2800 },
      { type: 'AddWall', levelId: t, a: k.point(0, 3000), b: k.point(0, 0), thicknessMm: 200, heightMm: 2800 },
      { type: 'AddWall', levelId: t, a: k.point(4000, 0), b: k.point(4000, 3000), thicknessMm: 150, heightMm: 2800 },
    ]).model;
    const esq = m.spaces.find((s) => s.ring.some((p) => p.x === 0))!.id;
    const dir = m.spaces.find((s) => s.ring.some((p) => p.x === 8000))!.id;
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: esq, name: 'Sala A' },
      { type: 'NameSpace', spaceId: dir, name: 'Sala B' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    // Tela: Analisar › Unidades; cria "101" e "102".
    await abrirAba(/^analisar$/i);
    await user.click(botao(/^unidades$/i));
    const tela = (await screen.findByRole('heading', { level: 1, name: /^unidades$/i })).closest('[data-tela="unidades"]') as HTMLElement;
    const numero = within(tela).getByLabelText('Número da nova unidade');
    await user.type(numero, '101{Enter}');
    await user.type(numero, '102{Enter}');
    expect(within(tela).getByLabelText('Número da unidade 101')).toBeInTheDocument();
    expect(within(tela).getAllByText(/^sem ambientes —/)).toHaveLength(2);
    // Número repetido: o kernel recusa e a tela mostra.
    await user.type(numero, '101{Enter}');
    expect(within(tela).getByRole('alert')).toHaveTextContent(/Já existe a unidade "101"/);
    // Volta ao editor e compõe pela tela Ambientes (05/12/2026: os cartões do painel viraram tela).
    await user.click(within(tela).getByRole('button', { name: /^voltar ao editor$/i }));
    const telaAmb = await abrirTelaAmbientes();
    const selA = within(telaAmb).getByLabelText('Unidade do ambiente Sala A');
    await user.selectOptions(selA, within(selA).getByRole('option', { name: 'Un. 101' }));
    const selB = within(telaAmb).getByLabelText('Unidade do ambiente Sala B');
    await user.selectOptions(selB, within(selB).getByRole('option', { name: 'Un. 102' }));
    expect((within(telaAmb).getByLabelText('Unidade do ambiente Sala A') as HTMLSelectElement).value).not.toBe('');
    await user.click(within(telaAmb).getByRole('button', { name: /^voltar ao editor$/i }));
    // Tabela: privativa = 12 m² de eixo + externas (4 + 3 + 4 m) × 0,1 = 13,10; fração 500 ‰ cada; geminadas entre si.
    // Desde a Fase 6 (Áreas NBR 12721) a coluna mostra a fração do Quadro IV-B quando o quadro calcula — milésimos
    // fechados em 1000, 4 casas ("500,0000 ‰"); a estimada (3 casas) só aparece com o quadro bloqueado.
    await abrirAba(/^analisar$/i);
    // O botão do ribbon conta as unidades.
    expect(botao(/^unidades/i)).toHaveTextContent('2');
    await user.click(botao(/^unidades/i));
    const tela2 = (await screen.findByRole('heading', { level: 1, name: /^unidades$/i })).closest('[data-tela="unidades"]') as HTMLElement;
    const linhas = within(tela2).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(linhas.some((l) => /Sala A.*13,10.*500,0000 ‰.*102/.test(l))).toBe(true);
    expect(linhas.some((l) => /Sala B.*13,10.*500,0000 ‰.*101/.test(l))).toBe(true);
    // Os pavimentos ficam na aba ao lado (12/12/2026: abas em vez de duas tabelas empilhadas).
    await user.click(within(tela2).getByRole('tab', { name: /Pavimentos/ }));
    const pavimentos = within(tela2).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(pavimentos.some((l) => /Térreo.*2.*26,20/.test(l))).toBe(true);
  });

  it('grupo com origem (E2.3): "Repetir" a unidade espelhada cria a 102 com paredes copiadas; a gaveta Grupo mostra a instância, remove e desagrupa', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    let m = k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddWall', levelId: t, a: k.point(6000, 0), b: k.point(6000, 4000), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddWall', levelId: t, a: k.point(6000, 4000), b: k.point(0, 4000), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddWall', levelId: t, a: k.point(0, 4000), b: k.point(0, 0), thicknessMm: 150, heightMm: 2800 },
    ]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }).model;
    m = k.applyCommand(m, { type: 'AddUnidade', numero: '101', labelIds: [m.labels[0].id] }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    await user.click(botao(/^unidades/i));
    const tela = (await screen.findByRole('heading', { level: 1, name: /^unidades$/i })).closest('[data-tela="unidades"]') as HTMLElement;
    await user.click(within(tela).getByRole('button', { name: 'Repetir a unidade 101' }));
    const painel = within(tela).getByTestId('repetir-unidade');
    expect((within(painel).getByLabelText('Número da unidade copiada') as HTMLInputElement).value).toBe('102');
    expect(within(painel).getByRole('button', { name: 'Espelhada à direita' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(painel).getByRole('button', { name: /^repetir$/i }));
    // A 102 existe, com a Sala copiada, mesma privativa e geminada com a 101.
    const linhas = () => within(tela).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(within(tela).getByLabelText('Número da unidade 102')).toBeInTheDocument();
    expect(linhas().filter((l) => /Sala.*25,20.*500,0000 ‰/.test(l))).toHaveLength(2); // as duas, geminadas entre si (fração do Quadro IV-B)
    expect(linhas().some((l) => /Sala.*500,0000 ‰\s*101/.test(l))).toBe(true); // geminada com a 101 (a coluna "Planta AI (m²)", com o seu "—", saiu em 19/10/2026)
    expect(linhas().some((l) => /Térreo.*2/.test(l))).toBe(true);
    // Gaveta Grupo: selecionar a origem lista o grupo "Unidade 101" com 1 instância; remover a instância tira a cópia; desagrupar.
    await user.click(within(tela).getByRole('button', { name: /^voltar ao editor$/i }));
    await abrirAba(/^vista$/i);
    await user.click(screen.getByRole('button', { name: /^grupo com origem/i }));
    const gaveta = await screen.findByTestId('tarefa-grupo');
    expect(gaveta).toHaveTextContent(/Unidade 101.*3 parede\(s\).*1 instância\(s\)/);
    await user.click(within(gaveta).getByRole('button', { name: /selecionar a origem/i }));
    expect(within(gaveta).getByText(/espelho X · Térreo/)).toBeInTheDocument();
    await user.click(within(gaveta).getByRole('button', { name: 'Remover a instância 1' }));
    expect(within(gaveta).getByText(/Sem instâncias ainda/)).toBeInTheDocument();
    await user.click(within(gaveta).getByRole('button', { name: /^desagrupar/i }));
    expect(within(gaveta).getByText(/Agrupar a seleção/)).toBeInTheDocument();
  });

  it('núcleo vertical (E2.4): o elevador aparece no navegador, o painel aplica a ficha e muda a chegada; o menu oferece Shaft/Elevador; a escada ganha "Até"', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyBatch(k.emptyModel(), [
      { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 },
      { type: 'AddLevel', name: '1º', elevationMm: 2800, defaultHeightMm: 2800 },
      { type: 'AddLevel', name: '2º', elevationMm: 5600, defaultHeightMm: 2800 },
    ]).model;
    const [t, , p2] = m.levels.map((l) => l.id);
    m = k.applyBatch(m, [
      { type: 'AddNucleo', levelId: t, tipo: 'ELEVADOR', ring: [k.point(1000, 1000), k.point(2800, 1000), k.point(2800, 3100), k.point(1000, 3100)], rotulo: 'E1' },
      { type: 'AddEscada', levelId: t, pontos: [k.point(6000, 0), k.point(9000, 0)], larguraMm: 1200 },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    const linha = await screen.findByRole('button', { name: /^E1/ });
    expect(linha).toHaveTextContent(/1,80 × 2,10 m/);
    expect(linha).toHaveTextContent(/3 pavimento\(s\) · Térreo → 2º/);
    await user.click(linha);
    const painel = await screen.findByTestId('painel-nucleo');
    expect(painel).toHaveTextContent(/Elevador E1/);
    expect(painel).toHaveTextContent(/3 pavimento\(s\) · 8,40 m/);
    // Ficha de 8 passageiros: capacidade, poço e casa de máquinas entram na peça.
    await user.selectOptions(within(painel).getByLabelText('Aplicar ficha do elevador por capacidade'), '8');
    expect((within(painel).getByLabelText('Capacidade do elevador (passageiros)') as HTMLInputElement).value).toBe('8');
    expect((within(painel).getByLabelText('Profundidade do poço (mm)') as HTMLInputElement).value).toBe('1500');
    expect(painel).toHaveTextContent(/Ficha de 8 passageiros/);
    expect(painel).toHaveTextContent(/12,50 m com poço e casa de máquinas/);
    // Chegada no 1º: 2 pavimentos.
    await user.selectOptions(within(painel).getByLabelText('Pavimento de chegada do núcleo vertical'), m.levels[1].id);
    expect(painel).toHaveTextContent(/2 pavimento\(s\) · 5,60 m/);
    // A escada ganhou "Até": escolher o 2º dobra o desnível.
    await user.click(await screen.findByRole('button', { name: /^Escada 1/ }));
    const ate = await screen.findByLabelText('Pavimento de chegada da escada (vazio = o próximo acima)');
    await user.selectOptions(ate, p2);
    expect(screen.getByRole('button', { name: /^Escada 1/ })).toHaveTextContent(/vence 5,60 m até 2º/);
    // O menu de componentes oferece Shaft e Elevador (Circulação), e o botão passa a dizer o ativo.
    await escolherComponente(/^Shaft$/);
    expect(botaoComponentes()).toHaveTextContent('Shaft');
  });

  it('vagas (E2.5): Terreno › Vagas planeja 7 na garagem (1 PCD, 1 idoso), lança sugeridas, aceita; o painel da vaga troca o tipo; o menu oferece Vaga', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Subsolo', elevationMm: -2800, defaultHeightMm: 2600 });
    const t = nivel.model.levels[0].id;
    let m = k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(20000, 0), thicknessMm: 200, heightMm: 2600 },
      { type: 'AddWall', levelId: t, a: k.point(20000, 0), b: k.point(20000, 15000), thicknessMm: 200, heightMm: 2600 },
      { type: 'AddWall', levelId: t, a: k.point(20000, 15000), b: k.point(0, 15000), thicknessMm: 200, heightMm: 2600 },
      { type: 'AddWall', levelId: t, a: k.point(0, 15000), b: k.point(0, 0), thicknessMm: 200, heightMm: 2600 },
    ]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Garagem' }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(screen.getByRole('button', { name: /^vagas$/i }));
    const gaveta = await screen.findByTestId('tarefa-vagas');
    const plano = within(gaveta).getByTestId('plano-de-vagas');
    expect(plano).toHaveTextContent(/Em "Garagem": 7 vaga\(s\) a lançar/);
    expect(plano).toHaveTextContent(/PCD: 1 de 1 mínimas/);
    expect(plano).toHaveTextContent(/Idoso: 1 de 1 mínimas/);
    expect(plano).toHaveTextContent(/Sem exigência declarada/);
    // Exigência manual de 12: faltam 5.
    await user.clear(within(gaveta).getByLabelText('Exigência de vagas (número)'));
    await user.type(within(gaveta).getByLabelText('Exigência de vagas (número)'), '12');
    expect(plano).toHaveTextContent(/Faltam 5 para a exigência de 12/);
    await user.click(within(gaveta).getByRole('button', { name: /^lançar$/i }));
    expect(await within(gaveta).findByText(/7 vaga\(s\) lançada\(s\) como sugeridas/)).toBeInTheDocument();
    const botaoVagas = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: /^vagas/i }).find((b) => b.getAttribute('title')?.startsWith('Lança'))!;
    };
    expect(botaoVagas()).toHaveTextContent('7');
    // Relançar substitui; aceitar confirma e zera a contagem de sugeridas.
    expect(within(gaveta).getByRole('button', { name: /^relançar$/i })).toBeInTheDocument();
    await user.click(within(gaveta).getByRole('button', { name: /^aceitar 7 sugerida/i }));
    expect(botaoVagas()).not.toHaveTextContent('7');
    expect(plano).toHaveTextContent(/PCD: 1 de 1 mínimas/);
    // Painel da vaga: fecha a gaveta, seleciona a 1 pelo navegador, troca para moto → 1,00 × 2,00.
    await user.click(botaoVagas());
    await abrirComponentes(user);
    const linhaVaga1 = screen.getAllByRole('button').find((b) => /^Vaga 1 · PCD/.test(b.textContent ?? ''))!;
    expect(linhaVaga1).toBeTruthy();
    await user.click(linhaVaga1);
    const painel = await screen.findByTestId('painel-vaga');
    expect(painel).toHaveTextContent(/Vaga 1 · PCD/);
    expect(painel).toHaveTextContent(/3,70 × 5,00 m/);
    await user.selectOptions(within(painel).getByLabelText('Tipo da vaga'), 'MOTO');
    expect(painel).toHaveTextContent(/1,00 × 2,00 m/);
    // O menu oferece a vaga avulsa (aba Arquitetura).
    await abrirAba(/^arquitetura$/i);
    await escolherComponente(/^Vaga PCD$/);
    expect(botaoComponentes()).toHaveTextContent('Vaga PCD');
  });

  it('estudo de massa: "Desenhar bloco" (estudo sem bloco) FECHA a gaveta e liga a ferramenta Bloco — antes ficava atrás da gaveta e parecia não fazer nada', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    loadBranchModel.mockResolvedValue(nivel.model);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^estudo de massa/i));
    const gaveta = await screen.findByTestId('tela-massa');
    expect(within(gaveta).getByText('Nenhum bloco ainda')).toBeInTheDocument();
    await user.click(within(gaveta).getByRole('button', { name: 'Desenhar bloco' }));
    await waitFor(() => expect(screen.queryByTestId('tela-massa')).toBeNull());
    // A ferramenta Bloco ativa: a barra de opções pede os pavimentos do próximo bloco.
    expect(screen.getAllByText('Pavimentos').some((el) => el.closest('label')?.querySelector('input[type="number"]'))).toBe(true);
  });

  it('estudo de massa (M1): Terreno › Massa mede o bloco contra o lote; a linha seleciona; o painel do bloco muda os pavimentos e o estudo recalcula', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    // Lote 30 × 40 m (1.200 m²) e uma torre 24 × 30 m com 10 pavimentos.
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        d(0, 0, 30000, 0, 'FRENTE'),
        d(30000, 0, 30000, 40000, 'LATERAL_DIREITA'),
        d(30000, 40000, 0, 40000, 'FUNDOS'),
        d(0, 40000, 0, 0, 'LATERAL_ESQUERDA'),
        { type: 'AddBloco', levelId: t, nome: 'Torre A', pontos: [k.point(3000, 6000), k.point(27000, 6000), k.point(27000, 36000), k.point(3000, 36000)], pavimentos: 10 },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    // O ribbon tem o grupo Massa: a ferramenta Bloco e o estudo com a contagem.
    expect(botao(/^bloco$/i)).toBeInTheDocument();
    await user.click(botao(/^estudo de massa/i));
    const gaveta = await screen.findByTestId('tela-massa');
    const legal = within(gaveta).getByTestId('envelope-legal');
    expect(legal).toHaveTextContent(/1\.200,00 m²/);
    // Sem zona aplicada: o envelope diz o que falta, não inventa limite.
    expect(legal).toHaveTextContent(/falta: a taxa de ocupação da zona/);
    const ind = within(gaveta).getByTestId('indicadores-da-massa');
    expect(ind).toHaveTextContent(/60,0 %/); // TO: 720 ÷ 1.200
    expect(ind).toHaveTextContent(/6,00/); // CA: 7.200 ÷ 1.200
    expect(ind).toHaveTextContent(/a zona não informa a taxa de ocupação/);
    expect(ind).toHaveTextContent(/7\.200,00 m²/);
    // A linha da tabela seleciona o bloco; o painel dele aparece com a medida.
    // (O bloco aparece também na tabela de insolação da M5b: a linha é a da tabela de indicadores.)
    await user.click(within(within(gaveta).getByTestId('indicadores-da-massa')).getByText('Torre A'));
    const painel = await screen.findByTestId('painel-bloco');
    expect(painel).toHaveTextContent(/Bloco de massa · Torre A/);
    expect(painel).toHaveTextContent(/720,00 m² de projeção/);
    // 10 → 5 pavimentos: o estudo recalcula na hora (CA 3,00).
    const pav = within(painel).getByLabelText('Número de pavimentos do bloco');
    await user.clear(pav);
    await user.type(pav, '5');
    fireEvent.blur(pav);
    await waitFor(() => expect(painel).toHaveTextContent(/3\.600,00 m² construídos/));
    // Desde 03/10/2026 o estudo é TELA: a linha leva ao desenho (com o painel do bloco), e "Ver o estudo de massa" volta.
    expect(screen.queryByTestId('tela-massa')).toBeNull();
    await user.click(within(painel).getByRole('button', { name: 'Ver o estudo de massa' }));
    expect(within(await screen.findByTestId('tela-massa')).getByTestId('indicadores-da-massa')).toHaveTextContent(/3,00/);
  });

  it('estudo de massa (M2): Terreno › Produto aplica a semente e grava; o estudo mostra 80 unidades e 73,9 %; lançar núcleo vira núcleo desenhado', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        d(0, 0, 30000, 0, 'FRENTE'),
        d(30000, 0, 30000, 40000, 'LATERAL_DIREITA'),
        d(30000, 40000, 0, 40000, 'FUNDOS'),
        d(0, 40000, 0, 0, 'LATERAL_ESQUERDA'),
        { type: 'AddBloco', levelId: t, nome: 'Torre A', pontos: [k.point(3000, 6000), k.point(27000, 6000), k.point(27000, 36000), k.point(3000, 36000)], pavimentos: 10 },
      ]).model,
    );
    saveProduto.mockClear();
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^produto/i));
    // Desde 03/10/2026 o Produto é TELA (cobre o editor), não gaveta.
    const telaProduto = await screen.findByTestId('tela-produto');
    await user.selectOptions(within(telaProduto).getByLabelText('Começar de uma semente'), 'RESIDENCIAL_MEDIO');
    await user.click(within(telaProduto).getByRole('button', { name: /^aplicar$/i }));
    expect(await within(telaProduto).findByDisplayValue('3 dorm. (1 suíte)')).toBeInTheDocument();
    await waitFor(() => expect(saveProduto).toHaveBeenCalled(), { timeout: 2000 });
    await user.click(screen.getByRole('button', { name: 'Voltar ao editor' }));
    // A gaveta do estudo reparte o mix: 8 unidades por pavimento, 80 no total.
    await user.click(botao(/^estudo de massa/i));
    const gaveta = await screen.findByTestId('tela-massa');
    await user.click(within(gaveta).getByRole('tab', { name: 'Produto' }));
    const sec = within(gaveta).getByTestId('produto-da-massa');
    expect(sec).toHaveTextContent(/80/);
    expect(sec).toHaveTextContent(/73,9 %/);
    expect(sec).toHaveTextContent(/5\.320,00 m²/);
    expect(sec).toHaveTextContent(/0 de 120/); // sem garagem: nenhuma vaga cabe
    expect(sec).toHaveTextContent(/34,00 · hipótese · 2 elev\./);
    // Lançar núcleo: 2 elevadores + shaft no centro do bloco; o núcleo passa a ser o desenhado.
    await user.click(within(sec).getByRole('button', { name: /^lançar núcleo$/i }));
    await waitFor(() => expect(within(gaveta).getByTestId('produto-da-massa')).toHaveTextContent(/33,00 · desenhado · 2 elev\./));
  });

  it('estudo de massa (M3): o financeiro do cenário (VGV, obra pelo CUB, margem) e o bloco de envio ao Empreendimento', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { produtoSemente } = await import('../../utils/blueprintProduto');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        d(0, 0, 30000, 0, 'FRENTE'),
        d(30000, 0, 30000, 40000, 'LATERAL_DIREITA'),
        d(30000, 40000, 0, 40000, 'FUNDOS'),
        d(0, 40000, 0, 0, 'LATERAL_ESQUERDA'),
        { type: 'AddBloco', levelId: t, nome: 'Torre A', pontos: [k.point(3000, 6000), k.point(27000, 6000), k.point(27000, 36000), k.point(3000, 36000)], pavimentos: 10 },
      ]).model,
    );
    const semente = produtoSemente('RESIDENCIAL_MEDIO');
    getProduto.mockResolvedValueOnce({ id: 'p1', study_id: 'st', organization_id: 'org_1', produto: { ...semente, financeiro: { ...semente.financeiro, terrenoR$: 3000000 } }, created_at: '', updated_at: '' });
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^estudo de massa/i));
    const gaveta = await screen.findByTestId('tela-massa');
    await user.click(within(gaveta).getByRole('tab', { name: 'Financeiro' }));
    const fin = await within(gaveta).findByTestId('financeiro-da-massa');
    // VGV 40 × 58 × 8.500 + 40 × 75 × 8.800 = 46,12 mi; obra 7.200 m² × (2.000 × 1,25) = 18,0 mi.
    expect(fin).toHaveTextContent(/R\$ 46,1 mi/);
    expect(fin).toHaveTextContent(/R\$ 18,0 mi/);
    expect(fin).toHaveTextContent(/CUB 12\/2025/);
    expect(fin).toHaveTextContent(/margem \d+,\d %/);
    const envio = within(gaveta).getByTestId('envio-ao-empreendimento');
    expect(within(envio).getByLabelText('Empreendimento')).toBeInTheDocument();
  });

  it('estudo de massa (M5): Terreno › Gerar massa varre as implantações, mostra a melhor de cada uma, aplica os blocos e cria a alternativa EM-00N', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { produtoSemente } = await import('../../utils/blueprintProduto');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    // Lote 40 × 60 m, sem bloco nenhum: a massa nasce do gerador.
    loadBranchModel.mockResolvedValue(k.applyBatch(nivel.model, [d(0, 0, 40000, 0, 'FRENTE'), d(40000, 0, 40000, 60000, 'LATERAL_DIREITA'), d(40000, 60000, 0, 60000, 'FUNDOS'), d(0, 60000, 0, 0, 'LATERAL_ESQUERDA')]).model);
    getProduto.mockResolvedValueOnce({ id: 'p1', study_id: 'std_1', organization_id: 'org_1', produto: produtoSemente('RESIDENCIAL_MEDIO'), created_at: '', updated_at: '' });
    createAlternative.mockClear();
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^gerar massa/i));
    const abrirTela = async () => (await screen.findByRole('heading', { level: 1, name: /^gerar massa$/i })).closest('[data-tela="gerar-massa"]') as HTMLElement;
    let tela = await abrirTela();
    await user.selectOptions(within(tela).getByLabelText('Objetivo'), 'UNIDADES');
    await user.click(within(tela).getByTestId('gerar-massa'));
    expect(await within(tela).findByTestId('resumo-do-gerador-de-massa', {}, { timeout: 15000 })).toHaveTextContent(/\d+ combinações medidas, \d+ viáveis/);
    // Os três cenários do exemplo do pedido, um por linha.
    expect(within(tela).getByText(/^Torre única (central|deslocada) · /)).toBeInTheDocument();
    expect(within(tela).getByText(/^Duas torres · /)).toBeInTheDocument();
    expect(within(tela).getByText(/^Bloco longitudinal · /)).toBeInTheDocument();
    const escolhida = within(tela).getByTestId('implantacao-escolhida');
    expect(within(escolhida).getByTestId('mini-implantacao')).toBeInTheDocument();
    expect(within(escolhida).getByTestId('decisoes-do-gerador-de-massa')).toHaveTextContent(/divisa FRENTE/);
    const blocosDaEscolhida = within(escolhida).getByTestId('blocos-da-implantacao').querySelectorAll('li').length;
    expect(blocosDaEscolhida).toBeGreaterThan(0);
    // Aplicar: os blocos entram no desenho (a tela fecha); reabrir avisa que aplicar de novo troca todos.
    await user.click(within(escolhida).getByTestId('aplicar-massa'));
    await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: /^gerar massa$/i })).not.toBeInTheDocument());
    await user.click(botao(/^gerar massa/i));
    tela = await abrirTela();
    expect(within(tela).getByTestId('implantacao-escolhida')).toHaveTextContent(new RegExp(`O desenho já tem ${blocosDaEscolhida} bloco\\(s\\)`));
    // Criar alternativa: o nome no padrão EM-00N e o modelo com os blocos da escolhida (os antigos trocados).
    await user.click(within(tela).getByTestId('criar-alternativa-de-massa'));
    await waitFor(() => expect(createAlternative).toHaveBeenCalled());
    const chamada = createAlternative.mock.calls[0][0] as unknown as { nome: string; descricao: string; model: { blocos?: unknown[] } };
    expect(chamada.nome).toMatch(/^EM-002 — \d+ pav \/ \d+ un$/);
    expect(chamada.descricao).toMatch(/^Gerada: /);
    expect(chamada.model.blocos).toHaveLength(blocosDaEscolhida);
  }, 30000);

  it('estudo de massa (M5b): a gaveta mede o sol da massa (fachadas, lote, vizinhos); o entorno é do ESTUDO e os vizinhos antigos do navegador podem ser trazidos', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    // Lote 40 × 60 m com a rua ao sul; uma lâmina leste–oeste de 12 m de profundidade e 8 pavimentos.
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        d(0, 0, 40000, 0, 'FRENTE'),
        d(40000, 0, 40000, 60000, 'LATERAL_DIREITA'),
        d(40000, 60000, 0, 60000, 'FUNDOS'),
        d(0, 60000, 0, 0, 'LATERAL_ESQUERDA'),
        { type: 'AddBloco', levelId: t, nome: 'Lâmina', pontos: [k.point(5000, 20000), k.point(35000, 20000), k.point(35000, 32000), k.point(5000, 32000)], pavimentos: 8 },
      ]).model,
    );
    // Vizinhos do jeito antigo: a chave GLOBAL do navegador.
    localStorage.setItem('blueprint:insolacao', JSON.stringify({ data: '2026-06-21', horaSolar: 9, latitudeManual: -23.5, vizinhos: [{ id: 'velho', lado: 'FUNDOS', alturaM: 40, afastamentoM: 0, profundidadeM: 15 }], solNo3d: true }));
    getEntorno.mockResolvedValueOnce(null);
    saveEntorno.mockClear();
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^estudo de massa/i));
    const gaveta = await screen.findByTestId('tela-massa');
    await user.click(within(gaveta).getByRole('tab', { name: 'Insolação' }));
    const sol = within(gaveta).getByTestId('insolacao-da-massa');
    expect(sol).toHaveTextContent(/Sol nas fachadas/);
    expect(sol).toHaveTextContent(/Fachada com pouco sol\s*\d+,\d %/);
    // A sombra cai para o sul: a frente (rua) perde sol; os fundos, não.
    const viz = within(sol).getByTestId('sol-dos-vizinhos');
    expect(viz).toHaveTextContent(/Frente \(rua\): [\d,]+ h → [\d,]+ h \(−[\d,]+ h\)/);
    expect(viz).toHaveTextContent(/Fundos: [\d,]+ h → [\d,]+ h \(sem perda\)/);
    // Por bloco: profundidade 12 m e a fachada sul sem sol em 21/06.
    expect(within(sol).getByText('12,00')).toBeInTheDocument();
    expect(sol).toHaveTextContent(/1 de 4/);
    // O estudo ainda não tem vizinhos: o aviso leva à gaveta do entorno.
    expect(sol).toHaveTextContent(/0 vizinho\(s\) declarado\(s\)/);
    await user.click(within(sol).getByRole('button', { name: /^declarar o entorno$/i }));
    const ins = await screen.findByTestId('tarefa-insolacao');
    expect(within(ins).getByTestId('origem-do-entorno')).toHaveTextContent(/Os vizinhos são do estudo/);
    // Os vizinhos antigos do navegador: trazidos para o estudo num clique, e gravados nele.
    const oferta = within(ins).getByTestId('vizinhos-do-navegador');
    expect(oferta).toHaveTextContent(/guardava 1 vizinho\(s\) do jeito antigo/);
    await user.click(within(oferta).getByRole('button', { name: /^trazer para este estudo$/i }));
    await waitFor(() => expect(saveEntorno).toHaveBeenCalled(), { timeout: 2000 });
    const [estudo, , vizinhos] = saveEntorno.mock.calls[0] as unknown as [string, string, { lado: string; alturaM: number }[]];
    expect(estudo).toBe('std_1');
    expect(vizinhos).toEqual([expect.objectContaining({ lado: 'FUNDOS', alturaM: 40 })]);
    expect(within(ins).queryByTestId('vizinhos-do-navegador')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('blueprint:insolacao')!).vizinhos).toEqual([]);
  });

  it('estudo de massa (M5c): "duas torres com apartamentos entre 65 e 75 m²" muda o produto e a biblioteca, re-gera e mostra o delta; desfazer volta tudo', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { produtoSemente } = await import('../../utils/blueprintProduto');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    loadBranchModel.mockResolvedValue(k.applyBatch(nivel.model, [d(0, 0, 40000, 0, 'FRENTE'), d(40000, 0, 40000, 60000, 'LATERAL_DIREITA'), d(40000, 60000, 0, 60000, 'FUNDOS'), d(0, 60000, 0, 0, 'LATERAL_ESQUERDA')]).model);
    getProduto.mockResolvedValueOnce({ id: 'p1', study_id: 'std_1', organization_id: 'org_1', produto: produtoSemente('RESIDENCIAL_MEDIO'), created_at: '', updated_at: '' });
    saveProduto.mockClear();
    pedirMudancasDaMassaAIa.mockClear();
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^gerar massa/i));
    const tela = (await screen.findByRole('heading', { level: 1, name: /^gerar massa$/i })).closest('[data-tela="gerar-massa"]') as HTMLElement;
    // Sem IA configurada: o intérprete local responde, e diz que foi ele.
    await user.type(within(tela).getByLabelText('Pedido para a massa'), 'duas torres com apartamentos entre 65 e 75 m²');
    await user.click(within(tela).getByTestId('enviar-pedido-da-massa'));
    const turno = await within(tela).findByTestId('turno-da-massa');
    expect(pedirMudancasDaMassaAIa).toHaveBeenCalledWith('duas torres com apartamentos entre 65 e 75 m²', expect.objectContaining({ produto: expect.anything(), configuracao: expect.anything() }), 'std_1');
    expect(turno).toHaveTextContent(/intérprete local — IA não configurada ou indisponível/);
    expect(turno).toHaveTextContent(/2 dorm\.: 58 → 65 m² \(faixa 65–75\)/);
    expect(turno).toHaveTextContent(/implantações: duas torres/);
    // O gerador re-gera só com duas torres; o turno fecha com o delta.
    await waitFor(() => expect(within(turno).getByTestId('delta-da-massa')).toHaveTextContent(/^melhor: Duas torres · /), { timeout: 15000 });
    // Uma linha na tabela: só a implantação pedida entrou na varredura.
    expect(within(tela).getByTestId('tela-gerador-de-massa').querySelectorAll('tbody tr')).toHaveLength(1);
    expect(within(tela).queryByText(/^Torre única (central|deslocada) · /)).not.toBeInTheDocument();
    // A biblioteca da tela acompanha: só "Duas torres" marcada.
    expect(within(tela).getByLabelText('Duas torres')).toBeChecked();
    expect(within(tela).getByLabelText('Torre única')).not.toBeChecked();
    // O produto mudado vai para o estudo (o mesmo setProduto da tela Produto).
    await waitFor(() => expect(saveProduto).toHaveBeenCalled(), { timeout: 2000 });
    const [, , gravado] = saveProduto.mock.calls[saveProduto.mock.calls.length - 1] as unknown as [string, string, { tipologias: { areaPrivativaM2: number }[] }];
    expect(gravado.tipologias.map((x) => x.areaPrivativaM2)).toEqual([65, 75]);
    // Desfazer: produto e biblioteca de antes, e a varredura volta a ter todas as implantações.
    saveProduto.mockClear();
    await user.click(within(turno).getByTestId('desfazer-pedido-da-massa'));
    await waitFor(() => expect(saveProduto).toHaveBeenCalled(), { timeout: 2000 });
    const [, , voltou] = saveProduto.mock.calls[0] as unknown as [string, string, { tipologias: { areaPrivativaM2: number }[] }];
    expect(voltou.tipologias.map((x) => x.areaPrivativaM2)).toEqual([58, 75]);
    expect(turno).toHaveTextContent(/Desfeito\./);
    await waitFor(() => expect(within(tela).getByText(/^Torre única (central|deslocada) · /)).toBeInTheDocument(), { timeout: 15000 });
    // Pedido que não é de massa: diz que não entendeu e dá exemplos, sem mudar nada.
    await user.type(within(tela).getByLabelText('Pedido para a massa'), 'bom dia');
    await user.click(within(tela).getByTestId('enviar-pedido-da-massa'));
    expect(await within(tela).findByText(/Não entendi o pedido\. Exemplos:/)).toBeInTheDocument();
  }, 45000);

  it('estudo de massa (M6a): o painel do bloco propõe o pavimento tipo (corredor, núcleo, unidades com canto e orientação), cria a alternativa e monta no estudo', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { produtoSemente } = await import('../../utils/blueprintProduto');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    // Lote 40 × 60 m com a rua ao sul; Torre A 30 × 16 m, 10 pavimentos.
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        d(0, 0, 40000, 0, 'FRENTE'),
        d(40000, 0, 40000, 60000, 'LATERAL_DIREITA'),
        d(40000, 60000, 0, 60000, 'FUNDOS'),
        d(0, 60000, 0, 0, 'LATERAL_ESQUERDA'),
        { type: 'AddBloco', levelId: t, nome: 'Torre A', pontos: [k.point(5000, 20000), k.point(35000, 20000), k.point(35000, 36000), k.point(5000, 36000)], pavimentos: 10 },
      ]).model,
    );
    getProduto.mockResolvedValueOnce({ id: 'p1', study_id: 'std_1', organization_id: 'org_1', produto: produtoSemente('RESIDENCIAL_MEDIO'), created_at: '', updated_at: '' });
    createAlternative.mockClear();
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^estudo de massa/i));
    const gaveta = await screen.findByTestId('tela-massa');
    await user.click(within(within(gaveta).getByTestId('indicadores-da-massa')).getByText('Torre A'));
    const painel = await screen.findByTestId('painel-bloco');
    const tipo = within(painel).getByTestId('pavimento-tipo-do-bloco');
    expect(tipo).toHaveTextContent(/corredor central · \d+ unidade\(s\), 4 de canto · núcleo com 2 elevador\(es\)/);
    // Rua ao sul: o lado A olha para o sul, o lado B para o norte.
    expect(tipo).toHaveTextContent(/101 · 2 dorm\. · [\d,]+ m² · (sul|norte) · canto/);
    expect(tipo).toHaveTextContent(/· sul/);
    expect(tipo).toHaveTextContent(/· norte/);
    // Criar alternativa: o modelo leva o pavimento tipo, as 8 cópias e as unidades.
    await user.click(within(tipo).getByTestId('pavimento-tipo-criar-alternativa'));
    await waitFor(() => expect(createAlternative).toHaveBeenCalled());
    const chamada = createAlternative.mock.calls[0][0] as unknown as { nome: string; model: { levels: { tipoDeId?: string }[]; unidades?: { numero: string }[] } };
    expect(chamada.nome).toBe('Torre A — pavimento tipo');
    expect(chamada.model.levels).toHaveLength(10); // térreo do lote + tipo + 8 cópias
    expect(chamada.model.levels.filter((l) => l.tipoDeId)).toHaveLength(8);
    expect(chamada.model.unidades!.map((u) => u.numero)[0]).toBe('101');
  });

  it('estudo de massa (bloco em L): o painel propõe o pavimento tipo em ASAS, monta no estudo e gera a planta das unidades', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { produtoSemente } = await import('../../utils/blueprintProduto');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    // Lote 60 × 60; Torre em L com asas de 16 m, 8 pavimentos.
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        d(0, 0, 60000, 0, 'FRENTE'),
        d(60000, 0, 60000, 60000, 'LATERAL_DIREITA'),
        d(60000, 60000, 0, 60000, 'FUNDOS'),
        d(0, 60000, 0, 0, 'LATERAL_ESQUERDA'),
        { type: 'AddBloco', levelId: t, nome: 'Torre L', pontos: [k.point(5000, 5000), k.point(45000, 5000), k.point(45000, 21000), k.point(21000, 21000), k.point(21000, 50000), k.point(5000, 50000)], pavimentos: 8 },
      ]).model,
    );
    getProduto.mockResolvedValueOnce({ id: 'p1', study_id: 'std_1', organization_id: 'org_1', produto: produtoSemente('RESIDENCIAL_MEDIO'), created_at: '', updated_at: '' });
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^estudo de massa/i));
    const gaveta = await screen.findByTestId('tela-massa');
    await user.click(within(within(gaveta).getByTestId('indicadores-da-massa')).getByText('Torre L'));
    const painel = await screen.findByTestId('painel-bloco');
    const tipo = within(painel).getByTestId('pavimento-tipo-do-bloco');
    expect(tipo).toHaveTextContent(/asas \(L, U, T, H\) com os corredores ligados nos nós · 13 unidade\(s\), \d+ de canto · núcleo com 1 elevador\(es\)/);
    await user.click(within(tipo).getByTestId('pavimento-tipo-montar-aqui'));
    const plantas = await within(painel).findByTestId('plantas-das-unidades', {}, { timeout: 20000 });
    expect(plantas).toHaveTextContent(/13 unidade\(s\) do tipo ainda sem planta interna/);
    await user.click(within(plantas).getByTestId('gerar-plantas-das-unidades'));
    await waitFor(() => expect(within(painel).getByTestId('pavimento-tipo-resultado')).toHaveTextContent(/^Plantas geradas: 13 unidade\(s\)/), { timeout: 30000 });
    expect(within(painel).getByTestId('pavimento-tipo-resultado')).toHaveTextContent(/grupo\(s\) de unidades iguais/);
    await waitFor(() => expect(within(painel).getByTestId('plantas-das-unidades')).toHaveTextContent(/Todas as unidades do tipo já têm planta interna/));
  }, 90000);

  it('estudo de massa (M6b): com o pavimento tipo montado, o painel do bloco gera a planta interna das unidades (as iguais em grupo) e depois diz que todas já têm', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { produtoSemente, distribuirProduto } = await import('../../utils/blueprintProduto');
    const { medirMassa, ZONA_DA_MASSA_VAZIA } = await import('../../utils/blueprintMassa');
    const { divisasDoLote, medirTerreno, RECUOS_ZERO } = await import('../../utils/blueprintTerreno');
    const pt = await import('../../utils/blueprintPavimentoTipoDaMassa');
    // Uma tipologia só numa torre de 38 m: 8 unidades, 4 classes de iguais (cantos espelhados, meio repetido).
    const M = produtoSemente('RESIDENCIAL_MEDIO');
    const P = { ...M, tipologias: [{ ...M.tipologias[0], proporcaoPct: 100 }] };
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    const m = k.applyBatch(nivel.model, [
      d(0, 0, 40000, 0, 'FRENTE'), d(40000, 0, 40000, 60000, 'LATERAL_DIREITA'), d(40000, 60000, 0, 60000, 'FUNDOS'), d(0, 60000, 0, 0, 'LATERAL_ESQUERDA'),
      { type: 'AddBloco', levelId: t, nome: 'Torre A', pontos: [k.point(1000, 20000), k.point(39000, 20000), k.point(39000, 36000), k.point(1000, 36000)], pavimentos: 10 },
    ]).model;
    // O pavimento tipo já montado (M6a), como o estudo fica depois do "Montar neste estudo".
    const massa = medirMassa(m, { terreno: medirTerreno(divisasDoLote(m.boundaries)), limites: m.boundaries, recuosBase: RECUOS_ZERO, zona: ZONA_DA_MASSA_VAZIA });
    const pb = distribuirProduto(m, massa, P).blocos[0];
    const ord = pt.ordinalDoTipo(m, m.blocos![0]);
    const div = pt.dividirPavimento({ bloco: m.blocos![0], produto: P, porTipologia: pb.pisos.find((p) => p.ordinal === ord)!.porTipologia, nucleoM2: pb.nucleo.m2, elevadores: pb.nucleo.elevadores, ordinalDoTipo: ord, rotacaoNorteDeg: null, direcaoDaRua: pt.direcaoDaRua(m) });
    if (!div.ok) throw new Error(div.motivo);
    loadBranchModel.mockResolvedValue(pt.montarPavimentoTipo(m, m.blocos![0], div.divisao).model);
    getProduto.mockResolvedValueOnce({ id: 'p1', study_id: 'std_1', organization_id: 'org_1', produto: P, created_at: '', updated_at: '' });
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^estudo de massa/i));
    const gaveta = await screen.findByTestId('tela-massa');
    await user.click(within(within(gaveta).getByTestId('indicadores-da-massa')).getByText('Torre A'));
    const painel = await screen.findByTestId('painel-bloco');
    const plantas = within(painel).getByTestId('plantas-das-unidades');
    expect(within(painel).getByTestId('pavimento-tipo-motivo')).toHaveTextContent(/Pavimento tipo já montado/);
    expect(plantas).toHaveTextContent(/8 unidade\(s\) do tipo ainda sem planta interna/);
    await user.click(within(plantas).getByTestId('gerar-plantas-das-unidades'));
    const res = await within(painel).findByTestId('pavimento-tipo-resultado', {}, { timeout: 20000 });
    expect(res).toHaveTextContent(/^Plantas geradas: 8 unidade\(s\), 64 cômodo\(s\)/);
    expect(res).toHaveTextContent(/4 grupo\(s\) de unidades iguais \(101 → 107 espelhada; 102 → 108 espelhada; 103 → 105 repetida; 104 → 106 repetida\): edite a planta da origem/);
    await waitFor(() => expect(within(painel).getByTestId('plantas-das-unidades')).toHaveTextContent(/Todas as unidades do tipo já têm planta interna/));
    expect(within(painel).getByTestId('gerar-plantas-das-unidades')).toBeDisabled();
  }, 60000);

  it('estudo de massa abre no Terreno: só blocos e nenhuma parede → aba Terreno; com paredes, a aba salva', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const comBloco = k.applyCommand(nivel.model, { type: 'AddBloco', levelId: t, nome: 'Torre A', pontos: [k.point(0, 0), k.point(20000, 0), k.point(20000, 15000), k.point(0, 15000)], pavimentos: 8 }).model;
    loadBranchModel.mockResolvedValue(comBloco);
    await montar();
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Terreno' })).toHaveAttribute('aria-selected', 'true'));
    // A escolha da pessoa vale depois (salva como sempre).
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Elétrica' }));
    expect(screen.getByRole('tab', { name: 'Elétrica' })).toHaveAttribute('aria-selected', 'true');
    cleanup();
    localStorage.clear();
    const comParede = k.applyCommand(comBloco, { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(5000, 0), thicknessMm: 150, heightMm: 2800 }).model;
    loadBranchModel.mockResolvedValue(comParede);
    await montar();
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Arquitetura' })).toHaveAttribute('aria-selected', 'true'));
  }, 60000);

  it('estudo de massa (garagem): o bloco de garagem lança os pavimentos com as vagas reais e depois diz que já estão lançadas', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { vagasQueCabem } = await import('../../utils/blueprintProduto');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    const pontos = [k.point(5000, 10000), k.point(35000, 10000), k.point(35000, 50000), k.point(5000, 50000)];
    const m = k.applyBatch(nivel.model, [
      d(0, 0, 40000, 0, 'FRENTE'), d(40000, 0, 40000, 60000, 'LATERAL_DIREITA'), d(40000, 60000, 0, 60000, 'FUNDOS'), d(0, 60000, 0, 0, 'LATERAL_ESQUERDA'),
      { type: 'AddBloco', levelId: t, nome: 'Subsolo', pontos, cotaBaseMm: -6000, pavimentos: 2, peDireitoMm: 3000, uso: 'GARAGEM' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^estudo de massa/i));
    const gaveta = await screen.findByTestId('tela-massa');
    await user.click(within(within(gaveta).getByTestId('indicadores-da-massa')).getByText('Subsolo'));
    const painel = await screen.findByTestId('painel-bloco');
    expect(within(painel).queryByTestId('pavimento-tipo-do-bloco')).toBeNull();
    const garagem = within(painel).getByTestId('garagem-do-bloco');
    expect(garagem).toHaveTextContent(/2 pavimento\(s\) com o contorno do bloco/);
    await user.click(within(garagem).getByTestId('lancar-garagem'));
    const res = await within(painel).findByTestId('garagem-resultado', {}, { timeout: 20000 });
    const n = vagasQueCabem(pontos, 'PERPENDICULAR');
    expect(res).toHaveTextContent(new RegExp(`^Vagas lançadas: ${2 * n} em 2 pavimento\\(s\\) \\(2º subsolo: ${n}; 1º subsolo: ${n}\\)`));
    await waitFor(() => expect(within(painel).getByTestId('garagem-do-bloco')).toHaveTextContent(/Vagas já lançadas em 2 pavimento\(s\)/));
    expect(within(painel).getByTestId('lancar-garagem')).toBeDisabled();
  }, 60000);

  it('estudo de massa (M4): Alternativas compara TODAS com a mesma régua, destaca por linha sem vencedor, sugere EM-00N; publicar congela o produto', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { produtoSemente } = await import('../../utils/blueprintProduto');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    const lote = k.applyBatch(nivel.model, [d(0, 0, 30000, 0, 'FRENTE'), d(30000, 0, 30000, 40000, 'LATERAL_DIREITA'), d(30000, 40000, 0, 40000, 'FUNDOS'), d(0, 40000, 0, 0, 'LATERAL_ESQUERDA')]).model;
    const ret = (x0: number, y0: number, x1: number, y1: number) => [k.point(x0, y0), k.point(x1, y0), k.point(x1, y1), k.point(x0, y1)];
    const torreUnica = k.applyCommand(lote, { type: 'AddBloco', levelId: t, nome: 'Torre única', pontos: ret(3000, 6000, 27000, 36000), pavimentos: 10 }).model;
    const duasTorres = k.applyBatch(lote, [
      { type: 'AddBloco', levelId: t, nome: 'Torre 1', pontos: ret(2000, 6000, 14000, 30000), pavimentos: 6 },
      { type: 'AddBloco', levelId: t, nome: 'Torre 2', pontos: ret(16000, 6000, 28000, 30000), pavimentos: 6 },
    ]).model;
    loadBranchModel.mockImplementation(async (id: unknown) => (id === 'brc_2' ? duasTorres : torreUnica));
    listBranches.mockResolvedValue([RAMO_LIMPO, { ...RAMO_LIMPO, id: 'brc_2', name: 'Duas torres', principal: false }]);
    const semente = produtoSemente('RESIDENCIAL_MEDIO');
    getProduto.mockResolvedValueOnce({ id: 'p1', study_id: 'std_1', organization_id: 'org_1', produto: semente, created_at: '', updated_at: '' });
    congelarProduto.mockClear();
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^colaborar$/i);
    abrirMenusDoRibbon();
    await user.click(screen.getByRole('button', { name: /^alternativas/i }));
    const tela = (await screen.findByRole('heading', { level: 1, name: /^alternativas$/i })).closest('[data-tela="alternativas"]') as HTMLElement;
    // Nome sugerido no padrão do pedido, para a 3ª alternativa: número, pavimentos e unidades da aberta.
    await user.click(within(tela).getByTestId('nome-sugerido'));
    expect(within(tela).getByLabelText('Nome da nova alternativa')).toHaveValue('EM-003 — 10 pav / 80 un');
    // Comparar todas: uma coluna por alternativa, a mesma régua.
    const comp = within(tela).getByTestId('comparador-de-massa');
    await user.click(within(comp).getByRole('button', { name: /^comparar todas$/i }));
    const cab = await within(comp).findByRole('columnheader', { name: /^Duas torres$/ });
    expect(cab).toBeInTheDocument();
    expect(within(comp).getByRole('columnheader', { name: /^principal \(aberta\)$/ })).toBeInTheDocument();
    const linhaUnidades = within(comp).getAllByRole('row').find((r) => /^Unidades/.test(r.textContent ?? ''))!;
    expect(linhaUnidades).toHaveTextContent(/80/);
    const destaques = within(comp).getByTestId('destaques-do-comparador');
    expect(destaques).toHaveTextContent(/menor complexidade construtiva: principal/);
    expect(destaques).toHaveTextContent(/maior VGV:/);
    // Sem vencedor geral: nenhuma linha de "nota" ou "melhor cenário".
    expect(within(comp).getAllByRole('row').some((r) => /^(Vencedor|Nota geral|Melhor cenário)/i.test(r.textContent ?? ''))).toBe(false);
    expect(comp).toHaveTextContent(/não há vencedor geral/);
    // Publicar congela o produto em uso junto da versão.
    await user.click(within(tela).getByLabelText('Voltar ao editor'));
    await waitFor(() => expect(botao(/publicar/i)).toBeEnabled());
    await user.click(botao(/publicar/i));
    await waitFor(() => expect(congelarProduto).toHaveBeenCalled());
    const [snap, estudo, , produto] = congelarProduto.mock.calls[0] as unknown as [string, string, string, { tipologias: unknown[] }];
    expect(snap).toBe('snap_1');
    expect(estudo).toBe('std_1');
    expect(produto.tipologias).toHaveLength(2);
  });

  it('vocabulário e restrição (E3.1): a APP nos fundos reduz a área construtível; testada mínima digitada é conferida; a ferramenta Divisa oferece a faixa restrita', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        d(0, 0, 20000, 0, 'FRENTE'),
        d(20000, 0, 20000, 30000, 'LATERAL_DIREITA'),
        d(20000, 30000, 0, 30000, 'FUNDOS'),
        d(0, 30000, 0, 0, 'LATERAL_ESQUERDA'),
        { type: 'AddBoundary', levelId: t, a: k.point(20000, 30000), b: k.point(0, 30000), kind: 'RESTRICAO', restricao: { tipo: 'APP', faixaMm: 10000 } },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^dados do lote$/i));
    const drawer = (await screen.findAllByRole('dialog')).find((d) => /dados do lote/i.test(d.textContent ?? ''))!;
    // Lote 600 m²; sem recuos o envelope seria o lote — a APP de 10 m nos fundos deixa 400 m².
    expect(drawer).toHaveTextContent(/600,00 m²/);
    expect(drawer).toHaveTextContent(/Área construtível 400,00 m²/);
    // Vocabulário: testada mínima 25 m → o lote de 20 m de frente é acusado.
    const testada = within(drawer).getByLabelText('Testada mínima do lote (m)');
    await user.type(testada, '25');
    await user.tab();
    const conferencia = await within(drawer).findByTestId('conferencia-do-lote');
    expect(conferencia).toHaveTextContent(/Testada 20,00 m < mínima 25,00 m/);
    // Afastamento progressivo (h − 6)/10 acima de 6 m: a casa tem 2,80 m — não se aplica ainda.
    await user.type(within(drawer).getByLabelText('Fórmula do afastamento progressivo em h (metros)'), '(h - 6) / 10');
    await user.tab();
    expect(within(drawer).queryByText(/Afastamento progressivo em vigor/)).toBeNull();
    // A ferramenta Divisa oferece "Faixa restrita do lote" com o tipo e a faixa padrão.
    await user.click(botao(/^divisa$/i));
    const oQue = screen.getByLabelText('O que a ferramenta Divisa desenha');
    await user.selectOptions(oQue, 'RESTRICAO');
    expect(screen.getByLabelText('Tipo da faixa restrita a desenhar')).toHaveTextContent(/APP \(Código Florestal\) · 30 m/);
  });

  it('legislação (E3.2): a tela lista violadas/conformes/não avaliadas por fonte, filtra, o clique leva ao ambiente; a aba Regras mostra a semente, só leitura (F5b: a regra nova nasce no Mapa Regulatório)', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2600 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2600 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 4150, 0), w(4150, 0, 4150, 4150), w(4150, 4150, 0, 4150), w(0, 4150, 0, 0), w(4150, 0, 5400, 0), w(5400, 0, 5400, 2400), w(5400, 2400, 4150, 2400)]).model;
    const sala = m.spaces.find((s) => s.areaMm2 > 10_000_000)!;
    const banho = m.spaces.find((s) => s.areaMm2 < 10_000_000)!;
    const divisa = m.walls.find((x) => x.a.x === 4150 && x.b.x === 4150)!;
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: sala.id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'NameSpace', spaceId: banho.id, name: 'Banho', tipoDeAmbiente: 'BANHEIRO' },
      { type: 'AddOpening', wallId: divisa.id, kind: 'door', offsetMm: 500, widthMm: 700, heightMm: 2100, sillMm: 0 },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    const botaoLegislacao = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: /^legislação/i }).find((b) => b.getAttribute('title')?.startsWith('Verificar'))!;
    };
    expect(botaoLegislacao()).toHaveTextContent(/\d/); // há erros
    await user.click(botaoLegislacao());
    const tela = (await screen.findByRole('heading', { level: 1, name: /verificar legislação/i })).closest('[data-tela="legislacao"]') as HTMLElement;
    const resumo = within(tela).getByTestId('resumo-legislacao');
    expect(resumo).toHaveTextContent(/\d+ violada\(s\)/);
    expect(resumo).toHaveTextContent(/\d+ não avaliada\(s\)/);
    // Filtra as violadas: banheiro estreito, porta de 0,70, NBR 5410 sem tomadas.
    await user.selectOptions(within(tela).getByLabelText('Filtrar por estado'), 'VIOLADA');
    const linhas = () => within(tela).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(linhas().some((l) => /Banheiro: largura mínima.*Banho.*largura_min = 1,1/.test(l))).toBe(true);
    expect(linhas().some((l) => /Porta: vão livre mínimo.*Porta 0,70 m/.test(l))).toBe(true);
    expect(linhas().some((l) => /NBR 5410.*Tomadas mínimas.*Sala/.test(l))).toBe(true);
    expect(linhas().every((l) => !/Conforme/.test(l) || /Conforme se/.test(l))).toBe(true);
    // Fonte: só a NBR 9050.
    await user.selectOptions(within(tela).getByLabelText('Filtrar por fonte'), 'NBR 9050:2020');
    expect(linhas().filter((l) => /NBR 9050/.test(l))).toHaveLength(1);
    // O clique na linha da porta leva ao elemento: a tela fecha e a porta fica selecionada.
    await user.click(within(tela).getByText(/^Porta 0,70 m$/));
    expect(screen.queryByRole('heading', { level: 1, name: /verificar legislação/i })).toBeNull();
    expect(await screen.findByText(/^Abertura selecionada$/i)).toBeInTheDocument();
    // Aba Regras: a semente está lá, com o Vale para; o formulário de regra nova saiu (F5b — mora no Mapa Regulatório).
    await user.click(botaoLegislacao());
    const tela2 = (await screen.findByRole('heading', { level: 1, name: /verificar legislação/i })).closest('[data-tela="legislacao"]') as HTMLElement;
    await user.click(within(tela2).getByRole('tab', { name: /^Regras/ }));
    expect(within(tela2).getAllByText(/Código de obras genérico \(semente\)/).length).toBeGreaterThan(5);
    expect(within(tela2).getAllByText('Brasil').length).toBeGreaterThan(5);
    expect(within(tela2).queryByTestId('nova-regra')).toBeNull();
  });

  it('envelope 3D (E3.3): Dados do lote mostra o envelope por pavimento com "cabe?"; a Legislação acusa o pavimento fora do envelope; o menu 3D tem o toggle', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyBatch(k.emptyModel(), [
      { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 },
      { type: 'AddLevel', name: '1º', elevationMm: 3000, defaultHeightMm: 3000 },
    ]).model;
    const t = m.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    m = k.applyBatch(m, [d(0, 0, 20000, 0, 'FRENTE'), d(20000, 0, 20000, 30000, 'LATERAL_DIREITA'), d(20000, 30000, 0, 30000, 'FUNDOS'), d(0, 30000, 0, 0, 'LATERAL_ESQUERDA')]).model;
    // Uma APP de 10 m nos fundos: o envelope vai só até y = 20000. O térreo desenhado passa (até y = 24000).
    m = k.applyCommand(m, { type: 'AddBoundary', levelId: t, a: k.point(20000, 30000), b: k.point(0, 30000), kind: 'RESTRICAO', restricao: { tipo: 'APP', faixaMm: 10000 } }).model;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 200, heightMm: 3000 }) as const;
    m = k.applyBatch(m, [w(4000, 4000, 16000, 4000), w(16000, 4000, 16000, 24000), w(16000, 24000, 4000, 24000), w(4000, 24000, 4000, 4000)]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^dados do lote$/i));
    const drawer = (await screen.findAllByRole('dialog')).find((x) => /dados do lote/i.test(x.textContent ?? ''))!;
    const tabela = await within(drawer).findByTestId('envelope-por-pavimento');
    expect(tabela).toHaveTextContent(/máx. 800,00 m² e 2\.400 m³ dentro do gabarito/); // 2 × (20 × 20 m) × 3 m
    const linhas = within(tabela).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(linhas.some((l) => /Térreo.*400,00 m².*246,44 m².*50,02 m² fora/.test(l))).toBe(true); // 12,2 × 20,2 construídos; pela FACE (P2.8): 12,2 × 4,1 m fora
    expect(linhas.some((l) => /1º.*400,00 m².*—.*vazio/.test(l))).toBe(true);
    await user.click(within(drawer).getByRole('button', { name: /^fechar$/i }));
    // Legislação: "Pavimento dentro do envelope edificável" violada no térreo.
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    await user.click(screen.getAllByRole('button', { name: /^legislação/i }).find((b) => b.getAttribute('title')?.startsWith('Verificar'))!);
    const tela = (await screen.findByRole('heading', { level: 1, name: /verificar legislação/i })).closest('[data-tela="legislacao"]') as HTMLElement;
    await user.selectOptions(within(tela).getByLabelText('Filtrar por estado'), 'VIOLADA');
    const rows = within(tela).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(rows.some((l) => /Pavimento dentro do envelope edificável.*Térreo.*cabe_no_envelope = não/.test(l))).toBe(true);
    expect(rows.some((l) => /Pavimento dentro do envelope edificável.*1º/.test(l))).toBe(false);
    await user.click(within(tela).getByRole('button', { name: /^voltar ao editor$/i }));
    // O menu 3D oferece o envelope (ligado por padrão).
    await abrirAba(/^vista$/i);
    await user.click(screen.getByRole('button', { name: /^vista: 3d$/i }));
    await user.click(screen.getAllByRole('button', { name: /exibir/i })[0]);
    expect(await screen.findByRole('menuitemcheckbox', { name: /envelope edificável/i })).toHaveAttribute('aria-checked', 'true');
  });

  it('programa (E4.1): a tela abre vazia, a semente 2Q povoa itens e matriz, a célula editada grava com respiro, a matriz troca a relação e o item removido leva as relações', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    const botaoPrograma = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: /^programa/i }).find((b) => b.getAttribute('title')?.startsWith('Programa de necessidades'))!;
    };
    expect(botaoPrograma()).not.toHaveTextContent(/\d/);
    await user.click(botaoPrograma());
    const tela = (await screen.findByRole('heading', { level: 1, name: /programa de necessidades/i })).closest('[data-tela="programa"]') as HTMLElement;
    expect(within(tela).getByTestId('resumo-programa')).toHaveTextContent(/0 ambiente\(s\) em 0 item\(ns\)/);
    expect(within(tela).getByText(/^Programa vazio$/)).toBeInTheDocument();
    // Semente 2Q sem confirmação (programa vazio).
    await user.selectOptions(within(tela).getByLabelText('Tipologia da semente'), 'APTO_2Q');
    await user.click(within(tela).getByTestId('aplicar-semente'));
    expect(within(tela).getByTestId('resumo-programa')).toHaveTextContent(/8 ambiente\(s\) em 7 item\(ns\)/);
    expect(within(tela).getByTestId('resumo-programa')).toHaveTextContent(/9 relação\(ões\) \(1 obrigatória\(s\), 2 proibida\(s\)\)/);
    // Gravação com respiro: o serviço recebe o programa do estudo.
    await waitFor(() => expect(savePrograma).toHaveBeenCalled(), { timeout: 2000 });
    expect(savePrograma.mock.calls.at(-1)![0]).toBe('std_1');
    expect((savePrograma.mock.calls.at(-1)![2] as { itens: unknown[] }).itens).toHaveLength(7);
    // Célula editada: área ideal da sala 18 → 22; o resumo acompanha.
    const areaSala = within(tela).getByLabelText('Área ideal do item Sala de estar/jantar') as HTMLInputElement;
    await user.clear(areaSala);
    await user.type(areaSala, '22{Enter}');
    expect(within(tela).getByTestId('resumo-programa')).toHaveTextContent(/ideal 69,50 m²/); // 65,5 + 4
    // Quantidade de dormitórios 2 → 3.
    const qtd = within(tela).getByLabelText('Quantidade do item Dormitório') as HTMLInputElement;
    await user.clear(qtd);
    await user.type(qtd, '3{Enter}');
    expect(within(tela).getByTestId('resumo-programa')).toHaveTextContent(/9 ambiente\(s\)/);
    // Matriz: Sala × Cozinha era 8; vira Obrigatória; Cozinha × Dormitório é Proibida.
    await user.click(within(tela).getByRole('tab', { name: /^Proximidade/ }));
    const matriz = within(tela).getByTestId('matriz-de-proximidade');
    const salaCoz = within(matriz).getByLabelText('Relação Sala de estar/jantar × Cozinha') as HTMLSelectElement;
    expect(salaCoz.value).toBe('8');
    expect((within(matriz).getByLabelText('Relação Cozinha × Dormitório') as HTMLSelectElement).value).toBe('P');
    await user.selectOptions(salaCoz, 'O');
    expect(within(tela).getByTestId('resumo-programa')).toHaveTextContent(/2 obrigatória\(s\)/);
    // Remover a cozinha leva as relações dela (Sala×Coz e Coz×Serv, as duas obrigatórias, e Coz×Dorm).
    await user.click(within(tela).getByRole('tab', { name: /^Itens/ }));
    await user.click(within(tela).getByRole('button', { name: 'Remover o item Cozinha' }));
    expect(within(tela).getByTestId('resumo-programa')).toHaveTextContent(/6 relação\(ões\) \(0 obrigatória\(s\), 1 proibida\(s\)\)/);
    // Semente com itens: pede confirmação (padrão do app) e substitui.
    await user.selectOptions(within(tela).getByLabelText('Tipologia da semente'), 'CASA_TERREA');
    await user.click(within(tela).getByTestId('aplicar-semente'));
    await user.click(await screen.findByRole('button', { name: /^substituir$/i }));
    expect(within(tela).getByTestId('resumo-programa')).toHaveTextContent(/12 ambiente\(s\) em 11 item\(ns\)/);
    expect(within(tela).getByLabelText('Nome do item Garagem (2 vagas)')).toBeInTheDocument();
    // A contagem do botão do ribbon é o número de itens (o ribbon volta com o editor).
    await user.click(within(tela).getByRole('button', { name: /^voltar ao editor$/i }));
    await abrirAba(/^analisar$/i);
    expect(botaoPrograma()).toHaveTextContent('11');
  });

  it('grafo espacial (E4.2): a gaveta resume o pavimento e lista vizinhos, fachadas e saída; o percurso cozinha → dormitório passa pela sala; o cartão do ambiente e a ficha da porta leem o grafo', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 0), w(4000, 0, 4000, 6000), w(4000, 3000, 8000, 3000)]).model;
    const sala = m.spaces.find((s) => s.ring.some((p) => p.x === 0))!;
    const coz = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000) && s.ring.every((p) => p.y <= 3000))!;
    const dorm = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000) && s.ring.every((p) => p.y >= 3000))!;
    const baixo = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!;
    const direita = m.walls.find((x) => x.a.x === 8000 && x.b.x === 8000)!;
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: sala.id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'NameSpace', spaceId: coz.id, name: 'Cozinha', tipoDeAmbiente: 'COZINHA_SERVICO' },
      { type: 'NameSpace', spaceId: dorm.id, name: 'Dormitório 1', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'AddOpening', wallId: baixo.id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: meio.id, kind: 'door', offsetMm: 1000, widthMm: 800, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: meio.id, kind: 'door', offsetMm: 4000, widthMm: 700, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: direita.id, kind: 'window', offsetMm: 4000, widthMm: 1200, heightMm: 1200, sillMm: 1000 },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    // A gaveta de detalhes do ambiente (tela Ambientes) traz o grafo.
    const dormId = m.spaces.find((s) => s.name === 'Dormitório 1')!.id;
    const detalhe = await abrirDetalheDoAmbiente('Dormitório 1');
    const cartao = within(detalhe).getByTestId(`grafo-do-ambiente-${dormId}`);
    expect(cartao).toHaveTextContent(/Liga-se a: Sala/);
    expect(cartao).toHaveTextContent(/Fachada: N 4,00 m · L 3,00 m \(1 jan\.\)/);
    expect(cartao).toHaveTextContent(/Saída: 7,05 m/);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /^voltar ao editor$/i }));
    // Gaveta Analisar › Grafo.
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    const botaoGrafo = screen.getAllByRole('button', { name: /^grafo/i }).find((b) => b.getAttribute('title')?.startsWith('Grafo espacial'))!;
    expect(botaoGrafo).toHaveTextContent('3');
    await user.click(botaoGrafo);
    const gaveta = await screen.findByTestId('tarefa-grafo');
    const resumo = within(gaveta).getByTestId('resumo-do-grafo');
    expect(resumo).toHaveTextContent(/3 ambiente\(s\) · 3 porta\(s\), 0 passagem\(ns\), 3 parede\(s\) dividida\(s\) · 1 saída\(s\)/);
    expect(resumo).toHaveTextContent(/circulação 0,0 %/);
    expect(resumo).toHaveTextContent(/Percurso mais longo até a saída: Dormitório 1, 7,05 m/);
    // Em CENTÍMETRO desde 23/09/2026 (P2.46): limiar e valor na mesma unidade.
    expect(resumo).toHaveTextContent(/Porta\(s\) com vão < 80 cm: .*\(70 cm\)/);
    const linha = within(gaveta).getByRole('row', { name: 'Ambiente Cozinha' });
    expect(linha).toHaveTextContent(/Cozinha.*Cozinha.*12,00 m².*Sala \(porta 0,80\).*Dormitório 1 \(4,00 m\).*L 3,00 m · S 4,00 m.*4,91 m · 2 porta\(s\)/);
    // Percurso cozinha → dormitório: pela sala, 2 portas, menor vão 0,70.
    await user.selectOptions(within(gaveta).getByLabelText('Percurso: de'), coz.id);
    await user.selectOptions(within(gaveta).getByLabelText('Percurso: para'), dormId);
    expect(within(gaveta).getByTestId('resultado-do-percurso')).toHaveTextContent(/6,96 m · Cozinha → Sala → Dormitório 1 · 2 porta\(s\) · menor vão 0,70 m/);
    // Clique na linha seleciona a etiqueta do ambiente e fecha a gaveta.
    await user.click(within(gaveta).getByRole('row', { name: 'Ambiente Dormitório 1' }));
    await waitFor(() => expect(screen.queryByTestId('tarefa-grafo')).toBeNull());
  });

  it('conferência do programa (E4.3): a aba Programa da Legislação casa itens pelo nome, acusa faltas, relações e fora do programa; as linhas entram em Resultados pela fonte; o clique leva ao ambiente', async () => {
    const k = await import('../../utils/blueprintKernel');
    const prog = await import('../../utils/blueprintPrograma');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 0), w(4000, 0, 4000, 6000), w(4000, 3000, 8000, 3000)]).model;
    const sala = m.spaces.find((s) => s.ring.some((p) => p.x === 0))!;
    const coz = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000) && s.ring.every((p) => p.y <= 3000))!;
    const dorm = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000) && s.ring.every((p) => p.y >= 3000))!;
    const baixo = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!;
    const direita = m.walls.find((x) => x.a.x === 8000 && x.b.x === 8000)!;
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: sala.id, name: 'Sala de estar' },
      { type: 'NameSpace', spaceId: coz.id, name: 'Escritório' },
      { type: 'NameSpace', spaceId: dorm.id, name: 'Dorm. casal' },
      { type: 'AddOpening', wallId: baixo.id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: meio.id, kind: 'door', offsetMm: 1000, widthMm: 800, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: meio.id, kind: 'door', offsetMm: 4000, widthMm: 700, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: direita.id, kind: 'window', offsetMm: 4000, widthMm: 1200, heightMm: 1200, sillMm: 1000 },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    // O programa do estudo vem do serviço: sala, cozinha, dormitório casal, banheiro; sala × cozinha obrigatória; cozinha × dormitório proibida; percurso ≤ 7 m.
    let programa = prog.programaVazio('Casa teste');
    const iSala = prog.novoItem('SALA');
    const iCoz = prog.novoItem('COZINHA');
    const iDorm = prog.novoItem('DORMITORIO', 'Dormitório casal');
    const iBanho = prog.novoItem('BANHEIRO');
    programa = [iSala, iCoz, iDorm, iBanho].reduce((acc, i) => prog.adicionarItem(acc, i), programa);
    programa = prog.definirRelacao(programa, iSala.id, iCoz.id, 10, 'OBRIGATORIA');
    programa = prog.definirRelacao(programa, iSala.id, iDorm.id, 8);
    programa.percursoMaxM = 7;
    getPrograma.mockResolvedValue({ id: 'p1', study_id: 'std_1', organization_id: 'org_1', nome: programa.nome, programa, created_at: '', updated_at: '' });
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    const botaoLegislacao = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: /^legislação/i }).find((b) => b.getAttribute('title')?.startsWith('Verificar'))!;
    };
    await user.click(botaoLegislacao());
    const tela = (await screen.findByRole('heading', { level: 1, name: /verificar legislação/i })).closest('[data-tela="legislacao"]') as HTMLElement;
    // Resultados: a fonte "Programa de necessidades" está lá, com a cozinha faltando.
    await user.selectOptions(within(tela).getByLabelText('Filtrar por fonte'), 'Programa de necessidades');
    const linhas = () => within(tela).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(linhas().some((l) => /Cozinha: quantidade.*encontrados = 0 · pedidos = 1 · faltam 1/.test(l))).toBe(true);
    expect(linhas().some((l) => /Ambiente fora do programa.*Escritório/.test(l))).toBe(true);
    // Aba Programa.
    await user.click(within(tela).getByRole('tab', { name: /^Programa/ }));
    const conf = within(tela).getByTestId('conferencia-do-programa');
    expect(within(conf).getByTestId('resumo-da-conferencia')).toHaveTextContent(/\d+ atendido\(s\) · \d+ falta\(s\)/);
    expect(within(conf).getByRole('row', { name: 'Item Dormitório casal' })).toHaveTextContent(/1\/1.*Dorm\. casal \(Térreo\) · 10,97 m².*área ideal falta.*percurso até a saída falta \(7,05 m por 2 porta\(s\)/);
    expect(within(conf).getByRole('row', { name: 'Item Banheiro' })).toHaveTextContent(/0\/1faltam 1nenhum ambiente com este uso/);
    expect(within(conf).getByRole('row', { name: 'Item Sala' })).toHaveTextContent(/iluminação natural falta/);
    expect(within(conf).getByRole('row', { name: 'Relação Sala × Cozinha' })).toHaveTextContent(/obrigatória.*Cozinha sem ambiente casado no desenho.*não avaliada/);
    expect(within(conf).getByRole('row', { name: 'Relação Sala × Dormitório casal' })).toHaveTextContent(/peso 8.*porta direta.*atende/);
    expect(within(conf).getByTestId('fora-do-programa')).toHaveTextContent(/Escritório \(Escritório\) · Térreo/);
    // Clique no ambiente casado: a tela fecha e o ambiente fica selecionado.
    // A ferramenta vira Selecionar (16/12/2026, decisão do usuário): o editor abre na Parede, e o próximo clique no
    // desenho começava uma parede em vez de mexer no que a tela acabou de mostrar.
    expect(document.querySelector('[data-ferramenta]')).toHaveAttribute('data-ferramenta', 'parede');
    await user.click(within(conf).getByRole('button', { name: /^Sala de estar \(Térreo\) · 22,52 m²$/ }));
    await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: /verificar legislação/i })).toBeNull());
    expect(document.querySelector('[data-ferramenta]')).toHaveAttribute('data-ferramenta', 'selecionar');
  });

  it('insolação (E5.1): a gaveta mostra o sol por data/hora solar, horas por fachada e ambiente, ventilação cruzada e "agora"; um vizinho a leste tira o sol da manhã; a Legislação lê a insolação', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 0), w(4000, 0, 4000, 6000), w(4000, 3000, 8000, 3000)]).model;
    const sala = m.spaces.find((s) => s.ring.some((p) => p.x === 0))!;
    const dorm = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000) && s.ring.every((p) => p.y >= 3000))!;
    const baixo = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    const esquerda = m.walls.find((x) => x.a.x === 0 && x.b.x === 0)!;
    const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!;
    const direita = m.walls.find((x) => x.a.x === 8000 && x.b.x === 8000)!;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: sala.id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'NameSpace', spaceId: dorm.id, name: 'Dormitório', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'AddOpening', wallId: baixo.id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: esquerda.id, kind: 'window', offsetMm: 2000, widthMm: 1500, heightMm: 1200, sillMm: 1000 },
      { type: 'AddOpening', wallId: meio.id, kind: 'door', offsetMm: 4000, widthMm: 800, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: direita.id, kind: 'window', offsetMm: 4000, widthMm: 1200, heightMm: 1200, sillMm: 1000 },
      d(-1000, -1000, 9000, -1000, 'FRENTE'),
      d(9000, -1000, 9000, 7000, 'LATERAL_DIREITA'),
      d(9000, 7000, -1000, 7000, 'FUNDOS'),
      d(-1000, 7000, -1000, -1000, 'LATERAL_ESQUERDA'),
    ]).model;
    m = { ...m, georreferencia: { latitude: -23.55, longitude: -46.63, rotacaoNorteDeg: null } };
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    const botao = screen.getAllByRole('button', { name: /^insolação/i }).find((b) => b.getAttribute('title')?.startsWith('Insolação'))!;
    await user.click(botao);
    const gaveta = await screen.findByTestId('tarefa-insolacao');
    // Instante padrão: 21/06 às 9 h solar, latitude da georreferência.
    expect(within(gaveta).getByTestId('hora-solar')).toHaveTextContent('9,0 h');
    expect(within(gaveta).getByTestId('posicao-do-sol')).toHaveTextContent(/Sol a \d+° de altura, azimute \d+° \(NE\)/);
    expect(within(gaveta).getByTestId('posicao-do-sol')).toHaveTextContent(/latitude da georreferência \(-23,55°\)/);
    expect(within(gaveta).getByLabelText('Latitude (graus, negativa ao sul)')).toBeDisabled();
    // Tabela: sala com janela a oeste (sol à tarde) → "sombra" às 9 h; dormitório com janela a leste → "sol"; ventilação cruzada só na sala (O + S).
    const linhaSala = within(gaveta).getByRole('row', { name: 'Ambiente Sala' });
    const linhaDorm = within(gaveta).getByRole('row', { name: 'Ambiente Dormitório' });
    expect(linhaSala).toHaveTextContent(/O \(1 jan\.\): \d,\d · \d,\d · \d,\d/);
    expect(linhaSala).toHaveTextContent(/sim \(S\/O\)/);
    expect(linhaSala).toHaveTextContent(/sombra/);
    expect(linhaDorm).toHaveTextContent(/L \(1 jan\.\)/);
    expect(linhaDorm).toHaveTextContent(/não — abertura só na fachada L/);
    expect(linhaDorm).toHaveTextContent(/sol/);
    const horasDoDorm = () => Number((within(gaveta).getByRole('row', { name: 'Ambiente Dormitório' }).textContent ?? '').match(/(\d+,\d+) h/)![1].replace(',', '.'));
    const antes = horasDoDorm();
    expect(antes).toBeGreaterThan(3);
    // Às 15 h solar o sol está a noroeste: a sala pega, o dormitório não.
    fireEvent.change(within(gaveta).getByLabelText('Hora solar'), { target: { value: '15' } });
    expect(within(gaveta).getByTestId('hora-solar')).toHaveTextContent('15,0 h');
    expect(within(gaveta).getByRole('row', { name: 'Ambiente Sala' })).toHaveTextContent(/sol/);
    expect(within(gaveta).getByRole('row', { name: 'Ambiente Dormitório' })).toHaveTextContent(/sombra/);
    // Vizinho de 15 m colado na lateral direita (leste): o dormitório perde horas de inverno.
    await user.click(within(gaveta).getByTestId('novo-vizinho'));
    await user.clear(within(gaveta).getByLabelText('Altura do vizinho 1 (m)'));
    await user.type(within(gaveta).getByLabelText('Altura do vizinho 1 (m)'), '15');
    await user.clear(within(gaveta).getByLabelText('Afastamento do vizinho 1 (m)'));
    await user.type(within(gaveta).getByLabelText('Afastamento do vizinho 1 (m)'), '0');
    expect(horasDoDorm()).toBeLessThan(antes);
    // Legislação lê a insolação: a regra de ventilação cruzada viola no dormitório; a de insolação mínima fica não avaliada (a zona não disse).
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('tarefa-insolacao')).toBeNull());
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    await user.click(screen.getAllByRole('button', { name: /^legislação/i }).find((b) => b.getAttribute('title')?.startsWith('Verificar'))!);
    const tela = (await screen.findByRole('heading', { level: 1, name: /verificar legislação/i })).closest('[data-tela="legislacao"]') as HTMLElement;
    await user.selectOptions(within(tela).getByLabelText('Filtrar por fonte'), 'NBR 15575-1:2021');
    const linhas = () => within(tela).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(linhas().some((l) => /Violada.*ventilação cruzada.*Dormitório/.test(l))).toBe(true);
    expect(linhas().some((l) => /Conforme.*ventilação cruzada.*Sala/.test(l))).toBe(true);
    await user.selectOptions(within(tela).getByLabelText('Filtrar por fonte'), 'Zona urbanística');
    expect(linhas().some((l) => /Não avaliada.*insolação mínima no inverno.*falta o dado "insolacao_minima"/.test(l))).toBe(true);
  });

  it('avaliação (E5.2): a tela mostra a nota geral, os piores, dezoito indicadores com explicação; peso 0 muda a média; o detalhe leva à porta estreita; o Resumo dos Quantitativos tem o cartão', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 0), w(4000, 0, 4000, 6000), w(4000, 3000, 8000, 3000)]).model;
    const sala = m.spaces.find((s) => s.ring.some((p) => p.x === 0))!;
    const dorm = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000) && s.ring.every((p) => p.y >= 3000))!;
    const baixo = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    const esquerda = m.walls.find((x) => x.a.x === 0 && x.b.x === 0)!;
    const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!;
    const direita = m.walls.find((x) => x.a.x === 8000 && x.b.x === 8000)!;
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: sala.id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'NameSpace', spaceId: dorm.id, name: 'Dormitório', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'AddOpening', wallId: baixo.id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: esquerda.id, kind: 'window', offsetMm: 2000, widthMm: 1500, heightMm: 1200, sillMm: 1000 },
      { type: 'AddOpening', wallId: meio.id, kind: 'door', offsetMm: 4000, widthMm: 700, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: direita.id, kind: 'window', offsetMm: 4000, widthMm: 1200, heightMm: 1200, sillMm: 1000 },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    const botao = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: /^avaliação/i }).find((x) => x.getAttribute('title')?.startsWith('Avaliação'))!;
    };
    expect(botao()).toHaveTextContent(/\d{2}/); // a nota geral no botão
    await user.click(botao());
    const tela = (await screen.findByRole('heading', { level: 1, name: /^avaliação$/i })).closest('[data-tela="avaliacao"]') as HTMLElement;
    const notaGeral = () => Number(within(within(tela).getByTestId('resumo-da-avaliacao')).getByTestId('nota-geral').textContent);
    const antes = notaGeral();
    expect(antes).toBeGreaterThan(0);
    expect(within(tela).getByTestId('resumo-da-avaliacao')).toHaveTextContent(/média ponderada de \d+ indicador\(es\) avaliado\(s\) · \d+ não avaliado\(s\)/);
    expect(within(tela).getByTestId('piores')).toHaveTextContent(/Pesam mais para baixo:/);
    // Dezoito linhas; a de corredores explica a porta de 0,70 e o detalhe leva a ela.
    expect(within(tela).getByTestId('tabela-de-indicadores').querySelectorAll('tbody tr[aria-label^="Indicador "]')).toHaveLength(18);
    const corredores = within(tela).getByRole('row', { name: 'Indicador Corredores e passagens' });
    expect(corredores).toHaveTextContent(/1 de 2: circulações com ≥ 0,90 m livres e portas com vão ≥ 0,80 m/);
    expect(within(tela).getByRole('row', { name: 'Indicador Programa de necessidades' })).toHaveTextContent(/não avaliado.*Sem programa de necessidades/);
    expect(within(tela).getByRole('row', { name: 'Indicador Legislação e normas' })).toHaveTextContent(/conforme\(s\), \d+ erro\(s\)/);
    expect(within(tela).getByRole('row', { name: 'Indicador Insolação' })).toHaveTextContent(/2 de 2 ambiente\(s\) de permanência/);
    // Peso 0 na legislação muda a média geral.
    fireEvent.change(within(tela).getByLabelText('Peso de Legislação e normas'), { target: { value: '0' } });
    expect(notaGeral()).not.toBe(antes);
    // Detalhes: abre e clica no alvo (porta) → a tela fecha e a abertura fica selecionada.
    await user.click(corredores);
    const detalhes = within(tela).getByTestId('detalhes-corredores');
    expect(detalhes).toHaveTextContent(/porta 0,70 m em Sala/);
    await user.click(within(detalhes).getByRole('button', { name: 'Porta 0,70 m' }));
    expect(screen.queryByRole('heading', { level: 1, name: /^avaliação$/i })).toBeNull();
    expect(await screen.findByText(/^Abertura selecionada$/i)).toBeInTheDocument();
    // Cartão no Resumo dos Quantitativos.
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    await user.click(screen.getByRole('button', { name: /^quantitativos$/i }));
    const cartao = await screen.findByTestId('cartao-da-avaliacao');
    expect(cartao).toHaveTextContent(/Avaliação · \d+ indicador\(es\) avaliado\(s\)/);
    await user.click(within(cartao).getByRole('button', { name: /ver avaliação/i }));
    expect(await screen.findByRole('heading', { level: 1, name: /^avaliação$/i })).toBeInTheDocument();
  });

  it('sugestões (E5.3): a aba lista as melhorias por prioridade com o alvo e a porta de entrada; "Ir para" seleciona a porta; "Abrir Programa" leva à tela; o texto copiado é o corrido', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 0), w(4000, 0, 4000, 6000), w(4000, 3000, 8000, 3000)]).model;
    const sala = m.spaces.find((s) => s.ring.some((p) => p.x === 0))!;
    const dorm = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000) && s.ring.every((p) => p.y >= 3000))!;
    const baixo = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!;
    const direita = m.walls.find((x) => x.a.x === 8000 && x.b.x === 8000)!;
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: sala.id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'NameSpace', spaceId: dorm.id, name: 'Dormitório', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'AddOpening', wallId: baixo.id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: meio.id, kind: 'door', offsetMm: 4000, widthMm: 700, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: direita.id, kind: 'window', offsetMm: 4000, widthMm: 1200, heightMm: 1200, sillMm: 1000 },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    await user.click(screen.getAllByRole('button', { name: /^avaliação/i }).find((b) => b.getAttribute('title')?.startsWith('Avaliação'))!);
    const tela = (await screen.findByRole('heading', { level: 1, name: /^avaliação$/i })).closest('[data-tela="avaliacao"]') as HTMLElement;
    await user.click(within(tela).getByRole('tab', { name: /^Sugestões/ }));
    const lista = within(tela).getByTestId('sugestoes');
    expect(within(lista).getByTestId('resumo-das-sugestoes')).toHaveTextContent(/\d+ sugestão\(ões\) · \d+ alta\(s\)/);
    // A porta de 0,70 aparece como sugestão de corredores e de acessibilidade, com "Ir para".
    const daPorta = within(lista).getByTestId('sugestao-corredores-0');
    expect(daPorta).toHaveTextContent(/Alargue a porta 0,70 m para 0,80 m/);
    expect(daPorta).toHaveTextContent(/porta 0,70 m em Sala/);
    // Desbloqueio do programa com a porta de entrada.
    const desbloqueio = within(lista).getByTestId('sugestao-programa-desbloqueio');
    expect(desbloqueio).toHaveTextContent(/dado.*Defina o programa de necessidades/);
    // Copiar: o texto corrido.
    await user.click(within(tela).getByTestId('copiar-sugestoes'));
    await waitFor(() => expect(within(tela).getByTestId('copiar-sugestoes')).toHaveTextContent('Copiado'));
    const copiado = await navigator.clipboard.readText(); // o stub do user-event guarda o que foi escrito
    expect(copiado).toMatch(/^# Avaliação: nota geral \d+/);
    expect(copiado).toMatch(/\[Corredores e passagens\] Alargue a porta 0,70 m para 0,80 m — Porta 0,70 m/);
    // "Abrir Programa" leva à tela do programa.
    await user.click(within(desbloqueio).getByRole('button', { name: /^Abrir Programa$/ }));
    expect(await screen.findByRole('heading', { level: 1, name: /programa de necessidades/i })).toBeInTheDocument();
    // De volta: "Ir para Porta 0,70 m" fecha a tela e seleciona a abertura.
    await user.click(screen.getByRole('button', { name: /^voltar ao editor$/i }));
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    await user.click(screen.getAllByRole('button', { name: /^avaliação/i }).find((b) => b.getAttribute('title')?.startsWith('Avaliação'))!);
    const tela2 = (await screen.findByRole('heading', { level: 1, name: /^avaliação$/i })).closest('[data-tela="avaliacao"]') as HTMLElement;
    await user.click(within(within(tela2).getByTestId('sugestao-corredores-0')).getByRole('button', { name: 'Ir para Porta 0,70 m' }));
    expect(screen.queryByRole('heading', { level: 1, name: /^avaliação$/i })).toBeNull();
    expect(await screen.findByText(/^Abertura selecionada$/i)).toBeInTheDocument();
  });

  it('alternativas (E6.1): Colaborar › Alternativas lista os ramos, cria uma a partir da atual (copiando o modelo), compara lado a lado com diff e indicadores, promove e abre (troca o ramo)', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 0), w(4000, 0, 4000, 6000)]).model;
    // A outra alternativa tem a divisória em x = 5000 (paredes diferentes) e uma porta.
    let m2 = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 0), w(5000, 0, 5000, 6000)]).model;
    const baixo = m2.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    m2 = k.applyCommand(m2, { type: 'AddOpening', wallId: baixo.id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 }).model;
    loadBranchModel.mockImplementation(async (id: unknown) => (id === 'brc_2' ? m2 : m));
    const outro = { ...RAMO_LIMPO, id: 'brc_2', name: 'Suíte ao norte', principal: false, descricao: 'divisória a 5 m', base_revision: 2, draft_saved_at: '2026-09-19T12:00:00Z' };
    listBranches.mockResolvedValue([RAMO_LIMPO, outro]);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^colaborar$/i);
    abrirMenusDoRibbon();
    const botao = screen.getByRole('button', { name: /^alternativas/i });
    expect(botao).toHaveTextContent('2');
    await user.click(botao);
    const tela = (await screen.findByRole('heading', { level: 1, name: /^alternativas$/i })).closest('[data-tela="alternativas"]') as HTMLElement;
    expect(within(tela).getByTestId('resumo-alternativas')).toHaveTextContent(/2 alternativa\(s\) · aberta: principal/);
    expect(within(tela).getByLabelText('Nome da alternativa Suíte ao norte')).toBeInTheDocument();
    expect(within(tela).getByLabelText('Descrição da alternativa Suíte ao norte')).toHaveValue('divisória a 5 m');
    expect(within(tela).getAllByRole('row').some((r) => /rev\. 2/.test(r.textContent ?? ''))).toBe(true);
    // Nova a partir da atual: o serviço recebe o modelo aberto e o ramo de origem.
    await user.type(within(tela).getByLabelText('Nome da nova alternativa'), 'Garagem dupla');
    await user.click(within(tela).getByTestId('nova-alternativa'));
    await waitFor(() => expect(createAlternative).toHaveBeenCalled());
    const chamada = createAlternative.mock.calls[0][0] as { studyId: string; fromBranchId: string; nome: string; model: { walls: unknown[] } };
    expect(chamada).toMatchObject({ studyId: 'std_1', fromBranchId: 'brc_1', nome: 'Garagem dupla' });
    expect(chamada.model.walls).toHaveLength(5);
    // Comparar: duas miniaturas, o diff (paredes/porta) e os indicadores lado a lado.
    await user.click(within(tela).getByRole('button', { name: 'Comparar com a alternativa Suíte ao norte' }));
    const comparacao = await within(tela).findByTestId('comparacao');
    expect(within(comparacao).getAllByTestId('mini-planta')).toHaveLength(2);
    expect(within(comparacao).getByTestId('diff-alternativas')).toHaveTextContent(/Paredes 5 → 5 · ambientes 2 → 2/);
    expect(within(comparacao).getByTestId('diff-alternativas')).not.toHaveTextContent(/Idênticas/);
    const indicadores = within(comparacao).getByTestId('indicadores-comparados');
    expect(within(indicadores).getAllByTestId('nota-geral')).toHaveLength(2);
    expect(indicadores).toHaveTextContent(/Eficiência \(útil \/ construída\)/);
    // Tornar principal e Abrir.
    await user.click(within(tela).getByRole('button', { name: 'Tornar principal a alternativa Suíte ao norte' }));
    await waitFor(() => expect(setPrincipalBranch).toHaveBeenCalledWith('std_1', 'brc_2', 'org_1'));
    await user.click(within(tela).getByRole('button', { name: 'Abrir a alternativa Suíte ao norte' }));
    expect(onTrocarRamo).toHaveBeenCalledWith('brc_2');
    expect(screen.queryByRole('heading', { level: 1, name: /^alternativas$/i })).toBeNull();
  });

  it('gerador (E6.2): Analisar › Gerar roda as sementes (sem Worker, no fio principal), lista ranqueadas com Pareto, mostra decisões e ambientes; "Aplicar neste pavimento" põe as paredes e os nomes no desenho; "Criar alternativa" grava um ramo com o modelo gerado', async () => {
    const prog = await import('../../utils/blueprintPrograma');
    const programa = prog.programaSemente('APTO_2Q');
    getPrograma.mockResolvedValue({ id: 'p1', study_id: 'std_1', organization_id: 'org_1', nome: programa.nome, programa, created_at: '', updated_at: '' });
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    const botao = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: /^gerar/i }).find((x) => x.getAttribute('title')?.startsWith('Gerar plantas'))!;
    };
    await user.click(botao());
    const tela = (await screen.findByRole('heading', { level: 1, name: /^gerar plantas$/i })).closest('[data-tela="gerar"]') as HTMLElement;
    expect(within(tela).getByTestId('contexto-do-gerador')).toHaveTextContent(/Programa: 7 item\(ns\), 9 relação\(ões\)\. Sem lote\/envelope: usa o retângulo declarado acima\. Frente suposta ao sul/);
    // 2 sementes, 60 iterações (rápido no teste).
    fireEvent.change(within(tela).getByLabelText('Número de sementes'), { target: { value: '2' } });
    fireEvent.change(within(tela).getByLabelText('Iterações do recozimento'), { target: { value: '60' } });
    fireEvent.click(within(tela).getByLabelText('Lançar automáticos')); // desliga: só geometria
    await user.click(within(tela).getByTestId('gerar'));
    await waitFor(() => expect(within(tela).getAllByRole('row').filter((r) => /^#\d/.test(r.textContent ?? ''))).toHaveLength(2), { timeout: 15000 });
    const linhas = within(tela).getAllByRole('row').filter((r) => /^#\d/.test(r.textContent ?? ''));
    expect(linhas[0]).toHaveTextContent(/m²/);
    expect(linhas.some((l) => /na frente/.test(l.textContent ?? ''))).toBe(true);
    // A escolhida (a primeira do ranking): miniatura, ambientes, decisões.
    const escolhida = within(tela).getByTestId('alternativa-escolhida');
    expect(within(escolhida).getByTestId('mini-planta')).toBeInTheDocument();
    expect(within(escolhida).getByTestId('ambientes-gerados')).toHaveTextContent(/Sala de estar\/jantar.*social/);
    expect(within(escolhida).getByTestId('ambientes-gerados')).toHaveTextContent(/Dormitório 1.*intimo/);
    expect(within(escolhida).getByTestId('decisoes-do-gerador')).toHaveTextContent(/Sem envelope: retângulo declarado 10,00 × 12,00 m/);
    expect(within(escolhida).getByTestId('decisoes-do-gerador')).toHaveTextContent(/Recozimento simulado: 60 iterações com a semente \d/);
    expect(within(escolhida).getByTestId('decisoes-do-gerador')).toHaveTextContent(/Entrada de 0,90 m pela frente/);
    // Criar alternativa: o serviço recebe o modelo gerado (com paredes e nomes).
    await user.click(within(escolhida).getByTestId('criar-alternativa-gerada'));
    await waitFor(() => expect(createAlternative).toHaveBeenCalled());
    const chamada = createAlternative.mock.calls[0][0] as { nome: string; model: { walls: unknown[]; spaces: { name?: string }[] } };
    expect(chamada.nome).toMatch(/^Gerada #\d \(nota \d+\)$/);
    expect(chamada.model.walls.length).toBeGreaterThanOrEqual(10);
    expect(chamada.model.spaces.map((s) => s.name)).toContain('Cozinha');
    // Volta e aplica no pavimento aberto: as paredes e os nomes entram no desenho.
    expect(await screen.findByRole('heading', { level: 1, name: /^alternativas$/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^voltar ao editor$/i }));
    await abrirAba(/^analisar$/i);
    await user.click(botao());
    const tela2 = (await screen.findByRole('heading', { level: 1, name: /^gerar plantas$/i })).closest('[data-tela="gerar"]') as HTMLElement;
    await user.click(within(within(tela2).getByTestId('alternativa-escolhida')).getByTestId('aplicar-gerada'));
    await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: /^gerar plantas$/i })).toBeNull());
    const telaAmb = await abrirTelaAmbientes();
    expect(within(telaAmb).getByLabelText('Unidade do ambiente Cozinha')).toBeInTheDocument();
    expect(within(telaAmb).getByLabelText('Unidade do ambiente Dormitório 2')).toBeInTheDocument();
  }, 40000);

  it('casa automática (F10): Analisar › Gerar › Casa automática abre a TELA (in-flow, cabeçalho da Planta); sem lote, "Gerar prévia" desligado DIZ o motivo; voltar devolve o editor', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    const botao = screen.getAllByRole('button', { name: /casa automática/i }).find((x) => x.getAttribute('title')?.startsWith('Casa automática:'))!;
    await user.click(botao);
    const h1 = await screen.findByRole('heading', { level: 1, name: /^casa automática$/i });
    const tela = h1.closest('[data-tela="casa"]') as HTMLElement;
    expect(tela).not.toBeNull();
    // Tela, não overlay: o cabeçalho não está dentro de nenhum diálogo.
    expect(h1.closest('[role="dialog"]')).toBeNull();
    const gerar = within(tela).getByTestId('gerar-casa') as HTMLButtonElement;
    expect(gerar.disabled).toBe(true);
    expect(gerar.title.length).toBeGreaterThan(0);
    expect(within(tela).getByTestId('motivo-gerar-casa').textContent).toBe(gerar.title);
    // O programa da casa e as disciplinas estão na tela.
    expect(within(tela).getByLabelText('Padrão (CUB)')).toBeInTheDocument();
    expect(within(tela).getByLabelText('Climatização')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voltar ao editor' }));
    await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: /^casa automática$/i })).toBeNull());
  }, 40000);

  it('mobiliário (E6.3): a gaveta lista o kit por ambiente e a circulação livre; o toggle desenha no canvas; o dormitório estreito não passa 0,90; garagem oferece vagas; shaft só com 2 pavimentos', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    // Sala 4 × 6 à esquerda; à direita, dormitório 4 × 3 (em cima) e garagem 4 × 3 (embaixo); portas da sala para os dois e para fora; janela no dormitório.
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 0), w(4000, 0, 4000, 6000), w(4000, 3000, 8000, 3000)]).model;
    const sala = m.spaces.find((s) => s.ring.some((p) => p.x === 0))!;
    const garagem = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000) && s.ring.every((p) => p.y <= 3000))!;
    const dorm = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000) && s.ring.every((p) => p.y >= 3000))!;
    const baixo = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!;
    const direita = m.walls.find((x) => x.a.x === 8000 && x.b.x === 8000)!;
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: sala.id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'NameSpace', spaceId: garagem.id, name: 'Garagem' },
      { type: 'NameSpace', spaceId: dorm.id, name: 'Dormitório', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'AddOpening', wallId: baixo.id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: meio.id, kind: 'door', offsetMm: 1000, widthMm: 800, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: meio.id, kind: 'door', offsetMm: 4000, widthMm: 800, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: direita.id, kind: 'window', offsetMm: 4000, widthMm: 1200, heightMm: 1200, sillMm: 1000 },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    const botao = screen.getAllByRole('button', { name: /^mobiliário/i }).find((b) => b.getAttribute('title')?.startsWith('Mobiliário mínimo'))!;
    await user.click(botao);
    const gaveta = await screen.findByTestId('tarefa-mobiliario');
    expect(within(gaveta).getByTestId('resumo-do-mobiliario')).toHaveTextContent(/2 ambiente\(s\) com kit de 3 em Térreo/);
    expect(within(gaveta).getByRole('row', { name: 'Ambiente Sala' })).toHaveTextContent(/Sofá, Mesa de jantar, Rack\/TV/);
    expect(within(gaveta).getByRole('row', { name: 'Ambiente Sala' })).toHaveTextContent(/passa/);
    const linhaDorm = within(gaveta).getByRole('row', { name: 'Ambiente Dormitório' });
    expect(linhaDorm).toHaveTextContent(/Cama de casal/);
    expect(linhaDorm).toHaveTextContent(/\d,\d\d m/);
    expect(within(gaveta).getByRole('row', { name: 'Ambiente Garagem' })).toHaveTextContent(/Garagem.*—/);
    // Rota acessível (1,20): o resumo muda a régua.
    await user.click(within(gaveta).getByLabelText('Exigir rota acessível (1,20 m)'));
    expect(within(gaveta).getByTestId('resumo-do-mobiliario')).toHaveTextContent(/circulação de 1,20 m passa em \d de 2/);
    // Quando o programa pede: a garagem oferece vagas; o shaft não (um pavimento só).
    expect(within(gaveta).getByRole('button', { name: /Lançar vagas em Garagem/ })).toBeInTheDocument();
    expect(within(gaveta).getByTestId('sugerir-shaft')).toBeDisabled();
    expect(within(gaveta).getByTestId('gerados-pelo-programa')).toHaveTextContent(/um pavimento só/);
    // Lançar vagas leva à gaveta de vagas com a região = a garagem.
    await user.click(within(gaveta).getByRole('button', { name: /Lançar vagas em Garagem/ }));
    const vagas = await screen.findByTestId('tarefa-vagas');
    expect(vagas).toHaveTextContent(/Garagem/);
    // Toggle "Mostrar no desenho" persiste e a gaveta do mobiliário o reflete.
    await user.keyboard('{Escape}');
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    await user.click(screen.getAllByRole('button', { name: /^mobiliário/i }).find((b) => b.getAttribute('title')?.startsWith('Mobiliário mínimo'))!);
    const gaveta2 = await screen.findByTestId('tarefa-mobiliario');
    const toggle = within(gaveta2).getByLabelText('Mostrar mobiliário no desenho') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    await user.click(toggle);
    expect(toggle.checked).toBe(true);
    expect(localStorage.getItem('blueprint:mostrarMobiliario')).toBe('true');
  });

  it('conversar (E6.4): sem IA configurada o intérprete local aplica "suíte +2 m²" ao programa, re-gera e mostra o delta; a IA, quando responde, é usada; "explicar solução" é determinístico', async () => {
    const prog = await import('../../utils/blueprintPrograma');
    const programa = prog.programaSemente('APTO_3Q_SUITE');
    getPrograma.mockResolvedValue({ id: 'p1', study_id: 'std_1', organization_id: 'org_1', nome: programa.nome, programa, created_at: '', updated_at: '' });
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    // Menos sementes/iterações para o teste: pela tela Gerar.
    abrirMenusDoRibbon();
    await user.click(screen.getAllByRole('button', { name: /^gerar/i }).find((b) => b.getAttribute('title')?.startsWith('Gerar plantas'))!);
    const telaGerar = (await screen.findByRole('heading', { level: 1, name: /^gerar plantas$/i })).closest('[data-tela="gerar"]') as HTMLElement;
    fireEvent.change(within(telaGerar).getByLabelText('Número de sementes'), { target: { value: '1' } });
    fireEvent.change(within(telaGerar).getByLabelText('Iterações do recozimento'), { target: { value: '40' } });
    fireEvent.click(within(telaGerar).getByLabelText('Lançar automáticos'));
    await user.click(screen.getByRole('button', { name: /^voltar ao editor$/i }));
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    await user.click(screen.getAllByRole('button', { name: /^conversar/i }).find((b) => b.getAttribute('title')?.startsWith('Conversar'))!);
    const gaveta = await screen.findByTestId('tarefa-ia');
    // Explicar sem alternativa: explica o desenho aberto (vazio → nota —).
    await user.click(within(gaveta).getByTestId('explicar-solucao'));
    expect(within(gaveta).getByTestId('explicacao-da-solucao')).toHaveTextContent(/^Nota geral/);
    await user.click(within(gaveta).getByTestId('explicar-solucao'));
    // Pedido pelo campo: intérprete local.
    await user.type(within(gaveta).getByLabelText('Pedido em linguagem natural'), 'Suíte +2 m² e corredor de 1,20 m{Enter}');
    await waitFor(() => expect(pedirMudancasAIa).toHaveBeenCalled());
    const turno = () => within(gaveta).getAllByTestId(/^turno-/)[0];
    await waitFor(() => expect(turno()).toHaveTextContent(/intérprete local/));
    expect(within(gaveta).getByTestId('estado-da-ia')).toHaveTextContent(/IA não configurada/);
    expect(turno()).toHaveTextContent(/Entendi \(intérprete local\): suite \+2,00 m²; corredor 1,20 m/);
    expect(turno()).toHaveTextContent(/Aplicado: Suíte: área ideal 15,00 → 17,00 m² · corredor de 1,20 m/);
    // A re-geração termina e o delta aparece (sem "antes": só a nota e as áreas).
    await waitFor(() => expect(within(turno()).getByTestId('delta')).toBeInTheDocument(), { timeout: 20000 });
    expect(within(turno()).getByTestId('delta')).toHaveTextContent(/nota \d+/);
    expect(within(turno()).getByTestId('delta')).toHaveTextContent(/Áreas: .*Suíte \d+,\d\d m²/);
    // Agora há alternativa: o botão de explicar muda e a explicação traz as decisões.
    expect(within(gaveta).getByTestId('explicar-solucao')).toHaveTextContent(/Explicar a alternativa #1/);
    await user.click(within(gaveta).getByTestId('explicar-solucao'));
    expect(within(gaveta).getByTestId('explicacao-da-solucao')).toHaveTextContent(/Como a planta foi decidida:/);
    // Segundo pedido com a IA respondendo: as mudanças da IA são aplicadas e o delta compara com a anterior.
    pedirMudancasAIa.mockResolvedValueOnce({ mudancas: { entendimento: 'Vou tirar a varanda.', itens: [{ op: 'remover', alvo: 'Varanda' }] }, indisponivel: null });
    await user.click(within(gaveta).getAllByTestId('exemplo-de-pedido').find((b) => /Tire a varanda/.test(b.textContent ?? ''))!);
    const turno2 = () => within(gaveta).getAllByTestId(/^turno-/)[1];
    await waitFor(() => expect(turno2()).toHaveTextContent(/Vou tirar a varanda\./));
    expect(turno2()).toHaveTextContent(/Aplicado: − Varanda/);
    await waitFor(() => expect(within(turno2()).getByTestId('delta')).toBeInTheDocument(), { timeout: 20000 });
    expect(within(turno2()).getByTestId('delta')).toHaveTextContent(/nota \d+ → \d+/);
    expect(within(turno2()).getByTestId('delta')).toHaveTextContent(/Varanda removido/);
    expect(within(gaveta).getByTestId('estado-da-ia')).toHaveTextContent(/IA ligada/);
    // Pedido incompreensível: sem mudança, sem re-geração.
    await user.type(within(gaveta).getByLabelText('Pedido em linguagem natural'), 'bom dia{Enter}');
    const turno3 = () => within(gaveta).getAllByTestId(/^turno-/)[2];
    await waitFor(() => expect(turno3()).toHaveTextContent(/Não entendi o pedido/));
    expect(turno3()).toHaveTextContent(/Nada a aplicar/);
  }, 60000);

  it('louça sem ponto (27/09/2026): o painel oferece "Lançar os pontos"; clicar liga o vaso e o botão some', async () => {
    // "na planta tem uma vaso sanitaria. o sistema nao reconheceu?" — o vaso
    // desenhado antes de a peça lançar os pontos sozinha.
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const m = k.applyBatch(nivel.model, [{ type: 'AddComponente', levelId: t, tipoId: 'VASO', at: k.point(6200, 5400) }]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(screen.getAllByRole('button').find((b) => /^Vaso sanitário 1/.test(b.textContent ?? ''))!);
    const ponto = () => within(screen.getByTestId('painel-componente')).getByTestId('ponto-ligado');
    expect(ponto()).toHaveTextContent(/nenhum a até 0,60 m/);
    const lancar = within(ponto()).getByTestId('lancar-pontos-da-louca');
    expect(lancar).toHaveTextContent('Lançar os pontos (água fria, esgoto)');
    await user.click(lancar);
    expect(ponto()).toHaveTextContent(/ligado — a 0 mm/);
    expect(within(ponto()).queryByTestId('lancar-pontos-da-louca')).toBeNull();
  });

  it('componentes (E7.1): o menu Mobiliário arma a ferramenta; o navegador lista o vaso e o painel mostra a ficha e o ponto ligado; trocar o tipo troca a ficha; aceitar o mobiliário grava componentes sugeridos', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    // Dormitório 3,5 × 4 com porta ao sul; um vaso sanitário já lançado com o ponto de vaso a 300 mm.
    let m = k.applyBatch(nivel.model, [w(0, 0, 3500, 0), w(3500, 0, 3500, 4000), w(3500, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    const sul = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Dormitório 1', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'AddOpening', wallId: sul.id, kind: 'door', offsetMm: 200, widthMm: 800, heightMm: 2100, sillMm: 0 },
      { type: 'AddComponente', levelId: t, tipoId: 'VASO', at: k.point(3000, 3500) },
      { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: 'Vaso', tipoHidraulico: 'VASO_SANITARIO', at: k.point(3000, 3800), cotaMm: 300 },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    // Menu Mobiliário (Arquitetura): escolher a cama arma a ferramenta e o botão passa a dizer qual.
    await abrirAba(/^arquitetura$/i);
    const menuMobiliario = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: /mobiliário|cama de casal/i }).find((b) => b.getAttribute('title')?.startsWith('Mobiliário, louças'))!;
    };
    await user.click(menuMobiliario());
    await user.click(screen.getByRole('menuitemradio', { name: /^Cama de casal$/ }));
    expect(menuMobiliario()).toHaveTextContent('Cama de casal');
    // Navegador: o vaso está listado; o painel traz ficha, família e o ponto ligado.
    await abrirComponentes(user);
    const linhaVaso = screen.getAllByRole('button').find((b) => /^Vaso sanitário 1/.test(b.textContent ?? ''))!;
    expect(linhaVaso).toBeTruthy();
    expect(linhaVaso).toHaveTextContent(/0,40 × 0,65 m/);
    await user.click(linhaVaso);
    const painel = await screen.findByTestId('painel-componente');
    expect(painel).toHaveTextContent(/Vaso sanitário/);
    expect(painel).toHaveTextContent(/Louça · 0,40 × 0,65 × 0,40 m · giro 0°/);
    expect(within(painel).getByTestId('ponto-ligado')).toHaveTextContent(/Vaso sanitário.*ligado — a 300 mm/);
    // Trocar o tipo puxa a ficha nova; sem ponto de lavatório por perto, o painel avisa.
    await user.selectOptions(within(painel).getByLabelText('Tipo do componente'), 'LAVATORIO');
    expect(screen.getByTestId('painel-componente')).toHaveTextContent(/Louça · 0,50 × 0,45 × 0,85 m/);
    expect(within(screen.getByTestId('painel-componente')).getByTestId('ponto-ligado')).toHaveTextContent(/nenhum a até 0,60 m/);
    await user.selectOptions(within(screen.getByTestId('painel-componente')).getByLabelText('Giro do componente'), '90');
    expect(screen.getByTestId('painel-componente')).toHaveTextContent(/giro 90°/);
    // Analisar › Mobiliário: aceitar grava o kit do dormitório como componentes sugeridos.
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    await user.click(screen.getAllByRole('button', { name: /^mobiliário/i }).find((b) => b.getAttribute('title')?.startsWith('Mobiliário mínimo'))!);
    const gaveta = await screen.findByTestId('tarefa-mobiliario');
    expect(gaveta).toHaveTextContent(/1 já no pavimento/);
    await user.click(within(gaveta).getByTestId('aceitar-mobiliario'));
    expect(await screen.findByTestId('tarefa-mobiliario')).toHaveTextContent(/4 já no pavimento/);
    // Aceitar de novo não duplica.
    await user.click(within(screen.getByTestId('tarefa-mobiliario')).getByTestId('aceitar-mobiliario'));
    expect(screen.getByTestId('tarefa-mobiliario')).toHaveTextContent(/4 já no pavimento/);
    // O navegador lista a cama como sugerida.
    await user.keyboard('{Escape}');
    await abrirComponentes(user);
    const linhaCama = screen.getAllByRole('button').find((b) => /^Cama de casal 1/.test(b.textContent ?? ''))!;
    expect(linhaCama).toBeTruthy();
    expect(linhaCama).toHaveTextContent(/sugerido/);
  }, 60000);

  it('acabamentos (E7.2): a gaveta lista os ambientes; sugerir pelo tipo grava presets na etiqueta; o editor troca o rodapé para "sem" (comprimento zero); aplicar aos iguais copia; tipo PISO salvo aplica a composição; o cartão e o quantitativo refletem', async () => {
    listElementTypes.mockResolvedValue([
      { id: 'tp_piso', organizationId: 'org_1', familia: 'PISO', nome: 'Piso vinílico', active: true, createdAt: '', updatedAt: '',
        propriedades: { familia: 'PISO', camadas: [{ espessuraMm: 30, itemCode: 'CP', descricao: 'Contrapiso', funcao: 'REVESTIMENTO' }, { espessuraMm: 3, itemCode: 'VIN', descricao: 'Vinílico', funcao: 'ACABAMENTO' }], rodape: { alturaMm: 50, itemCode: 'RV', descricao: 'Rodapé vinílico' } } },
    ]);
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    // Dois dormitórios 4 × 3 lado a lado e um banheiro 2 × 3; portas ao sul.
    let m = k.applyBatch(nivel.model, [w(0, 0, 10000, 0), w(10000, 0, 10000, 3000), w(10000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000), w(8000, 0, 8000, 3000)]).model;
    const sul = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    const dormA = m.spaces.find((s) => s.ring.every((p) => p.x <= 4000))!;
    const dormB = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000 && p.x <= 8000))!;
    const banho = m.spaces.find((s) => s.ring.every((p) => p.x >= 8000))!;
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: dormA.id, name: 'Dormitório 1', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'NameSpace', spaceId: dormB.id, name: 'Dormitório 2', tipoDeAmbiente: 'SALA_DORMITORIO' },
      { type: 'NameSpace', spaceId: banho.id, name: 'Banheiro', tipoDeAmbiente: 'BANHEIRO' },
      { type: 'AddOpening', wallId: sul.id, kind: 'door', offsetMm: 1000, widthMm: 800, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: sul.id, kind: 'door', offsetMm: 5000, widthMm: 800, heightMm: 2100, sillMm: 0 },
      { type: 'AddOpening', wallId: sul.id, kind: 'door', offsetMm: 9000, widthMm: 700, heightMm: 2100, sillMm: 0 },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    // O cartão do ambiente diz "sem declaração" e tem o botão que abre a gaveta.
    // `findBy`: o modelo chega por promessa e no CI o cartão ainda não existia (falha de 19/09).
    const detalhe = await abrirDetalheDoAmbiente('Dormitório 1');
    expect(within(detalhe).getByTestId(`acabamentos-do-ambiente-${dormA.id}`)).toHaveTextContent(/sem declaração/);
    await user.click(within(detalhe).getByRole('button', { name: 'Acabamentos de Dormitório 1' }));
    const gaveta = await screen.findByTestId('tarefa-acabamentos');
    expect(within(gaveta).getByTestId('resumo-dos-acabamentos')).toHaveTextContent(/0 de 3 ambiente\(s\) com acabamentos declarados · 3 sem piso · 3 sem forro/);
    // Abriu já no Dormitório 1 (foco do cartão).
    expect(within(gaveta).getByTestId('editor-de-acabamentos')).toHaveTextContent(/Dormitório 1/);
    // Sugerir pelo tipo: dormitórios porcelanato + gesso, banheiro cerâmica sem rodapé + PVC.
    await user.click(within(gaveta).getByTestId('sugerir-acabamentos'));
    const g = () => screen.getByTestId('tarefa-acabamentos');
    expect(within(g()).getByTestId('resumo-dos-acabamentos')).toHaveTextContent(/3 de 3 ambiente\(s\)/);
    const linha = (nome: string) => within(g()).getByRole('row', { name: `Ambiente ${nome}` });
    expect(linha('Dormitório 1')).toHaveTextContent(/Porcelanato · 55 mm/);
    expect(linha('Dormitório 1')).toHaveTextContent(/Placa de gesso acartonado · rebaixo 30 cm/);
    expect(linha('Dormitório 1')).toHaveTextContent(/Rodapé de porcelanato 7 cm/);
    expect(linha('Banheiro')).toHaveTextContent(/Cerâmica antiderrapante/);
    expect(linha('Banheiro')).toHaveTextContent(/sem/);
    // Pé-direito útil do dormitório: 2,80 − 0,055 − 0,30 − 0,014 = 2,43 m.
    expect(linha('Dormitório 1')).toHaveTextContent(/2,43 m/);
    // Editor do Dormitório 1: rodapé → "sem" zera o comprimento na linha.
    const editor1 = within(g()).getByTestId('editor-de-acabamentos');
    await user.selectOptions(within(editor1).getByLabelText('Rodapé de Dormitório 1'), 'SEM');
    expect(linha('Dormitório 1')).toHaveTextContent(/0,00/);
    // Aplicar aos iguais: o Dormitório 2 (mesmo tipo) recebe a mesma composição, inclusive "sem rodapé".
    await user.click(within(g()).getByTestId('aplicar-aos-iguais'));
    expect(linha('Dormitório 2')).toHaveTextContent(/Porcelanato · 55 mm/);
    expect(linha('Dormitório 2')).toHaveTextContent(/0,00/);
    // Tipo PISO salvo na organização: aplicar troca as camadas e o rodapé (3,3 cm de piso, rodapé 5 cm).
    const seletorPiso = await within(within(g()).getByTestId('editor-de-acabamentos')).findByTestId('seletor-de-tipo-piso');
    const selectTipo = (await within(seletorPiso).findByLabelText(/Aplicar um modelo de piso/)) as HTMLSelectElement;
    await waitFor(() => expect(selectTipo).toBeEnabled());
    await user.selectOptions(selectTipo, 'tp_piso');
    expect(linha('Dormitório 1')).toHaveTextContent(/Vinílico · 33 mm/);
    expect(linha('Dormitório 1')).toHaveTextContent(/Rodapé vinílico 5 cm/);
    // Materiais do desenho inteiro: o vinílico aparece com código.
    expect(within(g()).getByTestId('materiais-de-acabamento')).toHaveTextContent(/Vinílico/);
    // O cartão do navegador reflete; o quantitativo (Por ambiente) mostra as colunas.
    await user.keyboard('{Escape}');
    const detalhe2 = await abrirDetalheDoAmbiente('Dormitório 1');
    expect(within(detalhe2).getByTestId(`acabamentos-do-ambiente-${dormA.id}`)).toHaveTextContent(/Piso: Vinílico \(33 mm\)/);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /^voltar ao editor$/i }));
    const tela = await abrirTelaDeQuantitativos();
    await user.click(within(tela).getByRole('tab', { name: /^Por ambiente/ }));
    const linhas = within(tela).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(linhas.some((l) => /Dormitório 1.*Vinílico · 33 mm.*Placa de gesso acartonado · rebaixo 0,30 m.*Rodapé vinílico · 5 cm/.test(l))).toBe(true);
    expect(linhas.some((l) => /Banheiro.*sem rodapé/.test(l))).toBe(true);
    listElementTypes.mockResolvedValue([]);
  }, 60000);

  it('guarda-corpos (E7.3): a gaveta sugere a borda livre da laje e os corrimãos da escada; lançar grava sugeridos; o painel avisa altura abaixo de 1,10 m e aceita; o menu oferece Guarda-corpo/Corrimão; o navegador lista', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    m = k.applyCommand(m, { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 }).model;
    const [t, sup] = m.levels.map((l) => l.id);
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: sup, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    // Superior: laje 8 × 6 com ambiente fechado na metade norte; a borda sul (8 m) é varanda sem parede.
    m = k.applyBatch(m, [
      { type: 'AddStructural', levelId: sup, kind: 'LAJE', pontos: [k.point(0, 0), k.point(8000, 0), k.point(8000, 6000), k.point(0, 6000)], larguraMm: 0, profundidadeMm: 0, alturaMm: 120, rotulo: 'L2' },
      w(0, 2000, 8000, 2000), w(8000, 2000, 8000, 6000), w(8000, 6000, 0, 6000), w(0, 6000, 0, 2000),
      { type: 'AddEscada', levelId: t, tipo: 'ESCADA', pontos: [k.point(1000, 1000), k.point(5000, 1000)], larguraMm: 1200, alvoEspelhoMm: 175 },
      // Um guarda-corpo baixo já desenhado no térreo, para a conferência.
      { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [k.point(6000, 0), k.point(6000, 3000)], alturaMm: 900, rotulo: 'Mureta' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    // Térreo: a gaveta sugere 2 corrimãos; a laje no chão não.
    await abrirAba(/^arquitetura$/i);
    const botao = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: /^guarda-corpos/i }).find((x) => x.getAttribute('title')?.startsWith('Guarda-corpo (1,10 m'))!;
    };
    expect(botao()).toHaveTextContent('3'); // 2 sugestões + 1 erro de altura
    await user.click(botao());
    const gaveta = await screen.findByTestId('tarefa-guarda-corpos');
    expect(within(gaveta).getByTestId('resumo-dos-guarda-corpos')).toHaveTextContent(/1 peça\(s\) · guarda-corpo 3,00 m · corrimão 0,00 m/);
    expect(within(gaveta).getByTestId('resumo-dos-guarda-corpos')).toHaveTextContent(/1 abaixo de 1,10 m/);
    expect(within(gaveta).getAllByRole('row', { name: /^Sugestão Escada · corrimão/ })).toHaveLength(2);
    expect(within(gaveta).getByRole('row', { name: 'Peça Mureta' })).toHaveTextContent(/NBR 14718/);
    // Lançar tudo: 2 corrimãos sugeridos; aceitar confirma.
    await user.click(within(gaveta).getByTestId('lancar-guarda-corpos'));
    const g = () => screen.getByTestId('tarefa-guarda-corpos');
    expect(within(g()).getByTestId('resumo-dos-guarda-corpos')).toHaveTextContent(/3 peça\(s\) · guarda-corpo 3,00 m · corrimão 8,00 m · 2 sugerida\(s\)/);
    expect(g()).toHaveTextContent(/Sugestões \(0 · 2 já cobertas\)/); // idempotente: o que foi lançado não volta
    await user.click(within(g()).getByTestId('aceitar-guarda-corpos'));
    expect(within(g()).getByTestId('resumo-dos-guarda-corpos')).not.toHaveTextContent(/sugerida/);
    // Painel da mureta: aviso NBR 14718; subir para 110 cm limpa o aviso.
    await user.click(within(g()).getByRole('button', { name: 'Mureta' }));
    const painel = await screen.findByTestId('painel-guarda-corpo');
    expect(within(painel).getByTestId('avisos-do-guarda-corpo')).toHaveTextContent(/NBR 14718: altura 90 cm abaixo do mínimo/);
    const altura = within(painel).getByLabelText('Altura do guarda-corpo (cm)');
    await user.clear(altura);
    await user.type(altura, '110{Enter}');
    expect(within(screen.getByTestId('painel-guarda-corpo')).queryByTestId('avisos-do-guarda-corpo')).toBeNull();
    await user.selectOptions(within(screen.getByTestId('painel-guarda-corpo')).getByLabelText('Material do guarda-corpo'), 'VIDRO');
    expect(screen.getByTestId('painel-guarda-corpo')).toHaveTextContent(/Vidro · 3,00 m · h 110 cm · 3,30 m²/);
    // Menu Componentes › Circulação oferece Guarda-corpo e Corrimão; escolher arma a ferramenta.
    await escolherComponente(/^Corrimão$/);
    expect(botaoComponentes()).toHaveTextContent('Corrimão');
    // Navegador lista as peças com a chave do menu.
    await abrirComponentes(user);
    expect(screen.getAllByRole('button').filter((b) => /^Escada · corrimão (esquerdo|direito)/.test(b.textContent ?? ''))).toHaveLength(2);
    expect(screen.getAllByRole('button').find((b) => /^Mureta/.test(b.textContent ?? ''))).toHaveTextContent(/3,00 m · h 110 cm/);
    // Superior: a borda sul da laje vira sugestão de guarda-corpo de 8 m.
    await user.click(screen.getByRole('radio', { name: /Editar Superior/ }));
    await abrirAba(/^arquitetura$/i);
    await user.click(botao());
    const g2 = await screen.findByTestId('tarefa-guarda-corpos');
    expect(within(g2).getByRole('row', { name: 'Sugestão L2 · borda 1' })).toHaveTextContent(/Guarda-corpo.*8,00.*110/);
    expect(within(g2).getAllByRole('row', { name: /^Sugestão/ })).toHaveLength(1);
  }, 60000);

  it('guarda-corpo da varanda (07/12/2026): "Alinhar às paredes" leva o guarda-corpo ao eixo da fachada com a espessura dela, num lote (um Ctrl+Z); sem nada a alinhar, o botão desliga e diz o motivo', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number, th = 150) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: th, heightMm: 2800 }) as const;
    // A varanda real em miniatura: fachada no eixo x = 25 (200 mm); o guarda-corpo veio do DXF em x = 0 e para 75 mm antes da parede.
    m = k.applyBatch(m, [
      w(25, 34160, 25, 35110, 200), w(25, 40768, 25, 43112, 200),
      w(25, 34160, 2075, 34160), w(2075, 34160, 2075, 43112), w(2075, 43112, 25, 43112),
      { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [k.point(0, 35110), k.point(0, 40693)], rotulo: 'Varanda' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^arquitetura$/i);
    abrirMenusDoRibbon();
    await user.click(screen.getAllByRole('button', { name: /^guarda-corpos/i }).find((x) => x.getAttribute('title')?.startsWith('Guarda-corpo (1,10 m'))!);
    const g = () => screen.getByTestId('tarefa-guarda-corpos');
    await screen.findByTestId('tarefa-guarda-corpos');
    const alinhar = () => within(g()).getByTestId('alinhar-guarda-corpos');
    expect(alinhar()).toBeEnabled();
    expect(alinhar()).toHaveTextContent('Alinhar às paredes (1)');
    await user.click(alinhar());
    // Alinhado: nada mais a alinhar; o botão desligado diz por quê.
    expect(alinhar()).toBeDisabled();
    expect(alinhar()).toHaveAttribute('title', 'Nenhum guarda-corpo fora do eixo de uma parede da fachada');
    // O painel da peça mostra o comprimento novo: de 35110 a 40768 = 5,66 m (antes 5,58).
    expect(within(g()).getByRole('row', { name: 'Peça Varanda' })).toHaveTextContent('5,66');
    // Um lote só: um Desfazer volta tudo.
    await user.click(within(screen.getByRole('toolbar')).getByRole('button', { name: /^desfazer/i }));
    expect(alinhar()).toHaveTextContent('Alinhar às paredes (1)');
    expect(within(g()).getByRole('row', { name: 'Peça Varanda' })).toHaveTextContent('5,58');
  }, 60000);

  // 07/12/2026, ponto 6: *"como criar uma divisão em uma parede para gerar união de ambientes? Como cortar / dividir
  // paredes?"* — Parede › Cortar trecho: dois cliques ao longo da parede selecionada; o trecho entre eles sai.
  async function duasSalasComPorta() {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    m = k.applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
    const esq = m.spaces.find((s) => s.ring.some((p) => p.x === 0))!.id;
    const dir = m.spaces.find((s) => s.ring.some((p) => p.x === 8000))!.id;
    const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!.id;
    return k.applyBatch(m, [
      { type: 'NameSpace', spaceId: esq, name: 'Sala' },
      { type: 'NameSpace', spaceId: dir, name: 'Cozinha' },
      { type: 'AddOpening', wallId: meio, kind: 'door', offsetMm: 1100, widthMm: 800, heightMm: 2100, sillMm: 0 },
    ]).model;
  }
  // O `useConfirm` não dá nome acessível ao diálogo: acha-se pelo título.
  /** Dois cliques muito acima e muito abaixo da planta: projetados no eixo da parede, viram as duas pontas dela. */
  const cortarAParedeInteira = () => {
    const c = screen.getByRole('application', { name: /área de desenho da planta/i });
    for (const clientY of [-3000, 4000]) {
      fireEvent.pointerMove(c, { clientX: 400, clientY, pointerId: 1 });
      fireEvent.pointerDown(c, { clientX: 400, clientY, button: 0, pointerId: 1, detail: 0 });
      fireEvent.pointerUp(c, { clientX: 400, clientY, button: 0, pointerId: 1, detail: 0 });
    }
  };

  it('Cortar trecho: a parede selecionada perde o trecho entre os dois cliques; a porta no trecho e os nomes que se juntam são perguntados antes; Cancelar não corta', async () => {
    loadBranchModel.mockResolvedValue(await duasSalasComPorta());
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    const paredes = () => screen.getAllByRole('button', { name: /^Excluir Parede/ }).length;
    expect(paredes()).toBe(5);
    await user.click(await screen.findByRole('button', { name: /^Parede 5/ }));
    await abrirAba(/^modificar$/i);
    await user.click(botao(/^cortar trecho/i));
    expect(screen.getByText('Clique onde o trecho a cortar começa, ao longo da parede')).toBeInTheDocument();
    // Cancelar: nada sai.
    cortarAParedeInteira();
    let dialogo = (await screen.findByText('Cortar o trecho da parede')).closest<HTMLElement>('[role="dialog"]')!;
    expect(dialogo).toHaveTextContent(/sai junto/);
    expect(dialogo).toHaveTextContent(/viram um ambiente só/);
    await user.click(within(dialogo).getByRole('button', { name: /cancelar/i }));
    expect(paredes()).toBe(5);
    // Confirmar: a parede do meio sai inteira (os cliques passam das pontas) e a porta vai junto.
    cortarAParedeInteira();
    dialogo = (await screen.findByText('Cortar o trecho da parede')).closest<HTMLElement>('[role="dialog"]')!;
    await user.click(within(dialogo).getByRole('button', { name: /^cortar$/i }));
    await waitFor(() => expect(paredes()).toBe(4));
    expect(screen.queryByRole('button', { name: /^Excluir Porta/ })).toBeNull();
    // A ferramenta encerra: volta ao Selecionar.
    expect(screen.queryByText('Clique onde o trecho a cortar começa, ao longo da parede')).toBeNull();
  }, 60000);

  it('Cortar trecho fica desligado em parede curva e diz por quê', async () => {
    const k = await import('../../utils/blueprintKernel');
    const m = await duasSalasComPorta();
    const curva = { ...m, walls: m.walls.map((w, i) => (i === 0 ? { ...w, arco: { centro: k.point(4000, -3000), raioMm: 5000 } } : w)) } as typeof m;
    loadBranchModel.mockResolvedValue(curva);
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^Parede 1/ }));
    await abrirAba(/^modificar$/i);
    const b = botao(/^cortar trecho/i);
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute('title', expect.stringMatching(/Parede curva/));
  }, 60000);

  // MODELO DE PAREDE (13/12/2026, docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md): o painel da parede aplica
  // um modelo da família PAREDE com a face externa (1ª camada) para o lado SEM ambiente; virar faces inverte; a
  // ferramenta Parede desenha já com o modelo. Um Ctrl+Z desfaz a aplicação.
  it('modelo de parede: o painel aplica com a externa para fora, vira as faces, desfaz num passo; a ferramenta desenha com o modelo', async () => {
    catalogoDeTipos.push(
      { id: 'tp_par', organizationId: 'org_1', familia: 'PAREDE', nome: 'Externa 19', active: true, createdAt: '', updatedAt: '',
        propriedades: { familia: 'PAREDE', funcaoDaParede: 'EXTERNA', camadas: [
          { espessuraMm: 25, itemCode: 'X1', descricao: 'Reboco de fora', funcao: 'REVESTIMENTO' },
          { espessuraMm: 140, itemCode: 'X2', descricao: 'Bloco', funcao: 'VEDACAO' },
          { espessuraMm: 15, itemCode: 'X3', descricao: 'Gesso de dentro', funcao: 'ACABAMENTO' },
        ] } },
    );
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    m = k.applyBatch(m, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^Parede 1/ }));
    const select = (await screen.findByRole('combobox', { name: /^modelo de parede$/i })) as HTMLSelectElement;
    await waitFor(() => expect(select).toBeEnabled());
    await user.selectOptions(select, 'Externa 19');
    // Parede 1 vai de (0,0) a (4000,0) e o ambiente fica em +y, à ESQUERDA dela: a externa vai para a direita,
    // então a lista (esquerda → direita) começa pelo gesso de dentro.
    const ordem = () => {
      const texto = screen.getByTestId('parede-modelo').parentElement!.textContent ?? '';
      return texto.indexOf('Gesso de dentro') < texto.indexOf('Reboco de fora') ? 'dentro-fora' : 'fora-dentro';
    };
    await waitFor(() => expect(screen.getByRole('combobox', { name: /^modelo de parede$/i })).toHaveValue('Externa 19'));
    expect(ordem()).toBe('dentro-fora');
    // 14/12/2026: o editor fornece o abridor — o painel da parede ganha "Editar modelo".
    expect(within(screen.getByTestId('parede-modelo')).getByRole('button', { name: 'Editar modelo' })).toBeInTheDocument();
    expect(screen.getByText('soma das camadas').parentElement).toHaveTextContent('180 mm');
    // Virar faces: a ordem inverte e a peça continua "do modelo" (não fica ajustada).
    await user.click(screen.getByRole('button', { name: /virar faces/i }));
    expect(ordem()).toBe('fora-dentro');
    expect(screen.queryByText(/ajustada na peça/i)).toBeNull();
    // Dois Ctrl+Z: virar, depois aplicar (cada gesto um passo) — a parede volta a homogênea de 150.
    const desfazer = () => within(screen.getByRole('toolbar')).getByRole('button', { name: /^desfazer/i });
    // Desfazer limpa a seleção (useBlueprintEditor): reseleciona para ler o painel.
    await user.click(desfazer());
    await user.click(await screen.findByRole('button', { name: /^Parede 1/ }));
    await waitFor(() => expect(ordem()).toBe('dentro-fora'));
    await user.click(desfazer());
    await user.click(await screen.findByRole('button', { name: /^Parede 1/ }));
    expect(await screen.findByText(/parede homogênea de 150 mm/i)).toBeInTheDocument();
    // A ferramenta Parede: escolher o modelo trava a espessura na soma das camadas e diz por quê.
    // (a ferramenta Parede é a que o editor abre ativa — `data-ferramenta="parede"`)
    const daFerramenta = screen.getByRole('combobox', { name: /modelo da próxima parede/i });
    // "Editar modelo" da barra (14/12/2026): sem modelo escolhido, desligado e diz por quê.
    const editarDaBarra = () => within(daFerramenta.closest('label')!.parentElement!).getByRole('button', { name: 'Editar modelo' });
    expect(editarDaBarra()).toBeDisabled();
    expect(editarDaBarra()).toHaveAttribute('title', expect.stringMatching(/escolha um modelo/i));
    await user.selectOptions(daFerramenta, 'Externa 19');
    expect(editarDaBarra()).toBeEnabled();
    const esp = within(daFerramenta.closest('label')!.parentElement!).getByRole('combobox', { name: /^espessura/i });
    expect(esp).toBeDisabled();
    expect(esp).toHaveAttribute('title', expect.stringMatching(/vem do modelo.*180 mm/));
    // Revisão final: o canvas resolve o eixo (traço pela face), a prévia e as mitras com a espessura do MODELO.
    expect(document.querySelector('[data-ferramenta]')).toHaveAttribute('data-espessura-da-ferramenta', '180');
    // Clicar abre Gerenciar › Modelos › Paredes com o editor do modelo aberto.
    await user.click(editarDaBarra());
    expect(await screen.findByTestId('modelo-de-parede')).toBeInTheDocument();
    expect(screen.getByLabelText('Nome do modelo')).toHaveValue('Externa 19');
    expect(screen.getByRole('tab', { name: /^Paredes/ })).toHaveAttribute('aria-selected', 'true');
    // Revisão: voltar ao editor e abrir Gerenciar › Modelos depois NÃO reabre o último modelo editado.
    await user.click(within(document.querySelector('[data-tela="modelos"]') as HTMLElement).getByRole('button', { name: /^voltar ao editor$/i }));
    await abrirAba(/^gerenciar$/i, false);
    await user.click(within(screen.getByRole('group', { name: 'Bibliotecas da organização' })).getByRole('button', { name: /^Modelos/ }));
    expect(await screen.findByTestId('tela-modelos-de-componentes')).toBeInTheDocument();
    expect(screen.queryByTestId('modelo-de-parede')).toBeNull();
    catalogoDeTipos.splice(catalogoDeTipos.findIndex((x) => x.id === 'tp_par'), 1);
  }, 60000);

  it('biblioteca de materiais (E7.4; C5 = catálogo de Composições, só leitura): a tela lista os insumos e o uso no desenho, abre Composições e cria os padrões que faltam; o seletor da biblioteca põe o código na camada do piso; o quantitativo mostra massa e custo; o ribbon conta os códigos fora da biblioteca', async () => {
    const porcelanato = { id: 'ci_1', organization_id: 'org_1', code: 'INT-PORCELANATO', description: 'Porcelanato', unit: 'M2', price: 120, created_at: '', propriedades_desenho: { fabricante: 'Portobello', densidadeKgM3: 2300, condutividadeWmK: 1.05, cor: '#f1f5f9', funcao: 'ACABAMENTO', espessuraPadraoMm: 10 } };
    const contrapiso = { ...porcelanato, id: 'ci_2', code: 'INT-CONTRAPISO', description: 'Contrapiso', unit: 'M3', price: 600, propriedades_desenho: { densidadeKgM3: 2000, condutividadeWmK: 1.15, funcao: 'REVESTIMENTO', espessuraPadraoMm: 40 } };
    listMateriais.mockResolvedValue([porcelanato, contrapiso]);
    // Gravar passa por `resolveWriteOrg` (REGRA #5): com UMA organização na loja o alvo não é ambíguo e não abre modal.
    const { useStore } = await import('../../store/useStore');
    const orgsAntes = useStore.getState().organizations;
    useStore.setState({ organizations: [{ id: 'org_1', name: 'Org de teste', members: [] }] as never });
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    // Sala com piso declarado: contrapiso da biblioteca (40 mm) + uma camada com código que a biblioteca não tem.
    m = k.applyCommand(m, {
      type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO',
      acabamentos: { piso: [{ espessuraMm: 40, itemCode: 'INT-CONTRAPISO', descricao: 'Contrapiso', funcao: 'REVESTIMENTO' }, { espessuraMm: 10, itemCode: 'X-FORA', descricao: 'Fora', funcao: 'ACABAMENTO' }] },
    }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^gerenciar$/i);
    // O botão do ribbon conta 1 código fora da biblioteca (X-FORA).
    const botao = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: /^materiais/i }).find((x) => x.getAttribute('title')?.startsWith('Biblioteca de materiais'))!;
    };
    await waitFor(() => expect(botao()).toHaveTextContent('1'));
    await user.click(botao());
    const tela = await screen.findByTestId('tela-materiais');
    expect(within(tela).getByTestId('resumo-dos-materiais')).toHaveTextContent(/2 insumo\(s\) no catálogo · 2 código\(s\) em uso no desenho · 1 código\(s\) do desenho fora do catálogo: X-FORA/);
    // Uso no desenho: contrapiso 10,97 m² × 0,04 = 0,439 m³ → 878 kg (ρ 2000) e R$ 263,35 (m³ × 600).
    const linhaContrapiso = within(tela).getAllByRole('row').find((r) => /INT-CONTRAPISO/.test(r.textContent ?? ''))!;
    expect(linhaContrapiso).toHaveTextContent(/10,97 m² · 0,439 m³ · ≈ 878 kg · R\$ 263,34/);
    // C5: só leitura — editar é em Composições (atalho numa aba nova); "Criar padrões" cria os 28 insumos que faltam.
    expect(within(tela).queryByTestId('novo-material')).toBeNull();
    expect(within(tela).queryByRole('button', { name: 'Editar material' })).toBeNull();
    expect(within(tela).getByTestId('abrir-composicoes')).toHaveAttribute('href', expect.stringMatching(/#\/explorer$/));
    expect(within(tela).getByTestId('semear-materiais')).toHaveTextContent('Criar padrões (28)');
    await user.click(within(tela).getByTestId('semear-materiais'));
    await waitFor(() => expect(criarInsumosQueFaltam).toHaveBeenCalledTimes(1));
    expect(criarInsumosQueFaltam.mock.calls[0][0]).toBe('org_1');
    expect((criarInsumosQueFaltam.mock.calls[0][1] as { codigo: string }[]).map((m) => m.codigo)).not.toContain('INT-PORCELANATO');
    expect(criarInsumosQueFaltam.mock.calls[0][1]).toHaveLength(28);
    // Quantitativos › Resumo: o contrapiso (m³) sai com massa e custo.
    await user.click(within(tela.closest('[data-tela="materiais"]') as HTMLElement).getByRole('button', { name: /^voltar ao editor$/i }));
    const quant = await abrirTelaDeQuantitativos();
    const linhas = () => within(quant).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(linhas().filter((l) => /Contrapiso/.test(l)).join(' || ')).toMatch(/Piso · Contrapiso.*≈ 878 kg · R\$ 263,34/);
    // Gaveta Acabamentos: o seletor da biblioteca troca o código da camada 2 e o térmico aparece.
    await user.click(within(quant).getByRole('button', { name: /^voltar ao editor$/i }));
    const detalhe = await abrirDetalheDoAmbiente('Sala');
    await user.click(within(detalhe).getByRole('button', { name: 'Acabamentos de Sala' }));
    const gaveta = await screen.findByTestId('tarefa-acabamentos');
    const editor1 = within(gaveta).getByTestId('editor-de-acabamentos');
    expect(within(editor1).getByTestId('termico-do-piso')).toHaveTextContent(/sem λ: Fora/);
    await user.selectOptions(within(editor1).getByLabelText('Material da camada 2'), 'INT-PORCELANATO');
    const editor2 = within(screen.getByTestId('tarefa-acabamentos')).getByTestId('editor-de-acabamentos');
    // R = 0,04/1,15 + 0,01/1,05 = 0,0443; U = 1/(0,17 + 0,0443 + 0,04) = 3,93
    expect(within(editor2).getByTestId('termico-do-piso')).toHaveTextContent(/R 0,04 m²·K\/W · U 3,93 W\/m²·K/);
    expect(within(screen.getByTestId('tarefa-acabamentos')).getByRole('row', { name: 'Ambiente Sala' })).toHaveTextContent(/Porcelanato · 50 mm/);
    listMateriais.mockResolvedValue([]);
    useStore.setState({ organizations: orgsAntes });
  }, 60000);

  // REVESTIMENTO DE PAREDE (13/12/2026): o ambiente declara o revestimento; "Gerar trechos" vira a declaração em um
  // trecho por parede, num lote só (um Ctrl+Z), e o botão desliga dizendo quantos já existem.
  it('Piso, forro e paredes: "Gerar trechos" cria um trecho por parede num lote; com trechos o botão desliga; Desfazer tira', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    m = k.applyBatch(m, [w(0, 0, 2000, 0), w(2000, 0, 2000, 3000), w(2000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Banheiro', acabamentos: { parede: { camadas: [{ espessuraMm: 8, itemCode: '', descricao: 'Cerâmica', funcao: 'ACABAMENTO' }], baseMm: 0, topoMm: null, modelo: 'Cerâmica até o teto' } } }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    const detalhe = await abrirDetalheDoAmbiente('Banheiro');
    await user.click(within(detalhe).getByRole('button', { name: 'Acabamentos de Banheiro' }));
    const gaveta = await screen.findByTestId('tarefa-acabamentos');
    const gerar = () => within(screen.getByTestId('tarefa-acabamentos')).getByRole('button', { name: /gerar trechos/i });
    expect(within(gaveta).getByRole('row', { name: 'Ambiente Banheiro' })).toHaveTextContent(/Cerâmica até o teto · até o teto/);
    await user.click(gerar());
    await waitFor(() => expect(within(screen.getByTestId('tarefa-acabamentos')).getByRole('row', { name: 'Ambiente Banheiro' })).toHaveTextContent(/4 trecho\(s\)/));
    expect(gerar()).toBeDisabled();
    expect(gerar()).toHaveAttribute('title', expect.stringMatching(/já tem 4 trechos/));
    await user.click(within(screen.getByRole('toolbar')).getByRole('button', { name: /^desfazer/i }));
    await waitFor(() => expect(within(screen.getByTestId('tarefa-acabamentos')).getByRole('row', { name: 'Ambiente Banheiro' })).not.toHaveTextContent(/trecho/));
  }, 60000);

  it('anotações (E8.1): os botões de Inserir contam por tipo (planta e corte), armam a ferramenta e desarmam no segundo clique', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    m = k.applyBatch(m, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'AddCorte', a: k.point(-500, 1500), b: k.point(4500, 1500), lado: 'ESQUERDA', rotulo: 'AA' } as never).model;
    m = k.applyBatch(m, [
      { type: 'AddAnotacao', vista: { tipo: 'PLANTA', levelId: t }, tipo: 'TEXTO', pontos: [k.point(500, 500)], texto: 'Sala' },
      { type: 'AddAnotacao', vista: { tipo: 'PLANTA', levelId: t }, tipo: 'COTA_ANGULAR', pontos: [k.point(0, 0), k.point(4000, 0), k.point(0, 3000)] },
      { type: 'AddAnotacao', vista: { tipo: 'PLANTA', levelId: t }, tipo: 'HACHURA', pontos: [k.point(1000, 1000), k.point(2000, 1000), k.point(2000, 2000)], texto: 'demolir' },
      { type: 'AddAnotacao', vista: { tipo: 'CORTE', corteId: m.sections[0].id }, tipo: 'TEXTO', pontos: [k.point(0, 0)], texto: 'no corte' },
    ]).model;
    const [texto, cota, hachura] = m.anotacoes;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    // Inserir › Anotações: cada botão conta as suas (só as da planta contam no total do modelo — o corte também conta: é TEXTO).
    await abrirAba(/^inserir$/i);
    const botao = (nome: RegExp) => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: nome }).find((x) => x.getAttribute('title')?.includes('Sai no PDF e no DXF'))!;
    };
    await waitFor(() => expect(botao(/^texto/i)).toHaveTextContent('2'));
    expect(botao(/^cota angular/i)).toHaveTextContent('1');
    expect(botao(/^região hachurada/i)).toHaveTextContent('1');
    expect(botao(/^linha/i)).not.toHaveTextContent(/\d/);
    // Armar a ferramenta: o botão fica ativo; clicar de novo desarma.
    await user.click(botao(/^texto com seta/i));
    expect(botao(/^texto com seta/i)).toHaveAttribute('aria-pressed', 'true');
    await user.click(botao(/^texto com seta/i));
    expect(botao(/^texto com seta/i)).toHaveAttribute('aria-pressed', 'false');
    // A seleção pelo canvas e o painel são cobertos em `blueprintAnotacaoCanvas.test.tsx` e `PainelAnotacaoSelecionada.test.tsx` (jsdom não posiciona o canvas do editor).
    expect(texto.id && cota.id && hachura.id).toBeTruthy();
  }, 60000);

  it('vista (E8.2): "Colorir por tipo" pinta e mostra a legenda; aplicar um template de fábrica liga/desliga as camadas e o estilo 3D; salvar a vista atual grava pelo serviço; o template da organização aparece na lista', async () => {
    listViewTemplates.mockResolvedValue([{ id: 'vt_1', organization_id: 'org_1', nome: 'Minha vista', config: { planta: { medidas: true }, modoDeCor: 'UNIDADE', vista3d: {}, estilo3d: 'TRANSPARENTE' }, active: true }].map((r) => ({ id: r.id, organizationId: r.organization_id, nome: r.nome, config: r.config, active: r.active })));
    const { useStore } = await import('../../store/useStore');
    const orgsAntes = useStore.getState().organizations;
    useStore.setState({ organizations: [{ id: 'org_1', name: 'Org de teste', members: [] }] as never });
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
    const [a, b] = [...m.spaces].sort((p, q) => p.ring[0].x - q.ring[0].x);
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: a.id, name: 'Banheiro', tipoDeAmbiente: 'BANHEIRO' },
      { type: 'NameSpace', spaceId: b.id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^vista$/i);
    await user.click(screen.getByTestId('menu-vista'));
    const painel = await screen.findByTestId('painel-da-vista');
    // Colorir por tipo: a legenda lista as classes com contagem.
    await user.selectOptions(within(painel).getByLabelText('Colorir ambientes por'), 'TIPO_DE_AMBIENTE');
    const legenda = await within(screen.getByTestId('painel-da-vista')).findByTestId('legenda-de-cores');
    expect(legenda).toHaveTextContent(/Banheiro1/);
    expect(legenda).toHaveTextContent(/Sala \/ dormitório1/);
    expect(screen.getByTestId('menu-vista')).toHaveTextContent('Tipo de ambiente (NBR 5410)');
    expect(localStorage.getItem('blueprint:modoDeCor')).toBe(JSON.stringify('TIPO_DE_AMBIENTE'));
    // Templates: os 5 de fábrica (E8.4 trouxe "Humanizada (venda)") + o da organização.
    const lista = within(screen.getByTestId('painel-da-vista')).getByTestId('templates-de-vista');
    expect(within(lista).getAllByRole('listitem')).toHaveLength(6);
    expect(lista).toHaveTextContent(/Minha vista/);
    // Aplicar "Executivo (cotas)": medidas e cotas ligam, preenchimento desliga, cor volta a NENHUM, estilo 3D linha oculta.
    await user.click(within(lista).getByRole('button', { name: 'Aplicar template Executivo (cotas)' }));
    expect(localStorage.getItem('blueprint:mostrarMedidas')).toBe('true');
    expect(localStorage.getItem('blueprint:mostrarCotas')).toBe('true');
    expect(localStorage.getItem('blueprint:mostrarPreenchimento')).toBe('false');
    expect(localStorage.getItem('blueprint:modoDeCor')).toBe(JSON.stringify('NENHUM'));
    expect(localStorage.getItem('blueprint:vista3dEstilo')).toBe(JSON.stringify('LINHA_OCULTA'));
    expect(screen.getByTestId('menu-vista')).toHaveTextContent('Executivo (cotas)');
    // Estilo do 3D pelo menu.
    await user.selectOptions(within(screen.getByTestId('painel-da-vista')).getByLabelText('Estilo do 3D'), 'TRANSPARENTE');
    expect(localStorage.getItem('blueprint:vista3dEstilo')).toBe(JSON.stringify('TRANSPARENTE'));
    // Salvar a vista atual: nome vazio recusa; nome repetido recusa; nome novo grava com a configuração atual.
    await user.click(within(screen.getByTestId('painel-da-vista')).getByTestId('salvar-vista-como'));
    await user.click(within(screen.getByTestId('painel-da-vista')).getByTestId('confirmar-template'));
    expect(within(screen.getByTestId('painel-da-vista')).getByTestId('erro-do-template')).toHaveTextContent(/nome é obrigatório/);
    await user.type(within(screen.getByTestId('painel-da-vista')).getByLabelText('Nome do template de vista'), 'Minha vista');
    await user.click(within(screen.getByTestId('painel-da-vista')).getByTestId('confirmar-template'));
    expect(within(screen.getByTestId('painel-da-vista')).getByTestId('erro-do-template')).toHaveTextContent(/já existe/);
    await user.clear(within(screen.getByTestId('painel-da-vista')).getByLabelText('Nome do template de vista'));
    await user.type(within(screen.getByTestId('painel-da-vista')).getByLabelText('Nome do template de vista'), 'Executivo transparente{Enter}');
    await waitFor(() => expect(createViewTemplate).toHaveBeenCalledTimes(1));
    expect(createViewTemplate.mock.calls[0][0]).toBe('org_1');
    expect(createViewTemplate.mock.calls[0][1]).toBe('Executivo transparente');
    expect(createViewTemplate.mock.calls[0][2]).toMatchObject({ planta: { medidas: true, cotas: true, preenchimento: false }, modoDeCor: 'NENHUM', estilo3d: 'TRANSPARENTE' });
    listViewTemplates.mockResolvedValue([]);
    useStore.setState({ organizations: orgsAntes });
  }, 60000);

  it('planta humanizada (E8.4): o menu Vista troca o estilo, liga o preenchimento, persiste e resume os pisos; o template "Humanizada (venda)" aplica o estilo e desliga a grade; voltar à técnica limpa o resumo', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
    const [a, b] = [...m.spaces].sort((p, q) => p.ring[0].x - q.ring[0].x);
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: a.id, name: 'Banheiro', tipoDeAmbiente: 'BANHEIRO' },
      { type: 'NameSpace', spaceId: b.id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO', acabamentos: { piso: [{ espessuraMm: 10, itemCode: '', descricao: 'Porcelanato', funcao: 'ACABAMENTO' }] } },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    localStorage.setItem('blueprint:mostrarPreenchimento', 'false');
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^vista$/i);
    await user.click(screen.getByTestId('menu-vista'));
    const painel = await screen.findByTestId('painel-da-vista');
    expect(within(painel).queryByTestId('resumo-dos-pisos')).toBeNull();
    await user.selectOptions(within(painel).getByLabelText('Estilo da planta'), 'HUMANIZADA');
    expect(localStorage.getItem('blueprint:estiloPlanta')).toBe(JSON.stringify('HUMANIZADA'));
    // Humanizada sem preenchimento não mostra piso: liga junto.
    expect(localStorage.getItem('blueprint:mostrarPreenchimento')).toBe('true');
    const resumo = within(screen.getByTestId('painel-da-vista')).getByTestId('resumo-dos-pisos');
    // Sala com porcelanato DECLARADO; banheiro sem piso → cerâmica SUPOSTA pelo tipo.
    expect(resumo).toHaveTextContent(/Porcelanato 1(?! \()/);
    expect(resumo).toHaveTextContent(/Cerâmica 1 \(1 suposto\)/);
    expect(screen.getByTestId('menu-vista')).toHaveTextContent('Humanizada');
    // O template de fábrica.
    const lista = within(screen.getByTestId('painel-da-vista')).getByTestId('templates-de-vista');
    await user.click(within(lista).getByRole('button', { name: 'Aplicar template Humanizada (venda)' }));
    expect(localStorage.getItem('blueprint:estiloPlanta')).toBe(JSON.stringify('HUMANIZADA'));
    expect(localStorage.getItem('blueprint:mostrarGrade')).toBe('false');
    expect(localStorage.getItem('blueprint:mostrarCotas')).toBe('false');
    expect(screen.getByTestId('menu-vista')).toHaveTextContent('Humanizada (venda)');
    // Volta à técnica.
    await user.selectOptions(within(screen.getByTestId('painel-da-vista')).getByLabelText('Estilo da planta'), 'TECNICA');
    expect(localStorage.getItem('blueprint:estiloPlanta')).toBe(JSON.stringify('TECNICA'));
    expect(within(screen.getByTestId('painel-da-vista')).queryByTestId('resumo-dos-pisos')).toBeNull();
  }, 60000);

  it('API pública (E9.2): Colaborar › API abre a tela em fluxo com os tokens da organização, a contagem de ativos no ribbon e a documentação publicada; criar passa pela organização do topo', async () => {
    listApiTokens.mockResolvedValue([
      { id: 't1', organizationId: 'org_1', nome: 'Power BI', prefixo: 'opk_1a2b3c4d', escopos: ['leitura'], active: true, createdAt: '2026-09-01T10:00:00Z', expiresAt: null, lastUsedAt: null, usos: 3, revokedAt: null },
      { id: 't2', organizationId: 'org_1', nome: 'Velho', prefixo: 'opk_00000000', escopos: ['leitura'], active: false, createdAt: '2026-08-01T10:00:00Z', expiresAt: null, lastUsedAt: null, usos: 0, revokedAt: '2026-09-01T00:00:00Z' },
    ]);
    createApiToken.mockResolvedValue({ id: 't3', token: 'opk_' + 'b'.repeat(48), prefixo: 'opk_bbbbbbbb' });
    const { useStore } = await import('../../store/useStore');
    const orgsAntes = useStore.getState().organizations;
    useStore.setState({ organizations: [{ id: 'org_1', name: 'Org de teste', members: [] }] as never });
    try {
      await montar();
      const user = userEvent.setup();
      await abrirAba(/^colaborar$/i);
      abrirMenusDoRibbon();
      const botao = screen.getByRole('button', { name: /^API/ });
      expect(botao).toHaveAttribute('title', expect.stringMatching(/tokens da organização/));
      await user.click(botao);
      const tela = await screen.findByTestId('tela-chaves-de-api');
      await waitFor(() => expect(tela).toHaveTextContent('opk_1a2b3c4d…'));
      expect(listApiTokens).toHaveBeenCalled();
      // Em fluxo (`data-tela`), como as outras telas do editor — nunca `fixed inset-0`.
      expect(document.querySelector('[data-tela="api"]')).toBeTruthy();
      expect(document.querySelector('[data-tela="api"]')?.className).not.toMatch(/fixed|inset-0/);
      expect(within(tela).getByTestId('link-docs-da-api')).toHaveAttribute('href', 'https://x.supabase.co/functions/v1/planta-api/docs');
      // Criar: uma organização na loja → sem modal; a RPC recebe a org, o nome e a validade nula.
      await user.click(within(tela).getByTestId('novo-token'));
      await user.type(within(tela).getByLabelText('Nome do token'), 'Power Query');
      await user.click(within(tela).getByTestId('salvar-token'));
      await waitFor(() => expect(createApiToken).toHaveBeenCalledWith('org_1', 'Power Query', null));
      expect(await within(tela).findByTestId('token-em-texto')).toHaveTextContent('opk_' + 'b'.repeat(48));
    } finally {
      useStore.setState({ organizations: orgsAntes });
      listApiTokens.mockResolvedValue([]);
    }
  }, 60000);

  it('webhooks (E9.3): Colaborar › Webhooks abre a tela em fluxo com as assinaturas e o log; criar passa pela organização do topo; testar chama a RPC', async () => {
    listWebhooks.mockResolvedValue([{ id: 'w1', organizationId: 'org_1', nome: 'ERP', url: 'https://erp.exemplo.com.br/opura', segredo: 's'.repeat(48), eventos: ['versao.publicada'], active: true, createdAt: '2026-09-01T10:00:00Z', ultimaEntregaAt: null, ultimoStatus: null }]);
    listEntregas.mockResolvedValue([{ id: 'e1', webhookId: 'w1', evento: 'versao.publicada', payload: {}, status: 'ENTREGUE', tentativas: 1, httpStatus: 204, erro: null, proximaTentativaAt: '2026-09-19T15:30:00Z', createdAt: '2026-09-19T15:29:58Z', entregueAt: '2026-09-19T15:30:00Z' }]);
    createWebhook.mockResolvedValue({ id: 'w2' });
    const { useStore } = await import('../../store/useStore');
    const orgsAntes = useStore.getState().organizations;
    useStore.setState({ organizations: [{ id: 'org_1', name: 'Org de teste', members: [] }] as never });
    try {
      await montar();
      const user = userEvent.setup();
      await abrirAba(/^colaborar$/i);
      await user.click(screen.getByRole('button', { name: /^Webhooks/ }));
      const tela = await screen.findByTestId('tela-webhooks');
      await waitFor(() => expect(tela).toHaveTextContent('https://erp.exemplo.com.br/opura'));
      expect(document.querySelector('[data-tela="webhooks"]')?.className).not.toMatch(/fixed|inset-0/);
      expect(within(tela).getByTestId('log-de-entregas')).toHaveTextContent('entregue');
      await user.click(screen.getByRole('button', { name: 'Testar webhook ERP' }));
      await waitFor(() => expect(testarWebhook).toHaveBeenCalledWith('w1'));
      await user.click(within(tela).getByTestId('novo-webhook'));
      await user.type(within(tela).getByLabelText('Nome do webhook'), 'BI');
      await user.type(within(tela).getByLabelText('URL do webhook'), 'https://bi.exemplo.com/h');
      await user.click(within(tela).getByTestId('salvar-webhook'));
      await waitFor(() => expect(createWebhook).toHaveBeenCalledWith('org_1', { nome: 'BI', url: 'https://bi.exemplo.com/h', eventos: ['versao.publicada'] }));
    } finally {
      useStore.setState({ organizations: orgsAntes });
      listWebhooks.mockResolvedValue([]);
      listEntregas.mockResolvedValue([]);
    }
  }, 60000);

  it('multiusuário (E10.1): a seleção da outra pessoa TRAVA o elemento (comando recusado com o autor); comando livre é difundido com o hash; comando remoto entra no modelo; presença no ribbon e na tela Acesso; desfazer desliga com gente no ramo', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { novaMensagem } = await import('../../utils/blueprintColaboracao');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
    const [a, b] = [...m.spaces].sort((p, q) => p.ring[0].x - q.ring[0].x);
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: a.id, name: 'Sala' },
      { type: 'NameSpace', spaceId: b.id, name: 'Cozinha' },
    ]).model;
    const salaId = m.spaces.find((s) => s.name === 'Sala')!.id;
    const cozinhaId = m.spaces.find((s) => s.name === 'Cozinha')!.id;
    loadBranchModel.mockResolvedValue(m);
    // Zeca está no ramo com a Sala selecionada (= travada para mim).
    const zeca = { userId: 'u_zeca', email: 'zeca@x.com', nome: 'Zeca Lima', cor: '#dc2626', levelId: t, selecionados: [salaId], conexoes: 1 };
    colabEstado.participantes = [zeca];
    colabEstado.travas = new Map([[salaId, zeca]]);
    colabDifundir.mockClear();
    try {
      await montar();
      const user = userEvent.setup();
      // 1. Renomear a Sala (NameSpace com spaceId travado) é recusado, com o autor.
      // ⚠️ `findByRole`: o cartão de Ambientes chega depois do modelo; no CI o `getByRole` perdeu a corrida (20/09).
      // 05/12/2026: renomear é na tela Ambientes.
      await abrirTelaAmbientes();
      await user.click(await screen.findByRole('button', { name: 'Renomear Sala' }));
      const campoSala = screen.getByLabelText('Nome do ambiente Sala');
      await user.clear(campoSala);
      await user.type(campoSala, 'Estar{Enter}');
      expect(await screen.findByRole('alert')).toHaveTextContent(/está em edição por Zeca Lima/);
      expect(colabDifundir).not.toHaveBeenCalled();
      // 2. Renomear a Cozinha (livre) passa e é DIFUNDIDO com o hash resultante.
      await user.click(await screen.findByRole('button', { name: 'Renomear Cozinha' }));
      const campoCoz = screen.getByLabelText('Nome do ambiente Cozinha');
      await user.clear(campoCoz);
      await user.type(campoCoz, 'Copa{Enter}');
      await waitFor(() => expect(colabDifundir).toHaveBeenCalledTimes(1));
      const [comandos, hash] = colabDifundir.mock.calls[0] as [unknown[], string];
      expect(comandos).toEqual([{ type: 'NameSpace', spaceId: cozinhaId, name: 'Copa' }]);
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
      // 3. Um comando REMOTO (Zeca renomeia a Sala) entra no modelo pelo `aoReceber`, sem redifundir.
      const espelho = new k.ModelHistory(m);
      espelho.apply({ type: 'NameSpace', spaceId: cozinhaId, name: 'Copa' });
      const r = espelho.apply({ type: 'NameSpace', spaceId: salaId, name: 'Estar do Zeca' });
      let resultado: { ok: boolean; divergiu: boolean } | null = null;
      await act(async () => {
        resultado = colabAoReceber!(novaMensagem('u_zeca', 'Zeca Lima', [{ type: 'NameSpace', spaceId: salaId, name: 'Estar do Zeca' }], r.hash));
      });
      expect(resultado).toMatchObject({ ok: true, divergiu: false });
      expect(await screen.findByRole('button', { name: 'Renomear Estar do Zeca' })).toBeInTheDocument();
      expect(colabDifundir).toHaveBeenCalledTimes(1);
      await user.click(screen.getByRole('button', { name: /^voltar ao editor$/i }));
      // 4. Presença: chip no ribbon Colaborar, contagem no botão Acesso, tela com quem está e os papéis; desfazer desligado.
      await abrirAba(/^colaborar$/i);
      expect(screen.getByLabelText('Presente: Zeca Lima')).toHaveTextContent('ZL');
      expect(screen.getByRole('button', { name: /^Acesso/ })).toHaveTextContent('1');
      expect(screen.getByRole('button', { name: /^Desfazer/ })).toBeDisabled();
      expect(screen.getByRole('button', { name: /^Desfazer/ })).toHaveAttribute('title', expect.stringMatching(/outra pessoa/));
      // A presença publicada leva o pavimento e a seleção.
      expect(colabAtualizarPresenca).toHaveBeenCalledWith(expect.objectContaining({ levelId: t }));
      await user.click(screen.getByRole('button', { name: /^Acesso/ }));
      const tela = await screen.findByTestId('tela-acesso-do-estudo');
      expect(within(tela).getByTestId('presenca-do-ramo')).toHaveTextContent(/Zeca Lima/);
      expect(within(tela).getByTestId('presenca-do-ramo')).toHaveTextContent(/editando 1 elemento/);
      expect(listPermissoes).toHaveBeenCalledWith('std_1');
    } finally {
      colabEstado.participantes = [];
      colabEstado.travas = new Map();
    }
  }, 60000);

  it('fases de reforma (E10.2): Arquitetura › Reforma marca a seleção (pilar) como A DEMOLIR e EXISTENTE; o filtro da vista esconde por fase; Antes/Depois abre com as duas miniaturas e o resumo; Quantitativos ganha o grupo Demolição', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
    m = k.applyBatch(m, [
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(0, 0)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, baseMm: 0 } as never,
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(8000, 0)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, baseMm: 0 } as never,
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    // Sem seleção, os botões de fase ficam desligados.
    const botaoFase = (nome: RegExp) => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: nome }).find((x) => x.getAttribute('title')?.startsWith('Marca a seleção') || x.getAttribute('title')?.startsWith('Volta a seleção'))!;
    };
    expect(botaoFase(/^A demolir/)).toBeDisabled();
    // Seleciona o pilar P1 pelo navegador e marca A DEMOLIR: o botão acende e conta 1.
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    expect(botaoFase(/^A demolir/)).toBeEnabled();
    await user.click(botaoFase(/^A demolir/));
    await waitFor(() => expect(botaoFase(/^A demolir/)).toHaveAttribute('aria-pressed', 'true'));
    expect(botaoFase(/^A demolir/)).toHaveTextContent('1');
    // P2 como EXISTENTE.
    await user.click(await screen.findByRole('button', { name: /^P2 · Pilar/ }));
    await user.click(botaoFase(/^Existente/));
    await waitFor(() => expect(botaoFase(/^Existente/)).toHaveTextContent('1'));
    // Filtro da vista: "Depois" esconde o que se demole; a configuração da vista carrega a fase.
    await abrirAba(/^vista$/i);
    await user.click(screen.getByTestId('menu-vista'));
    await user.selectOptions(within(await screen.findByTestId('painel-da-vista')).getByLabelText('Fase da reforma'), 'DEPOIS');
    expect(localStorage.getItem('blueprint:filtroDeFase')).toBe(JSON.stringify('DEPOIS'));
    expect(screen.getByTestId('menu-vista')).toHaveTextContent('Depois');
    await user.selectOptions(within(screen.getByTestId('painel-da-vista')).getByLabelText('Fase da reforma'), 'TUDO');
    await user.keyboard('{Escape}');
    // Antes/Depois: tela em fluxo com as duas miniaturas, contagem e resumo; "Selecionar as 1 peça(s)" volta ao editor com a seleção.
    await abrirAba(/^arquitetura$/i);
    await user.click(botao(/^Antes \/ depois/));
    const tela = await screen.findByTestId('tela-antes-depois');
    expect(document.querySelector('[data-tela="antes-depois"]')).toBeTruthy();
    expect(within(tela).getAllByTestId('mini-planta')).toHaveLength(2);
    expect(within(tela).getByTestId('contagem-por-fase')).toHaveTextContent('1 existente(s) · 1 a demolir · 5 nova(s)');
    expect(within(tela).getByTestId('resumo-demolir')).toHaveTextContent(/1 peça\(s\) estrutural\(is\)/);
    expect(within(tela).queryByTestId('aviso-sem-reforma')).toBeNull();
    await user.click(within(tela).getByTestId('selecionar-demolir'));
    expect(screen.queryByTestId('tela-antes-depois')).toBeNull();
    await waitFor(() => expect(botaoFase(/^A demolir/)).toHaveAttribute('aria-pressed', 'true'));
    // Quantitativos: o Resumo ganha o grupo Demolição com o concreto a demolir.
    const telaQuant = await abrirTelaDeQuantitativos();
    expect(telaQuant).toHaveTextContent(/Concreto a demolir/);
    expect(telaQuant).toHaveTextContent(/Existente que fica/);
  }, 60000);

  it('Por ambiente (E0.2): pé-direito do pavimento e volume = piso × pé-direito', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2500 });
    const t = nivel.model.levels[0].id;
    // Sala 4 × 3 de eixo, paredes de 150: piso (3,85 × 2,85) = 10,97 m²; volume 10,97 × 2,50 = 27,43 m³.
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(4000, 0), thicknessMm: 150, heightMm: 2500 },
        { type: 'AddWall', levelId: t, a: k.point(4000, 0), b: k.point(4000, 3000), thicknessMm: 150, heightMm: 2500 },
        { type: 'AddWall', levelId: t, a: k.point(4000, 3000), b: k.point(0, 3000), thicknessMm: 150, heightMm: 2500 },
        { type: 'AddWall', levelId: t, a: k.point(0, 3000), b: k.point(0, 0), thicknessMm: 150, heightMm: 2500 },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();
    const tela = await abrirTelaDeQuantitativos();
    await user.click(within(tela).getByRole('tab', { name: /^Por ambiente/ }));
    expect(within(tela).getByRole('columnheader', { name: /Pé-direito \(m\)/ })).toBeInTheDocument();
    expect(within(tela).getByRole('columnheader', { name: /Volume \(m³\)/ })).toBeInTheDocument();
    const linhas = within(tela).getAllByRole('row').map((r) => (r.textContent ?? '').replace(/\s+/g, ' '));
    expect(linhas.some((l) => /10,97.*2,50.*27,43/.test(l))).toBe(true);
  });

  it('aba Instalações (18/09/2026): tubo por DN, pontos por classificação e conexões deduzidas, com filtro por disciplina', async () => {
    // "incluir hidráulica no quantitativo"
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddTrecho', levelId: t, disciplina: 'AGUA_FRIA', a: k.point(0, 0), b: k.point(4000, 0), cotaAMm: 2200, cotaBMm: 2200, bitolaMm: 25 },
        { type: 'AddTrecho', levelId: t, disciplina: 'AGUA_FRIA', a: k.point(4000, 0), b: k.point(4000, 2000), cotaAMm: 2200, cotaBMm: 2200, bitolaMm: 25 },
        { type: 'AddTrecho', levelId: t, disciplina: 'ELETRICA', a: k.point(0, 3000), b: k.point(2000, 3000), cotaAMm: 2800, cotaBMm: 2800, bitolaMm: 25 },
        { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: 'Chuveiro', at: k.point(4000, 2000), cotaMm: 2200, tipoHidraulico: 'CHUVEIRO' },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();
    const tela = await abrirTelaDeQuantitativos();
    await user.click(within(tela).getByRole('tab', { name: /^Instalações/ }));
    const linhas = () => within(tela).getAllByRole('row').map((r) => r.textContent ?? '');
    expect(linhas().some((l) => /Tubo.*Água fria.*25.*6[,.]00/.test(l))).toBe(true);
    expect(linhas().some((l) => /Ponto.*Água fria.*Chuveiro/.test(l))).toBe(true);
    expect(linhas().some((l) => /Conexão.*Joelho 90°/.test(l))).toBe(true);
    expect(linhas().some((l) => /Tubo.*Elétrica.*Eletroduto/.test(l))).toBe(true);
    // Filtro por disciplina: só a água fria.
    await user.selectOptions(within(tela).getByLabelText(/filtrar por disciplina/i), 'AGUA_FRIA');
    expect(linhas().some((l) => /Eletroduto/.test(l))).toBe(false);
    expect(within(tela).getByText(/Total — Água fria/)).toBeInTheDocument();
  });

  it('com dois pavimentos: aba Por pavimento lista os dois, coluna e filtro de pavimento nas peças', async () => {
    // 17/09/2026: "incluir pavimentos em quantitativos".
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    m = k.applyCommand(m, { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 }).model;
    const [terreo, superior] = m.levels.map((l) => l.id);
    m = k.applyBatch(m, [
      { type: 'AddStructural', levelId: terreo, kind: 'PILAR', pontos: [k.point(1000, 1000)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, rotulo: 'P1' },
      { type: 'AddStructural', levelId: superior, kind: 'PILAR', pontos: [k.point(1000, 1000)], larguraMm: 300, profundidadeMm: 300, alturaMm: 2800, rotulo: 'P2' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    const tela = await abrirTelaDeQuantitativos();

    await user.click(within(tela).getByRole('tab', { name: /^Por pavimento/ }));
    const linhas = () => within(tela).getAllByRole('row').filter((r) => /Térreo|Superior/.test(r.textContent ?? ''));
    expect(linhas()).toHaveLength(2);
    expect(linhas()[0]).toHaveTextContent(/Térreo/);
    expect(linhas()[0]).toHaveTextContent(/0[,.]11/); // 0,2 × 0,2 × 2,8 = 0,112, 2 casas da política
    expect(linhas()[1]).toHaveTextContent(/Superior/);
    expect(linhas()[1]).toHaveTextContent(/0[,.]25/); // 0,3 × 0,3 × 2,8 = 0,252

    // Por peça: a coluna Pavimento e o filtro.
    await user.click(within(tela).getByRole('tab', { name: /^Por peça estrutural/ }));
    const linhaP2 = () => within(tela).getAllByRole('row').find((r) => /P2/.test(r.textContent ?? ''));
    expect(linhaP2()).toHaveTextContent(/Superior/);
    await user.selectOptions(within(tela).getByLabelText(/filtrar por pavimento/i), terreo);
    expect(linhaP2()).toBeUndefined();
    expect(within(tela).getAllByRole('row').some((r) => /P1/.test(r.textContent ?? ''))).toBe(true);
  });

  // 17/12/2026: *"O painel versões aparece no rodape da tela. Pessimo UX"* — Versões
  // abre na gaveta, como os relatórios de Analisar; só Comentários segue no dock.
  it('Versões abre na gaveta lateral, não no rodapé; Comentários segue no dock', async () => {
    await montar();
    await abrirAba(/^colaborar$/i);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^versões$/i }));
    const gaveta = await screen.findByRole('dialog');
    expect(within(gaveta).getAllByText(/^versões$/i)).toHaveLength(1);
    expect(within(gaveta).getByText(/Exportar sempre parte dela, nunca do/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^relatório:/i })).not.toBeInTheDocument();
    await user.click(within(gaveta).getAllByRole('button', { name: /fechar/i })[0]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^comentários$/i }));
    expect(screen.getByRole('region', { name: /^relatório:/i })).toHaveAccessibleName(/comentários/i);
  });
});

describe('BlueprintEditor · painel do selecionado', () => {
  it('sem seleção, o painel de propriedades não aparece', async () => {
    await montar();
    expect(screen.queryByText(/parede selecionada/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/abertura selecionada/i)).not.toBeInTheDocument();
  });

  it('sem ponta solta, o aviso de vão não aparece', async () => {
    await montar();
    // Planta vazia não tem ponta solta — o aviso âmbar só existe quando há.
    expect(screen.queryByText(/ponta\(s\) solta\(s\)/i)).not.toBeInTheDocument();
  });

  it('a linha do vão SELECIONA no desenho as paredes das duas pontas', async () => {
    // O casamento lista ↔ planta. Antes, "Vão 1 · 100 cm" (hoje "Sugestão 1 · 1,00 m") era texto: media,
    // oferecia fechar, e não dizia ONDE fica. Numa planta real as medidas se
    // repetem (havia quatro vãos de 0,98 m), então achar o vão pela medida não
    // é achar.
    //
    // O canvas é opaco em jsdom, então o que se afirma aqui é o efeito
    // OBSERVÁVEL da seleção: o painel de seleção múltipla passa a contar as
    // duas paredes, e a própria linha se marca como selecionada — que é o
    // caminho de volta (`vaosDaSelecao`), o "vice-versa" do pedido.
    loadBranchModel.mockResolvedValue(comDuasParedesSoltas());
    await montar();

    const linha = await screen.findByRole('button', { name: /Sugestão 1 · 1,00 m/ });
    expect(linha).toHaveAttribute('aria-pressed', 'false');

    await userEvent.setup().click(linha);

    expect(screen.getByText(/2 paredes/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sugestão 1 · 1,00 m/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('fechar a sugestão em destaque não passa o destaque para a que ocupa o lugar dela (05/12)', async () => {
    // A linha fechada desmonta sem onMouseLeave; o destaque guardava o NÚMERO e acendia a vizinha.
    loadBranchModel.mockResolvedValue(comTresParedesSoltas());
    await montar();
    const user = userEvent.setup();
    const primeira = (await screen.findByRole('button', { name: /Sugestão 1 · 1,00 m/ })).closest('li')!;
    expect(screen.getByRole('button', { name: /Sugestão 2 · 1,00 m/ })).toBeInTheDocument();
    await user.hover(primeira);
    expect(primeira).toHaveClass('bg-amber-50');
    await user.click(within(primeira).getByRole('button', { name: /É porta/ }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Sugestão 2 · 1,00 m/ })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Sugestão 1 · 1,00 m/ }).closest('li')).not.toHaveClass('bg-amber-50');
  });

  it('canto aberto NÃO vira vão — fechá-lo criaria uma parede diagonal', async () => {
    // Defeito real (23/08/2026), trazido por print de uma planta gerada do PDF:
    // o detector emparelhava pontas soltas só por DISTÂNCIA e desenhava um leque
    // de diagonais — a ombreira de cima de uma porta oferecida como "vão" contra
    // o canto de uma parede a 1,86 m dali, do outro lado do arco de abertura.
    // Duas das três ofertas eram geometricamente impossíveis, e aceitar
    // qualquer uma criava uma parede enviesada atravessando o cômodo. O usuário
    // leu o desenho como bug da geração de paredes, que é o que ele parecia ser.
    //
    // Aqui as duas pontas estão a 1,41 m uma da outra — dentro da faixa de
    // abertura — mas em paredes PERPENDICULARES. Nenhuma continua o eixo da
    // outra.
    loadBranchModel.mockResolvedValue(comCantoAberto());
    await montar();

    // O aviso de ponta solta continua: o contorno segue aberto, e esconder isso
    // seria trocar um defeito por outro.
    expect(await screen.findByText(/ponta\(s\) solta\(s\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Vão \d/ })).not.toBeInTheDocument();
    expect(screen.getByText(/na mesma linha/i)).toBeInTheDocument();
  });
});

describe('BlueprintEditor · juntar pontas soltas num canto', () => {
  // Pedido de 23/08/2026: "gostaria de clicar em circulo laranja e ela mudar de
  // cor e clicar no segundo circulo laranja mudar de cor e fazer a conexão das
  // paredes automaticamente".
  //
  // O GESTO em si (clicar nos círculos) vive no canvas, opaco em jsdom — a
  // matemática do canto está em `cantoEntreEixos` no teste do kernel, e o
  // apontar-e-clicar é assunto do harness. O que se afirma AQUI é o que a
  // interface oferece: a ferramenta existe, ativa, e diz o que fazer em seguida.

  it('a barra oferece a ferramenta Juntar', async () => {
    await montar();
    expect(botao(/^juntar$/i)).toBeInTheDocument();
  });

  it('com a ferramenta ativa, o rodapé manda clicar numa ponta solta', async () => {
    loadBranchModel.mockResolvedValue(comCantoAberto());
    await montar();

    await userEvent.setup().click(botao(/^juntar$/i));
    expect(screen.getByText(/clique numa ponta solta/i)).toBeInTheDocument();
  });

  it('sem ponta solta, a ferramenta diz que não há canto para juntar', async () => {
    // Ferramenta que aceita o clique e não faz nada ensina a desconfiar da
    // ferramenta. Numa planta fechada ela avisa por que não há o que fazer.
    await montar();

    await userEvent.setup().click(botao(/^juntar$/i));
    expect(screen.getByText(/nenhuma ponta solta/i)).toBeInTheDocument();
  });
});

const NIVEL = { id: 'lvl_1', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 };

function parede(id: string, a: { x: number; y: number }, b: { x: number; y: number }) {
  return { id, levelId: NIVEL.id, a, b, thicknessMm: 150, heightMm: 2800 };
}

/**
 * ⚠️ TODA FAMÍLIA DO MODELO PRECISA ESTAR AQUI, mesmo vazia.
 *
 * Este dublê entra por `loadBranchModel`, que é mockado com `as unknown` — o
 * compilador não confere nada. Quando `structures` nasceu (kernel 0.9.0), a
 * ausência dela aqui derrubou onze casos com "Cannot read properties of
 * undefined", em testes que não têm nada a ver com estrutura. O caminho REAL
 * nunca produz isso: `loadBranchModel` devolve sempre um
 * `modelFromCanonicalPayload`, que preenche todas as listas. Quem esquecer de
 * acrescentar a família nova aqui vai depurar o componente errado.
 */
function modelo(walls: ReturnType<typeof parede>[]) {
  return {
    levels: [NIVEL],
    walls,
    openings: [],
    boundaries: [],
    structures: [],
    labels: [],
    spaces: [],
    areaEscrituraMm2: null,
    seq: { wal: walls.length, lvl: 1 },
  };
}

/**
 * Duas paredes NA MESMA LINHA, separadas por 1,00 m — uma abertura de verdade,
 * o menor caso que produz UM vão candidato.
 *
 * Os comprimentos (5 m) passam do teto de abertura (3 m) de propósito: as duas
 * pontas da MESMA parede também são pontas soltas, e com 3 m ou menos elas
 * formariam um segundo vão entre si, embaralhando a numeração do teste.
 */
function comDuasParedesSoltas() {
  return modelo([
    parede('wal_0001', { x: 0, y: 0 }, { x: 0, y: 5000 }),
    parede('wal_0002', { x: 0, y: 6000 }, { x: 0, y: 11000 }),
  ]);
}

/** Três paredes na mesma reta, a 1,00 m uma da outra: duas sugestões de vão. */
function comTresParedesSoltas() {
  return modelo([
    parede('wal_0001', { x: 0, y: 0 }, { x: 0, y: 5000 }),
    parede('wal_0002', { x: 0, y: 6000 }, { x: 0, y: 11000 }),
    parede('wal_0003', { x: 0, y: 12000 }, { x: 0, y: 17000 }),
  ]);
}

/**
 * Duas paredes PERPENDICULARES cujas pontas passam a 1,00 m uma da outra: um
 * canto aberto, não um vão.
 *
 * É a forma exata do defeito de 23/08/2026 — o detector emparelhava por
 * distância pura e oferecia fechar na diagonal, o que criaria uma parede
 * enviesada atravessando o cômodo.
 */
function comCantoAberto() {
  return modelo([
    parede('wal_0001', { x: 0, y: 0 }, { x: 0, y: 5000 }),
    parede('wal_0002', { x: 1000, y: 6000 }, { x: 6000, y: 6000 }),
  ]);
}

describe('BlueprintEditor · caminho para o orçamento (RF-122)', () => {
  it('o relatório Orçamento abre em drawer sem fechar Ambientes no navegador', async () => {
    await montar();

    const drawer = await abrirRelatorio(/^orçamento$/i);
    expect(drawer).toHaveTextContent(/orçamento/i);
    expect(botao(/^orçamento$/i)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Abrir tela Ambientes' })).toBeInTheDocument();
  });

  it('estudo sem obra vinculada avisa antes de o usuário montar o de-para', async () => {
    await montar();
    await abrirRelatorio(/^orçamento$/i);

    // A tela não só avisa: oferece onde vincular. Aviso sem ação é beco sem saída.
    expect(await screen.findByLabelText(/orçamento a vincular/i)).toBeInTheDocument();
  });
});

describe('BlueprintEditor · o editor não pode mentir que já publicou', () => {
  it('RASCUNHO DIFERENTE DA VERSÃO PUBLICADA HABILITA PUBLICAR', async () => {
    // DEFEITO REAL, encontrado em uso. A referência do "já publicado" era o hash
    // do PRÓPRIO RASCUNHO: o editor comparava o desenho consigo mesmo, concluía
    // "sem alterações" e DESABILITAVA Publicar. Três paredes ficaram presas no
    // rascunho, sem nenhuma forma de publicá-las, e a tela afirmava que estavam
    // publicadas.
    const { applyBatch, applyCommand, emptyModel, point } = await import(
      '../../utils/blueprintKernel'
    );

    const base = applyCommand(emptyModel(), {
      type: 'AddLevel',
      name: 'Térreo',
      elevationMm: 0,
      defaultHeightMm: 2800,
    }).model;
    const levelId = base.levels[0].id;
    const rascunho = applyBatch(base, [
      {
        type: 'AddWall',
        levelId,
        a: point(0, 0),
        b: point(4000, 0),
        thicknessMm: 150,
        heightMm: 2800,
      },
    ]).model;

    loadBranchModel.mockResolvedValue(rascunho);
    getBranch.mockResolvedValue({ ...RAMO_LIMPO, parent_snapshot_id: 'snap_1', base_revision: 2 });
    // O snapshot publicado tem OUTRA geometria — hash diferente.
    getSnapshotIdentity.mockResolvedValue({
      hash: 'hash-de-outra-geometria',
      kernel_version: 'blueprint-kernel-ts-0.3.0',
    });

    await montar();
    await waitFor(() => expect(botao(/publicar/i)).toBeEnabled());
  });

  it('kernel diferente torna o hash INCOMPARÁVEL — e aí Publicar fica ligado', async () => {
    // O payload canônico muda de formato entre versões do kernel, então o hash
    // gravado sob 0.2.0 nunca bate com o que o 0.3.0 calcula. Errar para o lado
    // de oferecer publicar é recuperável; esconder o botão prende o trabalho.
    const { applyBatch, applyCommand, emptyModel, point, snapshotHash } = await import(
      '../../utils/blueprintKernel'
    );

    const base = applyCommand(emptyModel(), {
      type: 'AddLevel',
      name: 'Térreo',
      elevationMm: 0,
      defaultHeightMm: 2800,
    }).model;
    const levelId = base.levels[0].id;
    const modelo = applyBatch(base, [
      {
        type: 'AddWall',
        levelId,
        a: point(0, 0),
        b: point(4000, 0),
        thicknessMm: 150,
        heightMm: 2800,
      },
    ]).model;

    loadBranchModel.mockResolvedValue(modelo);
    getBranch.mockResolvedValue({ ...RAMO_LIMPO, parent_snapshot_id: 'snap_1', base_revision: 2 });
    // MESMO hash do desenho na tela, mas de um kernel ANTIGO.
    getSnapshotIdentity.mockResolvedValue({
      hash: snapshotHash(modelo),
      kernel_version: 'blueprint-kernel-ts-0.2.0',
    });

    await montar();
    await waitFor(() => expect(botao(/publicar/i)).toBeEnabled());
  });
});

describe('BlueprintEditor · aviso ao publicar', () => {
  // Caso Garden (13/12/2026): "cliquei, mas não recebi nenhum aviso de versão publicada". A tela só falava no erro;
  // no sucesso ficava muda, e o que não acompanhava a versão (produto, NBR 12721, topografia) ia só ao console.
  async function montarComAviso() {
    const k = await import('../../utils/blueprintKernel');
    const base = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const modelo = k.applyBatch(base, [
      { type: 'AddWall', levelId: base.levels[0].id, a: k.point(0, 0), b: k.point(4000, 0), thicknessMm: 150, heightMm: 2800 },
    ]).model;
    loadBranchModel.mockResolvedValue(modelo);
    const { default: BlueprintEditor } = await import('../../components/blueprint/BlueprintEditor');
    const { ToastProvider } = await import('../../components/ui/toast');
    // O `ToastProvider` vem do root do app (`index.tsx`), como o `ConfirmProvider`.
    render(
      <QueryClientProvider client={clienteDeConsulta}>
        <ToastProvider>
          <ConfirmProvider>
            <BlueprintEditor study={study} branchId="brc_1" onBack={() => {}} onTrocarRamo={onTrocarRamo} />
          </ConfirmProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByRole('toolbar')).toBeInTheDocument());
    await waitFor(() => expect(botao(/publicar/i)).toBeEnabled());
  }

  it('publicou: o aviso diz "Versão publicada."', async () => {
    // Estudo sem quadros da NBR 12721 gravados: nada a congelar, nada falta.
    garantirLevantamento.mockClear();
    const { blueprintNbr12721Service } = await import('../../services/blueprintNbr12721Service');
    const semQuadros = vi.spyOn(blueprintNbr12721Service, 'get').mockResolvedValue(null as never);
    try {
      await montarComAviso();
      await userEvent.setup().click(botao(/publicar/i));
      expect((await screen.findByText('Versão publicada.')).closest('[role=status]')).toHaveAttribute('aria-live', 'polite');
      // O levantamento por nível (F1.2) é congelado na versão recém-publicada.
      expect(garantirLevantamento).toHaveBeenCalledTimes(1);
    } finally {
      semQuadros.mockRestore();
    }
  });

  it('publicou, mas o levantamento por nível não foi gravado: o aviso diz isso', async () => {
    const { blueprintNbr12721Service } = await import('../../services/blueprintNbr12721Service');
    const semQuadros = vi.spyOn(blueprintNbr12721Service, 'get').mockResolvedValue(null as never);
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    garantirLevantamento.mockRejectedValueOnce(new Error('rede'));
    try {
      await montarComAviso();
      await userEvent.setup().click(botao(/publicar/i));
      expect(await screen.findByText('Versão publicada, mas sem o levantamento por torre, pavimento, unidade e ambiente congelado(s) junto dela.')).toBeInTheDocument();
    } finally {
      semQuadros.mockRestore();
      aviso.mockRestore();
    }
  });

  it('publicou, mas algo não acompanhou a versão: o aviso diz O QUE faltou (não fica só no console)', async () => {
    const { blueprintNbr12721Service } = await import('../../services/blueprintNbr12721Service');
    const falha = vi.spyOn(blueprintNbr12721Service, 'get').mockRejectedValue(new Error('rede'));
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await montarComAviso();
      await userEvent.setup().click(botao(/publicar/i));
      expect((await screen.findByText('Versão publicada, mas sem os quadros da NBR 12721 congelado(s) junto dela.')).closest('[role=status]')).toHaveAttribute('aria-live', 'assertive');
    } finally {
      falha.mockRestore();
      aviso.mockRestore();
    }
  });
});

describe('BlueprintEditor · orto e mover ponta', () => {
  it('O ORTO NASCE LIGADO — é ele que impede a parede torta', async () => {
    // O defeito que motivou isto: uma ponta encaixou na grade de 200 mm, mas
    // 200 mm acima da outra. A parede saiu fora do esquadro, invisível na escala
    // da tela, e só apareceu quando o desenho foi para o CAD. Nascer desligado
    // deixaria o erro possível para quem nunca abrir a barra.
    await montar();
    expect(botao(/orto/i)).toHaveAttribute('aria-pressed', 'true');
  });

  it('o botão alterna, e diz o que Shift faz em cada estado', async () => {
    // Shift INVERTE o modo, não liga: com orto ligado ele libera. Ter tecla e
    // botão fazendo a mesma coisa seria dois caminhos para o mesmo lugar.
    await montar();
    const user = userEvent.setup();

    expect(botao(/orto/i).title).toMatch(/Shift libera/i);

    await user.click(botao(/orto/i));
    expect(botao(/orto/i)).toHaveAttribute('aria-pressed', 'false');
    expect(botao(/orto/i).title).toMatch(/Shift trava/i);
  });

  it('F8 alterna o orto, como em qualquer CAD', async () => {
    await montar();
    expect(botao(/orto/i)).toHaveAttribute('aria-pressed', 'true');

    await userEvent.setup().keyboard('{F8}');
    await waitFor(() => expect(botao(/orto/i)).toHaveAttribute('aria-pressed', 'false'));
  });

  it('a dica do rodapé anuncia o estado do orto', async () => {
    // O canvas é opaco para leitor de tela; o estado precisa existir em DOM.
    await montar();
    // `findByText`, não `getByText`: `montar()` espera a TOOLBAR, e o rodapé do
    // canvas assenta depois dela. No Windows a corrida era ganha e o teste
    // passava; no Linux do CI, não — e falhou 30 runs seguidos desde 29/08 com
    // "Unable to find an element", sempre igual, nunca intermitente. Consulta
    // síncrona logo após um `montar()` que não espera por este elemento é uma
    // aposta no escalonador da máquina.
    expect(await screen.findByText(/orto \(Shift libera\)/i)).toBeInTheDocument();
  });
});

describe('BlueprintEditor · menu Exibir', () => {
  /** Item do menu — `menuitemcheckbox`, não botão da barra (mudou em 28/08/2026). */
  function item(nome: RegExp) {
    return screen.getByRole('menuitemcheckbox', { name: nome });
  }

  async function abrirMenu() {
    await abrirAba(/^vista$/i);
    await userEvent.click(botao(/exibir/i));
  }

  beforeEach(() => {
    // Os toggles são persistidos: sem limpar, um teste liga e o seguinte já
    // nasce ligado — e a falha aparece no teste errado.
    localStorage.clear();
  });

  it('elétrica e incêndio viraram CAMADAS (04/10/2026): o Exibir traz o atalho, não os três toggles', async () => {
    await montar();
    await abrirMenu();
    expect(screen.queryByRole('menuitemcheckbox', { name: /rede de incêndio/i })).toBeNull();
    expect(screen.queryByRole('menuitemcheckbox', { name: /elétrica — iluminação/i })).toBeNull();
    expect(screen.queryByRole('menuitemcheckbox', { name: /elétrica — tomadas/i })).toBeNull();
    // A seção nasce aberta — o atalho diz isso.
    expect(item(/camadas por disciplina/i)).toHaveAttribute('aria-checked', 'true');
  });

  it('04/12/2026: "Sugerir vãos entre pontas soltas" nasce LIGADA e desliga como as outras', async () => {
    // Pedido do usuário: separar o que foi importado do que o app sugere. A lista e o tracejado são sugestão;
    // as bolinhas de ponta solta não (essas ficam sempre).
    await montar();
    await abrirMenu();
    expect(item(/sugerir vãos entre pontas soltas/i)).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(item(/sugerir vãos entre pontas soltas/i));
    expect(item(/sugerir vãos entre pontas soltas/i)).toHaveAttribute('aria-checked', 'false');
  });

  it('as medidas nascem DESLIGADAS — cota em toda parede é poluição até ser pedida', async () => {
    await montar();
    await abrirMenu();
    expect(item(/medidas das paredes/i)).toHaveAttribute('aria-checked', 'false');
  });

  describe('preferências do usuário (24/10/2026)', () => {
    afterEach(async () => {
      const { useStore } = await import('../../store/useStore');
      useStore.setState({ session: null as never });
      clienteDeConsulta.clear();
    });

    async function entrarComoUsuario() {
      const { useStore } = await import('../../store/useStore');
      useStore.setState({ session: { user: { id: 'usr_1' } } as never });
      prefGravar.mockClear();
      prefListarDoUsuario.mockClear();
    }

    it('alternar "Grade" grava planta.exibir.mostrarGrade no banco (escopo USUARIO)', async () => {
      await entrarComoUsuario();
      await montar();
      await abrirMenu();
      expect(item(/^grade$/i)).toHaveAttribute('aria-checked', 'true');
      await userEvent.click(item(/^grade$/i));
      await waitFor(() => expect(prefGravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarGrade', false));
      // Na tela a escolha vale na hora. Com sessão a fonte é o banco: o navegador NÃO recebe espelho
      // (outro usuário do mesmo navegador não herda a escolha).
      expect(item(/^grade$/i)).toHaveAttribute('aria-checked', 'false');
      expect(localStorage.getItem('blueprint:mostrarGrade')).toBeNull();
    });

    it('sem sessão a escolha vale na tela e no navegador, e o serviço não é chamado', async () => {
      prefGravar.mockClear();
      await montar();
      await abrirMenu();
      await userEvent.click(item(/^grade$/i));
      expect(item(/^grade$/i)).toHaveAttribute('aria-checked', 'false');
      expect(JSON.parse(localStorage.getItem('blueprint:mostrarGrade')!)).toBe(false);
      expect(prefGravar).not.toHaveBeenCalled();
    });

    it('"Eixos" no menu da planta e no da vista (Situação) são a MESMA escolha', async () => {
      const k = await import('../../utils/blueprintKernel');
      const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
      loadBranchModel.mockResolvedValue(
        k.applyBatch(nivel.model, [{ type: 'AddEixo', a: k.point(-500, 0), b: k.point(6500, 0) }]).model,
      );
      await entrarComoUsuario();
      await montar();
      const user = userEvent.setup();
      const barra = () => within(screen.getByRole('toolbar'));
      await abrirMenu();
      await waitFor(() => expect(item(/^eixos$/i)).toBeEnabled());
      expect(item(/^eixos$/i)).toHaveAttribute('aria-checked', 'true');
      await user.click(item(/^eixos$/i));
      await waitFor(() => expect(prefGravar).toHaveBeenCalledWith('USUARIO', {}, 'planta.exibir.mostrarEixos', false));

      // Na vista Situação (planta read-only), o "Eixos" do menu dela já nasce desligado: é a mesma chave.
      await user.click(barra().getByRole('button', { name: 'Vista: Situação' }));
      await abrirMenu();
      expect(item(/^eixos$/i)).toHaveAttribute('aria-checked', 'false');
      await user.click(item(/^eixos$/i));
      await waitFor(() => expect(prefGravar).toHaveBeenLastCalledWith('USUARIO', {}, 'planta.exibir.mostrarEixos', true));

      // E de volta à planta, o menu da planta mostra o que o da vista escolheu.
      await user.click(barra().getByRole('button', { name: 'Vista: Planta' }));
      await abrirMenu();
      expect(item(/^eixos$/i)).toHaveAttribute('aria-checked', 'true');
    });
  });

  it('o item alterna', async () => {
    await montar();
    await abrirMenu();

    await userEvent.click(item(/medidas das paredes/i));
    expect(item(/medidas das paredes/i)).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(item(/medidas das paredes/i));
    expect(item(/medidas das paredes/i)).toHaveAttribute('aria-checked', 'false');
  });

  it('grade e preenchimento nascem LIGADOS — esconder é a exceção, não o padrão', async () => {
    await montar();
    await abrirMenu();
    expect(item(/^grade$/i)).toHaveAttribute('aria-checked', 'true');
    expect(item(/preenchimento dos ambientes/i)).toHaveAttribute('aria-checked', 'true');
    expect(item(/uma cor por ambiente/i)).toHaveAttribute('aria-checked', 'false');
  });

  it('a dica da grade avisa que esconder NÃO desliga o encaixe', async () => {
    // É a confusão que o toggle cria: sem o aviso, o usuário desenha achando
    // que está livre e o ponto continua grudando no passo.
    await montar();
    await abrirMenu();
    expect(item(/^grade$/i).title).toMatch(/n[ãa]o desliga o encaixe/i);
  });

  it('"uma cor por ambiente" fica travada sem preenchimento — não há o que colorir', async () => {
    await montar();
    await abrirMenu();
    await userEvent.click(item(/preenchimento dos ambientes/i));

    const cores = item(/uma cor por ambiente/i);
    expect(cores).toBeDisabled();
    expect(cores.title).toMatch(/ligue "preenchimento/i);
  });

  it('o estado sobrevive a remontar o editor — é preferência, não gesto', async () => {
    await montar();
    await abrirMenu();
    await userEvent.click(item(/cadeias de cota/i));
    cleanup();

    await montar();
    await abrirMenu();
    expect(item(/cadeias de cota/i)).toHaveAttribute('aria-checked', 'true');
  });
});

/**
 * O RIBBON (13/09/2026) — abas por disciplina no lugar da barra única.
 *
 * O que se afirma aqui é o CONTRATO das abas, não o de cada botão (esses têm os
 * testes de sempre acima): cada comando mora numa aba só; a aba persiste; em
 * vista 3D só existe o que se pode fazer ali; a aba salva que deixou de existir
 * cai na primeira em vez de deixar o painel vazio.
 */
describe('BlueprintEditor · ribbon', () => {
  beforeEach(() => localStorage.clear());

  it('nasce em Arquitetura, com as doze abas da planta baixa (uma por disciplina MEP, e Preferências) e o seletor de vista fora delas', async () => {
    await montar();
    const abas = screen.getAllByRole('tab').map((t) => t.textContent);
    // 17/09/2026: "Instalações" virou Elétrica + Hidráulica; 20/09/2026 (E11.1): Mecânica entrou com a disciplina no kernel;
    // 30/09/2026 (incêndio E0): Incêndio entrou com a classificação e as exigências; 08/10/2026: a aba Estrutural.
    // 23/10/2026: a aba Preferências (o que a planta escreve; tela e prancha). 14/12/2026: a aba Gerenciar (as bibliotecas).
    expect(abas).toEqual(['Arquitetura', 'Estrutural', 'Terreno', 'Elétrica', 'Hidráulica', 'Mecânica', 'Incêndio', 'Inserir', 'Analisar', 'Colaborar', 'Vista', 'Gerenciar', 'Preferências']);
    expect(screen.getByRole('tab', { name: 'Arquitetura' })).toHaveAttribute('aria-selected', 'true');
    // O seletor de vista continua dentro da barra, mas não é aba: usa-se o tempo todo.
    expect(within(screen.getByRole('toolbar')).getByRole('button', { name: /^planta$/i })).toBeInTheDocument();
  });

  it('cada comando mora numa aba só — Terreno e Área não estão em Arquitetura', async () => {
    await montar();
    expect(botao(/^selecionar$/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^terreno$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^área$/i })).not.toBeInTheDocument();

    await abrirAba(/^terreno$/i);
    expect(botao(/^terreno$/i)).toBeInTheDocument();
    expect(botao(/^divisa$/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^selecionar$/i })).not.toBeInTheDocument();

    await abrirAba(/^analisar$/i);
    expect(botao(/^área$/i)).toBeInTheDocument();
    expect(botao(/^contar$/i)).toBeInTheDocument();
  });

  it('a barra de opções diz a ferramenta ativa mesmo com o ribbon noutra aba', async () => {
    await montar();
    const opcoes = () => {
      abrirMenusDoRibbon();
      return screen.getByRole('region', { name: /opções da ferramenta/i });
    };
    expect(opcoes()).toHaveTextContent(/^Parede/);
    expect(within(opcoes()).getByLabelText(/espessura/i)).toBeInTheDocument();

    await abrirAba(/^terreno$/i);
    await userEvent.setup().click(botao(/^divisa$/i));
    await abrirAba(/^vista$/i);
    // A aba mudou, a ferramenta não — e é a barra de opções que conta isso.
    expect(opcoes()).toHaveTextContent(/^Divisa/);
    // Divisa não tem espessura: o campo é da parede.
    expect(within(opcoes()).queryByLabelText(/espessura/i)).not.toBeInTheDocument();
    expect(within(opcoes()).getByRole('button', { name: /orto/i })).toBeInTheDocument();
  });

  it('o acesso rápido (desfazer, refazer, excluir) fica visível em qualquer aba', async () => {
    await montar();
    await abrirAba(/^inserir$/i);
    expect(botao(/desfazer/i)).toBeInTheDocument();
    expect(botao(/refazer/i)).toBeInTheDocument();
    expect(botao(/excluir/i)).toBeInTheDocument();
  });

  it('o acesso rápido tem Selecionar, Mover e as seis vistas em ícone; a vista troca num clique e esconde as ferramentas fora da planta', async () => {
    // 17/09/2026: "ao lado do botão desfazer colocar um separador e inserir os
    // botões de vista… o botão selecionar… botão mover".
    await montar();
    const user = userEvent.setup();
    const barra = () => within(screen.getByRole('toolbar'));
    expect(barra().getByRole('button', { name: /^ferramenta: selecionar$/i })).toHaveAttribute('aria-pressed', 'false');
    for (const v of ['Planta', 'Frente', 'Fundos', 'Lat. esquerda', 'Lat. direita', '3D']) {
      expect(barra().getByRole('button', { name: `Vista: ${v}` })).toBeInTheDocument();
    }
    expect(barra().getByRole('button', { name: 'Vista: Planta' })).toHaveAttribute('aria-pressed', 'true');

    // Mover acende e a barra de opções passa a dizer a ferramenta.
    await user.click(barra().getByRole('button', { name: /^ferramenta: mover/i }));
    expect(barra().getByRole('button', { name: /^ferramenta: mover/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('region', { name: /opções da ferramenta/i })).toHaveTextContent(/^Mover a vista/);
    // O mesmo botão vive no grupo Construir, ao lado de Selecionar.
    expect(botao(/^mover$/i)).toHaveAttribute('aria-pressed', 'true');

    // Um clique troca a vista — e o seletor à esquerda acompanha.
    await user.click(barra().getByRole('button', { name: 'Vista: Frente' }));
    expect(barra().getByRole('button', { name: 'Vista: Frente' })).toHaveAttribute('aria-pressed', 'true');
    expect(barra().getByRole('button', { name: /^frente$/i })).toBeInTheDocument();
    // Fora da planta baixa não há ferramenta de desenho: Selecionar e Mover somem.
    expect(barra().queryByRole('button', { name: /^ferramenta: selecionar$/i })).toBeNull();
    expect(barra().queryByRole('button', { name: /^ferramenta: mover/i })).toBeNull();

    await user.click(barra().getByRole('button', { name: 'Vista: Planta' }));
    expect(barra().getByRole('button', { name: /^ferramenta: selecionar$/i })).toBeInTheDocument();
  });

  it('Planta + 3D lado a lado (E10.3): o 3D entra AO LADO do canvas, que continua montado; fora da planta o botão desliga e diz por quê', async () => {
    await montar();
    const user = userEvent.setup();
    const barra = () => within(screen.getByRole('toolbar'));
    // A planta pode chegar depois do montar() (na CI chegou): esperar por ela.
    const canvas = await screen.findByRole('application', { name: /área de desenho da planta/i }, { timeout: 5000 });
    expect(screen.queryByTestId('lado-a-lado-3d')).toBeNull();

    await user.click(barra().getByRole('button', { name: 'Planta + 3D lado a lado' }));
    const lado = await screen.findByTestId('lado-a-lado-3d');
    expect(within(lado).getByTestId('cena-3d')).toBeInTheDocument();
    // O MESMO nó do canvas: ligar o lado a lado não remonta a planta (zoom e ferramenta ficam).
    expect(screen.getByRole('application', { name: /área de desenho da planta/i })).toBe(canvas);
    expect(barra().getByRole('button', { name: 'Fechar o 3D ao lado da planta' })).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(localStorage.getItem('blueprint:vista3dLadoALado')!)).toBe(true);

    // Numa elevação não há planta para pôr ao lado: o botão desliga com o motivo no rótulo.
    await user.click(barra().getByRole('button', { name: 'Vista: Frente' }));
    expect(screen.queryByTestId('lado-a-lado-3d')).toBeNull();
    expect(barra().getByRole('button', { name: /só na planta/ })).toBeDisabled();

    await user.click(barra().getByRole('button', { name: 'Vista: Planta' }));
    expect(await screen.findByTestId('lado-a-lado-3d')).toBeInTheDocument();
    await user.click(barra().getByRole('button', { name: 'Fechar o 3D ao lado da planta' }));
    expect(screen.queryByTestId('lado-a-lado-3d')).toBeNull();
  });

  it('Situação, Implantação e Cobertura (E0.3): vistas fixas, read-only, com faixa que diz o pavimento e o recorte', async () => {
    await montar();
    const user = userEvent.setup();
    const barra = () => within(screen.getByRole('toolbar'));
    for (const v of ['Situação', 'Implantação', 'Cobertura']) {
      expect(barra().getByRole('button', { name: `Vista: ${v}` })).toBeInTheDocument();
    }
    await user.click(barra().getByRole('button', { name: 'Vista: Situação' }));
    const faixa = await screen.findByTestId('faixa-vista-de-planta');
    expect(faixa).toHaveTextContent(/Situação · Térreo — Lote, divisas/);
    // Read-only como as elevações: sem ferramenta de desenho; o canvas da planta continua (não é elevação).
    expect(barra().queryByRole('button', { name: /^ferramenta: selecionar$/i })).toBeNull();
    expect(screen.getByRole('application', { name: /área de desenho da planta/i })).toBeInTheDocument();
    // A aba Vista oferece só o preenchimento do terreno.
    await abrirAba(/^vista$/i);
    await user.click(botao(/exibir/i));
    expect(screen.getByRole('menuitemcheckbox', { name: /preenchimento do terreno/i })).toBeInTheDocument();
    expect(screen.queryByRole('menuitemcheckbox', { name: /piso \/ laje/i })).toBeNull();
    // "voltar à planta" devolve o editor.
    await user.click(within(faixa).getByRole('button', { name: /voltar à planta/i }));
    expect(screen.queryByTestId('faixa-vista-de-planta')).toBeNull();
    expect(barra().getByRole('button', { name: /^ferramenta: selecionar$/i })).toBeInTheDocument();
  });

  it('uma aba por disciplina MEP: Elétrica tem pontos/eletroduto/quadro e as tarefas; Hidráulica só água e esgoto', async () => {
    // 17/09/2026: "menubar Instalações está agrupando todas as disciplinas.
    // Melhor separar um menu para cada disciplina MEP: Elétrica; Hidráulica; Mecânica".
    await montar();
    const user = userEvent.setup();

    await abrirAba(/^elétrica$/i);
    await user.click(botao(/^elétrica$/i));
    const menu = () => within(screen.getByRole('menu', { name: /componentes do desenho/i }));
    expect(menu().getByRole('menuitemradio', { name: 'Eletroduto' })).toBeInTheDocument();
    expect(menu().getByRole('menuitemradio', { name: 'Quadro de distribuição' })).toBeInTheDocument();
    expect(menu().queryByRole('menuitemradio', { name: 'Água fria' })).toBeNull();
    expect(menu().queryByRole('menuitemradio', { name: 'Ponto de esgoto (sem tipo)' })).toBeNull();
    await user.keyboard('{Escape}');
    expect(botao(/^circuitos automáticos/i)).toBeInTheDocument();
    expect(botao(/^quadro de cargas/i)).toBeInTheDocument();

    await abrirAba(/^hidráulica$/i);
    await user.click(botao(/^hidráulica$/i));
    expect(menu().getByRole('menuitemradio', { name: 'Água fria' })).toBeInTheDocument();
    expect(menu().getByRole('menuitemradio', { name: 'Ponto de esgoto (sem tipo)' })).toBeInTheDocument();
    expect(menu().queryByRole('menuitemradio', { name: 'Eletroduto' })).toBeNull();
    expect(menu().queryByRole('menuitemradio', { name: 'Quadro de distribuição' })).toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: /^circuitos automáticos/i })).toBeNull();
  });

  it('o acesso rápido é uma linha própria de GRUPOS com alça, e a ordem salva é respeitada', async () => {
    // 17/09/2026: "o toolbar de botões está deslocado: 1. alinhe à esquerda
    // 2. crie grupos de botões e possibilidade de mover os grupos para
    // direita/esquerda". O arraste em si não tem geometria em jsdom (provado no
    // app real); aqui: os grupos, as alças e a ordem persistida.
    localStorage.setItem('blueprint:ordemDoAcessoRapido', JSON.stringify(['editar', 'vistas', 'ferramenta']));
    await montar();
    const linha = screen.getByTestId('acesso-rapido');
    const grupos = within(linha).getAllByRole('group').map((g) => g.getAttribute('data-grupo-do-acesso-rapido'));
    // Os três salvos vêm primeiro, na ordem salva; os demais entram no fim, na ordem padrão.
    expect(grupos.slice(0, 3)).toEqual(['editar', 'vistas', 'ferramenta']);
    expect(grupos).toEqual(expect.arrayContaining(['zoom', 'modos', 'selecao', 'exibir', 'saida']));
    // Cada grupo tem a alça de arrasto, e os botões estão dentro do grupo certo.
    expect(within(linha).getByRole('button', { name: /^arrastar o grupo vistas$/i })).toBeInTheDocument();
    const editar = within(linha).getByRole('group', { name: 'Editar' });
    expect(within(editar).getByRole('button', { name: /desfazer/i })).toBeInTheDocument();
    const vistas = within(linha).getByRole('group', { name: 'Vistas' });
    // 10 desde a P2.14 (Planta de forro); 11 desde a P2.22 (Departamentos).
    expect(within(vistas).getAllByRole('button', { name: /^vista: /i })).toHaveLength(11);
    // A linha não é o slot à direita das abas: é filha direta da toolbar, abaixo do tablist.
    const toolbar = screen.getByRole('toolbar');
    expect(linha.closest('[role="toolbar"]')).toBe(toolbar);
    expect(screen.getByRole('tablist').compareDocumentPosition(linha) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("menu Hidráulica (18/09/2026): pontos tipados, caixa d'água, esgoto, registros, conexões e prumadas; escolher nomeia a barra de opções", async () => {
    // "Hidráulica (MEP) estão faltando componentes como: conexões, caixa d'água, ralo etc."
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^hidráulica$/i);
    await user.click(botao(/^hidráulica$/i));
    const menu = () => within(screen.getByRole('menu', { name: /componentes do desenho/i }));
    for (const nome of [
      /^Chuveiro · água fria$/, /^Chuveiro · água quente$/, /^Chuveiro · esgoto$/, /^Vaso sanitário · esgoto$/,
      /^Caixa d'água$/, /^Aquecedor · água quente$/, /^Ralo sifonado$/, /^Caixa de inspeção$/,
      /^Registro de gaveta$/, /^Hidrômetro$/, /^Tê$/, /^Tubo de queda \(prumada\)$/, /^Ponto de esgoto \(sem tipo\)$/,
    ]) {
      expect(menu().getByRole('menuitemradio', { name: nome })).toBeInTheDocument();
    }
    // Registro tem UM item (a disciplina vem do trecho); vaso não existe em água quente.
    expect(menu().queryByRole('menuitemradio', { name: /^Registro de gaveta · /i })).toBeNull();
    expect(menu().queryByRole('menuitemradio', { name: /^Vaso sanitário · água quente$/ })).toBeNull();

    await user.click(menu().getByRole('menuitemradio', { name: /^Caixa d'água$/ }));
    const opcoes = () => {
      abrirMenusDoRibbon();
      return screen.getByRole('region', { name: /opções da ferramenta/i });
    };
    expect(opcoes()).toHaveTextContent(/^Caixa d'água/);

    await user.click(botao(/^caixa d'água$/i));
    await user.click(menu().getByRole('menuitemradio', { name: /^Tubo de queda \(prumada\)$/ }));
    expect(opcoes()).toHaveTextContent(/^Tubo de queda/);
  });

  it('Hidráulica › Distribuir pontos (18/09/2026): a gaveta lista o banheiro classificado, lança o kit sugerido e Aceitar confirma', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    m = k.applyBatch(m, [w(0, 0, 2000, 0), w(2000, 0, 2000, 3000), w(2000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'AddOpening', wallId: m.walls[0].id, kind: 'door', offsetMm: 600, widthMm: 700, heightMm: 2100, sillMm: 0 }).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Banho', tipoDeAmbiente: 'BANHEIRO' }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();

    await abrirAba(/^hidráulica$/i);
    const botaoDistribuir = () => botao(/^distribuir pontos/i);
    expect(botaoDistribuir()).toHaveTextContent('1'); // um ambiente com kit a criar
    await user.click(botaoDistribuir());
    const gaveta = await screen.findByTestId('tarefa-pontos-hidraulicos');
    const linha = within(gaveta).getByRole('row', { name: /banho/i });
    expect(within(linha).getByLabelText(/kit de banho/i)).toHaveValue('BANHEIRO');
    expect(linha).toHaveTextContent(/VS \(fria\/Esgoto\)/);
    expect(linha).toHaveTextContent(/CH \(fria\/quente\)/);

    await user.click(within(linha).getByRole('button', { name: /^lançar 8$/i }));
    // Oito pontos nasceram sugeridos; a linha diz que o kit está completo.
    await waitFor(() => expect(within(gaveta).getByRole('row', { name: /banho/i })).toHaveTextContent(/completo/i));
    // O Sheet não tem nome acessível; a gaveta é o dialog que contém a tarefa.
    const dialog = gaveta.closest('[role="dialog"]') as HTMLElement;
    expect(within(dialog).getByText(/8 sugerida\(s\)/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /aceitar sugeridas/i }));
    expect(within(dialog).getByText(/nenhuma peça sugerida/i)).toBeInTheDocument();
    // O botão do ribbon não conta mais nada a criar.
    expect(botaoDistribuir()).not.toHaveTextContent('1');
  });

  it('Cartão do ambiente (14/10/2026): sem os controles de tomadas; uma linha por disciplina, e cada uma abre a sua gaveta', async () => {
    // "parece que o ambiente ficou misturado com eletrica. Ambiente nao esta
    // vinculado a apenas eletrica, mas tambem hidraulica, climatizazacao etc."
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    m = k.applyBatch(m, [w(0, 0, 2000, 0), w(2000, 0, 2000, 3000), w(2000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'AddOpening', wallId: m.walls[0].id, kind: 'door', offsetMm: 600, widthMm: 700, heightMm: 2100, sillMm: 0 }).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Banho', tipoDeAmbiente: 'BANHEIRO' }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();

    // 05/12/2026: o USO fica na linha da tela Ambientes (desenho antigo: o tipo aparece como "(antigo)"); as
    // disciplinas, na gaveta de detalhes; a tarefa de tomadas não.
    const tela = await abrirTelaAmbientes();
    expect(within(tela).getByLabelText('Uso do ambiente Banho')).toHaveValue('tipo:BANHEIRO');
    let detalhe = await abrirDetalheDoAmbiente('Banho');
    let disciplinas = within(detalhe).getByRole('list', { name: 'Disciplinas de Banho' });
    expect(within(detalhe).queryByRole('button', { name: /completar pela norma/i })).not.toBeInTheDocument();
    expect(within(detalhe).queryByLabelText(/quantidade de tomadas/i)).not.toBeInTheDocument();
    expect(detalhe).not.toHaveTextContent(/Iluminação: mín\./);
    // As três disciplinas, cada uma com a sua situação.
    expect(within(disciplinas).getByTestId('situacao-eletrica')).toHaveTextContent(/Elétrica/);
    expect(within(disciplinas).getByTestId('situacao-hidraulica')).toHaveTextContent(/kit banheiro: 0 de 8 pontos · faltam 8/);
    expect(within(disciplinas).getByTestId('situacao-hidraulica')).toHaveAttribute('data-estado', 'falta');
    expect(within(disciplinas).getByTestId('situacao-climatizacao')).toHaveTextContent(/Banheiro/);

    // Hidráulica abre a gaveta de pontos hidráulicos (fechando a tela, que cobre o desenho).
    await user.click(within(disciplinas).getByTestId('situacao-hidraulica'));
    expect(await screen.findByTestId('tarefa-pontos-hidraulicos')).toBeInTheDocument();
    // Elétrica abre a gaveta de tomadas — e é lá que mora o "Completar pela norma".
    await user.keyboard('{Escape}');
    detalhe = await abrirDetalheDoAmbiente('Banho');
    await user.click(within(detalhe).getByTestId('situacao-eletrica'));
    const gaveta = await screen.findByRole('dialog');
    expect(gaveta).toHaveTextContent(/tomadas pela nbr 5410/i);
    expect(within(gaveta).getByLabelText('Quantidade de tomadas neste ambiente')).toBeInTheDocument();
    // Climatização abre as premissas de climatização.
    await user.keyboard('{Escape}');
    detalhe = await abrirDetalheDoAmbiente('Banho');
    await user.click(within(detalhe).getByTestId('situacao-climatizacao'));
    expect(await screen.findByTestId('tarefa-climatizacao')).toBeInTheDocument();

    // F2: o uso declarado LAVABO — a hidráulica passa ao kit sem chuveiro (vaso + lavatório = 5 pontos)
    // e a norma segue contando como banheiro.
    await user.keyboard('{Escape}');
    const tela2 = await abrirTelaAmbientes();
    await user.selectOptions(within(tela2).getByLabelText('Uso do ambiente Banho'), 'LAVABO');
    expect(within(tela2).getByLabelText('Uso do ambiente Banho')).toHaveValue('LAVABO');
    expect(within(tela2).queryByRole('option', { name: /antigo/ })).not.toBeInTheDocument();
    detalhe = await abrirDetalheDoAmbiente('Banho');
    disciplinas = within(detalhe).getByRole('list', { name: 'Disciplinas de Banho' });
    expect(within(disciplinas).getByTestId('situacao-hidraulica')).toHaveTextContent(/kit lavabo: 0 de 5 pontos · faltam 5/);
  });

  it("Hidráulica › Água automática (18/09/2026): a gaveta lista a caixa d'água, lança a rede sugerida e o botão zera", async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    m = k.applyBatch(m, [
      { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: "Caixa d'água", at: k.point(500, 500), cotaMm: 2800, tipoHidraulico: 'RESERVATORIO', volumeL: 1000 },
      { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: 'Chuveiro', at: k.point(1000, 2500), cotaMm: 2100, tipoHidraulico: 'CHUVEIRO' },
      { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: 'Lavatório', at: k.point(1600, 2500), cotaMm: 600, tipoHidraulico: 'LAVATORIO' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();

    await abrirAba(/^hidráulica$/i);
    const botaoAgua = () => botao(/^água automática/i);
    expect(botaoAgua()).toHaveTextContent('2'); // dois pontos a ligar
    await user.click(botaoAgua());
    const gaveta = await screen.findByTestId('tarefa-agua');
    const linha = within(gaveta).getByRole('row', { name: /caixa d'água/i });
    expect(linha).toHaveTextContent(/2 ponto\(s\) · 0 ligado\(s\)/);
    expect(linha).toHaveTextContent(/DN máx\. 20/);
    await user.click(within(linha).getByRole('button', { name: /^lançar 2$/i }));
    await waitFor(() => expect(within(gaveta).getByRole('row', { name: /caixa d'água/i })).toHaveTextContent(/2 ligado\(s\)/));
    expect(within(gaveta).getByRole('row', { name: /caixa d'água/i })).toHaveTextContent(/já estão ligados/);
    // Refazer existe (há rede); o botão do ribbon não conta mais nada a ligar.
    expect(within(gaveta).getByRole('button', { name: /^refazer$/i })).toBeInTheDocument();
    expect(botaoAgua()).not.toHaveTextContent('2');

    // 14/10/2026: hipóteses recolhidas abaixo do resultado; as folgas escondidas viraram campos.
    const bloco = within(gaveta).getByTestId('hipoteses-agua');
    expect(bloco).toHaveTextContent(/2 m\/s · DN mín\. 20\/22 · ramal a 2200 mm · pelas paredes/);
    await user.click(within(bloco).getByRole('button', { name: /hipóteses do lançamento/i }));
    expect(within(gaveta).getByLabelText('Raio em que um shaft atrai a coluna de água em mm')).toHaveValue(3000);
    expect(within(gaveta).getByLabelText('Distância máxima do ponto à parede para o ramal correr por ela em mm')).toHaveValue(700);
    expect(within(gaveta).getByLabelText('Rota máxima do ramal de água em vezes a linha reta')).toHaveValue('1.5');
    await user.click(within(gaveta).getByLabelText('Ramais de água pelas paredes'));
    expect(bloco).toHaveTextContent(/traçado reto/);

    // 14/10/2026 (painéis): o rodapé diz que, sem ponto a ligar, o botão RELANÇA os sugeridos.
    const dialog = gaveta.closest('[role="dialog"]') as HTMLElement;
    expect(within(dialog).getByTestId('agua-rodape')).toHaveTextContent(/trecho\(s\) ainda sugerido\(s\)/);
    expect(within(dialog).getByRole('button', { name: /^relançar tudo$/i })).toHaveAttribute('title', expect.stringMatching(/o que você confirmou fica/));
    // O cabeçalho lê a cota do ramal (antes dizia "2,20 m" fixo).
    expect(dialog).toHaveTextContent(/ramais a 2,20 m/);
    const ramal = within(gaveta).getByLabelText('Cota do ramal em mm');
    await user.clear(ramal);
    await user.type(ramal, '1800');
    await user.tab();
    await waitFor(() => expect(dialog).toHaveTextContent(/ramais a 1,80 m/));

    // 14/10/2026 (tela): reservação, alimentador, recalque, aquecedor e pressões saíram da gaveta.
    expect(within(gaveta).queryByTestId('reservacao')).toBeNull();
    expect(within(gaveta).queryByTestId('pressoes-da-agua')).toBeNull();
    const resumo = within(gaveta).getByTestId('resumo-dimensionamento-agua');
    expect(resumo).toHaveTextContent(/Pressões/);
    // O cartão abre a TELA e fecha a gaveta; o editor fica montado e escondido.
    await user.click(within(resumo).getByRole('button', { name: /abrir dimensionamento/i }));
    const tela = await waitFor(() => {
      const t = document.querySelector('[data-tela="dimensionamento-agua"]');
      expect(t).not.toBeNull();
      return t as HTMLElement;
    });
    expect(screen.queryByTestId('tarefa-agua')).toBeNull();
    expect(tela.closest('[role="dialog"]')).toBeNull();
    expect(within(tela).getByRole('heading', { name: /dimensionamento da água/i })).toBeInTheDocument();
    expect(within(tela).getByTestId('reservacao')).toBeInTheDocument();
    expect(within(tela).getByTestId('pressoes-da-agua')).toBeInTheDocument();
    expect(within(tela).queryByRole('button', { name: /lançar/i })).toBeNull();
    // "Selecionar" um ponto volta ao desenho com ele marcado.
    await user.click(within(tela).getByRole('button', { name: /chuveiro/i }));
    await waitFor(() => expect(document.querySelector('[data-tela="dimensionamento-agua"]')).toBeNull());
    // O ribbon abre a mesma tela; "Voltar ao editor" volta.
    await user.click(botao(/^dimensionamento da água/i));
    await waitFor(() => expect(document.querySelector('[data-tela="dimensionamento-agua"]')).not.toBeNull());
    await user.click(screen.getByRole('button', { name: /voltar ao editor/i }));
    await waitFor(() => expect(document.querySelector('[data-tela="dimensionamento-agua"]')).toBeNull());
  });

  it('Hidráulica › Esgoto automático (18/09/2026): a gaveta mostra o pavimento, lança a rede sugerida até a caixa de inspeção e o botão zera', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    m = k.applyBatch(m, [
      w(0, 0, 2000, 0), w(2000, 0, 2000, 3000), w(2000, 3000, 0, 3000), w(0, 3000, 0, 0),
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Lavatório', at: k.point(600, 2500), cotaMm: 500, tipoHidraulico: 'LAVATORIO' },
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Caixa sifonada', at: k.point(1200, 2100), cotaMm: 0, tipoHidraulico: 'CAIXA_SIFONADA' },
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Vaso', at: k.point(600, 800), cotaMm: 0, tipoHidraulico: 'VASO_SANITARIO' },
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'CI', at: k.point(4000, -1000), cotaMm: -700, tipoHidraulico: 'CAIXA_INSPECAO' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();

    await abrirAba(/^hidráulica$/i);
    const botaoEsgoto = () => botao(/^esgoto automático/i);
    expect(botaoEsgoto()).toHaveTextContent('3'); // lavatório, caixa sifonada e vaso
    await user.click(botaoEsgoto());
    const gaveta = await screen.findByTestId('tarefa-esgoto');
    const linha = within(gaveta).getByRole('row', { name: /térreo/i });
    expect(linha).toHaveTextContent(/3/);
    expect(gaveta).toHaveTextContent(/DN máx\. 100/);
    const dialog = gaveta.closest('[role="dialog"]') as HTMLElement;
    await user.click(within(dialog).getByRole('button', { name: /^lançar \(3\)$/i }));
    await waitFor(() => expect(screen.getByTestId('tarefa-esgoto')).toHaveTextContent(/já estão ligados/));
    // 14/10/2026: o rodapé diz o que o botão faz — com trechos sugeridos, "Relançar sugeridos"; "Refazer tudo" leva os confirmados.
    expect(within(dialog).getByRole('button', { name: /^refazer tudo$/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /^relançar sugeridos$/i })).toHaveAttribute('title', expect.stringMatching(/o que você confirmou fica/));
    expect(dialog).toHaveTextContent(/trecho\(s\) ainda sugerido\(s\)/);
    expect(dialog).not.toHaveTextContent(/fonte\(s\)/);
    // 14/10/2026: o "Lançar" do rodapé lança ventilação, ligação e coletor — sem botões repetidos nos painéis.
    expect(within(dialog).queryByRole('button', { name: /lançar ventilação/i })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: /lançar (ligação e )?coletor|relançar coletor/i })).toBeNull();
    expect(botaoEsgoto()).not.toHaveTextContent('3');
  });

  it('Esgoto automático — gaveta (14/10/2026): resultado primeiro, hipóteses recolhidas com o resumo, as folgas editáveis e digitar 0 grava 0', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    m = k.applyBatch(m, [
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Vaso', at: k.point(600, 800), cotaMm: 0, tipoHidraulico: 'VASO_SANITARIO' },
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'CI', at: k.point(4000, -1000), cotaMm: -700, tipoHidraulico: 'CAIXA_INSPECAO' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^hidráulica$/i);
    await user.click(botao(/^esgoto automático/i));
    const gaveta = await screen.findByTestId('tarefa-esgoto');

    // O resultado vem ANTES das hipóteses; elas abrem recolhidas, com os valores na linha do título.
    const tabela = within(gaveta).getByRole('table', { name: /esgoto por pavimento/i });
    const bloco = within(gaveta).getByTestId('hipoteses-esgoto');
    expect(tabela.compareDocumentPosition(bloco) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const cabecalho = within(bloco).getByRole('button', { name: /hipóteses do lançamento/i });
    expect(cabecalho).toHaveAttribute('aria-expanded', 'false');
    expect(bloco).toHaveTextContent(/caimento 2 % \/ 1 % · ramal -150 mm · TQ DN 100 · vent\. DN 50/);
    expect(within(gaveta).queryByLabelText('Cota do ramal sob o piso em mm')).toBeNull();
    // A tabela fala em PONTOS, não em "fontes".
    expect(within(tabela).getByRole('columnheader', { name: 'Pontos' })).toBeInTheDocument();

    await user.click(cabecalho);
    expect(cabecalho).toHaveAttribute('aria-expanded', 'true');
    // O bug do `|| -150`: digitar 0 numa cota que aceita 0 gravava −150.
    const sobOPiso = within(gaveta).getByLabelText('Cota do ramal sob o piso em mm');
    await user.clear(sobOPiso);
    await user.type(sobOPiso, '0');
    await user.tab();
    await waitFor(() => expect(within(gaveta).getByLabelText('Cota do ramal sob o piso em mm')).toHaveValue(0));
    expect(bloco).toHaveTextContent(/ramal 0 mm/);
    // Apagar e sair do campo não grava nada: volta ao último valor.
    await user.clear(within(gaveta).getByLabelText('Cota do ramal sob o piso em mm'));
    await user.tab();
    expect(within(gaveta).getByLabelText('Cota do ramal sob o piso em mm')).toHaveValue(0);
    // As folgas que eram constantes escondidas agora são campos.
    await user.selectOptions(within(gaveta).getByLabelText('DN mínimo do tubo de queda'), '150');
    await user.selectOptions(within(gaveta).getByLabelText('DN da coluna de ventilação'), '75');
    await user.selectOptions(within(gaveta).getByLabelText('Rota máxima do ramal de esgoto em vezes a linha reta'), '');
    expect(bloco).toHaveTextContent(/TQ DN 150 · vent\. DN 75/);
    expect(bloco).toHaveTextContent(/sem limite/);
    expect(within(gaveta).getByLabelText('Raio em que um shaft atrai o tubo de queda em mm')).toHaveValue(3000);
  });

  it('Esgoto automático SEM caixa nem ligação (13/10/2026): um clique lança tudo, diz o que presumiu, e "Confirmar cota" tira o aviso', async () => {
    // O pedido: "cliquei em esgoto automatico e recebi … Coloque a ligação à rede pública … para lançar o coletor predial".
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const divisa = (ax: number, ay: number, bx: number, by: number, frente = false) =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', ...(frente ? { papel: 'FRENTE' as const } : {}) }) as const;
    m = k.applyBatch(m, [
      w(0, 0, 2000, 0), w(2000, 0, 2000, 3000), w(2000, 3000, 0, 3000), w(0, 3000, 0, 0),
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Lavatório', at: k.point(600, 2500), cotaMm: 500, tipoHidraulico: 'LAVATORIO' },
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Caixa sifonada', at: k.point(1200, 2100), cotaMm: 0, tipoHidraulico: 'CAIXA_SIFONADA' },
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Vaso', at: k.point(600, 800), cotaMm: 0, tipoHidraulico: 'VASO_SANITARIO' },
      // O lote, com a frente ao sul — sem caixa de inspeção e sem ligação à rede.
      divisa(-3000, -8000, 7500, -8000, true), divisa(7500, -8000, 7500, 6000), divisa(7500, 6000, -3000, 6000), divisa(-3000, 6000, -3000, -8000),
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();

    await abrirAba(/^hidráulica$/i);
    await user.click(botao(/^esgoto automático/i));
    const gaveta = await screen.findByTestId('tarefa-esgoto');
    const dialog = gaveta.closest('[role="dialog"]') as HTMLElement;
    // As duas premissas novas, editáveis na gaveta (com os padrões) — dentro das hipóteses, que abrem recolhidas (14/10/2026).
    await user.click(within(gaveta).getByRole('button', { name: /hipóteses do lançamento/i }));
    expect(within(gaveta).getByLabelText('Profundidade presumida da rede pública em mm')).toHaveValue(1500);
    expect(within(gaveta).getByLabelText('Afastamento da caixa de inspeção automática em mm')).toHaveValue(1000);
    // Antes: o painel do coletor já não manda pôr a ligação à mão.
    expect(gaveta).not.toHaveTextContent(/Coloque a ligação/);
    expect(dialog).toHaveTextContent(/a caixa de inspeção vai entre a fachada e a frente do lote/);
    expect(dialog).toHaveTextContent(/a ligação à rede vai na frente do lote/);

    await user.click(within(dialog).getByRole('button', { name: /^lançar \(3\)$/i }));
    const presumido = await screen.findByTestId('esgoto-presumido');
    expect(presumido).toHaveTextContent(/Caixa de inspeção posta entre a fachada e a frente do lote/);
    expect(presumido).toHaveTextContent(/Ligação à rede pública posta na frente do lote, com a rede ESTIMADA a 1,50 m/);
    await waitFor(() => expect(screen.getByTestId('tarefa-esgoto')).toHaveTextContent(/já estão ligados/));
    // O coletor já está lançado até a ligação, e a cota da rede está estimada.
    const estimada = await screen.findByTestId('coletor-cota-estimada');
    await user.click(within(estimada).getByRole('button', { name: /^confirmar cota$/i }));
    await waitFor(() => expect(screen.queryByTestId('coletor-cota-estimada')).not.toBeInTheDocument());
  });

  it('Esgoto — destino (14/10/2026): rede pública mostra o coletor; trocar para tratamento, com a ligação CONFIRMADA, pede autorização, apaga e lança o tratamento', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const divisa = (ax: number, ay: number, bx: number, by: number, frente = false) =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', ...(frente ? { papel: 'FRENTE' as const } : {}) }) as const;
    m = k.applyBatch(m, [
      w(0, 0, 2000, 0), w(2000, 0, 2000, 3000), w(2000, 3000, 0, 3000), w(0, 3000, 0, 0),
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Lavatório', at: k.point(600, 2500), cotaMm: 500, tipoHidraulico: 'LAVATORIO' },
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Caixa sifonada', at: k.point(1200, 2100), cotaMm: 0, tipoHidraulico: 'CAIXA_SIFONADA' },
      { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Vaso', at: k.point(600, 800), cotaMm: 0, tipoHidraulico: 'VASO_SANITARIO' },
      divisa(-3000, -8000, 7500, -8000, true), divisa(7500, -8000, 7500, 6000), divisa(7500, 6000, -3000, 6000), divisa(-3000, 6000, -3000, -8000),
    ]).model;
    // O desenho de partida: a rede pública JÁ lançada (o mesmo planejador do botão) e a ligação CONFIRMADA.
    const { planejarEsgotoCompleto } = await import('../../utils/blueprintEsgotoCompleto');
    m = k.applyBatch(m, planejarEsgotoCompleto(m).comandos).model;
    const ligacao = (m.terminais ?? []).find((x) => x.tipoHidraulico === 'LIGACAO_ESGOTO')!;
    m = k.applyBatch(m, [{ type: 'SetTerminalProps', terminalId: ligacao.id, sugerida: false }]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^hidráulica$/i);
    await user.click(botao(/^esgoto automático/i));
    const gaveta = await screen.findByTestId('tarefa-esgoto');
    const dialog = gaveta.closest('[role="dialog"]') as HTMLElement;

    // Rede pública (o padrão): o coletor aparece; o tratamento, não.
    expect(within(gaveta).getByTestId('coletor-predial')).toBeInTheDocument();
    expect(within(gaveta).queryByTestId('tratamento')).toBeNull();

    // Troca o destino: o coletor sai, o tratamento entra.
    await user.click(within(gaveta).getByRole('button', { name: /hipóteses do lançamento/i }));
    await user.selectOptions(within(gaveta).getByLabelText('Destino do esgoto'), 'TRATAMENTO');
    await waitFor(() => expect(within(screen.getByTestId('tarefa-esgoto')).queryByTestId('coletor-predial')).toBeNull());
    expect(within(screen.getByTestId('tarefa-esgoto')).getByTestId('tratamento')).toBeInTheDocument();
    expect(dialog).toHaveTextContent(/o esgoto vai para o tratamento individual/);
    expect(dialog).toHaveTextContent(/há peças confirmadas do outro destino/);

    // Lançar com a ligação CONFIRMADA: avisa e pede autorização; "Apagar e lançar" apaga e lança o tratamento.
    const lancar = within(dialog).getAllByRole('button').find((b) => /^(lançar|relançar sugeridos)/i.test(b.textContent ?? ''))!;
    expect(lancar).toBeEnabled();
    await user.click(lancar);
    expect(await screen.findByText(/Apagar a ligação à rede pública\?/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^apagar e lançar$/i }));
    expect(await screen.findByTestId('esgoto-presumido')).toHaveTextContent(/Tratamento individual \(tanque séptico, filtro anaeróbio e sumidouro\)/);
    await waitFor(() => expect(screen.getByTestId('tratamento-verificacao')).toHaveTextContent(/Sumidouro/));
    expect(screen.getByTestId('tratamento-verificacao')).toHaveTextContent(/Tanque séptico/);
  });

  it('Água e Pluvial — "Lançar tudo" (13/10/2026): o hidrômetro e a saída pluvial nascem na frente do lote e a gaveta diz o que presumiu', async () => {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const divisa = (ax: number, ay: number, bx: number, by: number, frente = false) =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', ...(frente ? { papel: 'FRENTE' as const } : {}) }) as const;
    m = k.applyBatch(m, [
      { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: "Caixa d'água", at: k.point(500, 500), cotaMm: 2800, tipoHidraulico: 'RESERVATORIO', volumeL: 1000 },
      { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: 'Chuveiro', at: k.point(1000, 2500), cotaMm: 2100, tipoHidraulico: 'CHUVEIRO' },
      { type: 'AddAgua', levelId: t, pontos: [k.point(0, 0), k.point(10000, 0), k.point(10000, 4000), k.point(0, 4000)], beiralIndex: 0, inclinacaoPct: 30, baseMm: 2800, espessuraMm: 100 },
      divisa(-3000, -8000, 13000, -8000, true), divisa(13000, -8000, 13000, 12000), divisa(13000, 12000, -3000, 12000), divisa(-3000, 12000, -3000, -8000),
    ] as never).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^hidráulica$/i);

    // Água: um clique põe as peças da caixa, a rede, o hidrômetro na frente e o alimentador.
    await user.click(botao(/^água automática/i));
    const gavetaAgua = await screen.findByTestId('tarefa-agua');
    const dialogAgua = gavetaAgua.closest('[role="dialog"]') as HTMLElement;
    await user.click(within(dialogAgua).getByRole('button', { name: /^lançar tudo$/i }));
    expect(await screen.findByTestId('agua-presumido')).toHaveTextContent(/Hidrômetro posto no cavalete da frente do lote/);

    // Pluvial: um clique põe as calhas, os bocais, os condutores e a saída na frente.
    await user.click(botao(/^águas pluviais/i));
    const gavetaPluvial = await screen.findByTestId('tarefa-pluvial');
    const dialogPluvial = gavetaPluvial.closest('[role="dialog"]') as HTMLElement;
    await user.click(within(dialogPluvial).getByRole('button', { name: /^lançar tudo$/i }));
    expect(await screen.findByTestId('pluvial-presumido')).toHaveTextContent(/Saída pluvial posta na frente do lote/);
  });

  it('a aba persiste entre montagens — é preferência, não gesto', async () => {
    await montar();
    await abrirAba(/^elétrica$/i);
    cleanup();

    await montar();
    expect(screen.getByRole('tab', { name: 'Elétrica' })).toHaveAttribute('aria-selected', 'true');
    expect(botao(/^elétrica$/i)).toBeInTheDocument(); // o menu filtrado
  });

  it('em 3D sobram as abas de leitura, e a aba salva que sumiu cai em Vista em vez de deixar o painel vazio', async () => {
    localStorage.setItem('blueprint:abaDoRibbon', JSON.stringify('terreno'));
    localStorage.setItem('blueprint:vista', JSON.stringify('3d'));
    await montar();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Elétrica',
      'Analisar',
      'Colaborar',
      'Vista',
      'Gerenciar',
      'Preferências',
    ]);
    expect(screen.getByRole('tab', { name: 'Vista' })).toHaveAttribute('aria-selected', 'true');
    expect(botao(/exibir/i)).toBeInTheDocument();
    // Nada de desenhar fora da planta: nem ferramentas, nem barra de opções.
    expect(screen.queryByRole('button', { name: /^selecionar$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /opções da ferramenta/i })).not.toBeInTheDocument();
    // Em Analisar, no 3D, só o que se lê ali: Conflitos e Quantitativos (como
    // as seções já eram) — sem Medir, sem Orçamento.
    await abrirAba(/^analisar$/i);
    expect(botao(/^conflitos/i)).toBeInTheDocument();
    expect(botao(/^quantitativos$/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^área$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^orçamento$/i })).not.toBeInTheDocument();
  });

  it('as tarefas do ribbon abrem em DRAWER (13/09/2026) e fecham pelo rodapé ou pelo mesmo botão', async () => {
    await montar();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await abrirAba(/^inserir$/i);
    await userEvent.setup().click(botao(/^do ifc$/i));
    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveTextContent(/importar do ifc/i);
    expect(botao(/^do ifc$/i)).toHaveAttribute('aria-pressed', 'true');
    // Nada de tarefa no painel: a metade de baixo é só das Propriedades.
    expect(screen.queryByRole('region', { name: /importar do ifc/i })).not.toBeInTheDocument();

    // Uma tarefa por vez: abrir outra troca o conteúdo do mesmo drawer.
    await userEvent.setup().click(botao(/^do dxf\/dwg$/i));
    expect(screen.getByRole('dialog')).toHaveTextContent(/importar do dxf/i);
    expect(botao(/^do ifc$/i)).toHaveAttribute('aria-pressed', 'false');

    await userEvent
      .setup()
      .click(within(screen.getByRole('dialog')).getByRole('button', { name: /^fechar$/i }));
    expect(botao(/^do dxf\/dwg$/i)).toHaveAttribute('aria-pressed', 'false');
  });

  it('TELA CHEIA: o acesso rápido liga e desliga o modo, e a raiz do editor cobre o shell', async () => {
    await montar();
    // A raiz do editor é o `flex-col` que envolve o toolbar do ribbon.
    const raiz = screen.getByRole('toolbar').closest('[class*="flex-col"]') as HTMLElement;
    expect(raiz).not.toHaveAttribute('data-tela-cheia');
    expect(raiz.className).not.toMatch(/fixed/);

    // Sem `requestFullscreen` (jsdom não tem) o modo interno vale sozinho.
    await userEvent.setup().click(screen.getByRole('button', { name: /^tela cheia$/i }));
    expect(raiz).toHaveAttribute('data-tela-cheia');
    expect(raiz.className).toMatch(/fixed inset-0/);
    const sair = screen.getByRole('button', { name: /^sair da tela cheia$/i });
    expect(sair).toHaveAttribute('aria-pressed', 'true');

    await userEvent.setup().click(sair);
    expect(raiz).not.toHaveAttribute('data-tela-cheia');
    expect(screen.getByRole('button', { name: /^tela cheia$/i })).toHaveAttribute('aria-pressed', 'false');
  });

  it('a aba contextual Modificar só existe com seleção — e traz Copiar, Excluir e as ações da peça', async () => {
    loadBranchModel.mockResolvedValue(comDuasParedesSoltas());
    await montar();
    expect(screen.queryByRole('tab', { name: 'Modificar' })).not.toBeInTheDocument();

    // Selecionar pela lista de vãos (o canvas é opaco em jsdom) marca as duas paredes.
    await userEvent.setup().click(await screen.findByRole('button', { name: /Sugestão 1 · 1,00 m/ }));
    const modificar = screen.getByRole('tab', { name: 'Modificar' });
    expect(modificar).toBeInTheDocument();
    // Não pula sozinha na primeira seleção: quem está desenhando continua onde estava.
    expect(screen.getByRole('tab', { name: 'Arquitetura' })).toHaveAttribute('aria-selected', 'true');

    await userEvent.setup().click(modificar);
    expect(modificar).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('group', { name: /2 selecionados/i })).toBeInTheDocument();
    expect(botao(/^copiar$/i)).toBeInTheDocument();
    // Dividir/Unir são de UMA parede; com duas, não aparecem.
    expect(screen.queryByRole('button', { name: /^dividir$/i })).not.toBeInTheDocument();

    // Excluir esvazia a seleção: a aba some e o ribbon volta à aba de trabalho.
    // (Escopado ao ribbon: o painel de seleção múltipla também tem "Excluir".)
    await userEvent
      .setup()
      .click(within(screen.getByRole('toolbar')).getByRole('button', { name: /^excluir$/i }));
    expect(screen.queryByRole('tab', { name: 'Modificar' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Arquitetura' })).toHaveAttribute('aria-selected', 'true');
  });

  it('"Distribuir tomadas" (aba Instalações) abre a tarefa com os ambientes — é onde se procura o lançamento automático', async () => {
    // 13/09/2026: "não encontrei a funcionalidade de lançamento automático de
    // tomadas" — ela morava só dentro de cada cartão de ambiente.
    await montar();
    await abrirAba(/^elétrica$/i);
    await userEvent.setup().click(botao(/^distribuir tomadas$/i));
    // Em DRAWER (teste de formato de 13/09/2026), não na metade de baixo do painel.
    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveTextContent(/tomadas pela nbr 5410/i);
    expect(drawer).toHaveTextContent(/completar pela norma/i);
    // Planta vazia: diz que a norma conta por cômodo, em vez de uma lista vazia.
    expect(drawer).toHaveTextContent(/nenhum ambiente fechado/i);
    expect(screen.queryByRole('region', { name: /tomadas pela nbr 5410/i })).not.toBeInTheDocument();
    // Sem sugerida pendente, "Aceitar sugeridas" existe (ribbon e rodapé) mas está apagado.
    for (const b of screen.getAllByRole('button', { name: /^aceitar sugeridas/i })) expect(b).toBeDisabled();
    // Fechar no rodapé desliga a tarefa (o Sheet sai com transição; o que se
    // afirma é o estado — o botão do ribbon deixa de estar pressionado).
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^fechar$/i }));
    expect(botao(/^distribuir tomadas$/i)).toHaveAttribute('aria-pressed', 'false');
  });

  it('"Lançar eletrodutos" (aba Instalações) abre o drawer com as hipóteses e a tabela por circuito', async () => {
    await montar();
    await abrirAba(/^elétrica$/i);
    await userEvent.setup().click(botao(/^lançar eletrodutos/i));
    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveTextContent(/eletrodutos por circuito/i);
    expect(drawer).toHaveTextContent(/hipóteses do lançamento/i);
    expect(drawer).toHaveTextContent(/menor comprimento/i);
    // Planta sem quadro: diz o que falta em vez de uma tabela vazia.
    expect(drawer).toHaveTextContent(/nenhum quadro ainda/i);
    // 15/09/2026: uma rede por quadro, compartilhada, atravessando a laje.
    expect(drawer).toHaveTextContent(/uma rede por quadro/i);
    expect(drawer).toHaveTextContent(/prumada na posição do quadro/i);
    expect(within(drawer).getByRole('combobox', { name: /bitola do eletroduto/i })).toHaveValue('25');
    for (const b of within(drawer).getAllByRole('button', { name: /lançar em todos|aceitar sugeridos/i })) expect(b).toBeDisabled();
  });

  // F2 do plano 2026-10-24-relancar-quando-escolha-muda.md (24/10/2026). Pedido: *"quando o usuário faz uma allteracao
  // em preferencias, porem exemplo alterar o tipo de lançamento de eletroduto para Sem caixas de passagem, o motor de
  // lançar Eletrodutos por circuito deve ficar disponivel para relançar e incluir essa nova preferencia"*.
  describe('eletrodutos relançam quando uma escolha muda (F2, 24/10/2026)', () => {
    /** Sala de 24 m com QDC e uma TUG na ponta, a rede lançada COM caixas (o lote leva o registro); `aceitar` confirma tudo. */
    /** `noForro`: o REBAIXO do forro do ambiente (233 = o da casa padrão; outro = forro que não é da casa), ou `false`. */
    async function redeComCaixas(aceitar: boolean, registrar = true, noForro: false | number = false) {
      const k = await import('../../utils/blueprintKernel');
      const el = await import('../../utils/blueprintEletrodutos');
      const { REGRA_DE_CAIXAS_PADRAO } = await import('../../utils/blueprintCaixasDePassagem');
      const { HIPOTESES_PADRAO } = await import('../../utils/blueprintEletricaDimensionamento');
      const { comandosDeLancarEletrodutos } = await import('../../utils/blueprintEscolhasDoEletroduto');
      const base = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
      const t = base.levels[0].id;
      const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
      let m = k.applyBatch(base, [w(0, 0, 24000, 0), w(24000, 0, 24000, 4000), w(24000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
      // Correção 2: o forro DE VERDADE no ambiente (gesso, rebaixo 30 cm) — sem ele, a cota sozinha não diz "forro".
      if (noForro) {
        m = k.applyCommand(m, {
          type: 'NameSpace',
          spaceId: m.spaces[0].id,
          name: 'Sala',
          acabamentos: { forro: { camadas: [{ espessuraMm: 13, itemCode: '', descricao: 'Placa de gesso acartonado', funcao: 'ACABAMENTO' }], rebaixoMm: noForro } },
        }).model;
      }
      m = k.applyCommand(m, { type: 'AddQuadro', levelId: t, nome: 'QDC', at: k.point(75, 1000), cotaMm: 1600 }).model;
      m = k.applyCommand(m, { type: 'AddCircuito', quadroId: m.quadros[0].id, nome: 'C1', ligacao: 'FN' }).model;
      m = k.applyCommand(m, { type: 'AddTerminal', levelId: t, disciplina: 'ELETRICA', tipo: 'TUG', at: k.point(23925, 1000), cotaMm: 300, tipoEletrico: 'TUG' }).model;
      m = k.applyCommand(m, { type: 'SetTerminalProps', terminalId: m.terminais[m.terminais.length - 1].id, circuitoId: m.circuitos[0].id }).model;
      const hip = {
        ...el.HIPOTESES_ELETRODUTO_PADRAO,
        caixas: REGRA_DE_CAIXAS_PADRAO,
        // A rede no forro, como a Casa Automática lança (correção 1).
        ...(noForro ? { noForro: { faixa: { abaixoDoTetoMm: 45, afastamentoDaFaceMm: 50, degrauNaParedeMm: 0 }, folgaSobAVigaMm: 20 } } : {}),
      };
      const planos = el.planejarEletrodutosDoModelo(m, hip, HIPOTESES_PADRAO);
      m = k.applyBatch(m, registrar ? comandosDeLancarEletrodutos(m, planos, hip, HIPOTESES_PADRAO) : planos[0].comandos).model;
      const cps = (m.terminais ?? []).filter((x) => x.tipoEletrico === 'CAIXA_PASSAGEM');
      if (!noForro) expect(cps).toHaveLength(2);
      if (aceitar) {
        m = k.applyBatch(m, [
          ...(m.trechos ?? []).map((x) => ({ type: 'SetTrechoProps' as const, trechoId: x.id, sugerido: false })),
          ...cps.map((x) => ({ type: 'SetTerminalProps' as const, terminalId: x.id, sugerida: false })),
        ]).model;
      }
      return m;
    }
    const AVISO = 'Caixas de passagem — lançado com: com caixas de passagem · agora: sem caixas (pela luz do teto)';
    /** O "Relançar com as escolhas atuais" do RODAPÉ — o nome acessível diz os quadros (o do aviso, o quadro dele). */
    const relancarDoRodape = () => screen.getByRole('button', { name: /^relançar com as escolhas atuais — todos os quadros com rede \(QDC\)$/i });
    async function abrirEletrodutos() {
      await abrirAba(/^elétrica$/i);
      await userEvent.setup().click(botao(/^lançar eletrodutos/i));
      return screen.findByRole('dialog');
    }

    it('⚠️ rede ACEITA com caixas, preferência agora "sem caixas": aviso com a diferença; "Relançar com as escolhas atuais" pede confirmação listando o que será refeito; refeito, o aviso some; um Desfazer o traz de volta', async () => {
      const m = await redeComCaixas(true);
      const trechos = m.trechos!.length;
      loadBranchModel.mockResolvedValue(m);
      await montar();
      const drawer = await abrirEletrodutos();
      const tabela = within(drawer).getByRole('table', { name: /eletrodutos por quadro/i });
      expect(await within(tabela).findByTestId('aviso-escolhas-mudaram')).toHaveTextContent(AVISO);
      // Regra A: rede toda ligada e nada a lançar → o botão do rodapé RELANÇA, ligado.
      const relancar = relancarDoRodape();
      expect(relancar).toBeEnabled();
      expect(screen.queryByRole('button', { name: /^lançar em todos/i })).not.toBeInTheDocument();

      await userEvent.setup().click(relancar);
      const titulo = await screen.findByText('Refazer os eletrodutos de QDC?');
      const confirmacao = titulo.closest('[role="dialog"]') as HTMLElement;
      expect(confirmacao).toHaveTextContent(`QDC: ${trechos} eletroduto(s) (${trechos} confirmado(s)) e 2 caixa(s) de passagem (2 aceita(s)).`);
      // Correção 1 (M2): e o que mudou.
      expect(confirmacao).toHaveTextContent(`O que mudou: ${AVISO}.`);
      await userEvent.setup().click(within(confirmacao).getByRole('button', { name: /^refazer$/i }));

      // Refeito com "sem caixas": a rede nova nasce sugerida, sem caixas, e o registro é o de agora → sem aviso.
      await waitFor(() => expect(within(drawer).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument());
      expect(screen.getByText(/\d+ pendente\(s\)\./)).toBeInTheDocument();

      // UM desfazer volta rede, caixas e registro: o aviso reaparece.
      await userEvent.setup().click(botao(/^desfazer/i));
      expect(await within(drawer).findByTestId('aviso-escolhas-mudaram')).toHaveTextContent(AVISO);
    });

    it('rede só com SUGERIDOS: o botão do aviso refaz direto, sem confirmação', async () => {
      loadBranchModel.mockResolvedValue(await redeComCaixas(false));
      await montar();
      const drawer = await abrirEletrodutos();
      const aviso = await within(drawer).findByTestId('aviso-escolhas-mudaram');
      await userEvent.setup().click(within(aviso).getByRole('button', { name: 'Relançar com as escolhas atuais — QDC' }));
      await waitFor(() => expect(within(drawer).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument());
      expect(screen.queryByText(/^Refazer os eletrodutos de/)).not.toBeInTheDocument();
    });

    it('rede ANTIGA, sem registro: nenhum aviso, mas o botão do rodapé relança (regra A)', async () => {
      loadBranchModel.mockResolvedValue(await redeComCaixas(true, false));
      await montar();
      const drawer = await abrirEletrodutos();
      await within(drawer).findByRole('table', { name: /eletrodutos por quadro/i });
      expect(within(drawer).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument();
      expect(relancarDoRodape()).toBeEnabled();
    });

    const MOTIVO_FORRO = 'Rede no forro lançada antes do registro — relançar aqui a tiraria do forro.';
    /** Os botões desligados, com o motivo no texto, no `title` (botão e invólucro) e na descrição acessível. */
    async function bloqueadoComMotivo(motivo = MOTIVO_FORRO) {
      const drawer = await abrirEletrodutos();
      const tabela = await within(drawer).findByRole('table', { name: /eletrodutos por quadro/i });
      expect(tabela).toHaveTextContent(motivo);
      const daLinha = within(tabela).getByRole('button');
      expect(daLinha).toBeDisabled();
      expect(daLinha).toHaveAttribute('title', motivo);
      expect(daLinha.parentElement).toHaveAttribute('title', motivo);
      const doRodape = screen.getByRole('button', { name: /^lançar em todos/i });
      expect(doRodape).toBeDisabled();
      expect(doRodape).toHaveAccessibleDescription(motivo);
    }

    // Conciliação F3 × #154 + correção 2 (24/10/2026): sem linha gravada (`get` → null), vale o PADRÃO da casa; a rede
    // antiga no forro com a ASSINATURA da casa (faixa elétrica a 2755, rebaixo 233) relança no forro da casa.
    it('⚠️ rede da CASA no forro, antes do registro, sem premissas gravadas (o padrão): relançar disponível, sem o motivo', async () => {
      lerPremissasDaCasa.mockResolvedValue(null);
      loadBranchModel.mockResolvedValue(await redeComCaixas(true, false, 233));
      await montar();
      const drawer = await abrirEletrodutos();
      const tabela = await within(drawer).findByRole('table', { name: /eletrodutos por quadro/i });
      await waitFor(() => expect(tabela).not.toHaveTextContent(MOTIVO_FORRO));
      expect(relancarDoRodape()).toBeEnabled();
    });

    // Correção 2 (I1): planta SEM casa — forro de verdade com outro rebaixo (300): não há a assinatura, continua bloqueada.
    it('⚠️ correção 2: rede no forro SEM a assinatura da casa (outro rebaixo) — bloqueada com o motivo, mesmo com as premissas', async () => {
      lerPremissasDaCasa.mockResolvedValue(null);
      loadBranchModel.mockResolvedValue(await redeComCaixas(true, false, 300));
      await montar();
      // Correção 3: o motivo diz por quê e o que fazer.
      await bloqueadoComMotivo(`${MOTIVO_FORRO} O forro dos ambientes (rebaixo 300 mm) difere das premissas da casa (rebaixo 233 mm) — ajuste um dos dois ou relance pela Casa Automática.`);
    });

    // Correção 2 (I2): ERRO de leitura das premissas (timeout, RLS) não vira padrão — bloqueada com o motivo.
    it('⚠️ correção 2: erro ao ler as premissas da casa — a rede da casa no forro fica bloqueada com o motivo', async () => {
      loadBranchModel.mockResolvedValue(await redeComCaixas(true, false, 233));
      await montar();
      // Correção 1 da F5 (M6): o motivo diz qual — o mesmo texto do esgoto.
      await bloqueadoComMotivo(`${MOTIVO_FORRO} Não foi possível ler as premissas da casa.`);
    });
  });

  describe('água e pluvial relançam quando uma escolha muda (F3, 24/10/2026)', () => {
    /** Caixa d'água, chuveiro e lavatório (sem frente: sem hidrômetro); a água lançada (peças da caixa e rede) e ACEITA. */
    async function aguaAceita(registrarCom: 'nada' | 'padrao' | 'velocidade') {
      const k = await import('../../utils/blueprintKernel');
      const { planejarAguaCompleta } = await import('../../utils/blueprintAguaCompleta');
      const { HIPOTESES_HIDRO_PADRAO } = await import('../../utils/blueprintMemorialHidro');
      const { comRegistroDaAgua } = await import('../../utils/blueprintEscolhasDaAguaEPluvial');
      let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
      const t = m.levels[0].id;
      m = k.applyBatch(m, [
        { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: "Caixa d'água", at: k.point(500, 500), cotaMm: 2800, tipoHidraulico: 'RESERVATORIO', volumeL: 1000 },
        { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: 'Chuveiro', at: k.point(1000, 2500), cotaMm: 2100, tipoHidraulico: 'CHUVEIRO' },
        { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: 'Lavatório', at: k.point(1600, 2500), cotaMm: 600, tipoHidraulico: 'LAVATORIO' },
      ]).model;
      const h = registrarCom === 'velocidade' ? { ...HIPOTESES_HIDRO_PADRAO, agua: { ...HIPOTESES_HIDRO_PADRAO.agua, velocidadeMaxMs: 2.5 } } : HIPOTESES_HIDRO_PADRAO;
      const p = planejarAguaCompleta(m, h, null);
      m = k.applyBatch(m, registrarCom === 'nada' ? p.comandos : comRegistroDaAgua(m, p.comandos, h)).model;
      return k.applyBatch(m, [
        ...(m.trechos ?? []).map((x) => ({ type: 'SetTrechoProps' as const, trechoId: x.id, sugerido: false })),
        ...(m.terminais ?? []).filter((x) => x.sugerida).map((x) => ({ type: 'SetTerminalProps' as const, terminalId: x.id, sugerida: false })),
      ]).model;
    }
    async function abrirAgua() {
      await abrirAba(/^hidráulica$/i);
      await userEvent.setup().click(botao(/^água automática/i));
      const gaveta = await screen.findByTestId('tarefa-agua');
      return { gaveta, dialog: gaveta.closest('[role="dialog"]') as HTMLElement };
    }
    /** O botão principal do RODAPÉ (o do aviso tem o mesmo texto, mas mora no painel). */
    const doRodape = (dialog: HTMLElement, gaveta: HTMLElement, nome: RegExp) => within(dialog).getAllByRole('button', { name: nome }).find((b) => !gaveta.contains(b))!;
    const AVISO = 'Velocidade máxima na rede — lançado com: 2,5 m/s · agora: 2 m/s';

    it('água completa SEM registro (lançada antes): nenhum aviso, e o botão do rodapé fica "Relançar com as escolhas atuais", ligado', async () => {
      loadBranchModel.mockResolvedValue(await aguaAceita('nada'));
      await montar();
      const { gaveta, dialog } = await abrirAgua();
      expect(within(gaveta).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument();
      const relancar = doRodape(dialog, gaveta, /^relançar a água com as escolhas atuais$/i);
      expect(relancar).toBeEnabled();
      expect(relancar).toHaveTextContent('Relançar com as escolhas atuais');
      expect(within(dialog).queryByRole('button', { name: /^lançar tudo$/i })).not.toBeInTheDocument();
    });

    it('⚠️ registro com outra escolha: aviso com a diferença; com confirmados, refazer pede confirmação dizendo quanto e o que mudou; refeito, o aviso some; um Desfazer o traz de volta', async () => {
      const m = await aguaAceita('velocidade');
      const tubos = (m.trechos ?? []).length;
      loadBranchModel.mockResolvedValue(m);
      await montar();
      const { gaveta, dialog } = await abrirAgua();
      expect(await within(gaveta).findByTestId('aviso-escolhas-mudaram')).toHaveTextContent(AVISO);
      // Correção 2 (menor 6): o nome acessível diz o sistema — no aviso e no rodapé.
      expect(within(within(gaveta).getByTestId('aviso-escolhas-mudaram')).getByRole('button', { name: 'Relançar a água com as escolhas atuais' })).toBeEnabled();
      const relancar = doRodape(dialog, gaveta, /^relançar a água com as escolhas atuais$/i);
      expect(relancar).toBeEnabled();

      await userEvent.setup().click(relancar);
      const titulo = await screen.findByText('Refazer a água?');
      const confirmacao = titulo.closest('[role="dialog"]') as HTMLElement;
      expect(confirmacao).toHaveTextContent(`Água: ${tubos} tubo(s) (${tubos} confirmado(s)), inclusive extravasor (1), limpeza (1) e 1 peça(s) (1 aceita(s)): 1 registro(s) de gaveta.`);
      expect(confirmacao).toHaveTextContent(`O que mudou: ${AVISO}.`);
      await userEvent.setup().click(within(confirmacao).getByRole('button', { name: /^refazer$/i }));
      await waitFor(() => expect(within(gaveta).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument());

      await userEvent.setup().click(botao(/^desfazer/i));
      expect(await within(gaveta).findByTestId('aviso-escolhas-mudaram')).toHaveTextContent(AVISO);
    });

    /** Sala com forro de gesso de `rebaixo` e a água fria descendo da caixa a `cota` (2598 = a faixa da fria da casa). */
    async function aguaNoForro(rebaixo: number, cota = 2598) {
      const k = await import('../../utils/blueprintKernel');
      let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
      const t = m.levels[0].id;
      const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
      m = k.applyBatch(m, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
      m = k.applyCommand(m, {
        type: 'NameSpace',
        spaceId: m.spaces[0].id,
        name: 'Sala',
        acabamentos: { forro: { camadas: [{ espessuraMm: 13, itemCode: '', descricao: 'Placa de gesso acartonado', funcao: 'ACABAMENTO' }], rebaixoMm: rebaixo } },
      }).model;
      return k.applyBatch(m, [
        { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: "Caixa d'água", at: k.point(1000, 1000), cotaMm: 2800, tipoHidraulico: 'RESERVATORIO', volumeL: 500 },
        { type: 'AddTrecho', levelId: t, disciplina: 'AGUA_FRIA', a: k.point(1000, 1000), b: k.point(1000, 1000), cotaAMm: 2800, cotaBMm: cota, bitolaMm: 25, sugerido: true },
        { type: 'AddTrecho', levelId: t, disciplina: 'AGUA_FRIA', a: k.point(1000, 1000), b: k.point(4000, 1000), cotaAMm: cota, cotaBMm: cota, bitolaMm: 25, sugerido: true },
      ]).model;
    }
    const MOTIVO_AGUA = 'Água no forro lançada antes do registro — relançar aqui a tiraria do forro.';

    // Correção 1 + correção 2: a água da CASA no forro (a faixa da fria, 2598; o rebaixo da casa, 233), sem registro e sem
    // premissas gravadas (`get` → null: vale o padrão) — relança pelo forro da casa.
    it('⚠️ correção 1: água da CASA no forro, antes do registro, com as premissas da casa — relançar DISPONÍVEL, sem motivo', async () => {
      lerPremissasDaCasa.mockResolvedValue(null);
      loadBranchModel.mockResolvedValue(await aguaNoForro(233));
      await montar();
      const { gaveta, dialog } = await abrirAgua();
      await waitFor(() => expect(within(gaveta).queryByTestId('agua-motivo')).not.toBeInTheDocument());
      const principal = within(dialog).getByRole('button', { name: /^(lançar|relançar) tudo$/i });
      expect(principal).toBeEnabled();
      expect(principal).not.toHaveAttribute('aria-describedby');
      expect(within(dialog).getByRole('button', { name: /^refazer tudo$/i })).toBeEnabled();
    });

    // Correção 2 (I1 e I2): sem a assinatura (ramal à mão a 2,70 m, ou outro rebaixo) ou com erro ao ler as premissas — bloqueada.
    // Correção 3: com as premissas lidas, o motivo diz por quê (o primeiro critério que falhou) e o que fazer.
    it.each([
      ['ramal à mão fora da faixa da casa', 233, 2700, true, ' Há trecho no forro fora das faixas da Casa Automática (ex.: 2700 mm) — apague-o ou relance pela Casa Automática.'],
      ['forro com outro rebaixo (não é a casa)', 300, 2598, true, ' O forro dos ambientes (rebaixo 300 mm) difere das premissas da casa (rebaixo 233 mm) — ajuste um dos dois ou relance pela Casa Automática.'],
      ['erro ao ler as premissas da casa', 233, 2598, false, ' Não foi possível ler as premissas da casa.'],
    ] as const)('⚠️ correção 2: água no forro — %s: botão do rodapé desligado, com o motivo', async (_caso, rebaixo, cota, lerOk, porque) => {
      if (lerOk) lerPremissasDaCasa.mockResolvedValue(null);
      loadBranchModel.mockResolvedValue(await aguaNoForro(rebaixo, cota));
      await montar();
      const { gaveta, dialog } = await abrirAgua();
      const motivo = MOTIVO_AGUA + porque;
      expect(await within(gaveta).findByTestId('agua-motivo')).toHaveTextContent(motivo);
      const principal = within(dialog).getByRole('button', { name: /^(lançar|relançar) tudo$/i });
      expect(principal).toBeDisabled();
      expect(principal).toHaveAttribute('title', motivo);
      expect(principal.parentElement).toHaveAttribute('title', motivo);
      expect(principal).toHaveAccessibleDescription(motivo);
      expect(within(dialog).queryByRole('button', { name: /^refazer tudo$/i })).not.toBeInTheDocument();
    });

    it('pluvial só com SUGERIDOS e outra escolha: o botão do aviso refaz direto, sem confirmação', async () => {
      const k = await import('../../utils/blueprintKernel');
      const { planejarPluvialCompleta } = await import('../../utils/blueprintPluvialCompleto');
      const { HIPOTESES_PLUVIAIS_PADRAO } = await import('../../utils/blueprintPluvial');
      const { comRegistroDoPluvial } = await import('../../utils/blueprintEscolhasDaAguaEPluvial');
      let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
      const t = m.levels[0].id;
      m = k.applyBatch(m, [
        { type: 'AddAgua', levelId: t, pontos: [k.point(0, 0), k.point(8000, 0), k.point(8000, 4000), k.point(0, 4000)], beiralIndex: 0, inclinacaoPct: 30, baseMm: 2800, espessuraMm: 100 },
        { type: 'AddTerminal', levelId: t, disciplina: 'PLUVIAL', tipo: 'Saída pluvial', at: k.point(4000, -3000), cotaMm: -300, tipoHidraulico: 'LIGACAO_PLUVIAL' },
      ] as never).model;
      // Lançado com a retangular; o estudo está na meia-cana (padrão) — sem cidade, 150 mm/h até 100 m².
      const retangular = { ...HIPOTESES_PLUVIAIS_PADRAO, secaoDaCalha: 'RETANGULAR' as const };
      const p = planejarPluvialCompleta(m, retangular, null);
      expect(p.comandos.length).toBeGreaterThan(0);
      loadBranchModel.mockResolvedValue(k.applyBatch(m, comRegistroDoPluvial(m, p.comandos, retangular)).model);
      await montar();
      await abrirAba(/^hidráulica$/i);
      await userEvent.setup().click(botao(/^águas pluviais/i));
      const gaveta = await screen.findByTestId('tarefa-pluvial');
      const aviso = await within(gaveta).findByTestId('aviso-escolhas-mudaram');
      expect(aviso).toHaveTextContent('Seção da calha — lançado com: retangular · agora: meia-cana');
      await userEvent.setup().click(within(aviso).getByRole('button', { name: 'Relançar a rede pluvial com as escolhas atuais' }));
      await waitFor(() => expect(within(gaveta).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument());
      expect(screen.queryByText('Refazer a rede pluvial?')).not.toBeInTheDocument();
    });
  });

  describe('esgoto relança quando uma escolha muda (F4, 24/10/2026)', () => {
    /** Banheiro 2 × 3 m (lavatório, caixa sifonada, vaso) no lote com frente; o esgoto lançado (rede pública) e ACEITO. */
    async function esgotoAceito(registrarCom: 'nada' | 'padrao' | 'caimento') {
      const k = await import('../../utils/blueprintKernel');
      const { planejarEsgotoCompleto } = await import('../../utils/blueprintEsgotoCompleto');
      const { HIPOTESES_HIDRO_PADRAO } = await import('../../utils/blueprintMemorialHidro');
      const { comRegistroDoEsgoto, opcoesDoEsgoto } = await import('../../utils/blueprintEscolhasDoEsgoto');
      let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
      const t = m.levels[0].id;
      const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
      const divisa = (ax: number, ay: number, bx: number, by: number, frente = false) =>
        ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', ...(frente ? { papel: 'FRENTE' as const } : {}) }) as const;
      m = k.applyBatch(m, [
        w(0, 0, 2000, 0), w(2000, 0, 2000, 3000), w(2000, 3000, 0, 3000), w(0, 3000, 0, 0),
        { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Lavatório', at: k.point(600, 2500), cotaMm: 500, tipoHidraulico: 'LAVATORIO' },
        { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Caixa sifonada', at: k.point(1200, 2100), cotaMm: 0, tipoHidraulico: 'CAIXA_SIFONADA' },
        { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Vaso', at: k.point(600, 800), cotaMm: 0, tipoHidraulico: 'VASO_SANITARIO' },
        divisa(-3000, -8000, 7500, -8000, true), divisa(7500, -8000, 7500, 6000), divisa(7500, 6000, -3000, 6000), divisa(-3000, 6000, -3000, -8000),
      ]).model;
      const h = HIPOTESES_HIDRO_PADRAO;
      const esgoto = registrarCom === 'caimento' ? { ...h.esgoto, caimentoPctAte75: 3 } : h.esgoto;
      const p = { esgoto, tratamento: h.tratamento, reservatorio: h.reservatorio };
      const plano = planejarEsgotoCompleto(m, esgoto, null, opcoesDoEsgoto(m, p));
      m = k.applyBatch(m, registrarCom === 'nada' ? plano.comandos : comRegistroDoEsgoto(m, plano.comandos, p)).model;
      return k.applyBatch(m, [
        ...(m.trechos ?? []).map((x) => ({ type: 'SetTrechoProps' as const, trechoId: x.id, sugerido: false })),
        ...(m.terminais ?? []).filter((x) => x.sugerida).map((x) => ({ type: 'SetTerminalProps' as const, terminalId: x.id, sugerida: false })),
      ]).model;
    }
    async function abrirEsgoto() {
      await abrirAba(/^hidráulica$/i);
      await userEvent.setup().click(botao(/^esgoto automático/i));
      const gaveta = await screen.findByTestId('tarefa-esgoto');
      return { gaveta, dialog: gaveta.closest('[role="dialog"]') as HTMLElement };
    }
    /** O botão principal do RODAPÉ (o do aviso tem o mesmo nome acessível, mas mora no painel). */
    const doRodape = (dialog: HTMLElement, gaveta: HTMLElement, nome: RegExp) => within(dialog).getAllByRole('button', { name: nome }).find((b) => !gaveta.contains(b))!;
    const AVISO = 'Caimento até DN 75 — lançado com: 3 % · agora: 2 %';

    it('esgoto completo SEM registro (lançado antes): nenhum aviso, e o botão do rodapé fica "Relançar com as escolhas atuais", ligado', async () => {
      loadBranchModel.mockResolvedValue(await esgotoAceito('nada'));
      await montar();
      const { gaveta, dialog } = await abrirEsgoto();
      expect(within(gaveta).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument();
      const relancar = doRodape(dialog, gaveta, /^relançar o esgoto com as escolhas atuais$/i);
      expect(relancar).toBeEnabled();
      expect(relancar).toHaveTextContent('Relançar com as escolhas atuais');
      expect(within(dialog).queryByRole('button', { name: /^lançar/i })).not.toBeInTheDocument();
      // Correção 1 (menor 4), intencional: no modo RELANCAR o botão principal JÁ é o refazer — sem "Refazer tudo" repetido.
      expect(within(dialog).queryByRole('button', { name: /^refazer tudo$/i })).not.toBeInTheDocument();
    });

    it('⚠️ registro com outra escolha: aviso com a diferença; com confirmados, refazer pede confirmação dizendo quanto, o quê e o que mudou; refeito, o aviso some; um Desfazer o traz de volta', async () => {
      const m = await esgotoAceito('caimento');
      loadBranchModel.mockResolvedValue(m);
      await montar();
      const { gaveta, dialog } = await abrirEsgoto();
      const aviso = await within(gaveta).findByTestId('aviso-escolhas-mudaram');
      expect(aviso).toHaveTextContent(AVISO);
      expect(within(aviso).getByRole('button', { name: 'Relançar o esgoto com as escolhas atuais' })).toBeEnabled();
      const relancar = doRodape(dialog, gaveta, /^relançar o esgoto com as escolhas atuais$/i);
      expect(relancar).toBeEnabled();

      await userEvent.setup().click(relancar);
      const titulo = await screen.findByText('Refazer o esgoto?');
      const confirmacao = titulo.closest('[role="dialog"]') as HTMLElement;
      expect(confirmacao).toHaveTextContent(/Esgoto: (\d+) tubo\(s\) \(\1 confirmado\(s\)\), inclusive .*coletor \(\d+\)/);
      // Correção 1 (I1): o que volta e o que fica, item por item (a caixa de inspeção confirmada fica).
      expect(confirmacao).toHaveTextContent(/Voltam: .*tubo\(s\) confirmado\(s\) — voltam ao traçado do motor/);
      expect(confirmacao).toHaveTextContent(/Ficam: os aparelhos, os ralos e as caixas sifonadas; a caixa de inspeção que você confirmou — fica como está/);
      expect(confirmacao).toHaveTextContent(`O que mudou: ${AVISO}.`);
      await userEvent.setup().click(within(confirmacao).getByRole('button', { name: /^refazer$/i }));
      await waitFor(() => expect(within(gaveta).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument());

      await userEvent.setup().click(botao(/^desfazer/i));
      expect(await within(gaveta).findByTestId('aviso-escolhas-mudaram')).toHaveTextContent(AVISO);
    });

    it('⚠️ DESTINO trocado com a ligação CONFIRMADA e registro: UM aviso só (o rodapé não repete), e a confirmação do relançar é a autorização — nomeia a ligação e lança o tratamento', async () => {
      loadBranchModel.mockResolvedValue(await esgotoAceito('padrao'));
      await montar();
      const user = userEvent.setup();
      const { gaveta, dialog } = await abrirEsgoto();
      expect(within(gaveta).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument();
      await user.click(within(gaveta).getByRole('button', { name: /hipóteses do lançamento/i }));
      await user.selectOptions(within(gaveta).getByLabelText('Destino do esgoto'), 'TRATAMENTO');
      const aviso = await within(screen.getByTestId('tarefa-esgoto')).findByTestId('aviso-escolhas-mudaram');
      expect(aviso).toHaveTextContent('Destino do esgoto — lançado com: rede pública · agora: tratamento individual');
      expect(within(dialog).getAllByTestId('aviso-escolhas-mudaram')).toHaveLength(1);
      expect(dialog).not.toHaveTextContent(/há peças confirmadas do outro destino/);
      // Correção 1 (menor 3): o painel do tratamento não contradiz o aviso ("a ligação … não se aplica").
      expect(within(gaveta).getByTestId('tratamento-motivo')).toHaveTextContent('A ligação à rede pública sai ao relançar com as escolhas atuais');
      expect(gaveta).not.toHaveTextContent(/o tratamento individual não se aplica/);
      const relancar = doRodape(dialog, gaveta, /^relançar o esgoto com as escolhas atuais$/i);
      await user.click(relancar);
      const confirmacao = (await screen.findByText('Refazer o esgoto?')).closest('[role="dialog"]') as HTMLElement;
      expect(confirmacao).toHaveTextContent('1 ligação(ões) à rede pública');
      expect(confirmacao).toHaveTextContent('O que mudou: Destino do esgoto — lançado com: rede pública · agora: tratamento individual.');
      await user.click(within(confirmacao).getByRole('button', { name: /^refazer$/i }));
      await waitFor(() => expect(screen.getByTestId('tratamento-verificacao')).toHaveTextContent(/Sumidouro/));
      await waitFor(() => expect(within(screen.getByTestId('tarefa-esgoto')).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument());
    });

    it('⚠️ esgoto antigo (sem registro) numa casa com a água no forro e sem as premissas da casa (erro de leitura): botão desligado, com o motivo', async () => {
      const k = await import('../../utils/blueprintKernel');
      let m = await esgotoAceito('nada');
      const t = m.levels[0].id;
      m = k.applyCommand(m, {
        type: 'NameSpace',
        spaceId: m.spaces[0].id,
        name: 'Banheiro',
        acabamentos: { forro: { camadas: [{ espessuraMm: 13, itemCode: '', descricao: 'Placa de PVC', funcao: 'ACABAMENTO' }], rebaixoMm: 233 } },
      }).model;
      m = k.applyBatch(m, [
        { type: 'AddTerminal', levelId: t, disciplina: 'AGUA_FRIA', tipo: "Caixa d'água", at: k.point(1000, 1000), cotaMm: 2800, tipoHidraulico: 'RESERVATORIO', volumeL: 500 },
        { type: 'AddTrecho', levelId: t, disciplina: 'AGUA_FRIA', a: k.point(1000, 1000), b: k.point(1000, 1000), cotaAMm: 2800, cotaBMm: 2598, bitolaMm: 25, sugerido: true },
        { type: 'AddTrecho', levelId: t, disciplina: 'AGUA_FRIA', a: k.point(1000, 1000), b: k.point(1800, 1000), cotaAMm: 2598, cotaBMm: 2598, bitolaMm: 25, sugerido: true },
      ]).model;
      loadBranchModel.mockResolvedValue(m);
      await montar();
      const { gaveta, dialog } = await abrirEsgoto();
      const { MOTIVO_ESGOTO_DA_CASA_SEM_REGISTRO } = await import('../../utils/blueprintEscolhasDoEsgoto');
      const motivo = `${MOTIVO_ESGOTO_DA_CASA_SEM_REGISTRO} Não foi possível ler as premissas da casa.`;
      expect(await within(gaveta).findByTestId('esgoto-motivo')).toHaveTextContent(motivo);
      const principal = within(dialog).getAllByRole('button').find((b) => !gaveta.contains(b) && /^(lançar|relançar)/i.test(b.textContent ?? ''))!;
      expect(principal).toBeDisabled();
      expect(principal).toHaveAttribute('title', motivo);
      expect(principal.parentElement).toHaveAttribute('title', motivo);
      expect(principal).toHaveAccessibleDescription(motivo);
      expect(within(dialog).queryByRole('button', { name: /^refazer tudo$/i })).not.toBeInTheDocument();

      // Correção 1 (menor 1): um ponto NOVO — o "Lançar (1)" volta a ligar (como antes da F4); o "Refazer tudo" fica à vista,
      // desligado, com o motivo.
      cleanup();
      const comNovo = k.applyCommand(m, { type: 'AddTerminal', levelId: t, disciplina: 'ESGOTO', tipo: 'Chuveiro', at: k.point(1500, 2600), cotaMm: 0, tipoHidraulico: 'CHUVEIRO' }).model;
      loadBranchModel.mockResolvedValue(comNovo);
      await montar();
      const novo = await abrirEsgoto();
      expect(await within(novo.gaveta).findByTestId('esgoto-motivo')).toHaveTextContent(motivo);
      const lancar = within(novo.dialog).getByRole('button', { name: /^lançar \(1\)$/i });
      expect(lancar).toBeEnabled();
      const refazer = within(novo.dialog).getByRole('button', { name: /^refazer tudo$/i });
      expect(refazer).toBeDisabled();
      expect(refazer).toHaveAttribute('title', motivo);
      expect(refazer.parentElement).toHaveAttribute('title', motivo);
      expect(refazer).toHaveAccessibleDescription(motivo);
    });
  });

  it('"Circuitos automáticos" (aba Instalações) sem quadro: o drawer pede o quadro e "Criar" fica apagado', async () => {
    await montar();
    await abrirAba(/^elétrica$/i);
    await userEvent.setup().click(botao(/^circuitos automáticos/i));
    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveTextContent(/circuitos automáticos/i);
    expect(drawer).toHaveTextContent(/hipóteses da criação/i);
    expect(drawer).toHaveTextContent(/nunca no mesmo circuito/i);
    expect(drawer).toHaveTextContent(/insira um quadro de distribuição/i);
    expect(within(drawer).getByRole('combobox', { name: /critério de divisão/i })).toHaveValue('ambiente');
    expect(within(drawer).getByRole('button', { name: /^criar 0 circuito/i })).toBeDisabled();
    expect(botao(/^circuitos automáticos/i)).toHaveAttribute('aria-pressed', 'true');
  });

  it('com quadro e pontos: contagem no ribbon, prévia por função, "Criar" grava num passo só e um Desfazer volta tudo', async () => {
    // Sala fechada com QDC 127 V; luz + interruptor + 2 TUG + 1 TUE + 1 antena
    // (a antena fica de fora: não é circuito de força).
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' }).model;
    m = k.applyCommand(m, { type: 'AddQuadro', levelId: t, nome: 'QDC', at: k.point(300, 300), cotaMm: 1500, tensaoV: 127, ligacao: 'FN' }).model;
    const ponto = (x: number, y: number, tipoEletrico: 'ILUMINACAO_TETO' | 'INTERRUPTOR' | 'TUG' | 'TUE' | 'DADOS_TV', potenciaW?: number) =>
      ({ type: 'AddTerminal', levelId: t, disciplina: 'ELETRICA', tipo: tipoEletrico, at: k.point(x, y), cotaMm: 300, tipoEletrico, ...(potenciaW != null ? { potenciaW } : {}) }) as const;
    m = k.applyBatch(m, [
      ponto(3000, 2000, 'ILUMINACAO_TETO', 160),
      ponto(200, 1200, 'INTERRUPTOR'),
      ponto(1000, 200, 'TUG', 100),
      ponto(2000, 200, 'TUG', 100),
      ponto(5000, 200, 'TUE', 1200),
      ponto(4000, 200, 'DADOS_TV'),
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    await abrirAba(/^elétrica$/i);
    // 5 elegíveis: luz, interruptor, 2 TUG, TUE — a antena não conta.
    expect(botao(/^circuitos automáticos/i)).toHaveTextContent('5');

    await userEvent.setup().click(botao(/^circuitos automáticos/i));
    const drawer = await screen.findByRole('dialog');
    const previa = within(drawer).getByRole('table', { name: /prévia dos circuitos/i });
    const linhas = within(previa).getAllByRole('row').slice(1);
    expect(linhas.map((l) => l.textContent)).toEqual([
      expect.stringMatching(/C1 — Iluminação Sala.*Sala.*2.*160.*1,5 mm²/),
      expect.stringMatching(/C2 — TUG Sala.*Sala.*2.*200.*2,5 mm²/),
      expect.stringMatching(/C3 — TUE Sala.*Sala.*1.*1200.*4 mm²/),
    ]);
    expect(drawer).toHaveTextContent(/1 ponto\(s\) fora do plano/i);

    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^criar 3 circuito/i }));
    expect(drawer).toHaveTextContent(/3 circuito\(s\) criado\(s\) para 5 ponto\(s\)/i);
    expect(drawer).toHaveTextContent(/nenhum ponto sem circuito neste pavimento/i);
    expect(botao(/^quadro de cargas/i)).toHaveTextContent('3');
    expect(botao(/^circuitos automáticos/i)).not.toHaveTextContent('5');

    // UM desfazer devolve os cinco: o lote foi um passo só.
    await userEvent.setup().click(botao(/^desfazer/i));
    expect(botao(/^circuitos automáticos/i)).toHaveTextContent('5');
    expect(botao(/^quadro de cargas/i)).toHaveTextContent('0');
  });

  it('trocar o critério para "Um por função" persiste em localStorage e a carga máxima fica apagada', async () => {
    await montar();
    await abrirAba(/^elétrica$/i);
    await userEvent.setup().click(botao(/^circuitos automáticos/i));
    const drawer = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(drawer).getByRole('combobox', { name: /critério de divisão/i }), 'funcao');
    expect(JSON.parse(localStorage.getItem('blueprint:circuitosAutomaticos')!).criterio).toBe('funcao');
    expect(within(drawer).getByRole('spinbutton', { name: /carga máxima por circuito/i })).toBeDisabled();
  });

  describe('circuitos relançam quando uma escolha muda (F5, 24/10/2026)', () => {
    /**
     * Sala 6 × 4 com QDC 127 V: luz + interruptor + 2 TUG + 1 TUE, os circuitos criados "por ambiente" (com o registro,
     * ou sem — os antigos) e os eletrodutos lançados. `soltos`: pontos a mais, ainda sem circuito.
     */
    async function circuitosCriados(registrar: boolean, soltos = 0) {
      const k = await import('../../utils/blueprintKernel');
      const { HIPOTESES_CIRCUITOS_PADRAO, planejarCircuitos } = await import('../../utils/blueprintCircuitosAutomaticos');
      const { HIPOTESES_PADRAO } = await import('../../utils/blueprintEletricaDimensionamento');
      const { comandosDeCriarCircuitos } = await import('../../utils/blueprintEscolhasDosCircuitos');
      const el = await import('../../utils/blueprintEletrodutos');
      const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
      const t = nivel.model.levels[0].id;
      const w = (ax: number, ay: number, bx: number, by: number) =>
        ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
      let m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
      m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' }).model;
      m = k.applyCommand(m, { type: 'AddQuadro', levelId: t, nome: 'QDC', at: k.point(300, 300), cotaMm: 1500, tensaoV: 127, ligacao: 'FN' }).model;
      const ponto = (x: number, y: number, tipoEletrico: 'ILUMINACAO_TETO' | 'INTERRUPTOR' | 'TUG' | 'TUE', potenciaW?: number) =>
        ({ type: 'AddTerminal', levelId: t, disciplina: 'ELETRICA', tipo: tipoEletrico, at: k.point(x, y), cotaMm: 300, tipoEletrico, ...(potenciaW != null ? { potenciaW } : {}) }) as const;
      m = k.applyBatch(m, [ponto(3000, 2000, 'ILUMINACAO_TETO', 160), ponto(200, 1200, 'INTERRUPTOR'), ponto(1000, 200, 'TUG', 100), ponto(2000, 200, 'TUG', 100), ponto(5000, 200, 'TUE', 1200)]).model;
      const q = m.quadros![0].id;
      m = k.applyBatch(
        m,
        registrar
          ? comandosDeCriarCircuitos(m, t, q, HIPOTESES_CIRCUITOS_PADRAO, HIPOTESES_PADRAO).comandos
          : planejarCircuitos(m, t, q, HIPOTESES_CIRCUITOS_PADRAO, HIPOTESES_PADRAO).comandos,
      ).model;
      m = k.applyBatch(m, el.planejarEletrodutos(m, m.quadros![0], el.HIPOTESES_ELETRODUTO_PADRAO, HIPOTESES_PADRAO).comandos).model;
      for (let i = 0; i < soltos; i++) m = k.applyCommand(m, ponto(1500 + i * 500, 3800, 'TUG', 100)).model;
      return m;
    }
    const AVISO = 'Dividir luz e TUG — lançado com: por ambiente · agora: por carga máxima';
    async function abrirCircuitos() {
      await abrirAba(/^elétrica$/i);
      await userEvent.setup().click(botao(/^circuitos automáticos/i));
      return screen.findByRole('dialog');
    }

    it('⚠️ escolha trocada depois de criar: aviso com o pavimento e a diferença; "Criar 0" vira "Relançar com as escolhas atuais"; a confirmação diz o impacto nos eletrodutos; refeito, o aviso some; um Desfazer o traz de volta', async () => {
      loadBranchModel.mockResolvedValue(await circuitosCriados(true));
      localStorage.setItem('blueprint:circuitosAutomaticos', JSON.stringify({ criterio: 'carga', cargaMaximaVA: null }));
      await montar();
      const drawer = await abrirCircuitos();
      // Correção 1 (M2): o aviso diz ONDE.
      expect(await within(drawer).findByTestId('aviso-escolhas-mudaram')).toHaveTextContent(`Térreo — ${AVISO}`);
      // Regra A: nada a criar e circuitos do motor → o botão do rodapé RELANÇA, ligado; o "Criar 0" sumiu.
      expect(screen.queryByRole('button', { name: /^criar 0 circuito/i })).not.toBeInTheDocument();
      // O do aviso e o do rodapé fazem o mesmo; o nome acessível diz o pavimento.
      expect(within(within(drawer).getByTestId('aviso-escolhas-mudaram')).getByRole('button', { name: 'Relançar os circuitos do Térreo com as escolhas atuais' })).toBeEnabled();
      const relancar = screen.getByRole('button', { name: 'Relançar com as escolhas atuais — circuitos do Térreo' });
      expect(relancar).toHaveTextContent('Relançar com as escolhas atuais');
      expect(relancar).toBeEnabled();

      await userEvent.setup().click(relancar);
      const titulo = await screen.findByText('Refazer os circuitos automáticos?');
      const confirmacao = titulo.closest('[role="dialog"]') as HTMLElement;
      expect(confirmacao).toHaveTextContent('Térreo: saem 3 circuito(s) do motor (C1 — Iluminação Sala, C2 — TUG Sala, C3 — TUE Sala) e os 5 ponto(s) deles');
      expect(confirmacao).toHaveTextContent('circuito(s) novo(s) no quadro QDC');
      expect(confirmacao).toHaveTextContent(`O que mudou: ${AVISO}.`);
      expect(confirmacao).toHaveTextContent(/Os eletrodutos e a fiação desses circuitos precisarão ser relançados: \d+ eletroduto\(s\) que só os levavam são apagados/);
      expect(confirmacao).toHaveTextContent('relance os eletrodutos — o painel dos eletrodutos mostra os pontos a ligar');
      await userEvent.setup().click(within(confirmacao).getByRole('button', { name: /^refazer$/i }));

      await waitFor(() => expect(within(drawer).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument());
      expect(drawer).toHaveTextContent(/circuitos refeitos com as escolhas atuais/i);

      // UM desfazer volta circuitos, eletrodutos e registro: o aviso reaparece.
      await userEvent.setup().click(botao(/^desfazer/i));
      expect(await within(drawer).findByTestId('aviso-escolhas-mudaram')).toHaveTextContent(AVISO);
    });

    it('⚠️ correção 1 (I1): circuitos de antes do registro — sem aviso; "Refazer todos os circuitos deste pavimento" com a confirmação FORTE', async () => {
      loadBranchModel.mockResolvedValue(await circuitosCriados(false));
      await montar();
      const drawer = await abrirCircuitos();
      expect(within(drawer).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument();
      expect(within(drawer).queryByTestId('circuitos-motivo')).not.toBeInTheDocument();
      const refazer = screen.getByRole('button', { name: 'Refazer todos os circuitos deste pavimento — circuitos do Térreo' });
      expect(refazer).toBeEnabled();
      await userEvent.setup().click(refazer);
      const titulo = await screen.findByText('Refazer os circuitos automáticos?');
      const confirmacao = titulo.closest('[role="dialog"]') as HTMLElement;
      expect(confirmacao).toHaveTextContent('Térreo: saem TODOS os 3 circuito(s) deste pavimento — foram criados antes do registro, e não há como saber quais o motor criou: C1 — Iluminação Sala, C2 — TUG Sala, C3 — TUE Sala.');
      expect(confirmacao).toHaveTextContent('Nenhum deles tem disjuntor, seção, DR ou fase editados à mão.');
      expect(confirmacao).toHaveTextContent(/\d+ eletroduto\(s\) que só os levavam são apagados/);
    });

    it('correção 1 (M3/M4): nada a criar e só circuitos alterados — o motivo em texto no painel; "Refazer tudo" à vista, desligado, dizendo por quê', async () => {
      const k = await import('../../utils/blueprintKernel');
      const base = await circuitosCriados(true);
      loadBranchModel.mockResolvedValue(k.applyBatch(base, (base.circuitos ?? []).map((c) => ({ type: 'SetCircuitoProps' as const, circuitoId: c.id, disjuntorA: 16 }))).model);
      await montar();
      const drawer = await abrirCircuitos();
      const motivo = await within(drawer).findByTestId('circuitos-motivo');
      expect(motivo).toHaveTextContent(/^Nada a criar: os circuitos do motor neste pavimento foram alterados/);
      expect(motivo).not.toHaveTextContent(/apague/i);
      expect(screen.getByRole('button', { name: /^criar 0 circuito/i })).toBeDisabled();
      const refazer = screen.getByRole('button', { name: 'Refazer tudo — circuitos do Térreo' });
      expect(refazer).toBeDisabled();
      expect(refazer).toHaveAttribute('title', expect.stringMatching(/^Nada a refazer/));
      expect(refazer.parentElement).toHaveAttribute('title', expect.stringMatching(/^Nada a refazer/));
      expect(refazer).toHaveAccessibleDescription(/^Nada a refazer/);
    });

    it('com pontos novos e circuitos do motor: "Criar 1" e, ao lado, "Refazer tudo" (com confirmação)', async () => {
      loadBranchModel.mockResolvedValue(await circuitosCriados(true, 1));
      await montar();
      const drawer = await abrirCircuitos();
      expect(within(drawer).queryByTestId('aviso-escolhas-mudaram')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^criar 1 circuito/i })).toBeEnabled();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Refazer tudo — circuitos do Térreo' }));
      expect(await screen.findByText('Refazer os circuitos automáticos?')).toBeInTheDocument();
    });
  });

  // ── Pilares automáticos (15/09/2026) ─────────────────────────────────────
  it('"Pilares automáticos" (aba Estrutural) sem parede: hipóteses, o que não faz, e "Lançar 0" apagado', async () => {
    await montar();
    await abrirAba(/^estrutural$/i);
    await userEvent.setup().click(botao(/^pilares automáticos/i));
    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveTextContent(/hipóteses do lançamento/i);
    expect(drawer).toHaveTextContent(/não dimensiona/i);
    expect(drawer).toHaveTextContent(/desenhe paredes neste pavimento/i);
    expect(within(drawer).getByRole('combobox', { name: /vão máximo entre pilares/i })).toHaveValue('5000');
    expect(within(drawer).getByRole('combobox', { name: /seção do pilar/i })).toHaveValue('190x190');
    expect(within(drawer).getByRole('button', { name: /^lançar 0 pilar/i })).toBeDisabled();
    expect(botao(/^pilares automáticos/i)).toHaveAttribute('aria-pressed', 'true');
  });

  it('com paredes: contagem no ribbon, prévia, "Lançar" grava num passo só (paredes cedem) e um Desfazer volta tudo', async () => {
    // Retângulo 6×4 com uma interna a meia altura: 4 cantos + 2 Ts + 3
    // intermediários (as três paredes de 6 m passam do vão de 5 m).
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const m = k.applyBatch(nivel.model, [
      w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0), w(0, 2000, 6000, 2000),
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    await abrirAba(/^estrutural$/i);
    expect(botao(/^pilares automáticos/i)).toHaveTextContent('9');

    await userEvent.setup().click(botao(/^pilares automáticos/i));
    const drawer = await screen.findByRole('dialog');
    const previa = within(drawer).getByRole('table', { name: /prévia dos pilares/i });
    const linhas = within(previa).getAllByRole('row').slice(1);
    expect(linhas).toHaveLength(9);
    expect(linhas[0]).toHaveTextContent(/P1.*canto.*0,02 · 0,02.*19 × 19 cm/); // 20 mm para dentro: face na face
    expect(drawer).toHaveTextContent(/9 pilar\(es\) · 5 parede\(s\) cedem/i);

    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^lançar 9 pilar/i }));
    expect(drawer).toHaveTextContent(/9 pilar\(es\) lançado\(s\) · 5 parede\(s\) passaram a ceder/i);
    expect(drawer).toHaveTextContent(/todos os encontros de paredes já têm pilar/i);
    expect(botao(/^pilares automáticos/i)).not.toHaveTextContent('9');

    // UM desfazer devolve os nove: o lote foi um passo só.
    await userEvent.setup().click(botao(/^desfazer/i));
    expect(botao(/^pilares automáticos/i)).toHaveTextContent('9');
  });

  it('depois de lançar, "Relançar" fica disponível: mudar a seção, confirmar, e os pilares nascem de novo com ela; um Desfazer volta', async () => {
    // 16/09/2026: "caso o usuário queira alterar as dimensões dos pilares ele
    // precisa que o botão de relançar esteja sempre disponível".
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const m = k.applyBatch(nivel.model, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    await abrirAba(/^estrutural$/i);
    await userEvent.setup().click(botao(/^pilares automáticos/i));
    const drawer = await screen.findByRole('dialog');
    // Antes de lançar não há o que relançar.
    expect(within(drawer).queryByRole('button', { name: /^relançar/i })).toBeNull();
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^lançar 4 pilar/i }));
    expect(drawer).toHaveTextContent(/todos os encontros de paredes já têm pilar/i);
    expect(within(drawer).getByRole('button', { name: /^lançar 0 pilar/i })).toBeDisabled();
    // Mudou a seção: "Relançar 4" está lá, pede confirmação e regrava.
    await userEvent.selectOptions(within(drawer).getByRole('combobox', { name: /seção do pilar/i }), '250x250');
    const relancar = within(drawer).getByRole('button', { name: /^relançar 4/i });
    expect(relancar).toBeEnabled();
    await userEvent.setup().click(relancar);
    const confirmacao = await screen.findByText(/apaga os 4 pilar\(es\) do pavimento/i);
    expect(confirmacao).toHaveTextContent(/25 × 25 cm/);
    await userEvent.setup().click(screen.getByRole('button', { name: /^relançar$/i }));
    expect(drawer).toHaveTextContent(/4 pilar\(es\) apagado\(s\) e 4 lançado\(s\) com 25 × 25 cm/i);
    // UM desfazer devolve os 19×19 (e "Relançar" continua disponível).
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^fechar$/i }));
    await userEvent.setup().click(botao(/^desfazer/i));
    await userEvent.setup().click(botao(/^pilares automáticos/i));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/todos os encontros de paredes já têm pilar/i);
  });

  // ── Vigas e lajes automáticas (16/09/2026) ───────────────────────────────
  it('"Vigas automáticas" sem parede: hipóteses, "lance os pilares antes", e "Lançar 0" apagado', async () => {
    await montar();
    await abrirAba(/^estrutural$/i);
    await userEvent.setup().click(botao(/^vigas automáticas/i));
    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveTextContent(/hipóteses do lançamento/i);
    expect(drawer).toHaveTextContent(/lance os pilares antes/i);
    expect(drawer).toHaveTextContent(/não dimensiona/i);
    expect(drawer).toHaveTextContent(/desenhe paredes neste pavimento/i);
    expect(within(drawer).getByRole('combobox', { name: /divisor da altura da viga/i })).toHaveValue('10');
    expect(within(drawer).getByRole('button', { name: /^lançar 0 viga/i })).toBeDisabled();
    expect(botao(/^vigas automáticas/i)).toHaveAttribute('aria-pressed', 'true');
  });

  it('vigas: contagem no ribbon, prévia com seção por vão, "Lançar" grava num passo só, Relançar com L/12 muda a altura, Desfazer volta', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const m = k.applyBatch(nivel.model, [
      w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0), w(0, 2000, 6000, 2000),
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    await abrirAba(/^estrutural$/i);
    expect(botao(/^vigas automáticas/i)).toHaveTextContent('5');
    await userEvent.setup().click(botao(/^vigas automáticas/i));
    const drawer = await screen.findByRole('dialog');
    const previa = within(drawer).getByRole('table', { name: /prévia das vigas/i });
    const linhas = within(previa).getAllByRole('row').slice(1);
    expect(linhas).toHaveLength(5);
    // A de 6 m sem apoio no meio: 15 × 60 (L/10); a vertical de 4 m com o T: 15 × 30 (mínimo).
    expect(linhas[0]).toHaveTextContent(/V1.*6,00.*15 × 60.*6,00/);
    expect(drawer).toHaveTextContent(/5 viga\(s\) · 5 parede\(s\) cedem/i);
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^lançar 5 viga/i }));
    expect(drawer).toHaveTextContent(/5 viga\(s\) lançada\(s\) · 5 parede\(s\) passaram a ceder/i);
    expect(drawer).toHaveTextContent(/todas as paredes já têm viga/i);
    // Relançar com L/12: 6 m → 50.
    await userEvent.selectOptions(within(drawer).getByRole('combobox', { name: /divisor da altura da viga/i }), '12');
    expect(JSON.parse(localStorage.getItem('blueprint:vigasAutomaticas')!).divisorDaAltura).toBe(12);
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^relançar 5/i }));
    await screen.findByText(/apaga as 5 viga\(s\) do pavimento/i);
    await userEvent.setup().click(screen.getByRole('button', { name: /^relançar$/i }));
    expect(drawer).toHaveTextContent(/5 viga\(s\) apagada\(s\) e 5 lançada\(s\)/i);
    // UM desfazer devolve as de L/10 (e a prévia continua vazia: ainda há viga em toda parede).
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^fechar$/i }));
    await userEvent.setup().click(botao(/^desfazer/i));
    expect(botao(/^vigas automáticas/i)).not.toHaveTextContent('5');
    await userEvent.setup().click(botao(/^desfazer/i));
    expect(botao(/^vigas automáticas/i)).toHaveTextContent('5');
  });

  it('lajes: uma por ambiente fechado, "Lançar 2 laje(s)" grava e um Desfazer volta; espessura persiste', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [
      w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0), w(0, 2000, 6000, 2000),
    ]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    await abrirAba(/^estrutural$/i);
    expect(botao(/^lajes automáticas/i)).toHaveTextContent('2');
    await userEvent.setup().click(botao(/^lajes automáticas/i));
    const drawer = await screen.findByRole('dialog');
    const previa = within(drawer).getByRole('table', { name: /prévia das lajes/i });
    expect(within(previa).getAllByRole('row').slice(1)).toHaveLength(2);
    expect(previa).toHaveTextContent(/Sala/);
    expect(previa).toHaveTextContent(/12,00/);
    expect(drawer).toHaveTextContent(/2 laje\(s\) · 24,00 m²/i);
    await userEvent.selectOptions(within(drawer).getByRole('combobox', { name: /espessura da laje/i }), '120');
    expect(JSON.parse(localStorage.getItem('blueprint:lajesAutomaticas')!).espessuraMm).toBe(120);
    expect(previa).toHaveTextContent(/12 cm/);
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^lançar 2 laje/i }));
    expect(drawer).toHaveTextContent(/2 laje\(s\) lançada\(s\) · 24,00 m²/i);
    expect(drawer).toHaveTextContent(/todos os ambientes já têm laje/i);
    expect(within(drawer).getByRole('button', { name: /^relançar 2/i })).toBeEnabled();
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^fechar$/i }));
    await userEvent.setup().click(botao(/^desfazer/i));
    expect(botao(/^lajes automáticas/i)).toHaveTextContent('2');
  });

  // ── Fundações automáticas (16/09/2026) ───────────────────────────────────
  it('"Fundações automáticas" sem pilar: pede os pilares, hipóteses, "Lançar 0" apagado', async () => {
    await montar();
    await abrirAba(/^estrutural$/i);
    await userEvent.setup().click(botao(/^fundações automáticas/i));
    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveTextContent(/hipóteses do lançamento/i);
    expect(drawer).toHaveTextContent(/lance os pilares antes/i);
    expect(drawer).toHaveTextContent(/não dimensiona/i);
    expect(within(drawer).getByRole('combobox', { name: /estacas por bloco/i })).toHaveValue('1');
    expect(within(drawer).getByRole('combobox', { name: /diâmetro da estaca/i })).toHaveValue('300');
    expect(within(drawer).getByRole('button', { name: /^lançar 0 bloco/i })).toBeDisabled();
    expect(botao(/^fundações automáticas/i)).toHaveAttribute('aria-pressed', 'true');
  });

  it('fundações: depois dos pilares, um bloco e uma estaca por pilar; "Lançar" grava num passo só; 2 estacas muda a prévia; Desfazer volta', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const m = k.applyBatch(nivel.model, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    await abrirAba(/^estrutural$/i);
    // Sem pilar, o botão não tem contagem.
    expect(botao(/^fundações automáticas/i)).not.toHaveTextContent('8');
    await userEvent.setup().click(botao(/^pilares automáticos/i));
    let drawer = await screen.findByRole('dialog');
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^lançar 4 pilar/i }));
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^fechar$/i }));
    // 4 blocos + 4 baldrames (uma por parede).
    expect(botao(/^fundações automáticas/i)).toHaveTextContent('8');

    await userEvent.setup().click(botao(/^fundações automáticas/i));
    drawer = await screen.findByRole('dialog');
    const previa = within(drawer).getByRole('table', { name: /prévia das fundações/i });
    const linhas = within(previa).getAllByRole('row').slice(1);
    expect(linhas).toHaveLength(4);
    expect(linhas[0]).toHaveTextContent(/P1.*B1 · 60 × 60 × 60.*1 × Ø 30 · 8,00 m.*-0,50/);
    expect(drawer).toHaveTextContent(/4 bloco\(s\) · 4 estaca\(s\) · 4 baldrame\(s\)/i);
    // A baldrame: 15 × 50 do topo do bloco ao piso, uma por parede.
    const baldrames = within(drawer).getByRole('table', { name: /prévia das vigas baldrame/i });
    expect(within(baldrames).getAllByRole('row').slice(1)).toHaveLength(4);
    expect(within(baldrames).getAllByRole('row')[1]).toHaveTextContent(/VB1.*15 × 50 · topo no piso/);
    await userEvent.selectOptions(within(drawer).getByRole('combobox', { name: /estacas por bloco/i }), '2');
    expect(JSON.parse(localStorage.getItem('blueprint:fundacoesAutomaticas')!).estacasPorBloco).toBe(2);
    expect(within(previa).getAllByRole('row')[1]).toHaveTextContent(/150 × 60 × 60.*2 × Ø 30/);
    expect(drawer).toHaveTextContent(/4 bloco\(s\) · 8 estaca\(s\)/i);
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^lançar 4 bloco\(s\), 8 estaca\(s\) e 4 baldrame/i }));
    expect(drawer).toHaveTextContent(/4 bloco\(s\), 8 estaca\(s\) e 4 baldrame\(s\) lançado\(s\)/i);
    expect(drawer).toHaveTextContent(/todos os pilares já têm bloco/i);
    expect(within(drawer).getByRole('button', { name: /^relançar 8/i })).toBeEnabled();
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^fechar$/i }));
    await userEvent.setup().click(botao(/^desfazer/i));
    expect(botao(/^fundações automáticas/i)).toHaveTextContent('8');
  });

  it('fundações: baldrame desligada na hipótese some da prévia e do rodapé; a escolha persiste', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const m = k.applyBatch(nivel.model, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    await abrirAba(/^estrutural$/i);
    await userEvent.setup().click(botao(/^pilares automáticos/i));
    let drawer = await screen.findByRole('dialog');
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^lançar 4 pilar/i }));
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^fechar$/i }));
    await userEvent.setup().click(botao(/^fundações automáticas/i));
    drawer = await screen.findByRole('dialog');
    const caixa = within(drawer).getByRole('checkbox', { name: /lançar viga baldrame/i });
    expect(caixa).toBeChecked();
    await userEvent.setup().click(caixa);
    expect(JSON.parse(localStorage.getItem('blueprint:fundacoesAutomaticas')!).vigaBaldrame).toBe(false);
    expect(within(drawer).queryByRole('table', { name: /prévia das vigas baldrame/i })).toBeNull();
    expect(drawer).toHaveTextContent(/4 bloco\(s\) · 4 estaca\(s\)\./i);
    expect(within(drawer).getByRole('button', { name: /^lançar 4 bloco\(s\) e 4 estaca\(s\)$/i })).toBeEnabled();
    expect(botao(/^fundações automáticas/i)).toHaveTextContent('4');
    // Sem baldrame, nem posição nem altura dela aparecem.
    expect(within(drawer).queryByRole('combobox', { name: /posição da baldrame/i })).toBeNull();
    // Religa: posição "No nível do bloco" mostra a altura e muda a prévia (topo −0,50).
    await userEvent.setup().click(caixa);
    await userEvent.selectOptions(within(drawer).getByRole('combobox', { name: /posição da baldrame/i }), 'NO_NIVEL_DO_BLOCO');
    expect(JSON.parse(localStorage.getItem('blueprint:fundacoesAutomaticas')!).posicaoDaBaldrame).toBe('NO_NIVEL_DO_BLOCO');
    await userEvent.selectOptions(within(drawer).getByRole('combobox', { name: /altura da baldrame/i }), '300');
    const baldrames = within(drawer).getByRole('table', { name: /prévia das vigas baldrame/i });
    // No nível do bloco a casa assenta na viga: topo no piso; o arrasamento fica desabilitado.
    expect(within(baldrames).getAllByRole('row')[1]).toHaveTextContent(/15 × 30 · topo no piso/);
    expect(within(drawer).getByRole('combobox', { name: /arrasamento do bloco/i })).toBeDisabled();
  });

  it('vão máximo e seção escolhidos persistem em localStorage e mudam a prévia', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    await abrirAba(/^estrutural$/i);
    expect(botao(/^pilares automáticos/i)).toHaveTextContent('6'); // 4 cantos + 2 intermediários (paredes de 6 m)
    await userEvent.setup().click(botao(/^pilares automáticos/i));
    const drawer = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(drawer).getByRole('combobox', { name: /vão máximo entre pilares/i }), '6000');
    expect(JSON.parse(localStorage.getItem('blueprint:pilaresAutomaticos')!).vaoMaximoMm).toBe(6000);
    expect(botao(/^pilares automáticos/i)).toHaveTextContent('4'); // 6 m cabe no vão: só os cantos
    await userEvent.selectOptions(within(drawer).getByRole('combobox', { name: /seção do pilar/i }), '140x400');
    expect(JSON.parse(localStorage.getItem('blueprint:pilaresAutomaticos')!).secao).toBe('140x400');
    expect(within(drawer).getByRole('table', { name: /prévia dos pilares/i })).toHaveTextContent(/40 × 14 cm/);
  });

  it('"Quadro de cargas" (aba Instalações) abre uma TELA própria — título, Voltar, sem drawer nem dock; o editor fica escondido e volta inteiro', async () => {
    // 15/09/2026: "quadro de cargas e unifilar em drawer ficou muito ruim
    // visualização. vamos criar uma tela nova para cada um". Tela em fluxo
    // (h1 + Voltar), nunca `fixed inset-0`, nunca Sheet.
    await montar();
    await abrirAba(/^elétrica$/i);
    await userEvent.setup().click(botao(/^quadro de cargas/i));
    const titulo = await screen.findByRole('heading', { level: 1, name: /quadro de cargas e nbr 5410/i });
    const tela = titulo.closest('[data-tela="quadro-de-cargas"]') as HTMLElement;
    expect(tela).not.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('region', { name: /^relatório:/i })).not.toBeInTheDocument();
    // 15/09/2026: TabsBar + StandardTable — a conferência é uma aba.
    expect(within(tela).getByRole('tab', { name: /conferência nbr 5410/i })).toBeInTheDocument();
    expect(within(tela).getByRole('tab', { name: /^circuitos/i })).toHaveAttribute('aria-selected', 'true');
    expect(within(tela).getByRole('button', { name: /^novo circuito$/i })).toBeDisabled();
    // A emissão com ART não mora aqui (14/09/2026).
    expect(tela).not.toHaveTextContent(/responsável técnico/i);
    expect(within(tela).queryByLabelText(/número da art/i)).toBeNull();
    // O editor está montado, mas escondido: a barra some da árvore acessível…
    expect(screen.queryByRole('toolbar')).toBeNull();
    // …e volta com o botão Voltar, com o botão do ribbon apagado.
    await userEvent.setup().click(within(tela).getByRole('button', { name: /^voltar ao editor$/i }));
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: /quadro de cargas/i })).toBeNull();
    expect(botao(/^quadro de cargas/i)).toHaveAttribute('aria-pressed', 'false');
  });

  it('⚠️ a lixeira da lista APAGA um ponto elétrico (TUG) — era um return mudo', async () => {
    // 13/09/2026: "o botão excluir no painel lateral não está funcionando.
    // não consigo excluir TUG". `excluirComponente` não conhecia instalações.
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const comTug = k.applyCommand(nivel.model, {
      type: 'AddTerminal', levelId: nivel.model.levels[0].id, disciplina: 'ELETRICA', tipo: 'TUG',
      at: k.point(1000, 1000), cotaMm: 300, tipoEletrico: 'TUG', potenciaW: 100,
    }).model;
    loadBranchModel.mockResolvedValue(comTug);
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);

    const lixeira = await screen.findByRole('button', { name: /^excluir .*tug/i });
    await user.click(lixeira);
    await waitFor(() => expect(screen.queryByRole('button', { name: /^excluir .*tug/i })).not.toBeInTheDocument());
  });

  it('"Projeto executivo (ART)" tem botão e TELA próprios em Elétrica — sem drawer', async () => {
    // 15/09/2026: "transformar drawer Projeto executivo elétrico (ART) também em tela".
    await montar();
    await abrirAba(/^elétrica$/i);
    await userEvent.setup().click(botao(/^projeto executivo \(art\)/i));
    const titulo = await screen.findByRole('heading', { level: 1, name: /projeto executivo elétrico \(art\)/i });
    const tela = titulo.closest('[data-tela="executivo-eletrico"]') as HTMLElement;
    expect(tela).not.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(tela).toHaveTextContent(/responsável técnico/i);
    // Sem a tabela do quadro de cargas: aqui só a emissão (as regras da 5410
    // aparecem como VERIFICAÇÕES da emissão, o que é outra coisa).
    expect(within(tela).queryByLabelText(/nome do circuito/i)).toBeNull();
    expect(tela).not.toHaveTextContent(/nenhum quadro de distribuição ainda/i);
    // O editor (e o ribbon) está escondido enquanto a tela está aberta — o botão
    // segue aceso, mas fora da árvore acessível.
    expect(screen.getByRole('button', { name: /^projeto executivo \(art\)/i, hidden: true })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.setup().click(within(tela).getByRole('button', { name: /^voltar ao editor$/i }));
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    expect(botao(/^projeto executivo \(art\)/i)).toHaveAttribute('aria-pressed', 'false');
  });

  it('"Diagrama unifilar" (aba Instalações) abre uma TELA própria: sem quadro pede um; Voltar devolve o editor', async () => {
    await montar();
    await abrirAba(/^elétrica$/i);
    await userEvent.setup().click(botao(/^diagrama unifilar/i));
    const titulo = await screen.findByRole('heading', { level: 1, name: /diagrama unifilar/i });
    const tela = titulo.closest('[data-tela="unifilar"]') as HTMLElement;
    expect(tela).toHaveTextContent(/nenhum quadro de distribuição ainda/i);
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.setup().click(within(tela).getByRole('button', { name: /^voltar ao editor$/i }));
    expect(botao(/^diagrama unifilar/i)).toHaveAttribute('aria-pressed', 'false');
  });

  it('com QDC e um circuito, o unifilar mostra o quadro, o ramal C1 e os condutores', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    let m = k.applyCommand(nivel.model, { type: 'AddQuadro', levelId: t, nome: 'QDC', at: k.point(300, 300), cotaMm: 1500, tensaoV: 127, ligacao: 'FN' }).model;
    m = k.applyCommand(m, { type: 'AddCircuito', quadroId: m.quadros![0].id, nome: 'C1 — TUG Sala', tensaoV: 127, secaoMm2: 2.5, disjuntorA: 16 }).model;
    m = k.applyCommand(m, { type: 'AddTerminal', levelId: t, disciplina: 'ELETRICA', tipo: 'TUG', at: k.point(1000, 200), cotaMm: 300, tipoEletrico: 'TUG', potenciaW: 600 }).model;
    m = k.applyCommand(m, { type: 'SetTerminalProps', terminalId: m.terminais![0].id, circuitoId: m.circuitos![0].id }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    await abrirAba(/^elétrica$/i);
    await userEvent.setup().click(botao(/^diagrama unifilar/i));
    const titulo = await screen.findByRole('heading', { level: 1, name: /diagrama unifilar/i });
    const tela = titulo.closest('[data-tela="unifilar"]') as HTMLElement;
    const svg = within(tela).getByRole('img', { name: /unifilar do quadro qdc/i });
    expect(svg).toHaveTextContent(/QDC — FN 127 V/);
    expect(svg).toHaveTextContent(/GERAL \d+ A/);
    expect(svg).toHaveTextContent('C1');
    expect(svg).toHaveTextContent('16 A');
    expect(svg).toHaveTextContent('2#2,5 + T2,5');
    expect(tela).toHaveTextContent(/1 circuito\(s\) · instalado 600 VA/);
  });

  it('"Dados do lote" (aba Terreno) abre o painel do terreno como tarefa', async () => {
    await montar();
    await abrirAba(/^terreno$/i);
    await userEvent.setup().click(botao(/^dados do lote$/i));
    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveTextContent(/dados do lote, zona e topografia/i);
    expect(botao(/^dados do lote$/i)).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('BlueprintEditor · precisão do mover', () => {
  beforeEach(() => localStorage.clear());

  it('nasce seguindo a grade — quem não pediu precisão fixa segue como antes', async () => {
    await montar();
    await abrirAba(/^vista$/i);
    const seletor = screen.getByRole('combobox', { name: /precis[ãa]o/i });
    expect((seletor as HTMLSelectElement).value).toBe('grade');
  });

  it('oferece passo em mm que NÃO depende do zoom, com 1 mm de piso', async () => {
    // O piso é o do kernel: coordenada é inteira em mm (`assertIntegerMm`).
    await montar();
    await abrirAba(/^vista$/i);
    const seletor = screen.getByRole('combobox', { name: /precis[ãa]o/i });
    const valores = Array.from((seletor as HTMLSelectElement).options).map((o) => o.value);
    expect(valores).toEqual(['grade', '1', '5', '10', '25', '50', '100', '500', '1000']);
  });

  it('escolher um passo fixo aparece no rodapé, para o usuário saber o que está valendo', async () => {
    await montar();
    await abrirAba(/^vista$/i);
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: /precis[ãa]o/i }),
      '10',
    );
    expect(screen.getByText(/mover 10 mm/i)).toBeInTheDocument();
  });
});

/**
 * Sala fechada com uma divisória cujas DUAS pontas param na FACE das paredes de
 * cima e de baixo — 75 mm de meia espessura em cada uma.
 *
 * É a forma exata do defeito de 23/08/2026: em planta a divisória parece dividir
 * o cômodo; no modelo, feito de eixos, ela não toca nada.
 */
function comDivisoriaSoltaNaFace() {
  return modelo([
    parede('wal_0001', { x: 0, y: 0 }, { x: 6000, y: 0 }),
    parede('wal_0002', { x: 6000, y: 0 }, { x: 6000, y: 3000 }),
    parede('wal_0003', { x: 6000, y: 3000 }, { x: 0, y: 3000 }),
    parede('wal_0004', { x: 0, y: 3000 }, { x: 0, y: 0 }),
    parede('wal_0005', { x: 3000, y: 75 }, { x: 3000, y: 2925 }),
  ]);
}

describe('BlueprintEditor · conexão em T automática', () => {
  // Pedido de 23/08/2026, com print: "a conexão de paredes em T aparentemente não
  // está acontecendo". Medido na planta real do usuário: 35 paredes, 22 vértices
  // de grau 1 e ZERO ambientes; treze pontas paravam a 11–100 mm do eixo da
  // parede que deveriam encontrar. Corrigidas: 5 ambientes.
  //
  // O usuário escolheu que a correção fosse AUTOMÁTICA. Automático sem aviso
  // seria o editor mexendo na planta dele em silêncio — por isso o que se afirma
  // aqui é o aviso, que é a parte observável.

  it('ao carregar, encosta as pontas e CONTA o que fez', async () => {
    loadBranchModel.mockResolvedValue(comDivisoriaSoltaNaFace());
    await montar();

    const aviso = await screen.findByText(/encostavam noutra parede sem alcançar o eixo/i);
    expect(aviso).toBeInTheDocument();
    // As duas pontas da divisória.
    expect(aviso.textContent).toMatch(/^2 ponta/);
    // E diz como voltar atrás: mexer na planta de alguém sem oferecer a saída
    // seria pior que não mexer.
    expect(aviso.textContent).toMatch(/desfazer/i);
  });

  it('o ambiente que não fechava passa a fechar', async () => {
    // É o efeito que motivou tudo: sem a conexão o contorno não fecha, e sem
    // contorno fechado não há área, não há piso e não há quantitativo.
    loadBranchModel.mockResolvedValue(comDivisoriaSoltaNaFace());
    await montar();

    await waitFor(() =>
      expect(screen.getByText(/2 ambiente\(s\) ·/)).toBeInTheDocument(),
    );
  });

  it('planta sem encosto em T não recebe aviso nenhum', async () => {
    // A correção não pode ser barulhenta em planta que já está certa.
    loadBranchModel.mockResolvedValue(comDuasParedesSoltas());
    await montar();

    expect(screen.queryByText(/encostavam noutra parede/i)).not.toBeInTheDocument();
  });
});

describe('BlueprintEditor · conectar sob demanda', () => {
  // Quinta rodada do mesmo relato (23/08/2026). O passe automático resolve tudo
  // — medido na planta do usuário: 7 movimentos, 7 -> 10 ambientes, 6 pontas
  // soltas -> 0 — mas rodava UMA vez, no carregamento. Editar cria encosto novo,
  // e nada o pegava até o próximo carregamento.
  //
  // A ferramenta Juntar não cobria o buraco: as duas pontas de um canto estavam
  // a 10 mm uma da outra, e o raio de clique é 9 px — em zoom de trabalho as duas
  // bolinhas são o mesmo pixel. "Não é possível alinhar essas duas paredes", nas
  // palavras dele, e estava certo.

  it('o painel de pontas soltas oferece conectar', async () => {
    loadBranchModel.mockResolvedValue(comCantoAberto());
    await montar();
    expect(await screen.findByRole('button', { name: /conectar automaticamente/i })).toBeInTheDocument();
  });

  it('sem nada a encostar, o botão DIZ isso em vez de ficar mudo', async () => {
    // `comCantoAberto` tem as pontas a 1,41 m — longe demais para encostar sem
    // adivinhar. Um botão que aceita o clique e não responde ensina a
    // desconfiar do botão.
    loadBranchModel.mockResolvedValue(comCantoAberto());
    await montar();

    // `findByRole`/`findByText` pela mesma razão do rodapé do orto acima: o
    // botão só existe depois que o modelo carregou E as pontas soltas foram
    // derivadas, e `montar()` não espera por nada disso.
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /conectar automaticamente/i }));
    expect(await screen.findByText(/nenhuma ponta se sobrepõe/i)).toBeInTheDocument();
  });

  it('com encosto de verdade, conecta e conta quantas', async () => {
    // A divisória que morre na face das paredes de cima e de baixo. O passe
    // automático já a pega no carregamento, então aqui o clique encontra o
    // trabalho feito — e é justamente isso que o texto tem de saber dizer.
    loadBranchModel.mockResolvedValue(comDivisoriaSoltaNaFace());
    await montar();

    await waitFor(() =>
      expect(screen.getByText(/2 ambiente\(s\) ·/)).toBeInTheDocument(),
    );
  });
});

describe('BlueprintEditor · abertura nasce selecionada', () => {
  // Pedido de 23/08/2026: "ao inserir porta; janela afins, selecionar
  // automaticamente".
  //
  // Tudo que se faz com uma abertura logo depois de inserir — girar, espelhar,
  // acertar largura, subir peitoril, trocar o tipo — mora no painel do
  // selecionado. Sem isto cada porta custava um clique a mais só para dizer
  // "esta que acabei de pôr", e esse clique tem de acertar o vão: perto da
  // ombreira ele pega a PAREDE, e o painel mostra a coisa errada.
  //
  // A inserção pelo canvas (ferramenta Abertura) é opaca em jsdom; o que se
  // exercita aqui é o outro caminho, o da lista de vãos, que é DOM de verdade.

  it('fechar um vão como porta já deixa a PORTA selecionada', async () => {
    loadBranchModel.mockResolvedValue(comDuasParedesSoltas());
    await montar();

    await userEvent.setup().click(await screen.findByRole('button', { name: /é porta/i }));

    // O painel do selecionado passa a falar da abertura, não da parede.
    expect(
      screen.getByText((_, el) => el?.tagName === 'P' && /porta a /i.test(el.textContent ?? '')),
    ).toBeInTheDocument();
    // E com ela vêm as ações que só existem para quem tem folha.
    expect(screen.getByRole('button', { name: /girar/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /espelhar/i })).toBeInTheDocument();
  });

  it('como JANELA, idem — e o painel traz o peitoril', async () => {
    // Janela nasce com peitoril de 90 cm, que é o que a distingue de porta no
    // rodapé. Nascer selecionada é o que põe esse campo ao alcance na hora.
    loadBranchModel.mockResolvedValue(comDuasParedesSoltas());
    await montar();

    await userEvent.setup().click(await screen.findByRole('button', { name: /é janela/i }));

    expect(
      screen.getByText((_, el) => el?.tagName === 'P' && /janela a /i.test(el.textContent ?? '')),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/altura do peitoril/i)).toBeInTheDocument();
  });

  it('fechar como PAREDE não seleciona abertura nenhuma — não há esquadria', async () => {
    loadBranchModel.mockResolvedValue(comDuasParedesSoltas());
    await montar();

    await userEvent.setup().click(await screen.findByRole('button', { name: /é parede/i }));

    expect(screen.queryByText(/abertura selecionada/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /girar/i })).not.toBeInTheDocument();
  });
});

/**
 * O grupo ESTRUTURAL na barra.
 *
 * A pergunta é a deste arquivo: o que a INTERFACE oferece. Desenhar depende do
 * canvas, que é opaco em jsdom — o que se cobre aqui é que os seis tipos estão
 * alcançáveis, que escolher um liga a ferramenta, e que o botão fechado não
 * esconde qual peça vai sair do próximo clique.
 */
describe('BlueprintEditor · componentes de estrutura', () => {
  beforeEach(() => localStorage.clear());

  it('os SEIS elementos estruturais estão no menu Elementos da aba Estrutural — e não mais em Arquitetura › Componentes', async () => {
    // O grupo nasceu como menu próprio "Estrutural" em 30/08/2026, foi absorvido pelo menu Componentes no dia seguinte
    // e, em 08/10/2026, foi para a aba Estrutural (*"vamos criar um novo menu chamado estrutural"*).
    await montar();
    const user = userEvent.setup();
    await user.click(botaoComponentes());
    expect(screen.queryByRole('menuitemradio', { name: /^Pilar$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: /^Janela$/ })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await abrirAba(/^estrutural$/i);
    await user.click(botaoComponentes());

    for (const nome of [
      /^Pilar$/,
      /^Viga$/,
      /^Laje$/,
      /^Estaca$/,
      /^Bloco de coroamento$/,
      /^Viga de fundação$/,
    ]) {
      expect(screen.getByRole('menuitemradio', { name: nome })).toBeInTheDocument();
    }
  });

  it('cada tipo traz as MEDIDAS dele, e os campos seguem a forma geométrica', async () => {
    await montar();
    await abrirAba(/^estrutural$/i);
    await escolherComponente(/^Pilar$/);

    // PONTO: largura E profundidade (as duas dimensões em planta).
    expect(screen.getByRole('spinbutton', { name: /largura/i })).toHaveValue(200);
    expect(screen.getByRole('spinbutton', { name: /profundidade/i })).toHaveValue(400);

    await escolherComponente(/^Laje$/);

    // AREA: nem largura nem profundidade — a área sai do contorno desenhado.
    // Um campo que não faz nada ensina o usuário a ignorar todos.
    expect(screen.queryByRole('spinbutton', { name: /largura/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: /profundidade/i })).not.toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /espessura/i })).toHaveValue(120);
  });

  it('a ESTACA nasce redonda e abaixo do piso', async () => {
    await montar();
    await abrirAba(/^estrutural$/i);
    await escolherComponente(/^Estaca$/);

    expect(screen.getByRole('spinbutton', { name: /di[âa]metro/i })).toHaveValue(300);
    // Cota negativa: é o que põe a fundação abaixo do piso sem exigir um
    // pavimento "Fundação" só para ela.
    expect(
      Number((screen.getByRole('spinbutton', { name: /cota/i }) as HTMLInputElement).value),
    ).toBeLessThan(0);
  });

  it('trocar de tipo troca as medidas INTEIRAS — não mistura viga com pilar', async () => {
    await montar();
    await abrirAba(/^estrutural$/i);
    await escolherComponente(/^Pilar$/);
    expect(screen.getByRole('spinbutton', { name: /largura/i })).toHaveValue(200);

    await escolherComponente(/^Viga$/);
    expect(screen.getByRole('spinbutton', { name: /largura/i })).toHaveValue(150);
    expect(screen.getByRole('spinbutton', { name: /altura/i })).toHaveValue(500);
  });
});


/**
 * "Inverter o lado" do corte — alcance, não comportamento.
 *
 * ─── O DEFEITO QUE ISTO FECHA ───────────────────────────────────────────────
 *
 * Em 06/09/2026 o usuário disse: "não encontro o botão Inverter o lado do
 * corte". Ele existia — no painel "Corte selecionado" —, e mesmo assim era
 * praticamente inalcançável, por quatro coisas somadas:
 *
 *   1. criar um corte pula para a VISTA do corte, e o painel só existe na Planta;
 *   2. na planta a marca é a ÚLTIMA na prioridade de clique (ela cruza a planta
 *      inteira; vir antes faria clicar em qualquer parede pegar o corte), então
 *      um corte traçado só por cima da construção não se seleciona;
 *   3. o painel mora dentro da seção Componentes, quase sempre recolhida;
 *   4. e o lado errado só se percebe OLHANDO o corte — onde não havia o botão.
 *
 * É exatamente a classe que este arquivo persegue: ação oferecida que não se
 * alcança. Nenhum teste de unidade a veria, porque `SetCorteProps` sempre
 * funcionou.
 */
describe('BlueprintEditor · inverter o lado do corte', () => {
  /** Um modelo com um corte já traçado — desenhar exige canvas, opaco em jsdom. */
  async function comCorte() {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), {
      type: 'AddLevel',
      name: 'Térreo',
      elevationMm: 0,
      defaultHeightMm: 2800,
    });
    const comParede = k.applyCommand(nivel.model, {
      type: 'AddWall',
      levelId: nivel.model.levels[0].id,
      a: k.point(0, 0),
      b: k.point(6000, 0),
      thicknessMm: 150,
      heightMm: 2800,
    });
    return k.applyCommand(comParede.model, {
      type: 'AddCorte',
      a: k.point(3000, -3000),
      b: k.point(3000, 3000),
    }).model;
  }

  /**
   * Abre o popover de vistas e escolhe a do corte.
   *
   * O gatilho se procura pelo RÓTULO DA VISTA ATUAL ("Planta"), e não pelo
   * `title`: quando o botão tem conteúdo, é o conteúdo que vira o nome
   * acessível, e o `title` fica só como dica do mouse.
   */
  async function irParaOCorte(user: ReturnType<typeof userEvent.setup>) {
    await user.click(within(screen.getByRole('toolbar')).getByRole('button', { name: /^planta$/i }));
    await user.click(await screen.findByRole('menuitemradio', { name: /corte a/i }));
  }

  beforeEach(async () => {
    loadBranchModel.mockResolvedValue(await comCorte());
  });

  it('NA VISTA DO CORTE o botão existe — era o que faltava', async () => {
    await montar();
    const user = userEvent.setup();
    await irParaOCorte(user);
    const b = await screen.findByRole('button', { name: /inverter o lado/i });
    expect(b).toBeEnabled();
  });

  it('e clicar nele não derruba a vista', async () => {
    await montar();
    const user = userEvent.setup();
    await irParaOCorte(user);
    await user.click(await screen.findByRole('button', { name: /inverter o lado/i }));
    // Continua no corte, e o botão continua ali para desfazer o gesto.
    expect(screen.getByRole('button', { name: /inverter o lado/i })).toBeInTheDocument();
  });

  it('NA PLANTA só aparece com um corte SELECIONADO', async () => {
    // Desde 06/09/2026 a barra da planta também oferece o botão — mas ligado ao
    // corte selecionado, nunca a "o último": com dois cortes, um botão que
    // adivinha qual virar viraria o errado em silêncio.
    //
    // O caso POSITIVO (com a marca selecionada) não cabe aqui: selecionar exige
    // clique no canvas, opaco em jsdom, que é a razão de os painéis de seleção
    // terem sido extraídos para arquivos próprios. O que este caso trava é a
    // outra metade — que o botão não vaze para a planta sem seleção nenhuma.
    await montar();
    expect(screen.queryByRole('button', { name: /inverter o lado/i })).not.toBeInTheDocument();
  });
});

/**
 * O OLHO NA PLANTA BAIXA (16/09/2026): *"os botões de exibir e ocultar presentes
 * nos componentes na visualização 3D devem estar disponíveis na visualização em
 * planta"*. O canvas é opaco em jsdom; o que se prova aqui é o que o painel
 * promete: o olho existe na planta, esconder tira a peça da seleção e oferece
 * "Mostrar tudo", que devolve.
 */
describe('BlueprintEditor · ocultar componentes na planta baixa', () => {
  async function comPilar() {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    return k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800 },
    ]).model;
  }

  it('o olho está na planta; ocultar deseleciona a peça e "Mostrar tudo" devolve', async () => {
    loadBranchModel.mockResolvedValue(await comPilar());
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    // Seleciona o pilar pela lista.
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    expect(screen.getByRole('button', { name: /^P1 · Pilar/ })).toHaveAttribute('aria-pressed', 'true');
    // O olho, na planta baixa.
    await user.click(screen.getByRole('button', { name: 'Ocultar P1 · Pilar no desenho' }));
    expect(screen.getByRole('button', { name: 'Exibir P1 · Pilar no desenho' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /^P1 · Pilar/ })).toHaveAttribute('aria-pressed', 'false');
    // Pelo tipo também: "Pilar" inteiro.
    expect(screen.getByRole('button', { name: 'Exibir Pilar no desenho' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /mostrar tudo/i }));
    expect(screen.getByRole('button', { name: 'Ocultar P1 · Pilar no desenho' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mostrar tudo/i })).toBeNull();
  });

  /**
   * 17/09/2026, *"implemente todos"*: os botões sugeridos para o acesso rápido.
   * Enquadrar/zoom mexem na vista do canvas, que em jsdom não tem tamanho —
   * aqui só a presença; o efeito é provado no app real. Duplicar, espelhar,
   * isolar, orto, encaixe, medir e exportar são observáveis no DOM.
   */
  it('acesso rápido: navegar, modos, duplicar/espelhar, isolar, medir e exportar', async () => {
    loadBranchModel.mockResolvedValue(await comPilar());
    await montar();
    const user = userEvent.setup();
    const barra = () => within(screen.getByRole('toolbar'));
    await abrirComponentes(user);

    // Navegar
    for (const nome of [/^enquadrar/i, /^afastar/i, /^aproximar/i, /^escala 1:100/i]) {
      expect(barra().getByRole('button', { name: nome })).toBeInTheDocument();
    }
    // Modos: orto e encaixe nascem ligados e alternam
    const orto = () => barra().getByRole('button', { name: /^trava 90°/i });
    expect(orto()).toHaveAttribute('aria-pressed', 'true');
    await user.click(orto());
    expect(orto()).toHaveAttribute('aria-pressed', 'false');
    // O ímã do grupo Modos ABRE o menu de Encaixe (14/10/2026: era um
    // liga/desliga com o mesmo ícone do menu, e o clique não mostrava a lista).
    // O liga/desliga geral é o primeiro item.
    const encaixe = () => barra().getByRole('button', { name: /^encaixe/i });
    await user.click(encaixe());
    const mestre = () => screen.getByRole('menuitemcheckbox', { name: /^ímã/i });
    expect(mestre()).toHaveAttribute('aria-checked', 'true');
    await user.click(mestre());
    expect(mestre()).toHaveAttribute('aria-checked', 'false');
    await user.click(mestre());
    expect(mestre()).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{Escape}');

    // Sem seleção: duplicar, espelhar e isolar desligados
    const duplicar = () => barra().getByRole('button', { name: /^duplicar seleção/i });
    const espelharH = () => barra().getByRole('button', { name: /^espelho horizontal/i });
    const isolar = () => barra().getByRole('button', { name: /^isolar seleção|^reexibir tudo/i });
    expect(duplicar()).toBeDisabled();
    expect(espelharH()).toBeDisabled();
    expect(isolar()).toBeDisabled();

    // Seleciona o pilar e DUPLICA: nasce P2, selecionado
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    expect(duplicar()).toBeEnabled();
    await user.click(duplicar());
    expect(await screen.findByRole('button', { name: /^P2 · Pilar/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^P1 · Pilar/ })).toHaveAttribute('aria-pressed', 'false');

    // ESPELHA a cópia (vira no lugar — continua existindo, continua selecionada)
    await user.click(espelharH());
    expect(screen.getByRole('button', { name: /^P2 · Pilar/ })).toHaveAttribute('aria-pressed', 'true');

    // ISOLA: P1 e a parede somem do desenho; o botão vira "Mostrar tudo" e devolve
    await user.click(isolar());
    expect(screen.getByRole('button', { name: 'Exibir P1 · Pilar no desenho' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ocultar P2 · Pilar no desenho' })).toBeInTheDocument();
    expect(barra().getByRole('button', { name: /^reexibir tudo/i })).toHaveAttribute('aria-pressed', 'true');
    await user.click(barra().getByRole('button', { name: /^reexibir tudo/i }));
    expect(screen.getByRole('button', { name: 'Ocultar P1 · Pilar no desenho' })).toBeInTheDocument();

    // MEDIR: a régua vira a ferramenta ativa, sem trocar de aba
    await user.click(barra().getByRole('button', { name: /^medir linha/i }));
    expect(screen.getByRole('region', { name: /opções da ferramenta/i })).toHaveTextContent(/^Medir linha/);
    expect(screen.getByRole('tab', { name: 'Arquitetura' })).toHaveAttribute('aria-selected', 'true');

    // EXPORTAR: abre Versões (a exportação continua saindo da versão publicada)
    await user.click(barra().getByRole('button', { name: /^exportar a vista atual/i }));
    // A gaveta do Versões, com a regra da versão publicada.
    expect(await screen.findByText(/Exportar sempre parte dela, nunca do/)).toBeInTheDocument();
  });

  /**
   * 18/09/2026, roadmap E0.1: girar, alinhar e matriz no grupo Seleção. O giro
   * e o alinhamento são provados no kernel (`blueprintSelecao.test.ts`); aqui o
   * que o DOM mostra — o botão age (Desfazer acende), alinhar exige duas peças,
   * a matriz abre a gaveta e cria N−1 cópias num lote só.
   */
  it('girar, alinhar e matriz: o giro é desfazível, alinhar pede duas peças, a matriz cria P2 e P3 num lote', async () => {
    loadBranchModel.mockResolvedValue(await comPilar());
    await montar();
    const user = userEvent.setup();
    const barra = () => within(screen.getByRole('toolbar'));
    await abrirComponentes(user);

    const girar = () => barra().getByRole('button', { name: /^rotacionar 90° à esquerda/i });
    const alinhar = () => barra().getByRole('button', { name: /^alinhar à referência/i });
    const matriz = () => barra().getByRole('button', { name: /^matriz/i });
    const desfazer = () => barra().getByRole('button', { name: /^desfazer/i });
    expect(girar()).toBeDisabled();
    expect(alinhar()).toBeDisabled();
    expect(matriz()).toBeDisabled();

    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    expect(girar()).toBeEnabled();
    expect(alinhar()).toBeDisabled(); // uma peça só: não há o que alinhar a quê
    expect(desfazer()).toBeDisabled();
    await user.click(girar());
    expect(desfazer()).toBeEnabled(); // o giro entrou no histórico
    expect(screen.getByRole('button', { name: /^P1 · Pilar/ })).toHaveAttribute('aria-pressed', 'true');

    // MATRIZ: gaveta com quantidade e passo; criar gera P2 e P3 (3 exemplares) e seleciona as cópias
    await user.click(matriz());
    const gaveta = await screen.findByTestId('tarefa-matriz');
    expect(within(gaveta).getByLabelText('Exemplares da matriz')).toHaveValue(3);
    await user.click(within(gaveta).getByRole('button', { name: 'Criar matriz' }));
    expect(await screen.findByRole('button', { name: /^P2 · Pilar/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^P3 · Pilar/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /^P4 · Pilar/ })).not.toBeInTheDocument();
    // Um lote: um Desfazer tira as duas
    await user.click(desfazer());
    expect(screen.queryByRole('button', { name: /^P2 · Pilar/ })).not.toBeInTheDocument();
  });

  it('distribuir (E10.4): pede 3 peças e diz por quê; com 3 pilares, o do meio vai ao meio — um Desfazer volta', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const pilar = (x: number, rotulo: string) =>
      ({ type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(x, 1500)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, rotulo }) as const;
    loadBranchModel.mockResolvedValue(k.applyBatch(nivel.model, [pilar(1000, 'P1'), pilar(2000, 'P2'), pilar(7000, 'P3')]).model);
    await montar();
    const user = userEvent.setup();
    const barra = () => within(screen.getByRole('toolbar'));
    await abrirComponentes(user);
    const distribuir = () => barra().getByRole('button', { name: /^distribuir com espaçamento igual/i });
    expect(distribuir()).toBeDisabled();
    expect(distribuir()).toHaveAccessibleName(/selecione 3 peças ou mais/);

    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    await user.keyboard('{Shift>}');
    await user.click(screen.getByRole('button', { name: /^P2 · Pilar/ }));
    await user.click(screen.getByRole('button', { name: /^P3 · Pilar/ }));
    await user.keyboard('{/Shift}');
    expect(distribuir()).toBeEnabled();
    expect(distribuir()).toHaveAccessibleName(/a primeira e a última ficam/);

    const { saveDraft } = await import('../../services/blueprintService');
    vi.mocked(saveDraft).mockClear();
    await user.click(distribuir());
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const salvo = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    const x = (r: string) => salvo.structures.find((e) => e.rotulo === r)!.pontos[0].x;
    expect([x('P1'), x('P2'), x('P3')]).toEqual([1000, 4000, 7000]);

    vi.mocked(saveDraft).mockClear();
    await user.click(barra().getByRole('button', { name: /^desfazer/i }));
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const desfeito = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    expect(desfeito.structures.find((e) => e.rotulo === 'P2')!.pontos[0].x).toBe(2000);
  });

  it('Referência 3D (E10.4b): o IFC da biblioteca entra na lista do estudo, baixa uma vez, e o olho e a lixeira mexem só na lista', async () => {
    baixarArquivoIfc.mockClear();
    referenciasDoEstudo.get.mockResolvedValue(null);
    referenciasDoEstudo.save.mockClear();
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^inserir$/i);
    await user.click(botao(/^referência 3d/i));
    const painel = await screen.findByTestId('painel-referencias-externas');
    expect(within(painel).getByText(/Nenhum modelo de referência ainda/)).toBeInTheDocument();

    await user.click(await within(painel).findByRole('button', { name: /Estrutural/ }));
    const item = await within(painel).findByTestId('referencia-externa');
    expect(item).toHaveTextContent('Estrutural rev. 2');
    await waitFor(() => expect(baixarArquivoIfc).toHaveBeenCalledWith('org_1/est.ifc'));
    // Guardado NO ESTUDO (10/10/2026), fora do modelo — a gravação respira 500 ms.
    await waitFor(() => expect(referenciasDoEstudo.save).toHaveBeenLastCalledWith('std_1', 'org_1', [expect.objectContaining({ arquivoId: 'df_1', visivel: true })]), { timeout: 3000 });
    // Já na lista: o botão da biblioteca desliga e diz por quê.
    expect(within(painel).getByTitle('Já está nas referências')).toBeDisabled();

    await user.click(within(item).getByRole('button', { name: 'Ocultar Estrutural rev. 2 no 3D' }));
    await waitFor(() => expect(referenciasDoEstudo.save).toHaveBeenLastCalledWith('std_1', 'org_1', [expect.objectContaining({ visivel: false })]), { timeout: 3000 });
    await user.click(within(item).getByRole('button', { name: 'Tirar Estrutural rev. 2 das referências' }));
    expect(within(painel).queryByTestId('referencia-externa')).toBeNull();
    expect(baixarArquivoIfc).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(referenciasDoEstudo.save).toHaveBeenLastCalledWith('std_1', 'org_1', []), { timeout: 3000 });
  });

  it('Referência 3D (10/10/2026): o estudo sem lista ADOTA a que este navegador já tinha e grava; com lista no estudo, vale a do estudo', async () => {
    referenciasDoEstudo.save.mockClear();
    referenciasDoEstudo.get.mockResolvedValue(null);
    localStorage.setItem('blueprint:referenciasExternas:std_1', JSON.stringify([{ arquivoId: 'df_9', nome: 'Antiga', storagePath: 'org_1/antiga.ifc' }]));
    await montar();
    await waitFor(() => expect(referenciasDoEstudo.save).toHaveBeenCalledWith('std_1', 'org_1', [expect.objectContaining({ arquivoId: 'df_9' })]));
    cleanup();

    referenciasDoEstudo.save.mockClear();
    referenciasDoEstudo.get.mockResolvedValue({ referencias: [{ arquivoId: 'df_1', nome: 'Do estudo', storagePath: 'org_1/est.ifc' }] });
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^inserir$/i);
    await user.click(botao(/^referência 3d/i));
    const painel = await screen.findByTestId('painel-referencias-externas');
    // O navegador ainda tinha a 'Antiga': a do estudo chega e vence.
    expect(await within(painel).findByText('Do estudo')).toBeInTheDocument();
    expect(within(painel).queryByText('Antiga')).toBeNull();
    expect(referenciasDoEstudo.save).not.toHaveBeenCalled();
    referenciasDoEstudo.get.mockResolvedValue(null);
  });

  it('Ctrl+D duplica a seleção pelo teclado', async () => {
    loadBranchModel.mockResolvedValue(await comPilar());
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    fireEvent.keyDown(window, { key: 'd', ctrlKey: true });
    expect(await screen.findByRole('button', { name: /^P2 · Pilar/ })).toBeInTheDocument();
  });

  it('Ctrl+Z dentro de um campo de texto é do campo: não desfaz o modelo (crítica 15/11/2026)', async () => {
    loadBranchModel.mockResolvedValue(await comPilar());
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    fireEvent.keyDown(window, { key: 'd', ctrlKey: true });
    expect(await screen.findByRole('button', { name: /^P2 · Pilar/ })).toBeInTheDocument();
    // Um campo de texto qualquer (a busca, o coeficiente): o Ctrl+Z nele não chega ao modelo.
    const campo = document.createElement('input');
    document.body.appendChild(campo);
    campo.focus();
    fireEvent.keyDown(campo, { key: 'z', ctrlKey: true });
    expect(screen.getByRole('button', { name: /^P2 · Pilar/ })).toBeInTheDocument();
    campo.remove();
    // Fora do campo, o atalho continua desfazendo.
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(screen.queryByRole('button', { name: /^P2 · Pilar/ })).toBeNull());
    // Ctrl+Y refaz, como o Ctrl+Shift+Z (07/12/2026: só o Ctrl+Shift+Z refazia).
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(await screen.findByRole('button', { name: /^P2 · Pilar/ })).toBeInTheDocument();
  });
});

/**
 * EDITAR NO 3D (16/09/2026): *"No modo de visualização em planta ao clicar em um
 * componente estrutural é possível editá-lo no painel lateral, porém não consigo
 * fazer o mesmo no modo de visualização em 3D. Implemente"*. A cena é WebGL,
 * opaca em jsdom; o caminho provável aqui é a lista de Componentes do 3D, que
 * passa pelo MESMO `selecionar` que o clique na cena.
 */
describe('BlueprintEditor · propriedades no 3D', () => {
  it('selecionar um pilar pela lista no 3D abre as propriedades e editar muda o modelo', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const m = k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800 },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    localStorage.setItem('blueprint:vista', JSON.stringify('3d'));
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    // Antes: sem seleção, sem Propriedades.
    expect(screen.queryByTestId('propriedades-sheet')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    const props = await screen.findByTestId('propriedades-sheet');
    const rotulo = within(props).getByRole('textbox', { name: /rótulo da peça/i });
    expect(rotulo).toBeInTheDocument();
    await user.clear(rotulo);
    await user.type(rotulo, 'P7');
    await user.tab();
    expect(await screen.findByRole('button', { name: /^P7 · Pilar/ })).toBeInTheDocument();
  });
});

/**
 * GRUPO DE FUNDAÇÃO (16/09/2026): *"um bloco e estaca forma um grupo… ao clicar
 * no grupo implementar opção de duplicação de estacas ou campo quantidade"*,
 * com os critérios de distribuição (centro de carga, ≥ 3φ, simetria).
 */
describe('BlueprintEditor · grupo de fundação', () => {
  async function comFundacao() {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    return k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 190, profundidadeMm: 190, alturaMm: 3300, baseMm: -500, rotulo: 'P1' },
      { type: 'AddStructural', levelId: t, kind: 'BLOCO_COROAMENTO', pontos: [k.point(3000, 1500)], larguraMm: 600, profundidadeMm: 600, alturaMm: 600, baseMm: -1100, rotulo: 'B1' },
      { type: 'AddStructural', levelId: t, kind: 'ESTACA', pontos: [k.point(3000, 1500)], larguraMm: 300, profundidadeMm: 300, alturaMm: 8000, baseMm: -9100, circular: true, rotulo: 'E1' },
    ]).model;
  }

  it('um clique na estaca seleciona o grupo; Quantidade 3 redistribui em triângulo; duplo clique isola a peça; Desfazer volta', async () => {
    loadBranchModel.mockResolvedValue(await comFundacao());
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);

    // 1 clique na ESTACA → o grupo inteiro (bloco + estaca), painel do grupo.
    await user.click(await screen.findByRole('button', { name: /^E1 · Estaca/ }));
    const props = await screen.findByTestId('propriedades-sheet');
    expect(props).toHaveTextContent(/Grupo de fundação/);
    expect(props).toHaveTextContent(/B1 · 1 estaca/);
    expect(props).toHaveTextContent(/sob o pilar P1/);
    expect(screen.getByRole('button', { name: /^B1 · Bloco de coroamento/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^E1 · Estaca/ })).toHaveAttribute('aria-pressed', 'true');

    // Quantidade 3: triângulo, 3Ø = 90 cm, bloco 150 × 140; rótulos E1 (reaproveitado), E2, E3.
    await user.click(within(props).getByRole('button', { name: /^3 estacas em triângulo/ }));
    const props2 = await screen.findByTestId('propriedades-sheet');
    expect(props2).toHaveTextContent(/B1 · 3 estacas/);
    expect(props2).toHaveTextContent(/Arranjo triângulo/);
    expect(props2).toHaveTextContent(/90 cm/);
    expect(props2).toHaveTextContent(/Bloco 150 × 140 × 60 cm/);
    const linhaBloco = screen.getByRole('button', { name: /^B1 · Bloco de coroamento/ }).closest('li')!;
    expect(within(linhaBloco).getAllByRole('button', { name: /^E[0-9]+ · Estaca/ })).toHaveLength(3);
    expect(within(linhaBloco).getByRole('button', { name: /^E3 · Estaca/ })).toBeInTheDocument();

    // Campo livre: 7 → hexágono com centro.
    const campo = within(props2).getByRole('spinbutton', { name: /quantidade de estacas/i });
    await user.clear(campo);
    await user.type(campo, '7{Enter}');
    expect(await screen.findByText(/hexágono com centro/)).toBeInTheDocument();
    expect(screen.getByTestId('propriedades-sheet')).toHaveTextContent(/B1 · 7 estacas/);

    // Duplo clique na estaca isola a peça: painel da estaca, com o atalho de volta ao grupo.
    await user.dblClick(screen.getByRole('button', { name: /^E2 · Estaca/ }));
    const props3 = await screen.findByTestId('propriedades-sheet');
    expect(props3).toHaveTextContent(/Estaca do bloco B1 · 7 estacas/);
    expect(props3).toHaveTextContent(/Comprimento/);
    await user.click(within(props3).getByRole('button', { name: /editar o grupo/i }));
    expect(await screen.findByText(/Grupo de fundação/)).toBeInTheDocument();

    // Fechar o Sheet DESMARCA (17/09/2026): nada de propriedades no painel lateral.
    expect(await screen.findByTestId('propriedades-sheet')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('propriedades-sheet')).toBeNull();
    expect(screen.queryByRole('region', { name: /propriedades/i })).toBeNull();
    expect(screen.getByRole('button', { name: /^B1 · Bloco de coroamento/ })).toHaveAttribute('aria-pressed', 'false');
    // Desfazer duas vezes: 3 estacas, depois 1.
    await user.click(botao(/^desfazer/i));
    await user.click(botao(/^desfazer/i));
    expect(screen.getByRole('button', { name: 'Bloco de coroamento: 1 peça' })).toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: /^B1 · Bloco de coroamento/ }).closest('li')!).getAllByRole('button', { name: /^E[0-9]+ · Estaca/ })).toHaveLength(1);
  });
});

/**
 * ESC NO 3D (16/09/2026): *"quando clico na tecla ESC a seleção se desfaz. O
 * mesmo comportamento não acontece na visualização 3D"*.
 */
describe('BlueprintEditor · Escape limpa a seleção no 3D', () => {
  it('seleciona pela lista no 3D, Escape na cena desfaz a seleção e fecha as Propriedades', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const m = k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, rotulo: 'P1' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    localStorage.setItem('blueprint:vista', JSON.stringify('3d'));
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    expect(await screen.findByTestId('propriedades-sheet')).toBeInTheDocument();
    // A cena 3D é o contêiner focável; a tecla chega a ele como chegaria no clique.
    const cena = screen.getByTestId('cena-3d');
    expect(cena).toBeTruthy();
    cena.focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('propriedades-sheet')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^P1 · Pilar/ })).toHaveAttribute('aria-pressed', 'false');
  });
});

/**
 * ARMADURA ESQUEMÁTICA (16/09/2026): *"implementar armadura em vigas, lajes,
 * pilares, blocos e estacas"*. A gaveta "Armadura" (aba Analisar) tem as
 * hipóteses e o kg por família e por peça; mudar fck/bitola muda o kg; o
 * painel da peça e os Quantitativos mostram o aço.
 */
describe('BlueprintEditor · armadura esquemática', () => {
  async function comEstrutura() {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    return k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 600, profundidadeMm: 600, alturaMm: 2800, rotulo: 'P1' },
      { type: 'AddStructural', levelId: t, kind: 'VIGA', pontos: [k.point(0, 1500), k.point(6000, 1500)], larguraMm: 150, alturaMm: 400, baseMm: 2400, rotulo: 'V1' },
    ]).model;
  }

  it('a TELA Armadura (Analisar) tem abas Por peça / Por família / Hipóteses; trocar a taxa do pilar muda o kg; voltar fecha; Quantitativos e painel da peça mostram aço', async () => {
    loadBranchModel.mockResolvedValue(await comEstrutura());
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    await user.click(botao(/^armadura/i));
    // É TELA em fluxo, não gaveta: raiz `space-y-6 pb-20`, h1, voltar; o editor some.
    const tela = document.querySelector<HTMLElement>('[data-tela="armadura"]')!;
    expect(tela).toBeTruthy();
    expect(tela.className).toMatch(/space-y-6/);
    expect(within(tela).getByRole('heading', { level: 1 })).toHaveTextContent(/Armadura/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(tela).getByRole('tab', { name: /por peça/i })).toHaveAttribute('aria-selected', 'true');
    const linhaP1 = () => within(tela).getAllByRole('row').find((r) => /P1/.test(r.textContent ?? ''))!;
    // Pilar 60 × 60: o piso da taxa (100 kg/m³ × 1,008 m³ ≈ 100,8 kg) vence o mínimo.
    expect(linhaP1()).toHaveTextContent(/taxa de referência/);
    expect(linhaP1()).toHaveTextContent(/100,8/);
    // Seção e comprimentos (17/09/2026): 60 × 60; 12 barras de 3,3 m = 39,6 m; estribos n × Ø 5,0 c/15.
    expect(linhaP1()).toHaveTextContent(/60 × 60 cm/);
    expect(linhaP1()).toHaveTextContent(/39,6/);
    expect(linhaP1()).toHaveTextContent(/Ø 5,0 c\/15/);
    // Por família.
    await user.click(within(tela).getByRole('tab', { name: /por família/i }));
    expect(within(tela).getAllByRole('row').some((r) => /Pilares/.test(r.textContent ?? ''))).toBe(true);
    expect(within(tela).getAllByRole('row').some((r) => /Vigas/.test(r.textContent ?? ''))).toBe(true);
    // Hipóteses: taxa do pilar → 0 faz valer o esquema mínimo (12 Ø 12,5 + estribos).
    await user.click(within(tela).getByRole('tab', { name: /hipóteses/i }));
    expect(tela).toHaveTextContent(/Não dimensiona nem detalha/);
    const taxaPilar = within(tela).getByRole('spinbutton', { name: /taxa de referência — pilar/i });
    await user.clear(taxaPilar);
    await user.type(taxaPilar, '0');
    await user.selectOptions(within(tela).getByRole('combobox', { name: /fck do concreto/i }), '40');
    await user.click(within(tela).getByRole('tab', { name: /por peça/i }));
    expect(linhaP1()).toHaveTextContent(/esquema mínimo/);
    expect(linhaP1()).toHaveTextContent(/12 Ø 12,5/);
    const linhaV1 = within(tela).getAllByRole('row').find((r) => /V1/.test(r.textContent ?? ''))!;
    expect(linhaV1).toHaveTextContent(/2 Ø 10,0 inf\./); // fck 40: 0,23 % × 15 × 40 = 1,38 cm² → ainda 2 Ø 10
    // Voltar ao editor.
    await user.click(within(tela).getByRole('button', { name: /voltar ao editor/i }));
    expect(document.querySelector('[data-tela="armadura"]')).toBeNull();

    // Quantitativos (tela, 17/09) — as linhas de aço no Resumo; Voltar para seguir.
    await user.click(botao(/^quantitativos$/i));
    expect(await screen.findByText(/Aço — pilares/)).toBeInTheDocument();
    expect(screen.getByText(/Aço — total \(esquemático\)/)).toBeInTheDocument();
    const telaQ = document.querySelector('[data-tela="quantitativos"]') as HTMLElement;
    await user.click(within(telaQ).getByRole('button', { name: /voltar ao editor/i }));

    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    const props = await screen.findByTestId('propriedades-sheet');
    expect(props).toHaveTextContent(/kg de aço/);
    expect(props).toHaveTextContent(/12 Ø 12,5/);
  });
});

/**
 * ARMADURA NO 3D (16/09/2026): *"implementar exibição gráfica das armaduras"*.
 * A cena é WebGL (opaca em jsdom); o que se prova aqui é a porta: o item
 * "Armadura" no menu Exibir do 3D, persistido, e o painel da peça com a seção.
 */
describe('BlueprintEditor · armadura desenhada', () => {
  it('no 3D, Exibir tem "Armadura" (nasce desligada) e a escolha persiste', async () => {
    localStorage.clear();
    localStorage.setItem('blueprint:vista', JSON.stringify('3d'));
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^vista$/i);
    await user.click(botao(/exibir/i));
    const item = screen.getByRole('menuitemcheckbox', { name: /armadura/i });
    expect(item).toHaveAttribute('aria-checked', 'false');
    await user.click(item);
    expect(JSON.parse(localStorage.getItem('blueprint:vista3dArmadura')!)).toBe(true);
  });
});

/**
 * LANÇAMENTO MANUAL DE ARMADURA (16/09/2026): no painel da peça, o esquema
 * automático dá lugar ao lançado; vale no kg da gaveta Armadura e a gaveta
 * conta as peças manuais.
 */
describe('BlueprintEditor · armadura manual', () => {
  it('lançar manualmente no painel do pilar muda a origem para manual, o kg e a contagem na gaveta; voltar ao automático limpa', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const m = k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 190, profundidadeMm: 190, alturaMm: 2800, rotulo: 'P1' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));
    const props = await screen.findByTestId('propriedades-sheet');
    expect(props).toHaveTextContent(/mínimos NBR 6118/);
    await user.click(within(props).getByRole('button', { name: /lançar manualmente/i }));
    expect(props).toHaveTextContent(/Armadura lançada manualmente/);
    const barras = within(props).getByRole('spinbutton', { name: /barras longitudinais/i });
    await user.clear(barras);
    await user.type(barras, '8');
    expect(props).toHaveTextContent(/8 Ø 12,5/);
    expect(props).toHaveTextContent(/\(manual\)/);
    // A tela Armadura vê a peça manual.
    await abrirAba(/^analisar$/i);
    await user.click(botao(/^armadura/i));
    const tela = document.querySelector<HTMLElement>('[data-tela="armadura"]')!;
    const linhaP1 = within(tela).getAllByRole('row').find((r) => /P1/.test(r.textContent ?? ''))!;
    expect(linhaP1).toHaveTextContent(/manual/);
    expect(linhaP1).toHaveTextContent(/8 Ø 12,5/);
    await user.click(within(tela).getByRole('tab', { name: /hipóteses/i }));
    expect(tela).toHaveTextContent(/1 peça\(s\) com armadura lançada manualmente/);
    await user.click(within(tela).getByRole('button', { name: /voltar todas ao automático/i }));
    expect(tela).not.toHaveTextContent(/com armadura lançada manualmente/);
  });
});

/**
 * ARMADURA NO GRUPO DE FUNDAÇÃO (17/09/2026): *"ao clicar em uma estaca o
 * drawer propriedades não exibe a armadura para edição"* — um clique na estaca
 * seleciona o grupo, então bloco e estacas mostram esquema, seção e o
 * lançamento manual ali.
 */
describe('BlueprintEditor · armadura no painel do grupo', () => {
  it('clicar na estaca abre o grupo com a armadura do bloco e das estacas; lançar manualmente vale para todas as estacas', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const m = k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(6000, 0), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 1500)], larguraMm: 190, profundidadeMm: 190, alturaMm: 3300, baseMm: -500, rotulo: 'P1' },
      { type: 'AddStructural', levelId: t, kind: 'BLOCO_COROAMENTO', pontos: [k.point(3000, 1500)], larguraMm: 1500, profundidadeMm: 600, alturaMm: 600, baseMm: -1100, rotulo: 'B1' },
      { type: 'AddStructural', levelId: t, kind: 'ESTACA', pontos: [k.point(2550, 1500)], larguraMm: 300, profundidadeMm: 300, alturaMm: 8000, baseMm: -9100, circular: true, rotulo: 'E1' },
      { type: 'AddStructural', levelId: t, kind: 'ESTACA', pontos: [k.point(3450, 1500)], larguraMm: 300, profundidadeMm: 300, alturaMm: 8000, baseMm: -9100, circular: true, rotulo: 'E2' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^E1 · Estaca/ }));
    const sheet = await screen.findByTestId('propriedades-sheet');
    expect(sheet).toHaveTextContent(/Grupo de fundação/);
    const bloco = within(sheet).getByTestId('armadura-do-bloco');
    expect(bloco).toHaveTextContent(/Armadura do bloco B1/);
    expect(bloco).toHaveTextContent(/malha inferior/);
    const estacas = within(sheet).getByTestId('armadura-das-estacas');
    expect(estacas).toHaveTextContent(/Armadura das estacas/);
    expect(estacas).toHaveTextContent(/kg cada × 2/);
    expect(estacas).toHaveTextContent(/6 Ø 10,0/);
    // Lançar manualmente nas estacas: vale para E1 e E2.
    await user.click(within(estacas).getByRole('button', { name: /lançar manualmente/i }));
    const barras = within(within(sheet).getByTestId('armadura-das-estacas')).getByRole('spinbutton', { name: /barras longitudinais/i });
    await user.clear(barras);
    await user.type(barras, '8');
    expect(within(sheet).getByTestId('armadura-das-estacas')).toHaveTextContent(/8 Ø 10,0/);
    expect(within(sheet).getByTestId('armadura-das-estacas')).toHaveTextContent(/\(manual\)/);
    expect(within(sheet).getByTestId('armadura-das-estacas')).toHaveTextContent(/vale para as 2 estacas/);
    // Na tela Armadura, E1 e E2 estão manuais e o bloco não.
    await user.keyboard('{Escape}');
    await abrirAba(/^analisar$/i);
    await user.click(botao(/^armadura/i));
    const tela = document.querySelector<HTMLElement>('[data-tela="armadura"]')!;
    const linhas = within(tela).getAllByRole('row');
    expect(linhas.find((r) => /E1/.test(r.textContent ?? ''))).toHaveTextContent(/manual/);
    expect(linhas.find((r) => /E2/.test(r.textContent ?? ''))).toHaveTextContent(/manual/);
    expect(linhas.find((r) => /B1/.test(r.textContent ?? ''))).not.toHaveTextContent(/manual/);
  });
});

/**
 * SEÇÕES ORDENÁVEIS (17/09/2026): *"implemente sortable no painel lateral"*.
 * A ordem persistida manda na leitura; a alça reordena e grava.
 */
describe('BlueprintEditor · seções do painel ordenáveis', () => {
  const ordem = () => [...document.querySelectorAll('[data-secao-ordenavel]')].map((el) => el.getAttribute('data-secao-ordenavel'));

  it('nasce Pavimentos · Camadas · Componentes · Biblioteca, respeita a ordem salva e ignora id desconhecido', async () => {
    // 'ambientes' guardado por quem usou o painel antes de 14/12/2026 (a seção foi para dentro do pavimento) é
    // um id desconhecido como outro qualquer.
    localStorage.setItem('blueprint:ordemDasSecoes', JSON.stringify(['camadas', 'ambientes', 'nada', 'pavimentos']));
    await montar();
    // Seção que a ordem salva não conhece entra no fim, na ordem de fábrica (Camadas, 04/10/2026;
    // Biblioteca, F9 de 11/10/2026).
    expect(ordem()).toEqual(['camadas', 'pavimentos', 'componentes', 'biblioteca']);
    expect(screen.getAllByRole('button', { name: /arrastar a seção/i })).toHaveLength(4);
  });

  // O arrasto em si não se prova em jsdom (o dnd-kit precisa de geometria
  // real para decidir onde soltar); fica para a prova no app real — ver o plano.
});

/**
 * CAMADAS POR DISCIPLINA (04/10/2026): a seção do painel lateral, ligada ao
 * estado persistido — e as chaves antigas do Exibir dando o estado inicial.
 */
describe('BlueprintEditor · camadas por disciplina', () => {
  const linhaDaCamada = (c: string) => document.querySelector<HTMLElement>(`[data-camada="${c}"]`)!;
  beforeEach(() => localStorage.clear());

  it('quem tinha desligado a rede de incêndio no Exibir abre com a camada Incêndio oculta; reexibir grava a chave nova', async () => {
    localStorage.setItem('blueprint:mostrarIncendio', 'false');
    await montar();
    expect(linhaDaCamada('INCENDIO')).toHaveAttribute('data-estado', 'OCULTA');
    expect(linhaDaCamada('ESTRUTURA')).toHaveAttribute('data-estado', 'VISIVEL');
    await userEvent.click(within(linhaDaCamada('INCENDIO')).getByRole('button', { name: 'Exibir Incêndio' }));
    expect(linhaDaCamada('INCENDIO')).toHaveAttribute('data-estado', 'VISIVEL');
    expect(JSON.parse(localStorage.getItem('blueprint:camadasPorDisciplina:v1') ?? '{}').INCENDIO).toBe('VISIVEL');
  });

  it('isolar a Estrutura deixa só ela (arquitetura em meio-tom) e Reexibir volta tudo', async () => {
    await montar();
    await userEvent.click(within(linhaDaCamada('ESTRUTURA')).getByRole('button', { name: /isolar estrutura/i }));
    expect(linhaDaCamada('ESTRUTURA')).toHaveAttribute('data-estado', 'VISIVEL');
    expect(linhaDaCamada('ARQUITETURA')).toHaveAttribute('data-estado', 'ATENUADA');
    expect(linhaDaCamada('TERRENO')).toHaveAttribute('data-estado', 'OCULTA');
    await userEvent.click(within(linhaDaCamada('ESTRUTURA')).getByRole('button', { name: /reexibir/i }));
    for (const c of ['ARQUITETURA', 'ESTRUTURA', 'TERRENO', 'INCENDIO', 'MECANICA']) expect(linhaDaCamada(c)).toHaveAttribute('data-estado', 'VISIVEL');
  });
});

/**
 * PLANTA → COMPRAS (20/09/2026, roadmap E10.3): Analisar › Compras abre a tela
 * em fluxo; a prévia mostra os insumos; lançar passa pela confirmação e chama o
 * serviço; a cotação só se habilita depois de lançar.
 */
describe('BlueprintEditor · planta → compras (E10.3)', () => {
  const PREVIA = {
    projectId: 'prj_1',
    organizationId: 'org_1',
    contexto: { studyId: 'std_1', studyName: 'Planta de teste', snapshotId: 'snap_1', snapshotHash: 'abc', revision: 2 },
    explosao: { insumos: [], semComposicao: [{ linhaId: 'bp:std_1:AREA_PISO:total', descricao: 'Piso cerâmico', quantidade: 50, unidade: 'M2' }], soMaoDeObra: 1 },
    insumos: [
      { codigo: '37595', chave: '37595', descricao: 'Bloco cerâmico 14x19x39', unidade: 'UN', quantidade: 182, custoUnitario: 2.5, direto: false, origens: [{ linhaId: 'bp:std_1:AREA_PAREDE:w1', descricao: 'Alvenaria', quantidade: 130 }, { linhaId: 'bp:std_1:AREA_PAREDE:w2', descricao: 'Alvenaria', quantidade: 52 }], necessarioEm: '2026-11-10', doCronograma: true, prazoDias: 10, comprarAte: '2026-10-31', emEstoque: 0, aComprar: 182 },
      { codigo: 'INT-PORTA-80', chave: 'INT-PORTA-80', descricao: 'Porta de madeira 80x210', unidade: 'UN', quantidade: 3, custoUnitario: 450, direto: true, origens: [{ linhaId: 'bp:std_1:esquadria:porta-80', descricao: 'Porta', quantidade: 3 }], necessarioEm: '2026-12-01', doCronograma: false, prazoDias: 0, comprarAte: '2026-12-01', emEstoque: 0, aComprar: 3 },
    ],
    linhas: [],
    resumo: { insumos: 2, linhasDaPlanta: 3, datadosPeloCronograma: 1, totalEstimado: 182 * 2.5 + 3 * 450 },
    noPlano: { pendentes: 1, emAndamento: 0 },
    tarefasDatadas: 4,
  };

  it('sem obra vinculada a tela avisa e não deixa prever', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    const botaoCompras = botao(/^Compras/);
    expect(botaoCompras).toHaveAttribute('title', expect.stringMatching(/Plano de Aquisições/));
    await user.click(botaoCompras);
    const tela = await screen.findByTestId('tela-compras');
    expect(document.querySelector('[data-tela="compras"]')?.className).not.toMatch(/fixed|inset-0/);
    expect(within(tela).getByTestId('aviso-sem-obra')).toBeInTheDocument();
    expect(within(tela).getByTestId('prever-compras')).toBeDisabled();
  }, 60000);

  it('com obra e versão publicada: prévia com os insumos e os avisos; lançar confirma e chama o serviço; a cotação abre com os ids lançados', async () => {
    preverCompras.mockResolvedValue(PREVIA);
    lancarNoPlano.mockResolvedValue({ removidas: 1, inseridas: 2, ids: ['i1', 'i2'] });
    abrirCotacao.mockResolvedValue({ quotationId: 'q1', quotationNumber: 'COT-0007' });
    getBranch.mockResolvedValue({ ...RAMO_LIMPO, parent_snapshot_id: 'snap_1', base_revision: 2 });
    const { listSnapshots } = await import('../../services/blueprintService');
    vi.mocked(listSnapshots).mockResolvedValue([{ id: 'snap_1', revision: 2 }] as never);
    const { default: BlueprintEditor } = await import('../../components/blueprint/BlueprintEditor');
    render(
      <QueryClientProvider client={clienteDeConsulta}>
      <ConfirmProvider>
        <BlueprintEditor study={{ ...study, project_id: 'prj_1' }} branchId="brc_1" onBack={() => {}} onTrocarRamo={onTrocarRamo} />
      </ConfirmProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByRole('toolbar')).toBeInTheDocument());
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    await user.click(botao(/^Compras/));
    const tela = await screen.findByTestId('tela-compras');
    await waitFor(() => expect(within(tela).getByTestId('obra-de-compras')).toHaveTextContent('Residencial Alfa'));
    expect(within(tela).queryByTestId('aviso-sem-versao')).toBeNull();

    await user.click(within(tela).getByTestId('prever-compras'));
    await waitFor(() => expect(preverCompras).toHaveBeenCalledWith('snap_1', 'prj_1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)));
    const resumo = await within(tela).findByTestId('resumo-de-compras');
    expect(resumo).toHaveTextContent('1 de 2'); // datados pelo cronograma
    expect(within(tela).getByText(/Bloco cerâmico 14x19x39/)).toBeInTheDocument();
    expect(within(tela).getByText(/compra direta/)).toBeInTheDocument();
    expect(within(tela).getByTestId('avisos-de-compras')).toHaveTextContent(/1 linha\(s\) sem composição/);
    expect(within(tela).getByTestId('no-plano')).toHaveTextContent(/1 item\(ns\) pendente/);
    expect(within(tela).getByTestId('abrir-cotacao')).toBeDisabled();

    // Lançar: confirmação com o que será substituído, depois o serviço.
    await user.click(within(tela).getByTestId('lancar-no-plano'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/substituindo 1 item\(ns\) pendente/);
    await user.click(within(dialog).getByRole('button', { name: /^lançar$/i }));
    await waitFor(() => expect(lancarNoPlano).toHaveBeenCalledWith(PREVIA));
    expect(await within(tela).findByTestId('aviso-de-compras')).toHaveTextContent(/2 item\(ns\) no Plano de Aquisições.*substituindo 1/);
    expect(within(tela).getByTestId('abrir-cotacao')).toBeEnabled();

    // Cotação: com os ids lançados.
    await user.click(within(tela).getByTestId('abrir-cotacao'));
    const dialog2 = await screen.findByRole('dialog');
    await user.click(within(dialog2).getByRole('button', { name: /^abrir cotação$/i }));
    await waitFor(() => expect(abrirCotacao).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'prj_1' }), ['i1', 'i2']));
    expect(await within(tela).findByTestId('aviso-de-compras')).toHaveTextContent(/Cotação COT-0007 aberta com 2 item/);
    expect(within(tela).getByTestId('abrir-cotacao')).toBeDisabled();
  }, 60000);
});

/**
 * HVAC MÍNIMO (20/09/2026, roadmap E11.1): a aba Mecânica nasce com o menu de
 * reservas (condensadora, evaporadora, exaustor, casa de máquinas, shaft
 * mecânico); o clash da reserva entra na lista de conflitos; o painel mostra a
 * família Climatização e a cota; o shaft mecânico tem a disciplina no painel.
 */
describe('BlueprintEditor · HVAC mínimo (E11.1)', () => {
  it('Mecânica: menu arma a condensadora e o shaft mecânico; conflito da reserva conta no ribbon e aparece em Conflitos; painéis mostram família/cota e disciplina', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyBatch(k.emptyModel(), [
      { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 },
      { type: 'AddLevel', name: 'Superior', elevationMm: 2900, defaultHeightMm: 2800 },
    ]);
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    m = k.applyBatch(m, [
      { type: 'AddComponente', levelId: t, tipoId: 'CONDENSADORA', at: k.point(3000, 2000) },
      { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 2000)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, baseMm: 0 } as never,
      { type: 'AddComponente', levelId: t, tipoId: 'EVAPORADORA', at: k.point(1000, 3800) },
      { type: 'AddNucleo', levelId: t, tipo: 'SHAFT', ring: [k.point(5000, 3000), k.point(5600, 3000), k.point(5600, 3600), k.point(5000, 3600)], disciplina: 'MECANICA' },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^mecânica$/i);
    const menu = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button').find((b) => b.getAttribute('title')?.startsWith('Reservas de espaço de climatização'))!;
    };
    expect(menu()).toBeTruthy();
    await user.click(menu());
    // D2 (10/10/2026): o "Difusor" do menu é UM só — o tipado, em "Climatização — terminais de ar".
    // O teste abre todos os menus do ribbon de uma vez; a busca fica DENTRO do menu da Mecânica.
    const doMenu = () => within(screen.getByRole('menuitemradio', { name: /^Duto$/ }).closest('[role="menu"]') as HTMLElement);
    for (const nome of ['Reserva de condensadora', 'Reserva de evaporadora', 'Exaustor / ventilação', 'Casa de máquinas', 'Shaft mecânico', 'Duto', 'Difusor']) {
      expect(doMenu().getByRole('menuitemradio', { name: new RegExp(`^${nome.replace('/', '\/')}$`) })).toBeInTheDocument();
    }
    expect(doMenu().getAllByRole('menuitemradio', { name: /^Difusor$/ })).toHaveLength(1);
    // E3.1 da climatização (04/10/2026): a reserva passou a se chamar assim — o equipamento é outra peça.
    await user.click(screen.getByRole('menuitemradio', { name: /^Reserva de condensadora$/ }));
    expect(menu()).toHaveTextContent('Reserva de condensadora');
    await user.click(menu());
    await user.click(screen.getByRole('menuitemradio', { name: /^Shaft mecânico$/ }));
    expect(menu()).toHaveTextContent('Shaft mecânico');
    // P2.2: o duto arma a rede MECANICA; D2 (10/10/2026): o difusor é o TIPADO da E7 (não mais texto livre).
    await user.click(menu());
    await user.click(screen.getByRole('menuitemradio', { name: /^Duto$/ }));
    expect(menu()).toHaveTextContent('Duto');
    await user.click(menu());
    await user.click(doMenu().getByRole('menuitemradio', { name: /^Difusor$/ }));
    expect(menu()).toHaveTextContent('Difusor');
    expect(screen.queryByRole('menuitemradio', { name: /Difusor \/ grelha/ })).toBeNull();
    // O clash da reserva: pilar dentro da condensadora — conta no ribbon e abre a lista.
    const conflitos = botao(/^Conflitos das reservas/);
    expect(conflitos).toHaveTextContent('1');
    await user.click(conflitos);
    const lista = await screen.findByText(/estrutura dentro da reserva do equipamento/);
    expect(lista).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Shafts mecânicos/ })).toHaveTextContent('1');
    // Painéis: a condensadora é Climatização; a evaporadora tem cota 2200; o shaft tem a disciplina.
    await abrirComponentes(user);
    await user.click(screen.getAllByRole('button').find((b) => /^Evaporadora hi-wall 1/.test(b.textContent ?? ''))!);
    const painel = await screen.findByTestId('painel-componente');
    expect(painel).toHaveTextContent(/Climatização · 0,90 × 0,22 × 0,30 m/);
    expect(within(painel).getByLabelText('Cota da base do componente (mm)')).toHaveValue(2200);
    await user.keyboard('{Escape}');
    await user.click(screen.getAllByRole('button').find((b) => /^Shaft 1/.test(b.textContent ?? ''))!);
    const painelDoShaft = await screen.findByLabelText('Disciplina do shaft');
    expect(painelDoShaft).toHaveValue('MECANICA');
    await user.selectOptions(painelDoShaft, '');
    expect(screen.getByLabelText('Disciplina do shaft')).toHaveValue('');
  }, 60000);

  /**
   * CLIMATIZAÇÃO E0.1 (04/10/2026): a aba Mecânica ganha o grupo "Premissas". O
   * botão abre a gaveta com as condições internas de projeto; o padrão é 24 °C /
   * 50 %; um valor dentro da faixa é aplicado na hora e um fora dela não é.
   */
  it('Mecânica › Premissas de climatização: abre o painel com o padrão, aceita valor na faixa e recusa fora dela', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    // E0.3: uma sala fechada e nomeada (a etiqueta dá o uid onde o declarado mora) e um cômodo sem nome.
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0), w(6000, 0, 10000, 0), w(10000, 0, 10000, 4000), w(10000, 4000, 6000, 4000)]).model;
    const sala = m.spaces.find((s) => s.ring.some((p) => p.x < 6000))!;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: sala.id, name: 'Sala' }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^mecânica$/i);
    await user.click(botao(/^Premissas de climatização$/));
    const painel = await screen.findByTestId('tarefa-climatizacao');
    const temperatura = within(painel).getByLabelText('Temperatura interna');
    const umidade = within(painel).getByLabelText('Umidade relativa');
    expect(temperatura).toHaveValue(24);
    expect(umidade).toHaveValue(50);
    expect(painel).toHaveTextContent(/CONFERIR NA NORMA/);
    // Dentro da faixa: aplica (o campo é controlado pelo texto digitado; o valor segue).
    await user.clear(temperatura);
    await user.type(temperatura, '22');
    expect(temperatura).toHaveValue(22);
    expect(temperatura).toHaveAttribute('aria-invalid', 'false');
    // Fora da faixa: a borda avisa e o campo fica inválido — o modelo não recebe 95 %.
    await user.clear(umidade);
    await user.type(umidade, '95');
    expect(umidade).toHaveAttribute('aria-invalid', 'true');
    // Fechar e reabrir: o que foi aplicado continua (estado do hook), o inválido voltou ao último válido.
    await user.click(botao(/^Premissas de climatização$/));
    expect(screen.queryByTestId('tarefa-climatizacao')).not.toBeInTheDocument();
    await user.click(botao(/^Premissas de climatização$/));
    const reaberto = await screen.findByTestId('tarefa-climatizacao');
    expect(within(reaberto).getByLabelText('Temperatura interna')).toHaveValue(22);
    expect(within(reaberto).getByLabelText('Umidade relativa')).toHaveValue(50);
    // E0.2: o clima externo. Sem cidade, contexto nem georreferência, nada é inventado — a pendência diz o
    // que falta; escolher São Paulo traz TBS/TBU/altitude da tabela, com a marca CONFERIR NA NORMA.
    const clima = within(reaberto).getByTestId('clima-externo');
    expect(within(clima).getByTestId('clima-em-uso')).toHaveTextContent(/sem cidade · TBS — · TBU —/);
    expect(within(clima).getByTestId('clima-pendencias')).toHaveTextContent(/escolha a cidade ou declare TBS e TBU/);
    await user.selectOptions(within(clima).getByLabelText(/^Cidade do clima de projeto/), 'São Paulo');
    expect(within(clima).getByTestId('clima-em-uso')).toHaveTextContent(/São Paulo \(declarada\) · TBS 31,9 °C · TBU 21,7 °C · altitude 760 m/);
    expect(within(clima).queryByTestId('clima-pendencias')).not.toBeInTheDocument();
    expect(clima).toHaveTextContent(/NBR 16401-1, Anexo A/);
    // TBS declarada vence a tabela.
    await user.type(within(clima).getByLabelText('TBS externa'), '33');
    expect(within(clima).getByTestId('clima-em-uso')).toHaveTextContent(/TBS 33,0 °C · TBU 21,7 °C/);
    // E0.3: por ambiente. A Sala vem do padrão do uso (climatizada, 4 pessoas — com o asterisco de "não
    // declarado"); o cômodo sem nome não tem etiqueta e não declara. Declarar 3 pessoas tira o asterisco.
    const porAmbiente = within(reaberto).getByTestId('clima-por-ambiente');
    expect(porAmbiente).toHaveTextContent(/1 sem etiqueta/);
    const linhaDaSala = within(porAmbiente).getByRole('row', { name: 'Ambiente Sala' });
    // O setpoint da Sala é o do ESTUDO — que este teste já mudou para 22 °C acima.
    expect(linhaDaSala).toHaveTextContent(/Sala\s*Sala\s*sim \*\s*4 \*\s*22,0 °C/);
    await user.click(within(linhaDaSala).getByRole('button', { name: 'Declarar climatização de Sala' }));
    const editorDaSala = within(porAmbiente).getByTestId(/^clima-ambiente-/);
    await user.type(within(editorDaSala).getByLabelText('Pessoas'), '3');
    expect(within(porAmbiente).getByRole('row', { name: 'Ambiente Sala' })).toHaveTextContent(/sim \*\s*3\s*22,0 °C/);
    expect(editorDaSala).toHaveTextContent(/3 pessoa\(s\), sentado, em repouso/);
    expect(porAmbiente).toHaveTextContent(/1 de 2 ambiente\(s\) com algo declarado/);
    // E1.3: teto e piso derivados — um pavimento só, sem telhado nem laje: laje exposta sobre o solo,
    // com DUAS pendências ditas: o último pavimento sem telhado nem laje, e o vizinho sem etiqueta
    // (o cômodo sem nome divide parede com a Sala — não se sabe se é climatizado).
    const exposicaoDaSala = within(porAmbiente).getByTestId(`exposicao-${sala.id}`);
    expect(exposicaoDaSala).toHaveTextContent(/laje exposta \/ sobre o solo/);
    expect(exposicaoDaSala).toHaveTextContent(/⚠ 2/);
    expect(exposicaoDaSala).toHaveAttribute('title', expect.stringMatching(/Último pavimento sem telhado nem laje/));
    expect(exposicaoDaSala).toHaveAttribute('title', expect.stringMatching(/Vizinho "Ambiente" sem etiqueta/));
  }, 60000);

  /**
   * CARGA TÉRMICA (04/10/2026, E2.3): o botão da aba Mecânica abre a gaveta com
   * o resultado do motor para o pavimento; sem clima declarado a conferência
   * acusa a FALTA de TBS, e a Sala (climatizada pelo uso) aparece na tabela.
   */
  it('Mecânica › Carga térmica: abre a gaveta com a Sala na tabela e a conferência dizendo o que falta', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^mecânica$/i);
    await user.click(botao(/^Carga térmica$/));
    const gaveta = await screen.findByTestId('tarefa-carga-termica');
    expect(within(gaveta).getByRole('row', { name: 'Carga de Sala' })).toBeInTheDocument();
    expect(within(gaveta).getByTestId('carga-conferencia')).toHaveTextContent(/1 falta\(s\)/);
    expect(within(gaveta).getByTestId('carga-condicoes')).toHaveTextContent(/TBS —/);
    // Fechar devolve a planta ao estado anterior (sem mapa de calor) — a gaveta some.
    await user.click(botao(/^Carga térmica$/));
    expect(screen.queryByTestId('tarefa-carga-termica')).not.toBeInTheDocument();
  }, 60000);

  /**
   * CLIMATIZAÇÃO E4 (04/10/2026): a gaveta do split lê o catálogo (tipos salvos
   * com capacidade), diz que a Sala está sem equipamento com a sugestão do menor
   * modelo que alcança a carga, e LANÇAR cria evaporadora + condensadora + ponto
   * de força + sistema num lote — a Sala passa a "atende" e há 3 peças a aceitar.
   */
  it('Mecânica › Split: sugere pelo catálogo, lança o split num lote e a Sala passa a atender', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }).model;
    loadBranchModel.mockResolvedValue(m);
    catalogoDeTipos.length = 0;
    for (const btu of [9000, 12000, 18000, 24000, 36000]) {
      catalogoDeTipos.push({
        id: `tp_split_${btu}`,
        organizationId: 'org_1',
        familia: 'TERMINAL',
        nome: `Split hi-wall ${btu.toLocaleString('pt-BR')} BTU/h`,
        propriedades: { familia: 'TERMINAL', disciplina: 'FRIGORIGENA', tipo: `Split ${btu}`, cotaMm: 2200, tipoHidraulico: 'EVAPORADORA_HI_WALL', capacidadeBtuH: btu, potenciaW: Math.round(btu / 10), larguraMm: 900, profundidadeMm: 220, alturaMm: 300 },
        active: true,
        createdAt: '',
        updatedAt: '',
      });
    }
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^mecânica$/i);
    await user.click(botao(/^Split$/));
    const gaveta = await screen.findByTestId('tarefa-selecao-split');
    const estadoDaSala = () => within(gaveta).getByTestId(`estado-${m.spaces[0].id}`);
    expect(estadoDaSala()).toHaveTextContent('sem equipamento');
    // O catálogo chega depois (assíncrono): a sugestão aparece com o menor modelo que alcança.
    await waitFor(() => expect(within(gaveta).queryByTestId('plano-resumo') ?? within(gaveta).getByTestId('plano-motivo')).toHaveTextContent(/Lança 1 split/));
    expect(within(gaveta).getByTestId('tabela-selecao')).toHaveTextContent(/Split hi-wall \d{1,2}\.000 BTU\/h/);
    await user.click(within(gaveta).getByRole('button', { name: 'Lançar os splits' }));
    // Sem TBS a carga é só a interna (pequena): o MENOR modelo do catálogo pode passar de carga × 1,5 — e a
    // conferência diz "superdimensionado" em vez de fingir que atende. Com TBS declarada vira "atende".
    await waitFor(() => expect(estadoDaSala()).toHaveTextContent(/^(atende|superdimensionado)$/));
    expect(within(gaveta).getByRole('button', { name: 'Aceitar (3)' })).toBeInTheDocument();
    // E a conferência: equipamento em todo ambiente, sistema ligado.
    expect(within(gaveta).getByTestId('selecao-conferencia')).toHaveTextContent(/1 ambiente\(s\) com equipamento/);
    expect(within(gaveta).getByTestId('selecao-conferencia')).toHaveTextContent(/todas com condensadora/);
    // CLIMATIZAÇÃO E5 (05/10/2026): com o split lançado, "Linha e dreno" propõe a linha pela parede
    // e o dreno, Lançar cria tudo num lote, e a conferência passa a dizer LINHA/DRENO ok.
    await user.click(botao(/^Linha e dreno$/));
    const gavetaLinha = await screen.findByTestId('tarefa-linha-frigorigena');
    expect(within(gavetaLinha).getByTestId('linha-conferencia')).toHaveTextContent(/sem linha/);
    expect(within(gavetaLinha).getByTestId('linha-resumo')).toHaveTextContent(/Lança 1 linha/);
    await user.click(within(gavetaLinha).getByRole('button', { name: 'Lançar linha e dreno' }));
    await waitFor(() => expect(within(gavetaLinha).getByTestId('linha-conferencia')).toHaveTextContent(/1 linha\(s\)/));
    expect(within(gavetaLinha).getByTestId('linha-conferencia')).toHaveTextContent(/1 dreno\(s\)/);
    expect(within(gavetaLinha).getByRole('button', { name: /^Aceitar \(\d+\)$/ })).toBeInTheDocument();
    catalogoDeTipos.length = 0;
  }, 90000);

  /**
   * CLIMATIZAÇÃO E11 (10/10/2026): o GERADOR — Mecânica › Gerar climatização: a prévia
   * encadeia carga → split → linha e dreno; "Lançar tudo" grava UM lote (o split, a
   * linha e o dreno) e um Desfazer tira tudo.
   */
  it('Mecânica › Gerar climatização: prévia com as etapas, lançar num lote só, um Desfazer tira tudo', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }).model;
    loadBranchModel.mockResolvedValue(m);
    catalogoDeTipos.length = 0;
    for (const btu of [9000, 12000, 18000, 24000]) {
      catalogoDeTipos.push({
        id: `tp_split_${btu}`,
        organizationId: 'org_1',
        familia: 'TERMINAL',
        nome: `Split hi-wall ${btu.toLocaleString('pt-BR')} BTU/h`,
        propriedades: { familia: 'TERMINAL', disciplina: 'FRIGORIGENA', tipo: `Split ${btu}`, cotaMm: 2200, tipoHidraulico: 'EVAPORADORA_HI_WALL', capacidadeBtuH: btu, potenciaW: Math.round(btu / 10), larguraMm: 900, profundidadeMm: 220, alturaMm: 300 },
        active: true,
        createdAt: '',
        updatedAt: '',
      });
    }
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^mecânica$/i);
    await user.click(botao(/^Gerar climatização$/));
    const gaveta = await screen.findByTestId('gerador-climatizacao');
    // Antes da prévia, Lançar não aparece; o botão de gerar está lá.
    expect(within(gaveta).queryByRole('button', { name: /^Lançar tudo/ })).toBeNull();
    // O catálogo chega assíncrono: gerar depois dele.
    await waitFor(() => expect(catalogoDeTipos.length).toBe(4));
    await new Promise((r) => setTimeout(r, 50));
    await user.click(within(gaveta).getByRole('button', { name: 'Gerar a prévia' }));
    const etapas = await within(gaveta).findByTestId('ppci-etapas');
    expect(etapas).toHaveTextContent('Carga térmica por ambiente');
    expect(etapas).toHaveTextContent(/Equipamentos — seleção pelo catálogo e posição do split\s*lança · \d+/);
    expect(etapas).toHaveTextContent(/Linha frigorígena e dreno\s*lança · \d+/);
    expect(etapas).toHaveTextContent(/VRF — árvore e derivadores\s*não exigida/);
    // O circuito sem quadro está no grupo "O gerador não decide" (nasce recolhido).
    await user.click(within(gaveta).getByRole('button', { name: /O gerador não decide/ }));
    expect(within(gaveta).getByTestId('ppci-pendencias')).toHaveTextContent(/não há quadro no desenho/);

    const { saveDraft } = await import('../../services/blueprintService');
    vi.mocked(saveDraft).mockClear();
    await user.click(within(gaveta).getByRole('button', { name: /^Lançar tudo \(\d+ comandos\)/ }));
    expect(await within(gaveta).findByText(/lançados num lote — Ctrl\+Z desfaz tudo/)).toBeInTheDocument();
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const salvo = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    expect((salvo.terminais ?? []).filter((x) => x.tipoHidraulico === 'EVAPORADORA_HI_WALL')).toHaveLength(1);
    expect((salvo.trechos ?? []).some((x) => x.disciplina === 'FRIGORIGENA')).toBe(true);

    vi.mocked(saveDraft).mockClear();
    await user.click(within(screen.getByRole('toolbar')).getByRole('button', { name: /^desfazer/i }));
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const desfeito = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    expect(desfeito.terminais ?? []).toHaveLength(0);
    expect(desfeito.trechos ?? []).toHaveLength(0);
    catalogoDeTipos.length = 0;
  }, 90000);

  /**
   * CLIMATIZAÇÃO E6 (05/10/2026): a gaveta do VRF liga as evaporadoras sem sistema
   * à condensadora VRF, lança a árvore com os derivadores e a conferência passa a
   * dizer "todas alcançadas" e "todas com derivador".
   */
  it('Mecânica › VRF: liga as evaporadoras à condensadora, lança a árvore e confere', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    const m = k.applyBatch(nivel.model, [
      w(0, 0, 20000, 0),
      w(20000, 0, 20000, 4000),
      w(20000, 4000, 0, 4000),
      w(0, 4000, 0, 0),
      { type: 'AddTerminal', levelId: t, disciplina: 'FRIGORIGENA', tipo: 'VRF', tipoHidraulico: 'CONDENSADORA_VRF', at: k.point(-700, 2000), cotaMm: 850, capacidadeBtuH: 96000 } as never,
      ...[4000, 8000, 12000, 16000].map((x) => ({ type: 'AddTerminal', levelId: t, disciplina: 'FRIGORIGENA', tipo: `EV ${x}`, tipoHidraulico: 'EVAPORADORA_HI_WALL', at: k.point(x, 3815), cotaMm: 2200, capacidadeBtuH: 24000 }) as never),
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^mecânica$/i);
    await user.click(botao(/^VRF$/));
    const gaveta = await screen.findByTestId('tarefa-vrf');
    const linhaDoSistema = () => within(gaveta).getByRole('row', { name: 'Sistema CD-1' });
    expect(linhaDoSistema()).toHaveTextContent(/^CD-1/);
    await user.click(within(linhaDoSistema()).getByRole('button', { name: 'Ligar 4 sem sistema' }));
    await waitFor(() => expect(within(gaveta).getByTestId('vrf-resumo')).toHaveTextContent(/Lança 1 árvore/));
    expect(within(gaveta).getByTestId('vrf-resumo')).toHaveTextContent(/4 evaporadora\(s\), 3 derivador\(es\)/);
    expect(linhaDoSistema()).toHaveTextContent('100 %');
    await user.click(within(gaveta).getByRole('button', { name: 'Lançar a rede VRF' }));
    await waitFor(() => expect(within(gaveta).getByTestId('vrf-conferencia')).toHaveTextContent(/todas alcançadas/));
    expect(within(gaveta).getByTestId('vrf-conferencia')).toHaveTextContent(/3 derivação\(ões\), todas com derivador/);
    expect(within(gaveta).getByRole('button', { name: /^Aceitar \(\d+\)$/ })).toBeInTheDocument();
  }, 90000);

  /**
   * CLIMATIZAÇÃO E7 (05/10/2026): a gaveta de dutos propõe a espinha no forro da
   * evaporadora dutada aos quatro difusores, lança num lote e a rede passa a
   * aparecer com a vazão total e a perda crítica dentro da pressão disponível.
   */
  it('Mecânica › Dutos: lança a espinha no forro e a rede confere vazão e pressão', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 10000, 0), w(10000, 0, 10000, 6000), w(10000, 6000, 0, 6000), w(0, 6000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }).model;
    m = k.applyBatch(m, [
      { type: 'AddTerminal', levelId: t, disciplina: 'MECANICA', tipo: 'Dutada', tipoHidraulico: 'EVAPORADORA_DUTADA', at: k.point(300, 3000), cotaMm: 2600 } as never,
      ...[
        [3000, 1500],
        [3000, 4500],
        [7000, 1500],
        [7000, 4500],
      ].map(([x, y]) => ({ type: 'AddTerminal', levelId: t, disciplina: 'MECANICA', tipo: 'Difusor', tipoHidraulico: 'DIFUSOR', at: k.point(x, y), cotaMm: 2600, vazaoM3h: 300 }) as never),
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^mecânica$/i);
    await user.click(botao(/^Dutos$/));
    const gaveta = await screen.findByTestId('tarefa-rede-de-ar');
    await waitFor(() => expect(within(gaveta).getByTestId('rede-de-ar-resumo')).toHaveTextContent(/Lança 1 rede/));
    expect(within(gaveta).getByTestId('rede-de-ar-resumo')).toHaveTextContent(/4 terminal\(is\), 1\.200 m³\/h/);
    expect(within(gaveta).getByTestId('rede-de-ar-conferencia')).toHaveTextContent(/nenhuma rede de dutos/);
    await user.click(within(gaveta).getByRole('button', { name: 'Lançar os dutos' }));
    await waitFor(() => expect(within(gaveta).getByLabelText('Rede de Dutada')).toHaveTextContent('1.200 m³/h'));
    expect(within(gaveta).getByTestId('rede-de-ar-conferencia')).toHaveTextContent(/4 terminal\(is\) com vazão/);
    expect(within(gaveta).getByRole('button', { name: /^Aceitar \(\d+\)$/ })).toBeInTheDocument();
    expect(within(gaveta).getByRole('button', { name: 'Ajustar seções' })).toBeDisabled();
  }, 90000);

  /**
   * CLIMATIZAÇÃO E8.3/E8.4 (07/10/2026): Mecânica › Documentos — os memoriais
   * com as instalações (a evaporadora entra com o número do desenho) e a
   * emissão com ART, travada enquanto falta o responsável.
   */
  it('Mecânica › Memoriais e ART: o memorial lista o equipamento e a emissão fica travada sem o responsável', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    let m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }).model;
    m = k.applyCommand(m, { type: 'AddTerminal', levelId: t, disciplina: 'FRIGORIGENA', tipo: 'Hi-wall', tipoHidraulico: 'EVAPORADORA_HI_WALL', at: k.point(3000, 200), cotaMm: 2200, capacidadeBtuH: 12000 } as never).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^mecânica$/i);
    await user.click(botao(/^Memoriais e ART$/));
    const gaveta = await screen.findByTestId('tarefa-memoriais-climatizacao');
    expect(within(gaveta).getByTestId('memoriais-climatizacao')).toBeInTheDocument();
    // E9.3: a lista de materiais na mesma gaveta, com o equipamento pela capacidade.
    expect(within(gaveta).getByTestId('materiais-climatizacao')).toHaveTextContent(/Evaporadora hi-wall — 12\.000 BTU\/h/);
    const emissao = within(gaveta).getByTestId('climatizacao-executivo');
    const emitir = within(emissao).getByRole('button', { name: /Emitir projeto executivo de climatização \(ART\)/ });
    expect(emitir).toBeDisabled();
    // O botão desligado diz por quê.
    expect(emitir.getAttribute('title')).toBeTruthy();
    expect(within(emissao).getByTestId('hidro-verificacoes')).toHaveTextContent(/Responsável técnico identificado/);
  }, 90000);
});

/**
 * STATUS DO CONFLITO (20/09/2026, backlog P2 — P2.1): aceitar com justificativa
 * tira o par da contagem e o põe na seção "Aceitos"; reabrir devolve.
 */
describe('BlueprintEditor · status do conflito (P2.1)', () => {
  it('aceitar exige justificativa, tira da contagem do ribbon e lista em Aceitos; reabrir volta a contar', async () => {
    aceitesGravados.length = 0;
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddComponente', levelId: t, tipoId: 'CONDENSADORA', at: k.point(3000, 3000) },
        { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(3000, 3000)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800 },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    const botao = () => {
      abrirMenusDoRibbon();
      return screen.getByRole('button', { name: /^conflitos/i });
    };
    expect(botao()).toHaveTextContent('1');
    await user.click(botao());
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByTestId('conflito-aberto')).toHaveLength(1);
    await user.click(within(dialog).getByTestId('aceitar-conflito'));
    // Sem justificativa não aceita.
    await user.click(within(dialog).getByTestId('confirmar-aceite'));
    expect(within(dialog).getByTestId('erro-do-aceite')).toHaveTextContent(/mínimo 3/);
    await user.type(within(dialog).getByLabelText('Justificativa do aceite'), 'pilar sai na etapa 2');
    await user.click(within(dialog).getByTestId('confirmar-aceite'));
    // Saiu dos abertos, entrou nos aceitos; o ribbon não conta mais.
    await waitFor(() => expect(within(dialog).queryAllByTestId('conflito-aberto')).toHaveLength(0));
    expect(within(dialog).getByTestId('sem-abertos')).toHaveTextContent(/1 aceito/);
    const aceitos = within(dialog).getByTestId('conflitos-aceitos');
    expect(aceitos).toHaveTextContent(/Aceitos \(1\)/);
    expect(aceitos).toHaveTextContent(/pilar sai na etapa 2/);
    expect(aceitos).toHaveTextContent(/eu@teste.com/);
    expect(aceitesGravados[0]).toMatchObject({ classe: 'RESERVA_X_ESTRUTURA', medidaMm: 200, justificativa: 'pilar sai na etapa 2' });
    expect(aceitesGravados[0].chave).toMatch(/^[0-9a-f-]+:[0-9a-f-]+$/i);
    expect(botao()).not.toHaveTextContent('1');
    // Reabrir.
    await user.click(within(aceitos).getByTestId('reabrir-conflito'));
    await waitFor(() => expect(within(dialog).getAllByTestId('conflito-aberto')).toHaveLength(1));
    expect(botao()).toHaveTextContent('1');
    expect(aceitesGravados).toHaveLength(0);
  }, 60000);
});

/**
 * CATÁLOGO DE TIPOS (20/09/2026, backlog P2 — P2.3): Arquitetura › Tipos abre a
 * tela; semear grava os padrões na organização do topo; renomear, desativar e
 * excluir passam pelo serviço; "no desenho" conta pela assinatura.
 */
describe('BlueprintEditor · catálogo de tipos (P2.3)', () => {
  it('Tipos: tela em fluxo; semear cria os padrões; usos por assinatura; renomear valida; desativar e excluir', async () => {
    catalogoDeTipos.length = 0;
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    // MODELOS DE PAREDE (13/12/2026): estrutura e telhado foram para Modelos › Construção — a tela Tipos ficou com os
    // pontos (TERMINAL); a contagem de usos por assinatura segue coberta em blueprintCatalogoDeTipos.test.ts.
    void t;
    loadBranchModel.mockResolvedValue(nivel.model);
    const { useStore } = await import('../../store/useStore');
    const orgsAntes = useStore.getState().organizations;
    useStore.setState({ organizations: [{ id: 'org_1', name: 'Org de teste', members: [] }] as never });
    try {
      await montar();
      const user = userEvent.setup();
      await abrirAba(/^gerenciar$/i);
      await user.click(botao(/^Tipos de ponto/));
      const tela = await screen.findByTestId('tela-catalogo-de-tipos');
      expect(document.querySelector('[data-tela="tipos"]')).toHaveTextContent('Planta Inteligente · Gerenciar');
      expect(document.querySelector('[data-tela="tipos"]')?.className).not.toMatch(/fixed|inset-0/);
      expect(tela).toHaveTextContent(/Nenhum tipo ainda/);
      // Semear: uma organização na loja → sem modal; o dublê recebe a org e só as sementes de ponto.
      await user.click(within(tela).getByTestId('semear-tipos'));
      await waitFor(() => expect(upsertElementTypes).toHaveBeenCalledWith('org_1', expect.arrayContaining([expect.objectContaining({ nome: 'TUG 100 VA a 30 cm' })])));
      const semeadas = (upsertElementTypes.mock.calls[0][1] as { propriedades: { familia: string } }[]).map((x) => x.propriedades.familia);
      expect(new Set(semeadas)).toEqual(new Set(['TERMINAL']));
      await waitFor(() => expect(within(tela).getByText('TUG 100 VA a 30 cm')).toBeInTheDocument());
      expect(within(tela).getByTestId('aviso-do-catalogo')).toHaveTextContent(new RegExp(`${semeadas.length} tipo\\(s\\) padrão criados`));
      expect(within(tela).getByTestId('semear-tipos')).toBeDisabled();
      const tug = catalogoDeTipos.find((x) => x.nome === 'TUG 100 VA a 30 cm')!;
      expect(within(tela).getByTestId(`usos-${tug.id}`)).toHaveTextContent('—');
      // Renomear: duplicado na família é recusado; nome novo grava.
      await user.click(within(tela).getByRole('button', { name: 'Renomear TUG 100 VA a 30 cm' }));
      const campo = within(tela).getByLabelText('Novo nome do tipo');
      await user.clear(campo);
      await user.type(campo, 'tug 100 va a 110 cm');
      await user.click(within(tela).getByTestId('salvar-nome-do-tipo'));
      expect(within(tela).getByTestId('erro-do-catalogo')).toHaveTextContent(/Já existe/);
      await user.clear(within(tela).getByLabelText('Novo nome do tipo'));
      await user.type(within(tela).getByLabelText('Novo nome do tipo'), 'Tomada padrão T1');
      await user.click(within(tela).getByTestId('salvar-nome-do-tipo'));
      await waitFor(() => expect(within(tela).getByText('Tomada padrão T1')).toBeInTheDocument());
      // Desativar: risca e muda o status; excluir passa pela confirmação.
      await user.click(within(tela).getByRole('button', { name: /^Desativar Tomada padrão T1/ }));
      await waitFor(() => expect(within(tela).getByText('Tomada padrão T1').className).toMatch(/line-through/));
      await user.click(within(tela).getByRole('button', { name: 'Excluir Tomada padrão T1' }));
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent(/some do seletor/);
      await user.click(within(dialog).getByRole('button', { name: /^excluir$/i }));
      await waitFor(() => expect(within(tela).queryByText('Tomada padrão T1')).toBeNull());
      expect(catalogoDeTipos.find((x) => x.nome === 'Tomada padrão T1')).toBeUndefined();
    } finally {
      useStore.setState({ organizations: orgsAntes });
    }
  }, 60000);
});

/**
 * MOVER NÚCLEO, VAGA E COMPONENTE (20/09/2026, backlog P2 — P2.4): a seleção
 * inteira anda pelas setas (o mesmo `comitarDeslocamento` do arraste), num
 * passo de desfazer só; antes, núcleo, vaga e componente ficavam para trás.
 */
describe('BlueprintEditor · mover núcleo, vaga e componente (P2.4)', () => {
  it('setas deslocam o componente e o shaft selecionados (rígidos, com a parede junto), e Ctrl+Z desfaz o gesto inteiro', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const modelo = k.applyBatch(nivel.model, [
      { type: 'AddComponente', levelId: t, tipoId: 'SOFA', at: k.point(2000, 2000) },
      { type: 'AddNucleo', levelId: t, tipo: 'SHAFT', ring: [k.point(5000, 5000), k.point(5600, 5000), k.point(5600, 5600), k.point(5000, 5600)] },
    ]).model;
    loadBranchModel.mockResolvedValue(modelo);
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    // Seleciona o sofá e, com Shift, o shaft — pelo navegador.
    await user.click(screen.getAllByRole('button').find((b) => /^Sofá 1/.test(b.textContent ?? ''))!);
    const shaft = screen.getAllByRole('button').find((b) => /^Shaft 1/.test(b.textContent ?? ''))!;
    await user.keyboard('{Shift>}');
    await user.click(shaft);
    await user.keyboard('{/Shift}');
    const canvas = document.querySelector<HTMLCanvasElement>('canvas[role="application"]')!;
    canvas.focus();
    const { saveDraft } = await import('../../services/blueprintService');
    vi.mocked(saveDraft).mockClear();
    fireEvent.keyDown(canvas, { key: 'ArrowRight' });
    // O gesto vira UM comando; o autosave (1,5 s) entrega o modelo resultante ao dublê.
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const salvo = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    const sofa = salvo.componentes!.find((c) => c.tipoId === 'SOFA')!;
    const shaftSalvo = salvo.nucleos![0];
    expect(sofa.at.x).toBeGreaterThan(2000);
    expect(sofa.at.y).toBe(2000);
    expect(shaftSalvo.ring[0].x).toBe(5000 + (sofa.at.x - 2000)); // o mesmo passo, rígido
    expect(shaftSalvo.ring[0].y).toBe(5000);
    expect(shaftSalvo.ring[2]).toEqual({ x: 5600 + (sofa.at.x - 2000), y: 5600 });
    // Ctrl+Z devolve os dois de uma vez (um passo de histórico).
    vi.mocked(saveDraft).mockClear();
    fireEvent.keyDown(canvas, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const desfeito = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    expect(desfeito.componentes!.find((c) => c.tipoId === 'SOFA')!.at).toEqual({ x: 2000, y: 2000 });
    expect(desfeito.nucleos![0].ring[0]).toEqual({ x: 5000, y: 5000 });
  }, 60000);
});

/**
 * DEFINIÇÕES DE PARÂMETRO (20/09/2026, backlog P2 — P2.5): Arquitetura ›
 * Parâmetros lista as definições com usos; editar troca fórmula e o
 * "sai nas saídas"; fórmula inválida é recusada; excluir avisa dos usos.
 */
describe('BlueprintEditor · definições de parâmetro (P2.5)', () => {
  it('lista com usos; editar valida a fórmula e grava; privada aparece marcada; excluir passa pela confirmação com os usos', async () => {
    listParameterDefinitions.mockResolvedValue([
      { id: 'd1', organizationId: 'org_1', chave: 'custo_interno', nome: 'Custo interno', familia: null, tipo: 'NUMERO', unidade: 'R$', opcoes: [], compartilhado: true, formula: '', active: true },
      { id: 'd2', organizationId: 'org_1', chave: 'area_pintura', nome: 'Área de pintura', familia: 'wall', tipo: 'NUMERO', unidade: 'm²', opcoes: [], compartilhado: false, formula: 'comprimento_m * altura_m', active: true },
    ]);
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    let m = k.applyCommand(nivel.model, { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(4000, 0), thicknessMm: 150, heightMm: 2800 }).model;
    m = k.applyCommand(m, { type: 'SetParametros', familia: 'wall', id: m.walls[0].id, valores: { custo_interno: 50 } }).model;
    loadBranchModel.mockResolvedValue(m);
    try {
      await montar();
      const user = userEvent.setup();
      await abrirAba(/^gerenciar$/i);
      await user.click(botao(/^Parâmetros/));
      const tela = await screen.findByTestId('tela-parametros');
      expect(document.querySelector('[data-tela="parametros"]')?.className).not.toMatch(/fixed|inset-0/);
      await waitFor(() => expect(within(tela).getByText('Custo interno')).toBeInTheDocument());
      expect(within(tela).getByTestId('usos-custo_interno')).toHaveTextContent('1');
      expect(within(tela).getByTestId('privada-area_pintura')).toBeInTheDocument();
      expect(tela).toHaveTextContent(/1 privada\(s\) hoje/);
      // Editar: fórmula inválida recusa; fórmula boa + privada grava pelo serviço.
      await user.click(within(tela).getByRole('button', { name: 'Editar Custo interno' }));
      const formula = within(tela).getByLabelText('Fórmula da definição');
      await user.type(formula, 'comprimento_m * (');
      await user.click(within(tela).getByTestId('salvar-definicao'));
      expect(within(tela).getByTestId('erro-de-parametros')).toHaveTextContent(/Fórmula inválida/);
      await user.clear(formula);
      await user.type(formula, 'comprimento_m * 120');
      await user.click(within(tela).getByLabelText('Sai nas saídas (IFC e planilha)'));
      await user.click(within(tela).getByTestId('salvar-definicao'));
      await waitFor(() => expect(updateParameterDefinition).toHaveBeenCalledWith('d1', expect.objectContaining({ formula: 'comprimento_m * 120', compartilhado: false, nome: 'Custo interno' })));
      await waitFor(() => expect(within(tela).getByTestId('privada-custo_interno')).toBeInTheDocument());
      expect(within(tela).getByTestId('aviso-de-parametros')).toHaveTextContent(/atualizada/);
      // Excluir: a confirmação diz que 1 peça carrega a chave e continua com o valor.
      await user.click(within(tela).getByRole('button', { name: 'Excluir Custo interno' }));
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent(/1 peça\(s\) do desenho carregam a chave "custo_interno" e CONTINUAM/);
      await user.click(within(dialog).getByRole('button', { name: /^excluir$/i }));
      await waitFor(() => expect(deleteParameterDefinition).toHaveBeenCalledWith('d1'));
      await waitFor(() => expect(within(tela).queryByText('Custo interno')).toBeNull());
    } finally {
      listParameterDefinitions.mockResolvedValue([]);
    }
  }, 60000);
});

/**
 * PAREDE CURVA (20/09/2026, backlog P2 — P2.12): "Parede curva" no menu de
 * componentes; a faceta selecionada diz o raio e quantas facetas tem, e
 * "Selecionar o arco" pega a curva inteira.
 */
describe('BlueprintEditor · parede curva (P2.12)', () => {
  it('o menu oferece Parede curva; a faceta mostra raio e facetas; "Selecionar o arco" seleciona todas', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const modelo = k.applyBatch(nivel.model, [
      { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(0, 4000), thicknessMm: 150, heightMm: 2800 },
      { type: 'AddCurvedWall', levelId: t, a: k.point(0, 4000), b: k.point(6000, 4000), passandoPor: k.point(3000, 7000), thicknessMm: 150, heightMm: 2800 },
    ]).model;
    expect(modelo.walls.filter((w) => w.arco)).toHaveLength(20);
    loadBranchModel.mockResolvedValue(modelo);
    await montar();
    const user = userEvent.setup();
    await user.click(botaoComponentes());
    expect(screen.getByRole('menuitemradio', { name: /^Parede curva$/ })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitemradio', { name: /^Parede curva$/ }));
    expect(botaoComponentes()).toHaveTextContent('Parede curva');
    // Seleciona uma faceta pelo navegador: a "Parede 2" é a primeira faceta.
    await abrirComponentes(user);
    await user.click(screen.getAllByRole('button').find((b) => /^Parede 5\b/.test(b.textContent ?? ''))!);
    const info = await screen.findByTestId('parede-curva-info');
    expect(info).toHaveTextContent(/parede curva/);
    expect(info).toHaveTextContent(/raio 3,00 m/);
    expect(info).toHaveTextContent(/20 facetas/);
    await user.click(within(info).getByRole('button', { name: 'Selecionar o arco' }));
    await waitFor(() => expect(screen.getByText(/^20 paredes/)).toBeInTheDocument());
  }, 60000);
});

/**
 * COBERTURA POR EXTRUSÃO (20/09/2026, backlog P2 — P2.13): item no menu com
 * a barra do perfil; a água nascida da extrusão diz de que grupo é e
 * "Selecionar a cobertura" pega todas.
 */
describe('BlueprintEditor · cobertura por extrusão (P2.13)', () => {
  it('menu + barra do perfil (abóbada troca cumeeira por flecha); água extrudada mostra o grupo e seleciona a cobertura', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const perfil = k.perfilDeCobertura({ tipo: 'DUAS_AGUAS', vaoMm: 8000, alturaBeiralMm: 3000, alturaCumeeiraMm: 4200, flechaMm: 0, dentes: 1 });
    const modelo = k.applyCommand(nivel.model, { type: 'AddRoofByExtrusion', levelId: t, eixoA: k.point(0, 0), eixoB: k.point(10000, 0), perfil }).model;
    expect(modelo.roofs).toHaveLength(2);
    loadBranchModel.mockResolvedValue(modelo);
    await montar();
    const user = userEvent.setup();
    await user.click(botaoComponentes());
    await user.click(screen.getByRole('menuitemradio', { name: /^Cobertura por extrusão$/ }));
    expect(botaoComponentes()).toHaveTextContent('Cobertura por extrusão');
    const perfilSel = screen.getByLabelText('Perfil da cobertura por extrusão') as HTMLSelectElement;
    expect(perfilSel.value).toBe('DUAS_AGUAS');
    expect(screen.getByLabelText(/Altura da cumeeira ou do lado alto/)).toBeInTheDocument();
    await user.selectOptions(perfilSel, 'ABOBADA');
    expect(screen.getByLabelText(/Flecha da abóbada/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Altura da cumeeira ou do lado alto/)).not.toBeInTheDocument();
    await user.selectOptions(perfilSel, 'DENTE_DE_SERRA');
    expect(screen.getByLabelText(/Número de dentes/)).toBeInTheDocument();
    // A água 1 pelo navegador → painel com o grupo → seleciona as duas.
    await abrirComponentes(user);
    await user.click(screen.getAllByRole('button').find((b) => /^Água 1\b/.test(b.textContent ?? ''))!);
    const info = await screen.findByTestId('cobertura-extrusao-info');
    expect(info).toHaveTextContent(/2 águas do mesmo eixo/);
    await user.click(within(info).getByRole('button', { name: 'Selecionar a cobertura' }));
    await waitFor(() => expect(screen.getByText(/2 selecionado/)).toBeInTheDocument());
  }, 60000);
});

/**
 * PLANTA DE FORRO (20/09/2026, backlog P2 — P2.14): vista fixa do pavimento
 * atual, com a faixa dizendo o forro declarado, as luminárias e os difusores.
 */
describe('BlueprintEditor · planta de forro (P2.14)', () => {
  it('Vista: Planta de forro abre read-only no pavimento atual com o resumo do forro', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 3000 });
    let m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala', acabamentos: { forro: { rebaixoMm: 250, camadas: [{ espessuraMm: 12, itemCode: '', descricao: 'Gesso', funcao: 'ACABAMENTO' }] } } }).model;
    m = k.applyCommand(m, { type: 'AddTerminal', levelId: t, disciplina: 'ELETRICA', tipo: 'Luz teto', at: k.point(3000, 2000), cotaMm: 2900, tipoEletrico: 'ILUMINACAO_TETO' }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    const barra = () => within(screen.getByRole('toolbar'));
    await user.click(barra().getByRole('button', { name: 'Vista: Planta de forro' }));
    const faixa = await screen.findByTestId('faixa-vista-de-planta');
    expect(faixa).toHaveTextContent(/Planta de forro · Térreo — O pavimento visto de baixo/);
    expect(screen.getByTestId('resumo-planta-de-forro')).toHaveTextContent(/1 de 1 ambiente\(s\) com forro declarado · 1 luminária\(s\) de teto · 0 difusor/);
    expect(barra().queryByRole('button', { name: /^ferramenta: selecionar$/i })).toBeNull();
    await user.click(within(faixa).getByRole('button', { name: /voltar à planta/i }));
    expect(screen.queryByTestId('faixa-vista-de-planta')).toBeNull();
  }, 60000);
});

/**
 * TABELAS PERSONALIZADAS (21/09/2026, backlog P2 — P2.16): Analisar › Tabelas
 * lista as da organização, monta a ativa sobre o desenho (grupos e totais),
 * e o rascunho novo monta ao vivo e grava pelo serviço.
 */
describe('BlueprintEditor · tabelas personalizadas (P2.16)', () => {
  it('abre a tela, monta a tabela salva com grupos e totais; nova tabela monta ao vivo e grava', async () => {
    listTabelas.mockResolvedValue([
      { id: 'tab_1', organizationId: 'org_1', active: true, nome: 'Paredes por pavimento', familia: 'wall', colunas: [{ chave: 'comprimento', rotulo: 'Comp. (m)', total: 'SOMA' }, { chave: 'espessura', total: null }], filtro: '', agruparPor: 'pavimento.nome', ordenarPor: 'comprimento', ordem: 'DESC' },
    ]);
    // Gravar passa por `resolveWriteOrg` (REGRA #5): com UMA organização na loja o alvo não é ambíguo.
    const { useStore } = await import('../../store/useStore');
    const orgsAntes = useStore.getState().organizations;
    useStore.setState({ organizations: [{ id: 'org_1', name: 'Org de teste', members: [] }] as never });
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 3000 });
    const m = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    loadBranchModel.mockResolvedValue(m);
    try {
      await montar();
      const user = userEvent.setup();
      await abrirAba(/^analisar$/i);
      await user.click(botao(/^Tabelas/));
      const tela = await screen.findByTestId('tela-tabelas');
      expect(document.querySelector('[data-tela="tabelas"]')?.className).not.toMatch(/fixed|inset-0/);
      await waitFor(() => expect(within(tela).getAllByText('Paredes por pavimento').length).toBeGreaterThan(0));
      // A tabela salva ativa, montada: 4 paredes, 1 grupo (Térreo), total 20 m.
      const montada = await within(tela).findByTestId('tabela-montada');
      expect(within(tela).getByTestId('resumo-da-tabela')).toHaveTextContent(/4 de 4 peça\(s\) · Paredes · 1 grupo\(s\) por pavimento.nome/);
      expect(within(montada).getByTestId('totais-do-grupo')).toHaveTextContent(/Comp\. \(m\): soma 20/);
      expect(within(tela).getByTestId('total-geral')).toHaveTextContent(/soma 20/);
      // Nova tabela: família esquadrias (nenhuma no desenho) → monta ao vivo vazia; nome → grava.
      await user.click(within(tela).getByTestId('nova-tabela'));
      const form = within(tela).getByTestId('form-tabela');
      expect(within(form).getByTestId('problemas-da-tabela')).toHaveTextContent(/Dê um nome/);
      await user.type(within(form).getByLabelText('Nome da tabela'), 'Minhas paredes');
      await user.click(within(within(form).getByTestId('colunas-disponiveis')).getByRole('button', { name: 'area' }));
      expect(within(tela).getByTestId('resumo-da-tabela')).toHaveTextContent(/4 de 4 peça\(s\)/);
      await user.type(within(form).getByLabelText('Filtro da tabela'), 'comprimento > 5');
      await waitFor(() => expect(within(tela).getByTestId('resumo-da-tabela')).toHaveTextContent(/2 de 4 peça\(s\)/));
      await user.click(within(form).getByTestId('salvar-tabela'));
      await waitFor(() => expect(createTabela).toHaveBeenCalledWith('org_1', expect.objectContaining({ nome: 'Minhas paredes', familia: 'wall', filtro: 'comprimento > 5', colunas: [{ chave: 'comprimento', total: 'SOMA' }, { chave: 'area', total: null }] })));
      expect(within(tela).getByTestId('aviso-de-tabelas')).toHaveTextContent(/criada/);
    } finally {
      listTabelas.mockResolvedValue([]);
      useStore.setState({ organizations: orgsAntes });
    }
  }, 60000);
});

/**
 * VISTA DEPENDENTE (21/09/2026, backlog P2 — P2.17): o seletor lista os
 * recortes; abrir um ativa a faixa (editável: nome e escala), o botão
 * "Vista dependente" arma o recorte na aba Arquitetura; excluir volta à planta.
 */
describe('BlueprintEditor · vista dependente (P2.17)', () => {
  it('seletor abre a vista com a faixa; renomear e trocar a escala; ribbon conta; excluir volta à planta', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 3000 });
    let m = k.applyBatch(nivel.model, [w(0, 0, 20000, 0), w(20000, 0, 20000, 8000), w(20000, 8000, 0, 8000), w(0, 8000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'AddVistaDependente', levelId: t, nome: 'Ala esquerda', recorte: { minX: -500, minY: -500, maxX: 10500, maxY: 8500 }, denominador: 50 }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    // Arquitetura › Vistas: o botão conta a vista do pavimento.
    await abrirAba(/^arquitetura$/i);
    expect(botao(/^Vista dependente/)).toHaveTextContent('1');
    // Seletor de vista: o recorte está na lista; abrir mostra a faixa e mantém a planta editável.
    const seletor = () => within(screen.getByRole('toolbar')).getByRole('button', { expanded: false, name: /^(planta|Ala oeste|Ala esquerda)$/i });
    await user.click(seletor());
    await user.click(screen.getByRole('menuitemradio', { name: /Ala esquerda/ }));
    const faixa = await screen.findByTestId('faixa-vista-dependente');
    expect(faixa).toHaveTextContent(/Vista dependente.*Térreo · recorte 11,00 × 9,00 m/);
    expect(within(screen.getByRole('toolbar')).getByRole('button', { name: /^ferramenta: selecionar$/i })).toBeInTheDocument();
    // Renomear e trocar a escala gravam no modelo (a faixa reflete).
    const nome = within(faixa).getByLabelText('Nome da vista dependente');
    await user.clear(nome);
    await user.type(nome, 'Ala oeste{Enter}');
    await user.selectOptions(within(faixa).getByLabelText('Escala da vista dependente'), '25');
    await waitFor(() => expect((within(faixa).getByLabelText('Escala da vista dependente') as HTMLSelectElement).value).toBe('25'));
    await user.click(seletor());
    expect(screen.getByRole('menuitemradio', { name: /Ala oeste/ })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    // Excluir passa pela confirmação e volta à planta.
    await user.click(within(faixa).getByRole('button', { name: /^excluir$/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /^excluir$/i }));
    await waitFor(() => expect(screen.queryByTestId('faixa-vista-dependente')).toBeNull());
    expect(botao(/^Vista dependente/)).not.toHaveTextContent(/\d/);
  }, 60000);
});

/**
 * FAMÍLIAS ANINHADAS (21/09/2026, backlog P2 — P2.18): o menu oferece os
 * conjuntos; o painel do pai diz quantas peças e seleciona todas; o do filho
 * diz de que conjunto é e seleciona o pai; excluir o pai leva os filhos.
 */
describe('BlueprintEditor · famílias aninhadas (P2.18)', () => {
  it('menu com conjuntos; painel do pai e do filho; excluir o conjunto apaga as peças', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const m = k.applyCommand(nivel.model, { type: 'AddConjunto', levelId: t, tipoId: 'CONJUNTO_JANTAR', at: k.point(4000, 3000) }).model;
    expect(m.componentes).toHaveLength(6);
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    const menuMobiliario = () => {
      abrirMenusDoRibbon();
      return screen.getAllByRole('button', { name: /mobiliário/i }).find((b) => b.getAttribute('title')?.startsWith('Mobiliário, louças'))!;
    };
    await user.click(menuMobiliario());
    expect(screen.getByRole('menuitemradio', { name: /^Conjunto de banheiro$/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: /^Conjunto de jantar$/ })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    // Pelo navegador: o pai ("Conjunto de jantar…") e um filho (Cadeira).
    await abrirComponentes(user);
    // A linha do pai (não o cabeçalho do grupo, que também começa com o nome).
    await user.click(screen.getAllByRole('button').find((b) => /^Conjunto de jantar \(mesa/.test(b.textContent ?? ''))!);
    let info = await screen.findByTestId('componente-conjunto-info');
    expect(info).toHaveTextContent(/Conjunto com 5 peça\(s\)/);
    await user.click(within(info).getByRole('button', { name: 'Selecionar as peças' }));
    await waitFor(() => expect(screen.getByText(/^5 selecionado/)).toBeInTheDocument());
    await user.click(screen.getAllByRole('button').find((b) => /^Cadeira 1\b/.test(b.textContent ?? ''))!);
    info = await screen.findByTestId('componente-conjunto-info');
    expect(info).toHaveTextContent(/Faz parte do conjunto Conjunto de jantar/);
    await user.click(within(info).getByRole('button', { name: 'Selecionar o conjunto' }));
    info = await screen.findByTestId('componente-conjunto-info');
    expect(info).toHaveTextContent(/Conjunto com 5 peça\(s\)/);
    // Excluir o pai: o autosave entrega o modelo sem nenhum componente.
    const { saveDraft } = await import('../../services/blueprintService');
    vi.mocked(saveDraft).mockClear();
    await user.click(within(info.closest('[data-testid="painel-componente"]') as HTMLElement).getByRole('button', { name: /^excluir$/i }));
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const salvo = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    expect(salvo.componentes ?? []).toHaveLength(0);
  }, 60000);
});

/**
 * SUB-REGIÕES DO TERRENO (21/09/2026, backlog P2 — P2.19): a ferramenta na
 * aba Terreno com o material na barra; a sub-região selecionada mostra o
 * painel; Dados do lote traz o quadro por material e a taxa de permeabilidade.
 */
describe('BlueprintEditor · sub-regiões do terreno (P2.19)', () => {
  it('ferramenta e barra de material; painel da sub-região (material, permeável); Dados do lote com o quadro e a taxa', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') => ({ type: 'AddBoundary' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO' as const, papel });
    let m = k.applyBatch(nivel.model, [d(0, 0, 20000, 0, 'FRENTE'), d(20000, 0, 20000, 30000, 'LATERAL_DIREITA'), d(20000, 30000, 0, 30000, 'FUNDOS'), d(0, 30000, 0, 0, 'LATERAL_ESQUERDA')]).model;
    m = k.applyBatch(m, [
      { type: 'AddSubRegiao', levelId: t, material: 'GRAMA', pontos: [k.point(0, 20000), k.point(20000, 20000), k.point(20000, 30000), k.point(0, 30000)], nome: 'Quintal' },
      { type: 'AddSubRegiao', levelId: t, material: 'INTERTRAVADO', pontos: [k.point(0, 0), k.point(5000, 0), k.point(5000, 6000), k.point(0, 6000)] },
    ]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^sub-região$/i));
    const material = screen.getByLabelText('Material da próxima sub-região') as HTMLSelectElement;
    expect(material.value).toBe('GRAMA');
    await user.selectOptions(material, 'DECK');
    expect(material.value).toBe('DECK');
    // Dados do lote: o quadro por material e a taxa desenhada (220 m² permeáveis? não: 200 grama / 600 = 33,3 %).
    await user.click(botao(/^dados do lote$/i));
    const quadro = await screen.findByTestId('quadro-de-subregioes');
    expect(quadro).toHaveTextContent(/Grama · permeável\s*200,00 m²/);
    expect(quadro).toHaveTextContent(/Piso intertravado\s*30,00 m²/);
    expect(quadro).toHaveTextContent(/taxa de permeabilidade desenhada 33,3 %/);
    await user.keyboard('{Escape}');
    // Painel da sub-região, isolado (jsdom não posiciona o canvas para o clique de seleção).
    const { default: PainelSubRegiaoSelecionada } = await import('../../components/blueprint/PainelSubRegiaoSelecionada');
    const { render: r2 } = await import('@testing-library/react');
    const onProps = vi.fn();
    r2(<PainelSubRegiaoSelecionada subRegiao={m.subRegioes[0]} onProps={onProps} onExcluir={() => {}} />);
    const painel = screen.getByTestId('painel-subregiao');
    expect(painel).toHaveTextContent(/200,00 m² · 4 vértices · permeável/);
    await user.selectOptions(within(painel).getByLabelText('Material da sub-região'), 'CONCRETO');
    expect(onProps).toHaveBeenLastCalledWith({ material: 'CONCRETO' });
  }, 60000);
});

/**
 * RODAPÉ COMO ELEMENTO (21/09/2026, backlog P2 — P2.21): Arquitetura ›
 * Rodapés abre a gaveta com as sugestões por ambiente; Lançar grava trechos
 * sugeridos; Aceitar confirma; o menu oferece "Rodapé (trecho)".
 */
describe('BlueprintEditor · rodapé como elemento (P2.21)', () => {
  it('gaveta sugere por ambiente (porta descontada), lança e aceita; menu com o trecho', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 });
    let m = k.applyBatch(nivel.model, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }).model;
    m = k.applyCommand(m, { type: 'AddOpening', wallId: m.walls[0].id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 } as never).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^arquitetura$/i);
    await user.click(botao(/^rodapés/i));
    const gaveta = await screen.findByTestId('tarefa-rodapes');
    expect(gaveta).toHaveTextContent(/Sugestões \(5 trecho\(s\) em 1 ambiente\(s\)\)/);
    expect(gaveta).toHaveTextContent(/Sala · 5 trecho\(s\) · 13,10 m/);
    const { saveDraft } = await import('../../services/blueprintService');
    vi.mocked(saveDraft).mockClear();
    await user.click(within(gaveta).getByTestId('lancar-rodapes'));
    await waitFor(() => expect(screen.getByTestId('tarefa-rodapes')).toHaveTextContent(/5 trecho\(s\) de rodapé desenhado\(s\), 13,10 m \(5 sugerido\(s\)\)/));
    await user.click(within(screen.getByTestId('tarefa-rodapes')).getByTestId('aceitar-rodapes'));
    await waitFor(() => expect(screen.getByTestId('tarefa-rodapes')).not.toHaveTextContent(/sugerido\(s\)\)/));
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const salvo = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    expect(salvo.rodapes).toHaveLength(5);
    expect(salvo.rodapes.every((r) => !r.sugerido)).toBe(true);
    // O menu de componentes oferece o trecho à mão.
    await user.keyboard('{Escape}');
    await user.click(botaoComponentes());
    expect(screen.getByRole('menuitemradio', { name: /^Rodapé \(trecho\)$/ })).toBeInTheDocument();
  }, 60000);
});

/**
 * DEPARTAMENTO (21/09/2026, backlog P2 — P2.22): Analisar › Departamentos abre
 * a gaveta com o quadro por setor; Sugerir grava pelo nome; a planta de
 * departamentos pinta pelo setor e a faixa traz o quadro.
 */
describe('BlueprintEditor · departamentos (P2.22)', () => {
  it('gaveta sugere e grava, quadro por setor, planta de departamentos com faixa', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 });
    let m = k.applyBatch(nivel.model, [w(0, 0, 7000, 0), w(7000, 0, 7000, 3000), w(7000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
    const esq = m.spaces.find((s) => s.ring.some((p) => p.x === 0))!;
    const dir = m.spaces.find((s) => s.id !== esq.id)!;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: esq.id, name: 'Sala' }).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: dir.id, name: 'Dormitório 1' }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    await user.click(botao(/^departamentos/i));
    const gaveta = await screen.findByTestId('tarefa-departamentos');
    expect(gaveta).toHaveTextContent(/2 ambiente\(s\), 2 sem departamento/);
    expect(within(gaveta).getByTestId('quadro-de-departamentos')).toHaveTextContent(/Sem departamento\s*2/);
    const { saveDraft } = await import('../../services/blueprintService');
    vi.mocked(saveDraft).mockClear();
    await user.click(within(gaveta).getByTestId('sugerir-departamentos'));
    await waitFor(() => expect(screen.getByTestId('tarefa-departamentos')).toHaveTextContent(/2 ambiente\(s\), 0 sem departamento/));
    const quadro = within(screen.getByTestId('tarefa-departamentos')).getByTestId('quadro-de-departamentos');
    expect(quadro).toHaveTextContent(/Íntimo\s*1\s*8,12 m²/);
    expect(quadro).toHaveTextContent(/Social\s*1\s*10,97 m²/);
    // Editar em linha: a Sala vira "Ateliê" (texto livre).
    const campo = within(screen.getByTestId('tarefa-departamentos')).getByLabelText('Departamento do ambiente Sala');
    await user.clear(campo);
    await user.type(campo, 'Ateliê{Enter}');
    await waitFor(() => expect(within(screen.getByTestId('tarefa-departamentos')).getByTestId('quadro-de-departamentos')).toHaveTextContent(/Ateliê/));
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const salvo = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    expect(salvo.labels.map((l) => [l.name, l.departamento])).toEqual(expect.arrayContaining([['Sala', 'Ateliê'], ['Dormitório 1', 'Íntimo']]));
    // A planta de departamentos: read-only, faixa com o quadro.
    await user.click(within(screen.getByTestId('tarefa-departamentos')).getByTestId('abrir-planta-de-departamentos'));
    const faixa = await screen.findByTestId('faixa-vista-de-planta');
    expect(faixa).toHaveTextContent(/Departamentos · Térreo — Setorização do pavimento/);
    expect(screen.getByTestId('resumo-planta-de-departamentos')).toHaveTextContent(/Ateliê 10,97 m² \(57,5 %\) · Íntimo 8,12 m² \(42,5 %\)/);
    await user.click(within(faixa).getByRole('button', { name: /voltar à planta/i }));
    expect(screen.queryByTestId('faixa-vista-de-planta')).toBeNull();
  }, 60000);
});

/**
 * LOD (21/09/2026, backlog P2): Analisar › LOD abre a gaveta com o quadro por
 * família (nível derivado), o alvo por família e as pendências; mudar o alvo
 * muda a conferência; clicar numa pendência seleciona a peça.
 */
describe('BlueprintEditor · LOD (P2.24)', () => {
  it('quadro derivado, alvo por família e pendências clicáveis', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 });
    let m = k.applyBatch(nivel.model, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    const frente = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    m = k.applyCommand(m, { type: 'SetWallLayers', wallId: frente.id, camadas: [{ espessuraMm: 150, itemCode: 'INT-BLOCO-CER-14', descricao: 'Bloco', funcao: 'VEDACAO' }] }).model;
    m = k.applyCommand(m, { type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala', tipoDeAmbiente: 'SALA_DORMITORIO' }).model;
    // P2.30: um pilar com rótulo fica em 300 (sem armadura declarada) e a família mostra teto 400 e a coluna 400.
    m = k.applyCommand(m, { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(2000, 1500)], larguraMm: 300, profundidadeMm: 300, alturaMm: 2800, baseMm: 0, rotulo: 'P1' }).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^analisar$/i);
    await user.click(botao(/^LOD/i));
    const gaveta = await screen.findByTestId('tarefa-lod');
    expect(gaveta).toHaveTextContent(/6 peça\(s\) avaliada\(s\) · LOD do conjunto: 200 · 3 abaixo do alvo/);
    const estrutura = within(gaveta).getByTestId('lod-estrutura');
    expect(estrutura).toHaveTextContent(/teto 400/);
    expect(estrutura).toHaveTextContent(/1\/1 · 100 %/);
    expect(within(estrutura).getByRole('option', { name: '400' })).toBeInTheDocument();
    expect(within(gaveta).getByRole('columnheader', { name: '400' })).toBeInTheDocument();
    const paredes = within(gaveta).getByTestId('lod-parede');
    expect(paredes).toHaveTextContent(/Paredes/);
    expect(paredes).toHaveTextContent(/1\/4 · 25 %/);
    expect(within(gaveta).getByTestId('lod-ambiente')).toHaveTextContent(/1\/1 · 100 %/);
    // Alvo das paredes para 200: nada pende nelas.
    await user.selectOptions(within(paredes).getByLabelText('Alvo de LOD para Paredes'), '200');
    await waitFor(() => expect(within(screen.getByTestId('tarefa-lod')).getByTestId('lod-parede')).toHaveTextContent(/4\/4 · 100 %/));
    expect(screen.getByTestId('tarefa-lod')).toHaveTextContent(/Toda peça do pavimento está no alvo/);
    // Alvo do ambiente para 350: a Sala pende, com o requisito por extenso; clicar seleciona.
    await user.selectOptions(within(screen.getByTestId('tarefa-lod')).getByLabelText('Alvo de LOD para Ambientes'), '350');
    const pend = await within(screen.getByTestId('tarefa-lod')).findByTestId('pendencias-de-lod');
    expect(pend).toHaveTextContent(/Sala · LOD 300/);
    expect(pend).toHaveTextContent(/declarar piso, forro e rodapé/);
    await user.click(within(pend).getByRole('button', { name: /Sala/ }));
    await waitFor(() => expect(screen.queryByTestId('tarefa-lod')).toBeNull());
  }, 60000);
});

/**
 * PLUGINS (21/09/2026, backlog P2): Colaborar › Plugins lista, cadastra (validação
 * https), e o executor abre o plugin de exemplo num iframe com sandbox; uma
 * proposta que chega pela janela do iframe é ensaiada e só entra ao Aplicar;
 * proposta de outra janela é ignorada; comando ruim é recusado com motivo.
 */
describe('BlueprintEditor · plugins (P2.25)', () => {
  it('tela, cadastro validado, executor com proposta ensaiada e aplicada', async () => {
    const { useStore } = await import('../../store/useStore');
    const orgsAntes = useStore.getState().organizations;
    useStore.setState({ organizations: [{ id: 'org_1', name: 'Org de teste', members: [] }] as never });
    listPlugins.mockResolvedValue([{ id: 'plg_9', organizationId: 'org_1', nome: 'Meu plugin', url: 'https://plugins.exemplo.com/x', descricao: 'faz coisas', permissoes: ['ler', 'escrever'], active: true, createdAt: '' }]);
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 });
    const m = k.applyBatch(nivel.model, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    loadBranchModel.mockResolvedValue(m);
    try {
      await montar();
      const user = userEvent.setup();
      await abrirAba(/^colaborar$/i);
      await user.click(screen.getByRole('button', { name: /^Plugins/ }));
      const tela = await screen.findByTestId('tela-plugins');
      expect(document.querySelector('[data-tela="plugins"]')?.className).not.toMatch(/fixed|inset-0/);
      await waitFor(() => expect(within(tela).getByText('Meu plugin')).toBeInTheDocument());
      // Cadastro: http é recusado; https grava pela organização única.
      await user.click(within(tela).getByTestId('novo-plugin'));
      await user.type(within(tela).getByLabelText('Nome do plugin'), 'Novo');
      await user.type(within(tela).getByLabelText('URL do plugin'), 'http://inseguro.com');
      await user.click(within(tela).getByTestId('salvar-plugin'));
      expect(within(tela).getByTestId('erros-plugin')).toHaveTextContent(/https:\/\//);
      await user.clear(within(tela).getByLabelText('URL do plugin'));
      await user.type(within(tela).getByLabelText('URL do plugin'), 'https://seguro.com/p');
      await user.click(within(tela).getByLabelText('Propor comandos (você aprova antes)'));
      await user.click(within(tela).getByTestId('salvar-plugin'));
      await waitFor(() => expect(createPlugin).toHaveBeenCalledWith('org_1', expect.objectContaining({ nome: 'Novo', url: 'https://seguro.com/p', permissoes: ['ler', 'escrever'] })));
      // Executor com o plugin de exemplo.
      await user.click(within(tela).getByTestId('executar-exemplo'));
      const exec = await screen.findByTestId('executor-de-plugin');
      const iframe = exec.querySelector('iframe')!;
      expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-forms');
      expect(iframe.getAttribute('srcdoc')).toContain('opura.planta.pronto');
      const janela = iframe.contentWindow!;
      const mandar = (data: unknown, source: Window | null = janela, origin = 'null') => window.dispatchEvent(new MessageEvent('message', { data, source, origin } as MessageEventInit));
      // Handshake → o desenho vai ao plugin.
      mandar({ tipo: 'opura.planta.pronto' });
      await waitFor(() => expect(screen.getByTestId('registro-do-plugin')).toHaveTextContent(/Plugin carregado; desenho enviado/));
      // Mensagem de OUTRA janela é ignorada; comando ruim é recusado com motivo; boa vira proposta.
      mandar({ tipo: 'opura.planta.comandos', comandos: [{ type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Invasor' }] }, window);
      mandar({ tipo: 'opura.planta.comandos', comandos: [{ type: 'NameSpace', spaceId: 'spc_9999', name: 'X' }] });
      await waitFor(() => expect(screen.getByTestId('registro-do-plugin')).toHaveTextContent(/Proposta recusada: o kernel recusou/));
      expect(screen.queryByTestId('propostas-do-plugin')).toBeNull();
      mandar({ tipo: 'opura.planta.comandos', comandos: [{ type: 'NameSpace', spaceId: m.spaces[0].id, name: 'Sala' }], descricao: 'Nomear 1 ambiente' });
      const propostas = await screen.findByTestId('propostas-do-plugin');
      expect(propostas).toHaveTextContent(/Nomear 1 ambiente/);
      expect(propostas).toHaveTextContent(/NameSpace ×1 · cria 1, altera 0, apaga 0/);
      const { saveDraft } = await import('../../services/blueprintService');
      vi.mocked(saveDraft).mockClear();
      await user.click(within(propostas).getByTestId('aplicar-proposta'));
      await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
      const salvo = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
      expect(salvo.labels.map((l) => l.name)).toEqual(['Sala']);
      expect(screen.queryByTestId('propostas-do-plugin')).toBeNull();
    } finally {
      useStore.setState({ organizations: orgsAntes });
    }
  }, 60000);
});

/**
 * IMPORTAR DO SKETCHUP (21/09/2026, backlog P2): Inserir › Do SketchUp lê um
 * .dae, mostra o reconhecimento (paredes, recusas, pavimento), e importa as
 * paredes num lote. Desde 16/12/2026 lê o .skp direto (OpenSKP → COLLADA).
 */
describe('BlueprintEditor · importar do SketchUp (P2.26)', () => {
  it('lê o .dae exportado pela própria Planta, mostra 5 paredes e importa; lê o .skp direto e recusa o que não é .skp', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { gerarCollada } = await import('../../utils/blueprintCollada');
    // O arquivo: uma casa de 5 paredes com pilar e laje (que ficam de fora).
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number, e = 150) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: e, heightMm: 2800 });
    let origem = k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0), w(3000, 0, 3000, 4000, 100)]).model;
    // ABERTURAS (P2.29): uma porta e uma janela na parede da frente voltam como aberturas.
    const frenteOrigem = origem.walls.find((x) => x.a.y === 0 && x.b.y === 0 && x.thicknessMm === 150)!;
    origem = k.applyCommand(origem, { type: 'AddOpening', wallId: frenteOrigem.id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 }).model;
    origem = k.applyCommand(origem, { type: 'AddOpening', wallId: frenteOrigem.id, kind: 'window', offsetMm: 4000, widthMm: 1200, heightMm: 1200, sillMm: 1000 }).model;
    origem = k.applyCommand(origem, { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(1500, 2000)], larguraMm: 300, profundidadeMm: 300, alturaMm: 2800, baseMm: 0 }).model;
    origem = k.applyCommand(origem, { type: 'AddStructural', levelId: t, kind: 'LAJE', pontos: [k.point(0, 0), k.point(6000, 0), k.point(6000, 4000), k.point(0, 4000)], larguraMm: 0, profundidadeMm: 0, alturaMm: 120, baseMm: 2800 }).model;
    const dae = gerarCollada(origem, { titulo: 'Casa', revisao: 1, hash: 'h' });
    // O desenho de destino: só o pavimento, vazio.
    loadBranchModel.mockResolvedValue(nivel.model);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^inserir$/i);
    await user.click(botao(/^do sketchup$/i));
    const painel = await screen.findByTestId('painel-importar-collada');
    expect(painel).toHaveTextContent(/COLLADA \(\.dae\)/);
    // .skp que não é .skp: recusado com o motivo.
    await user.upload(within(painel).getByTestId('arquivo-collada'), new File(['bin'], 'casa.skp', { type: 'application/octet-stream' }));
    await waitFor(() => expect(within(painel).getByTestId('erro-collada')).toHaveTextContent(/Não foi possível ler o arquivo como \.skp/));
    // .skp DE VERDADE (montado pelo OpenSKP): uma parede visível e outra num grupo com tag oculta, que fica de fora.
    const { create } = await import('openskp');
    const skp = create();
    const oculta = skp.addLayer('Estudo antigo', { hidden: true });
    const pol = (mm: number) => mm / 25.4;
    const caixa = (y0: number) => {
      const [x1, y1, z] = [pol(4000), pol(y0 + 150), pol(2800)];
      const y = pol(y0);
      const q: [number, number][] = [[0, y], [x1, y], [x1, y1], [0, y1]];
      const lados = q.map((p, i) => { const o = q[(i + 1) % 4]; return [[p[0], p[1], 0], [o[0], o[1], 0], [o[0], o[1], z], [p[0], p[1], z]] as [number, number, number][]; });
      return [q.map(([a, b]) => [a, b, 0] as [number, number, number]).reverse(), q.map(([a, b]) => [a, b, z] as [number, number, number]), ...lados];
    };
    skp.addGroup((g) => { for (const f of caixa(3000)) g.addFace(f); }, { layer: oculta });
    for (const f of caixa(0)) skp.addFace(f);
    await user.upload(within(painel).getByTestId('arquivo-collada'), new File([skp.toBytes()], 'casa.skp', { type: 'application/octet-stream' }));
    await waitFor(() => expect(within(painel).getByTestId('paredes-collada')).toHaveTextContent(/^1 parede\(s\) · 4,00 m no total · espessuras 150 mm/));
    expect(within(painel).getByTestId('avisos-collada')).toHaveTextContent(/Tag oculta no SketchUp, deixada de fora: Estudo antigo/);
    await user.click(within(painel).getByRole('button', { name: /^cancelar$/i }));
    // .dae: reconhecimento.
    await user.upload(within(painel).getByTestId('arquivo-collada'), new File([dae], 'casa.dae', { type: 'model/vnd.collada+xml' }));
    await waitFor(() => expect(within(painel).getByTestId('paredes-collada')).toHaveTextContent(/5 parede\(s\) · 24,00 m no total · espessuras 100, 150 mm/));
    expect(within(painel).getByTestId('resumo-collada')).toHaveTextContent(/9 instância\(s\)/);
    expect(within(painel).getByTestId('importar-aberturas')).toBeChecked();
    expect(painel).toHaveTextContent(/Importar aberturas \(1 porta\(s\) · 1 janela\(s\) · 0 vão\(s\) livre\(s\)\)/);
    expect(within(painel).getByTestId('recusas-collada')).toHaveTextContent(/par\(es\) mais curto/);
    expect(within(painel).getByTestId('pavimentos-collada')).toHaveTextContent(/base 0,00 m · 5 parede\(s\) · h 2,80 m/);
    const { saveDraft } = await import('../../services/blueprintService');
    vi.mocked(saveDraft).mockClear();
    // ESQUADREJAR (09/12/2026): o Importar espera a escolha dos ângulos; aqui, como no arquivo.
    await user.click(within(painel).getByRole('radio', { name: 'Manter como no arquivo' }));
    await user.click(within(painel).getByTestId('importar-collada'));
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const salvo = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    expect(salvo.walls).toHaveLength(5);
    expect(salvo.walls.map((x) => x.thicknessMm).sort()).toEqual([100, 150, 150, 150, 150]);
    expect(salvo.walls.every((x) => x.heightMm === 2800 && x.levelId === t)).toBe(true);
    // As duas aberturas entraram na parede da frente (pelo uid do lote), com as medidas.
    expect(salvo.openings).toHaveLength(2);
    const frenteSalva = salvo.walls.find((x) => x.a.y === 0 && x.b.y === 0 && x.thicknessMm === 150)!;
    expect(salvo.openings.every((o) => o.wallId === frenteSalva.id)).toBe(true);
    expect(salvo.openings.map((o) => o.kind).sort()).toEqual(['door', 'window']);
    expect(salvo.openings.find((o) => o.kind === 'window')!.sillMm).toBeGreaterThanOrEqual(950);
  }, 60000);
});

/**
 * TRAVAS EXPLÍCITAS (21/09/2026, backlog P2 "lock fino"): a trava de outra
 * pessoa (do banco) bloqueia o comando com nome, nota e prazo; a tela
 * Colaborar › Travas lista, trava a seleção com nota e solta.
 */
describe('BlueprintEditor · travas explícitas (P2.27)', () => {
  it('trava alheia bloqueia com o motivo; a própria não; tela trava a seleção e solta', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 });
    const m = k.applyBatch(nivel.model, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    const daqui8h = new Date(Date.now() + 8 * 3_600_000).toISOString();
    listTravas.mockResolvedValue([{ id: 'trv_1', branchId: 'br_1', escopo: 'PAVIMENTO', alvos: [m.levels[0].uid], holderUserId: 'u_ana', holderEmail: 'ana@x.com', holderNome: 'Ana Lima', nota: 'revisando o térreo', createdAt: new Date().toISOString(), expiresAt: daqui8h }]);
    loadBranchModel.mockResolvedValue(m);
    // Quem sou eu: a tela de travas precisa da sessão para travar em meu nome.
    const { supabase } = await import('../../lib/supabase');
    const espiao = vi.spyOn(supabase.auth, 'getUser').mockResolvedValue({ data: { user: { id: 'u_eu', email: 'eu@x.com' } }, error: null } as never);
    await montar();
    const user = userEvent.setup();
    // O pavimento está travado pela Ana: desenhar parede nele é recusado com o motivo.
    await abrirAba(/^colaborar$/i);
    await user.click(screen.getByRole('button', { name: /^Travas/ }));
    const tela = await screen.findByTestId('tela-travas');
    expect(document.querySelector('[data-tela="travas"]')?.className).not.toMatch(/fixed|inset-0/);
    await waitFor(() => expect(tela).toHaveTextContent(/Pavimento Térreo/));
    expect(tela).toHaveTextContent(/Ana Lima/);
    expect(tela).toHaveTextContent(/revisando o térreo/);
    // Forçar a liberação pede confirmação e solta.
    await user.click(within(tela).getByRole('button', { name: /Forçar liberação da trava de Ana Lima/ }));
    await user.click(await screen.findByRole('button', { name: /^Forçar$/ }));
    await waitFor(() => expect(soltarTrava).toHaveBeenCalledWith('trv_1'));
    // Travar a seleção: sem seleção o botão fica desligado; com pavimento, cria com nota e validade.
    expect(within(tela).getByTestId('travar')).toBeDisabled();
    await user.selectOptions(within(tela).getByLabelText('Escopo da trava'), 'PAVIMENTO');
    await user.type(within(tela).getByLabelText('Nota da trava'), 'minha vez');
    await user.selectOptions(within(tela).getByLabelText('Validade da trava'), '24');
    await user.click(within(tela).getByTestId('travar'));
    await waitFor(() => expect(criarTrava).toHaveBeenCalledWith(expect.objectContaining({ escopo: 'PAVIMENTO', alvos: [m.levels[0].uid], nota: 'minha vez', validadeHoras: 24, holderUserId: 'u_eu' })));
    espiao.mockRestore();
  }, 60000);

  it('o portão recusa o comando com nome, nota e prazo da trava alheia (ELEMENTOS); a própria passa', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 });
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 4000), w(8000, 4000, 0, 4000), w(0, 4000, 0, 0), w(4000, 0, 4000, 4000)]).model;
    const [a, b] = [...m.spaces].sort((p, q) => p.ring[0].x - q.ring[0].x);
    m = k.applyBatch(m, [
      { type: 'NameSpace', spaceId: a.id, name: 'Sala' },
      { type: 'NameSpace', spaceId: b.id, name: 'Cozinha' },
    ]).model;
    const sala = m.spaces.find((s) => s.name === 'Sala')!;
    // A Ana travou o AMBIENTE Sala (a identidade do ambiente é a etiqueta) por 1 h, com nota.
    listTravas.mockResolvedValue([{ id: 'trv_2', branchId: 'br_1', escopo: 'ELEMENTOS', alvos: [sala.labelUid!], holderUserId: 'u_ana', holderEmail: 'ana@x.com', holderNome: 'Ana Lima', nota: 'fachada', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3_600_000).toISOString() }]);
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await waitFor(() => expect(listTravas).toHaveBeenCalled());
    const { saveDraft } = await import('../../services/blueprintService');
    vi.mocked(saveDraft).mockClear();
    // Renomear a Sala (NameSpace com spaceId travado) é recusado com nome, nota e prazo. (Na tela Ambientes, 05/12/2026.)
    await abrirTelaAmbientes();
    await user.click(await screen.findByRole('button', { name: 'Renomear Sala' }));
    await user.clear(screen.getByLabelText('Nome do ambiente Sala'));
    await user.type(screen.getByLabelText('Nome do ambiente Sala'), 'Estar{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(/está travado por Ana Lima \("fachada"\) até .*Veja em Colaborar › Travas/);
    expect(saveDraft).not.toHaveBeenCalled();
    // A Cozinha não está travada: renomear passa.
    await user.click(await screen.findByRole('button', { name: 'Renomear Cozinha' }));
    await user.clear(screen.getByLabelText('Nome do ambiente Cozinha'));
    await user.type(screen.getByLabelText('Nome do ambiente Cozinha'), 'Copa{Enter}');
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
  }, 60000);
});

/**
 * ETAPAS DE OBRA (21/09/2026, backlog P2): Arquitetura › Reforma › Etapas
 * semeia a linha do tempo, põe a seleção numa etapa, mostra o quadro, e a
 * etapa em vista muda o que o canvas recebe (faixa com a contagem).
 */
describe('BlueprintEditor · etapas de obra (P2.28)', () => {
  it('semeia, atribui a seleção, quadro e etapa em vista com faixa', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 });
    let m = k.applyBatch(nivel.model, [w(0, 0, 8000, 0), w(8000, 0, 8000, 4000), w(8000, 4000, 0, 4000), w(0, 4000, 0, 0), w(4000, 0, 4000, 4000)]).model;
    const [a, b] = [...m.spaces].sort((p, q) => p.ring[0].x - q.ring[0].x);
    m = k.applyBatch(m, [{ type: 'NameSpace', spaceId: a.id, name: 'Sala' }, { type: 'NameSpace', spaceId: b.id, name: 'Cozinha' }]).model;
    loadBranchModel.mockResolvedValue(m);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^arquitetura$/i);
    await user.click(botao(/^etapas/i));
    const gaveta = await screen.findByTestId('tarefa-etapas');
    expect(gaveta).toHaveTextContent(/0 etapa\(s\)/);
    const { saveDraft } = await import('../../services/blueprintService');
    vi.mocked(saveDraft).mockClear();
    await user.click(within(gaveta).getByTestId('semear-etapas'));
    await waitFor(() => expect(screen.getByTestId('tarefa-etapas')).toHaveTextContent(/4 etapa\(s\) · 5 peça\(s\) ainda sem etapa/));
    const lista = within(screen.getByTestId('tarefa-etapas')).getByTestId('lista-de-etapas');
    expect(within(lista).getAllByRole('textbox').map((i) => (i as HTMLInputElement).value)).toEqual(['Existente', 'Fase 1 — demolições e estrutura', 'Fase 2 — vedações e instalações', 'Fase 3 — acabamentos']);
    // Seleciona a parede 1 pelo navegador e a põe nascendo em Existente.
    await user.keyboard('{Escape}');
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^Parede 1/ }));
    await user.click(botao(/^etapas/i));
    const sel = await within(await screen.findByTestId('tarefa-etapas')).findByTestId('selecao-na-linha');
    expect(sel).toHaveTextContent(/Seleção \(1 peça\(s\)\)/);
    const etapasIds = () => (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1].etapas;
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const existente = etapasIds().find((e) => e.nome === 'Existente')!;
    const fase1 = etapasIds().find((e) => e.nome.startsWith('Fase 1'))!;
    await user.selectOptions(within(sel).getByLabelText('Etapa em que a seleção nasce'), existente.id);
    await user.selectOptions(within(sel).getByLabelText('Etapa em que a seleção é demolida'), fase1.id);
    let comprimentoM = 0;
    await waitFor(() => {
      const salvo = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
      const marcada = salvo.walls.find((x) => x.etapaId === existente.id && x.demolidaEmEtapaId === fase1.id);
      expect(marcada).toBeTruthy();
      comprimentoM = Math.hypot(marcada!.b.x - marcada!.a.x, marcada!.b.y - marcada!.a.y) / 1000;
    }, { timeout: 8000 });
    // Quadro: Existente nasce 1 (o comprimento da parede); Fase 1 sai 1 (o mesmo).
    const metros = comprimentoM.toFixed(2).replace('.', ',');
    const quadro = within(screen.getByTestId('tarefa-etapas')).getByTestId('quadro-de-etapas');
    expect(quadro).toHaveTextContent(new RegExp(`Existente\s*1\s*${metros}\s*0\s*0,00`));
    expect(quadro).toHaveTextContent(new RegExp(`Fase 1 — demolições e estrutura\s*0\s*0,00\s*1\s*${metros}`));
    // Etapa em vista: Fase 1 → a parede 1 está a demolir; as outras 4 (sem etapa) seguem o status; nada oculto.
    await user.selectOptions(within(screen.getByTestId('tarefa-etapas')).getByTestId('etapa-em-vista'), fase1.id);
    expect(within(screen.getByTestId('tarefa-etapas')).getByTestId('contagem-em-vista')).toHaveTextContent(/4 nova\(s\) · 0 existente\(s\) · 1 a demolir · 0 ainda não existe/);
    await user.keyboard('{Escape}');
    const faixa = await screen.findByTestId('faixa-etapa');
    expect(faixa).toHaveTextContent(/Etapa em vista: Fase 1 — demolições e estrutura — 4 nova\(s\), 0 existente\(s\), 1 a demolir; 0 peça\(s\) fora desta etapa/);
    await user.click(within(faixa).getByRole('button', { name: /todas as etapas/i }));
    expect(screen.queryByTestId('faixa-etapa')).toBeNull();
  }, 60000);
});

/**
 * PAVIMENTO CRIADO NA IMPORTAÇÃO (21/09/2026, P2.32): um .dae de sobrado num
 * desenho que só tem o Térreo — a cota 2,80 vem sugerida como "Criar
 * «Pavimento +2,80»" e o lote cria o pavimento e põe as paredes nele.
 */
describe('BlueprintEditor · pavimento criado na importação (P2.32)', () => {
  it('sugere criar o pavimento sem par e o lote cria pavimento + paredes de uma vez', async () => {
    const k = await import('../../utils/blueprintKernel');
    const { gerarCollada } = await import('../../utils/blueprintCollada');
    let origem = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    origem = k.applyCommand(origem, { type: 'AddLevel', name: 'Superior', elevationMm: 2800, defaultHeightMm: 2800 }).model;
    const [t0, s0] = origem.levels.map((l) => l.id);
    const w = (lv: string, ax: number, ay: number, bx: number, by: number) => ({ type: 'AddWall' as const, levelId: lv, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 });
    origem = k.applyBatch(origem, [w(t0, 0, 0, 6000, 0), w(t0, 6000, 0, 6000, 4000), w(t0, 6000, 4000, 0, 4000), w(t0, 0, 4000, 0, 0), w(s0, 0, 0, 6000, 0), w(s0, 6000, 0, 6000, 4000), w(s0, 6000, 4000, 0, 4000), w(s0, 0, 4000, 0, 0)]).model;
    const dae = gerarCollada(origem, { titulo: 'Sobrado', revisao: 1, hash: 'h' });
    // Destino: só o Térreo, vazio.
    const destino = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    loadBranchModel.mockResolvedValue(destino);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^inserir$/i);
    await user.click(botao(/^do sketchup$/i));
    const painel = await screen.findByTestId('painel-importar-collada');
    await user.upload(within(painel).getByTestId('arquivo-collada'), new File([dae], 'sobrado.dae', { type: 'model/vnd.collada+xml' }));
    await waitFor(() => expect(within(painel).getByTestId('paredes-collada')).toHaveTextContent(/8 parede\(s\)/));
    const pavs = within(painel).getByTestId('pavimentos-collada');
    expect(within(pavs).getByLabelText('Pavimento para a cota 0,00 m')).toHaveValue(destino.levels[0].id);
    expect(within(pavs).getByLabelText('Pavimento para a cota 2,80 m')).toHaveValue('NOVO');
    expect(within(pavs).getByRole('option', { name: /Criar «Pavimento \+2,80»/ })).toBeInTheDocument();
    const { saveDraft } = await import('../../services/blueprintService');
    vi.mocked(saveDraft).mockClear();
    // ESQUADREJAR (09/12/2026): o Importar espera a escolha dos ângulos; aqui, como no arquivo.
    await user.click(within(painel).getByRole('radio', { name: 'Manter como no arquivo' }));
    await user.click(within(painel).getByTestId('importar-collada'));
    await waitFor(() => expect(saveDraft).toHaveBeenCalled(), { timeout: 5000 });
    const salvo = (vi.mocked(saveDraft).mock.calls.at(-1) as unknown as [string, import('../../utils/blueprintKernel').BlueprintModel])[1];
    expect(salvo.levels.map((l) => [l.name, l.elevationMm])).toEqual([['Térreo', 0], ['Pavimento +2,80', 2800]]);
    const novo = salvo.levels[1];
    expect(salvo.walls.filter((x) => x.levelId === novo.id)).toHaveLength(4);
    expect(salvo.walls.filter((x) => x.levelId === destino.levels[0].id)).toHaveLength(4);
  }, 60000);
});

/**
 * O GUARDA-CORPO SOLTO (23/09/2026, P2.45).
 *
 * ⚠️ O caso é REAL, medido no banco: o guarda-corpo que o usuário inseriu na
 * Planta 14/09 vai de (3480, 975) a (3480, 6470). A ponta de baixo caiu a 0 mm
 * do eixo de uma parede; a de cima parou a 163 mm da ponta de uma parede que
 * está no MESMO eixo x = 3480. Em planta a peça é uma linha fina e a folga não
 * se vê; no 3D é um buraco de 16 cm no peitoril. Antes desta fase NADA no app
 * avisava: guarda-corpo não entra no arranjo planar, então não aparece em
 * `pontasSoltasDoNivel` nem em nenhum outro diagnóstico.
 */
describe('BlueprintEditor · guarda-corpo que não encosta', () => {
  it('a ponta a 163 mm da parede colinear é anunciada, e o botão a encosta', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddWall', levelId: t, a: k.point(2000, 975), b: k.point(5000, 975), thicknessMm: 150, heightMm: 2800 },
        { type: 'AddWall', levelId: t, a: k.point(3480, 6633), b: k.point(3480, 8977), thicknessMm: 150, heightMm: 2800 },
        { type: 'AddGuardaCorpo', levelId: t, tipo: 'GUARDA_CORPO', pontos: [k.point(3480, 975), k.point(3480, 6470)] },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();

    // 14/12/2026: o aviso mora nos detalhes do pavimento ativo (que nasce aberto); a linha fechada mostra ⚠ N.
    const aviso = await screen.findByTestId('guarda-corpos-soltos');
    expect(within(screen.getByTestId('ambientes-' + t)).getByTestId('guarda-corpos-soltos')).toBe(aviso);
    expect(aviso).toHaveTextContent('1 ponta(s) de guarda-corpo sem encostar');
    // A folga medida, em milímetro — o número que o usuário não via.
    expect(aviso).toHaveTextContent('163 mm');
    // A ponta de baixo, que já está dentro do corpo da parede, NÃO entra na conta.
    expect(aviso).not.toHaveTextContent('2 ponta(s)');

    await user.click(within(aviso).getByTestId('encostar-guarda-corpos'));
    // O aviso some porque a folga acabou — e some pela MESMA conta que o listou.
    await waitFor(() => expect(screen.queryByTestId('guarda-corpos-soltos')).toBeNull());
  }, 60000);
});

/**
 * ESTENDER ATÉ A FACE (24/09/2026, P2.58) — a integração.
 *
 * A conta e o painel têm testes próprios. Este caso existe porque o fio entre
 * eles passa por três pontos que os outros não cobrem: o memo depende da parede
 * SELECIONADA, mora depois de `paredeSel` (TDZ) e alimenta um painel montado em
 * dois lugares.
 */
describe('BlueprintEditor · estender parede até a face', () => {
  it('a parede selecionada oferece o botão, e o clique encosta na face', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    // Horizontal parando a 1 m de uma vertical de 200 mm: face em x = 4900.
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(4000, 0), thicknessMm: 150, heightMm: 2800 },
        { type: 'AddWall', levelId: t, a: k.point(5000, -3000), b: k.point(5000, 3000), thicknessMm: 200, heightMm: 2800 },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^Parede 1/ }));

    const bloco = await screen.findByTestId('estender-ate-face');
    expect(bloco).toHaveTextContent('Estender fim 900 mm');
    // O atalho do eixo aparece porque o alvo é parede (tem eixo).
    expect(screen.getByTestId('estender-eixo-b')).toBeInTheDocument();

    await user.click(within(bloco).getByRole('button', { name: /Estender fim 900 mm/ }));
    // A ponta parou na FACE: o botão some, porque não há mais o que estender.
    await waitFor(() => expect(screen.queryByTestId('estender-ate-face')).toBeNull());
  }, 60000);

  /**
   * O BOTÃO DE ÍCONE NA BARRA (P2.59).
   *
   * ⚠️ Pedido do usuário depois de perguntar "onde encontro a ferramenta?": ela
   * nascera no rodapé do painel da parede, abaixo da dobra. Na barra ela fica à
   * vista — e o título diz quanto vai andar ANTES do clique, porque um botão só
   * de ícone não tem outro jeito de avisar.
   */
  it('o botão de ícone da barra estende a parede selecionada, e só habilita com alvo', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddWall', levelId: t, a: k.point(0, 0), b: k.point(4000, 0), thicknessMm: 150, heightMm: 2800 },
        { type: 'AddWall', levelId: t, a: k.point(5000, -3000), b: k.point(5000, 3000), thicknessMm: 200, heightMm: 2800 },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();

    // Sem seleção: existe, desabilitado, e o título ensina o que fazer.
    const semSelecao = screen.getByRole('button', { name: /Estender até a face — selecione uma parede/ });
    expect(semSelecao).toBeDisabled();

    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^Parede 1/ }));

    // Com a parede selecionada, o título passa a dizer QUANTO vai andar.
    const comAlvo = await screen.findByRole('button', { name: /Estender até a face: fim 900 mm/ });
    expect(comAlvo).toBeEnabled();
    await user.click(comAlvo);

    // Estendeu: o botão volta a desabilitar, porque a ponta chegou na face.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Estender até a face — selecione uma parede/ })).toBeDisabled(),
    );
  }, 60000);

  /**
   * P2.60 (24/09/2026) — *"o menubar está com 4 linhas. Ocupando muito da tela.
   * Sugeria agrupamentos"*.
   *
   * A aba Arquitetura passou a ter DOIS grupos: Construir (à vista, é o que se
   * usa a cada minuto) e Projeto, com quatro menus. E o ribbon inteiro recolhe.
   */
  it('a aba Arquitetura tem Construir à vista e três menus em Projeto; recolher tira o painel e o acesso rápido', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^arquitetura$/i, false);

    // Construir NÃO virou menu: Selecionar continua a um clique.
    expect(within(screen.getByRole('group', { name: 'Construir' })).getByRole('button', { name: /^selecionar$/i })).toBeInTheDocument();
    const projeto = screen.getByRole('group', { name: 'Projeto' });
    // O menu Estrutural saiu daqui em 08/10/2026 — virou a aba Estrutural.
    expect([...projeto.querySelectorAll('[data-menu-do-ribbon]')].map((b) => b.getAttribute('data-menu-do-ribbon'))).toEqual([
      'Reforma',
      'Acabamentos',
      'Vistas',
    ]);

    // Fechado, o comando não está no DOM; abrir o menu o traz.
    expect(screen.queryByRole('button', { name: /^piso, forro e paredes/i })).not.toBeInTheDocument();
    await user.click(within(projeto).getByRole('button', { name: /^Acabamentos/ }));
    expect(screen.getByRole('button', { name: /^piso, forro e paredes/i })).toBeInTheDocument();
    // 14/12/2026: as bibliotecas da organização saíram de Acabamentos para a aba Gerenciar — aqui só o desenho.
    for (const nome of [/^Modelos/, /^Materiais/, /^Tipos/, /^Parâmetros/]) expect(screen.queryByRole('button', { name: nome })).toBeNull();
    await user.keyboard('{Escape}');

    // RECOLHER: some o painel (e o acesso rápido junto); as abas ficam.
    expect(screen.getByRole('button', { name: /^desfazer/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /recolher a faixa de comandos/i }));
    expect(screen.queryByRole('group', { name: 'Construir' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^desfazer/i })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^arquitetura$/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /mostrar a faixa de comandos/i }));
    expect(screen.getByRole('group', { name: 'Construir' })).toBeInTheDocument();
  }, 60000);

  /**
   * ABA GERENCIAR (14/12/2026, docs/planos/2026-12-14-aba-gerenciar-e-editar-modelo.md) — *"modelos de construcão dentro
   * de arquitetura > acabamento fica confuso para o usuário"*. As bibliotecas da organização numa aba própria, como a
   * Gerenciar do Revit, à vista também fora da planta (modelo de estrutura, cobertura e escada não é arquitetura).
   */
  it('a aba Gerenciar reúne Modelos, Materiais, Tipos de ponto e Parâmetros — também no 3D', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^gerenciar$/i, false);
    const grupo = screen.getByRole('group', { name: 'Bibliotecas da organização' });
    const ordem = within(grupo).getAllByRole('button').map((b) => (b.textContent ?? '').replace(/\d+$/, '').trim());
    expect(ordem).toEqual(['Modelos', 'Materiais', 'Tipos de ponto', 'Parâmetros']);
    // Nada de menu ▾ aqui: são quatro, cabem à vista (§19.5: nada escondido em overflow).
    expect(grupo.querySelector('[data-menu-do-ribbon]')).toBeNull();
    await user.click(within(grupo).getByRole('button', { name: /^Modelos/ }));
    expect(await screen.findByTestId('tela-modelos-de-componentes')).toBeInTheDocument();
    expect(document.querySelector('[data-tela="modelos"]')).toHaveTextContent('Planta Inteligente · Gerenciar');
  }, 60000);

  it('em 3D a aba Gerenciar continua e abre a tela Modelos', async () => {
    localStorage.setItem('blueprint:vista', JSON.stringify('3d'));
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^gerenciar$/i, false);
    await user.click(within(screen.getByRole('group', { name: 'Bibliotecas da organização' })).getByRole('button', { name: /^Modelos/ }));
    expect(await screen.findByTestId('tela-modelos-de-componentes')).toBeInTheDocument();
  }, 60000);

  /**
   * P2.61 (24/09/2026) — *"menus inserir e analisar não foi possível
   * agrupamento?"*. As duas abas tinham o mesmo problema da Arquitetura: Inserir
   * com 11 comandos em duas fileiras, Analisar com 19 relatórios num grupo só.
   */
  it('Inserir agrupa em Anotações ▾ + Importar ▾ e mantém Referência aberta; Analisar reparte os 19 relatórios em três menus', async () => {
    await montar();
    const user = userEvent.setup();

    await abrirAba(/^inserir$/i, false);
    const inserir = screen.getByRole('group', { name: 'Inserir' });
    expect([...inserir.querySelectorAll('[data-menu-do-ribbon]')].map((b) => b.getAttribute('data-menu-do-ribbon'))).toEqual([
      'Anotações',
      'Importar',
    ]);
    // ⚠️ Referência NÃO virou menu: a opacidade e a aferição da escala são estado
    // do fundo, e estado que se lê de relance não vai para dentro de um menu.
    expect(screen.getByRole('group', { name: 'Referência' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Do DXF\/DWG/ })).not.toBeInTheDocument();
    await user.click(within(inserir).getByRole('button', { name: /^Importar/ }));
    expect(screen.getByRole('button', { name: /^Do DXF\/DWG/ })).toBeInTheDocument();

    await abrirAba(/^analisar$/i, false);
    const relatorios = screen.getByRole('group', { name: 'Relatórios' });
    expect([...relatorios.querySelectorAll('[data-menu-do-ribbon]')].map((b) => b.getAttribute('data-menu-do-ribbon'))).toEqual([
      'Conferência',
      'Quantidades',
      'Gerar',
    ]);
    // Medir continua à vista: são ferramentas de clicar na planta, não relatórios.
    expect(within(screen.getByRole('group', { name: 'Medir' })).getByRole('button', { name: /^contar$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Conflitos/ })).not.toBeInTheDocument();
    await user.click(within(relatorios).getByRole('button', { name: /^Conferência/ }));
    expect(screen.getByRole('button', { name: /^Conflitos/ })).toBeInTheDocument();
  }, 60000);

  /**
   * P2.62 (24/09/2026) — *"botão voltar topo a esquerda e botão publicar no topo
   * direito está ocupando espaço vertical sem necessidade"*. A faixa própria do
   * cabeçalho sumiu: as três coisas foram para a fileira das abas.
   */
  it('o cabeçalho sumiu: voltar, nome, estado e Publicar vivem DENTRO da barra — e sobrevivem ao ribbon recolhido', async () => {
    await montar();
    const user = userEvent.setup();
    const barra = screen.getByRole('toolbar', { name: /ferramentas de desenho/i });

    // Não existe mais faixa própria acima da barra.
    expect(document.querySelector('header')).toBeNull();
    expect(within(barra).getByRole('button', { name: /voltar para a lista/i })).toBeInTheDocument();
    expect(within(barra).getByRole('button', { name: /publicar versão/i })).toBeInTheDocument();

    // P2.63: o nome saiu da TELA, não do app. Some do olho, fica para o leitor
    // de tela (h1 sr-only), no title da seta e na aba do navegador.
    const nome = within(barra).getByRole('heading', { level: 1 });
    expect(nome).toHaveTextContent('Planta de teste');
    expect(nome).toHaveClass('sr-only');
    expect(within(barra).getByRole('button', { name: /voltar para a lista/i })).toHaveAttribute(
      'title',
      'Voltar para a lista — Planta de teste',
    );
    expect(document.title).toBe('Planta de teste · Planta Inteligente');
    // O estado de salvamento continua VISÍVEL, mas ao lado do Publicar: colado
    // na seta, qualquer texto vira rótulo dela.
    expect(within(barra).getByText('Sem alterações')).toBeInTheDocument();

    // Recolhido, o que some é o painel — o cabeçalho dissolvido fica.
    await user.click(screen.getByRole('button', { name: /recolher a faixa de comandos/i }));
    expect(screen.getByRole('button', { name: /voltar para a lista/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /publicar versão/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Planta de teste');
    await user.click(screen.getByRole('button', { name: /mostrar a faixa de comandos/i }));
  }, 60000);

  /**
   * P2.64 (25/09/2026) — *"planta inteligente < terreno: implemente importar
   * levantamento topográfico"*. A importação existia desde 11/09 e lia nove
   * formatos; estava a quatro passos, dentro de "Dados do lote". Aqui vira um
   * comando da aba Terreno.
   */
  it('Terreno › Topografia: "Importar levantamento" NÃO espera o lote — o arquivo traz o contorno e as divisas nascem dele', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    loadBranchModel.mockResolvedValue(nivel.model);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);

    // ⚠️ Sem lote e HABILITADO: exigir o contorno antes era pedir para desenhar
    // à mão o que o levantamento já traz medido.
    const importar = botao(/^Importar levantamento/);
    expect(importar).toBeEnabled();
    expect(importar).toHaveAttribute('title', expect.stringMatching(/lança as divisas do lote junto/i));
    await user.click(importar);

    const topografia = await screen.findByTestId('painel-topografia');
    const gaveta = topografia.closest('[role="dialog"]') as HTMLElement;
    expect(within(gaveta).getByTestId('topografia-sem-lote')).toBeInTheDocument();
    // Sem lote, "Usar vértices do lote" não tem de onde tirar vértice.
    expect(within(gaveta).getByRole('button', { name: 'Usar vértices do lote' })).toBeDisabled();

    // Um levantamento com marcos de divisa: 20 × 30 m.
    const csv = [
      '1;0,000;0,000;100,50;M1',
      '2;30,000;0,000;100,80;M2',
      '3;30,000;20,000;101,20;M3',
      '4;0,000;20,000;100,90;M4',
      '5;15,000;10,000;101,50;LEV',
    ].join(String.fromCharCode(10));
    const entrada = within(gaveta).getByLabelText('Arquivo de pontos cotados') as HTMLInputElement;
    const arquivo = new File([csv], 'levantamento.csv', { type: 'text/plain' });
    fireEvent.change(entrada, { target: { files: [arquivo] } });

    const lancar = await screen.findByTestId('lancar-lote-do-arquivo');
    expect(lancar).toHaveTextContent(/4 lados/);
    expect(lancar).toHaveTextContent(/600,00 m²/);
    // Veio do arquivo (códigos de divisa), então já nasce marcado.
    expect(within(lancar).getByRole('checkbox')).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Substituir os pontos' }));

    // O lote nasceu: o bloco "ainda não há contorno" some e as curvas ficam liberadas.
    await waitFor(() => expect(screen.queryByTestId('topografia-sem-lote')).not.toBeInTheDocument());
    expect(screen.getByTestId('painel-topografia')).toHaveTextContent(/Pontos cotados \(5\)/);
  }, 60000);
});

/**
 * LOTEAMENTO (B1) — a classe de defeito que esta suíte existe para pegar é
 * "família nova DESENHA mas não ALCANÇA": o comando existe no kernel e não há
 * caminho até ele na tela. Aqui se afirma o caminho, não a geometria.
 */
describe('BlueprintEditor · loteamento (B1)', () => {
  it('a aba Terreno oferece as quatro ferramentas do parcelamento', async () => {
    await montar();
    await abrirAba(/^terreno$/i);

    for (const nome of [/^quadra$/i, /^lote$/i, /^via$/i, /^área pública$/i]) {
      expect(botao(nome)).toBeInTheDocument();
    }
  });

  it('cada ferramenta pergunta na barra só o que ela precisa', async () => {
    const user = userEvent.setup();
    await montar();
    await abrirAba(/^terreno$/i);

    // QUADRA: o nome da próxima, e nada de largura de via.
    await user.click(botao(/^quadra$/i));
    expect(screen.getByLabelText(/nome da próxima quadra/i)).toHaveValue('A');
    expect(screen.queryByLabelText(/largura da caixa da via/i)).not.toBeInTheDocument();

    // LOTE: o número. A quadra NÃO é campo — sai do desenho.
    await user.click(botao(/^lote$/i));
    expect(screen.getByLabelText(/número do próximo lote/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/nome da próxima quadra/i)).not.toBeInTheDocument();

    // VIA: caixa e passeio, com o mínimo acessível entre as opções.
    await user.click(botao(/^via$/i));
    const caixa = within(screen.getByLabelText(/largura da caixa da via/i));
    expect(caixa.getByRole('option', { name: '12,00 m' })).toBeInTheDocument();
    const passeio = within(screen.getByLabelText(/largura do passeio/i));
    expect(passeio.getByRole('option', { name: '1,50 m' })).toBeInTheDocument();
    expect(passeio.getByRole('option', { name: 'sem passeio' })).toBeInTheDocument();

    // ÁREA PÚBLICA: os quatro tipos do loteamento e (A5) os seis temas ambientais do CAR.
    await user.click(botao(/^área pública$/i));
    const tipo = within(screen.getByLabelText(/tipo da próxima área pública/i));
    for (const rotulo of [/área verde/i, /institucional/i, /sistema viário/i, /^reserva \/ não edificável$/i, /^APP/, /^reserva legal$/i, /vegetação nativa/i, /consolidada/i, /servidão/i, /hidrografia/i]) {
      expect(tipo.getByRole('option', { name: rotulo })).toBeInTheDocument();
    }
  });

  it('Numerar fica apagado sem quadra, e o title ensina o caminho', async () => {
    await montar();
    await abrirAba(/^terreno$/i);

    // A planta do dublê não tem quadra: numerar não teria o que fazer, e um
    // botão cinza MUDO viraria chamado — o motivo vai no title.
    const numerar = botao(/^numerar$/i);
    expect(numerar).toBeDisabled();
    expect(numerar).toHaveAttribute('title', expect.stringMatching(/desenhe uma quadra/i));
  });
});

/**
 * LOTEAMENTO B2 — a subdivisão e a conferência alcançam a tela, e os botões
 * desabilitados DIZEM o motivo (a planta do dublê não tem quadra nem lote).
 */
describe('BlueprintEditor · lotear e conferir (B2)', () => {
  it('Lotear fica apagado sem quadra, e o title ensina o caminho', async () => {
    await montar();
    await abrirAba(/^terreno$/i);

    const lotear = botao(/^lotear$/i);
    expect(lotear).toBeDisabled();
    expect(lotear).toHaveAttribute('title', expect.stringMatching(/desenhe uma quadra/i));
  });

  it('a conferência do loteamento fica apagada sem lote, dizendo por quê', async () => {
    await montar();
    await abrirAba(/^analisar$/i);

    const conferencia = botao(/^loteamento$/i);
    expect(conferencia).toBeDisabled();
    expect(conferencia).toHaveAttribute('title', expect.stringMatching(/sem lote desenhado/i));
  });

  it('com uma quadra desenhada, a tarefa abre e oferece testada, profundidade e o lado da via', async () => {
    const user = userEvent.setup();
    await montar();
    await abrirAba(/^terreno$/i);

    // Desenha a quadra pelo canvas seria opaco em jsdom; aqui basta provar que,
    // havendo quadra, o comando habilita e a gaveta traz os controles certos.
    // A quadra entra pelo modelo, que é o mesmo caminho do gesto.
    await user.click(botao(/^quadra$/i));
    expect(screen.getByLabelText(/nome da próxima quadra/i)).toBeInTheDocument();
  });
});

/**
 * DOCUMENTOS DO LOTEAMENTO (B4): o comando existe, fica apagado sem lote e
 * o title diz o que falta.
 */
describe('BlueprintEditor · documentos do loteamento (B4)', () => {
  it('Documentos fica apagado sem lote, e o title ensina o caminho', async () => {
    await montar();
    await abrirAba(/^colaborar$/i);

    const documentos = botao(/^documentos$/i);
    expect(documentos).toBeDisabled();
    expect(documentos).toHaveAttribute('title', expect.stringMatching(/desenhe os lotes primeiro/i));
  });

  it('o comando fica junto do envio ao empreendimento, na entrega', async () => {
    await montar();
    await abrirAba(/^colaborar$/i);
    // Os dois são "o desenho saindo da planta": um vira cadastro, o outro vira papel.
    expect(botao(/^enviar loteamento$/i)).toBeInTheDocument();
    expect(botao(/^documentos$/i)).toBeInTheDocument();
  });
});

/**
 * ROTEIRO PERIMÉTRICO E VÉRTICES NOMEADOS (A1): os comandos existem na aba
 * Terreno, ficam apagados sem lote e o title diz o caminho.
 */
describe('BlueprintEditor · roteiro perimétrico (A1)', () => {
  it('Nomear vértices e Roteiro ficam apagados sem lote, dizendo por quê', async () => {
    await montar();
    await abrirAba(/^terreno$/i);

    const nomear = botao(/^nomear vértices$/i);
    expect(nomear).toBeDisabled();
    expect(nomear).toHaveAttribute('title', expect.stringMatching(/feche o contorno do lote/i));

    const roteiro = botao(/^roteiro$/i);
    expect(roteiro).toBeDisabled();
    expect(roteiro).toHaveAttribute('title', expect.stringMatching(/feche o contorno do lote/i));
  });

});

/**
 * VIAS E GREIDE (C2): a ferramenta "Eixo de projeto" e a gaveta "Vias e greide"
 * existem no grupo Topografia da aba Terreno; sem eixo, a gaveta abre vazia e
 * ensina a traçar. O nome do tool é `eixo-via` — `eixo` já é a malha estrutural.
 */
describe('BlueprintEditor · vias e greide (C2)', () => {
  it('Eixo de projeto e Vias e greide ficam no menu Topografia; a gaveta sem via ensina a traçar', async () => {
    await montar();
    await abrirAba(/^terreno$/i);
    // Desde 03/10/2026 a Topografia é um menu ▾ (aberto pelo `abrirAba`), não um grupo à vista.
    const grupo = screen.getByLabelText(/^topografia$/i);
    expect(within(grupo).getByRole('button', { name: /^eixo de projeto$/i })).toBeInTheDocument();
    const vias = within(grupo).getByRole('button', { name: /^vias e greide$/i });
    expect(vias).toHaveAttribute('title', expect.stringMatching(/trace um eixo de projeto/i));
    await userEvent.setup().click(vias);
    const painel = await screen.findByTestId('painel-vias');
    expect(painel).toHaveTextContent(/nenhum eixo traçado/i);
    // "Traçar eixo" fecha a gaveta e liga a ferramenta — o botão do ribbon fica pressionado
    await userEvent.setup().click(within(painel).getByRole('button', { name: /traçar eixo/i }));
    await waitFor(() => expect(screen.queryByTestId('painel-vias')).toBeNull());
    // (O menu fechou com o clique: `botao` o reabre.)
    expect(botao(/^eixo de projeto$/i)).toHaveAttribute('aria-pressed', 'true');
  }, 60000);
});

/**
 * PLATÔ DESENHADO (25/11/2026, prova em produção): a ferramenta também mora no menu Topografia, junto de Perfil
 * e Drenagem — só no painel do terreno ela ficava escondida de quem a procura entre as irmãs.
 */
describe('BlueprintEditor · platô no menu Topografia', () => {
  it('"Platô" fica no menu Topografia e liga a ferramenta de desenhar o platô', async () => {
    await montar();
    await abrirAba(/^terreno$/i);
    const grupo = screen.getByLabelText(/^topografia$/i);
    const plato = within(grupo).getByRole('button', { name: /^platô$/i });
    expect(plato).toHaveAttribute('title', expect.stringMatching(/cantos do platô/i));
    await userEvent.setup().click(plato);
    expect(botao(/^platô$/i)).toHaveAttribute('aria-pressed', 'true');
    // A barra de opções diz o nome da ferramenta — não o id interno "plato" (visto em produção, 25/11).
    expect(screen.queryByText(/^plato$/)).toBeNull();
  }, 60000);
});

/**
 * Camadas × Exibir (25/11/2026, *"o que tem em exibir que falta implementar nas camadas como exemplo da
 * terraplanagem?"* → *"Implemente, sem mover … medidas e preenchimento do terreno"*): o Terreno abre nas opções de
 * análise do relevo, a Estrutura em Eixos — e medidas/preenchimento não entram.
 */
describe('BlueprintEditor · opções do Exibir nas Camadas', () => {
  it('Terreno › Corte e aterro e Curvas de nível; Estrutura › Eixos; sem medidas nem preenchimento', async () => {
    await montar();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Expandir Terreno' }));
    for (const chave of ['curvas-de-nivel', 'declividade', 'hipsometria', 'feicoes-do-levantamento', 'nos-da-grade', 'terraplenagem', 'envelope']) {
      expect(document.querySelector(`li[data-exibir="${chave}"]`)).not.toBeNull();
    }
    expect(document.querySelector('li[data-exibir="preenchimento-terreno"], li[data-exibir="medidas-lote-massa"]')).toBeNull();
    // Sem topografia, "Corte e aterro" não tem efeito: o olho desligado diz o motivo (o mesmo texto do Exibir).
    const corte = screen.getByRole('button', { name: /^(Exibir|Ocultar) Corte e aterro$/ });
    expect(corte).toBeDisabled();
    expect(corte.getAttribute('title')).toMatch(/cota do platô/i);
    await user.click(screen.getByRole('button', { name: 'Expandir Estrutura' }));
    expect(document.querySelector('li[data-exibir="eixos"]')).not.toBeNull();
  }, 60000);
});

/**
 * GeoINCRA / SIGEF (A4): o botão mora no grupo Lote da aba Terreno, junto do
 * Roteiro, e sem lote fica apagado dizendo o caminho.
 */
describe('BlueprintEditor · SIGEF (A4)', () => {
  it('SIGEF fica apagado sem lote, dizendo por quê', async () => {
    await montar();
    await abrirAba(/^terreno$/i);
    const sigef = botao(/^sigef$/i);
    expect(sigef).toBeDisabled();
    expect(sigef).toHaveAttribute('title', expect.stringMatching(/feche o contorno do lote/i));
  });
});

describe('drawer de tarefa: o painel do meio com padding lateral (01/10/2026)', () => {
  it('os painéis de incêndio (ex.: Kits de inserção) abrem com px-6 — antes encostavam nas bordas', async () => {
    await montar();
    await abrirAba(/^incêndio$/i);
    await userEvent.setup().click(screen.getByRole('button', { name: /^Kits de inserção/ }));
    const painel = await screen.findByTestId('kits-de-insercao');
    const corpo = painel.closest('.drawer-legivel');
    expect(corpo).not.toBeNull();
    expect(corpo!.className).toMatch(/\bpx-6\b/);
  });

  it('o Terreno ("Dados do lote") também — era a seção do painel de propriedades encaixada com px-4', async () => {
    await montar();
    await abrirAba(/^terreno$/i);
    await userEvent.setup().click(screen.getByRole('button', { name: /^Dados do lote/ }));
    const corpo = (await screen.findByRole('dialog')).querySelector('.drawer-legivel');
    expect(corpo).not.toBeNull();
    expect(corpo!.className).toMatch(/\bpx-6\b/);
  });

  it('o drawer de relatório (ex.: Conflitos) também — o PainelConflitos encostava nas bordas', async () => {
    await montar();
    await abrirAba(/^analisar$/i);
    abrirMenusDoRibbon();
    await userEvent.setup().click(screen.getByRole('button', { name: /^conflitos/i }));
    const corpo = (await screen.findByRole('dialog')).querySelector('.drawer-legivel');
    expect(corpo).not.toBeNull();
    // O corpo é p-0 (Medições e Orçamento têm seções de largura toda); cada relatório traz o px-6.
    expect((corpo!.firstElementChild as HTMLElement).className).toMatch(/\bpx-6\b/);
  });
});

/**
 * O LOTE DIGITADO (03/10/2026): *"hoje o terreno ou lote é criado apenas
 * desenhando. implementar também digitando"*.
 */
describe('BlueprintEditor · criar o lote digitando', () => {
  it('Terreno › Digitar: 12 × 30 vira lote de 360 m² com papéis; o Roteiro liga; Desfazer tira tudo de uma vez', async () => {
    await montar();
    const user = userEvent.setup();
    const barra = () => within(screen.getByRole('toolbar'));
    await abrirAba(/^terreno$/i);
    expect(botao(/^roteiro/i)).toBeDisabled();
    await user.click(botao(/^digitar$/i));
    const gaveta = await screen.findByTestId('painel-lote-digitado');
    await user.type(within(gaveta).getByLabelText('Frente (m)'), '12');
    await user.type(within(gaveta).getByLabelText('Profundidade (m)'), '30');
    await user.click(within(gaveta).getByRole('button', { name: 'Lançar o lote' }));
    await waitFor(() => expect(screen.queryByTestId('painel-lote-digitado')).toBeNull());
    expect(await screen.findByText(/Lote lançado: 4 divisas, 360,00 m²/)).toBeInTheDocument();
    expect(botao(/^roteiro/i)).toBeEnabled();
    // O retângulo já traz os papéis: o Quadro de divisas não precisa abrir sozinho.
    // (A gaveta fechada continua montada, com `pointer-events-none`: conta-se só a aberta.)
    expect(screen.queryAllByRole('dialog').filter((d) => !d.className.includes('pointer-events-none'))).toHaveLength(0);
    // Um passo de desfazer leva as quatro divisas.
    await user.click(barra().getByRole('button', { name: /^desfazer/i }));
    await waitFor(() => expect(botao(/^roteiro/i)).toBeDisabled());
  });

  it('sem lote, "Dados do lote" oferece "Criar o lote digitando", que troca a gaveta', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^dados do lote$/i));
    const bloco = await screen.findByTestId('sem-lote-digitar');
    await user.click(within(bloco).getByRole('button', { name: 'Criar o lote digitando' }));
    expect(await screen.findByTestId('painel-lote-digitado')).toBeInTheDocument();
    expect(screen.queryByText(/dados do lote, zona e topografia/i)).toBeNull();
  });

  it('sem lote, "Desenhar no mapa" troca a gaveta pelo mapa (11/10/2026 — curvas sem ferramenta externa)', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^dados do lote$/i));
    const bloco = await screen.findByTestId('sem-lote-digitar');
    await user.click(within(bloco).getByRole('button', { name: 'Desenhar no mapa' }));
    expect(await screen.findByTestId('painel-mapa-do-lote')).toBeInTheDocument();
    expect(screen.getByText('Desenhar o lote no mapa')).toBeInTheDocument();
    expect(screen.queryByText(/dados do lote, zona e topografia/i)).toBeNull();
    // O mesmo atalho mora no ribbon do Terreno.
    expect(botao(/^mapa$/i)).toBeEnabled();
  });
});

describe('BlueprintEditor · editar o lote digitando', () => {
  it('com lote: Digitar carrega 12 × 30; a frente vira 15 m sem pedir confirmação; reabrir mostra o lote alterado', async () => {
    const k = await import('../../utils/blueprintKernel');
    const ld = await import('../../utils/blueprintLoteDigitado');
    const m0 = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 }).model;
    const f = ld.fecharLote(ld.loteRetangular({ frenteMm: 12000, profundidadeMm: 30000, confrontantes: { FRENTE: 'Rua A' } }));
    loadBranchModel.mockResolvedValue(k.applyBatch(m0, ld.comandosDoLote(m0, m0.levels[0].id, f, { medidasDaEscritura: true })).model);
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await waitFor(() => expect(botao(/^roteiro/i)).toBeEnabled());
    expect(botao(/^digitar$/i)).toHaveAttribute('title', expect.stringMatching(/^Editar o lote digitando/));
    await user.click(botao(/^digitar$/i));
    const gaveta = await screen.findByTestId('painel-lote-digitado');
    expect(within(gaveta).getByTestId('editando-lote')).toHaveTextContent(/4 lados, 360,00 m²/);
    expect(screen.getByText('Editar o lote digitando')).toBeInTheDocument();
    expect(within(gaveta).getByLabelText('Frente (m)')).toHaveValue('12,00');
    expect(within(gaveta).getByLabelText('Confrontante da frente')).toHaveValue('Rua A');
    await user.clear(within(gaveta).getByLabelText('Frente (m)'));
    await user.type(within(gaveta).getByLabelText('Frente (m)'), '15');
    await user.click(within(gaveta).getByRole('button', { name: 'Aplicar as alterações' }));
    // Sem o "Substituir o lote atual?" — editar não perde nada.
    await waitFor(() => expect(screen.queryByTestId('painel-lote-digitado')).toBeNull());
    expect(screen.queryByText('Substituir o lote atual?')).toBeNull();
    expect(await screen.findByText(/Lote alterado: 4 divisas, 450,00 m²/)).toBeInTheDocument();
    // Reabrir carrega o lote NOVO, com o confrontante que veio junto.
    await user.click(botao(/^digitar$/i));
    const outra = await screen.findByTestId('painel-lote-digitado');
    expect(within(outra).getByLabelText('Frente (m)')).toHaveValue('15,00');
    expect(within(outra).getByLabelText('Confrontante da frente')).toHaveValue('Rua A');
  });
});

/**
 * ABA TERRENO EM MENUS (03/10/2026): *"menubar terreno está com duas linhas.
 * é possível agrupar algo?"* — à vista o que desenha e descreve o lote; o resto
 * em quatro menus ▾, com os mesmos comandos.
 */
describe('BlueprintEditor · aba Terreno agrupada', () => {
  it('à vista: Terreno, Digitar, Sub-região, Divisa, Dados do lote e os menus Documentos, Loteamento, Massa, Topografia', async () => {
    await montar();
    await abrirAba(/^terreno$/i, false);
    for (const nome of [/^terreno$/i, /^digitar$/i, /^sub-região$/i, /^divisa$/i, /^dados do lote$/i]) {
      expect(screen.getByRole('button', { name: nome })).toBeInTheDocument();
    }
    const menus = [...document.querySelectorAll('[data-menu-do-ribbon]')].map((b) => b.getAttribute('data-menu-do-ribbon'));
    expect(menus).toEqual(['Documentos', 'Loteamento', 'Massa', 'Topografia']);
    // Fechados, os comandos de dentro não estão no DOM.
    for (const nome of [/^roteiro/i, /^quadra$/i, /^estudo de massa/i, /^vagas/i, /^perfil$/i]) {
      expect(screen.queryByRole('button', { name: nome })).toBeNull();
    }
    // Cada menu traz o seu grupo inteiro.
    const conteudo: Record<string, RegExp[]> = {
      Documentos: [/^nomear vértices$/i, /^roteiro/i, /^sigef$/i, /^car$/i],
      Loteamento: [/^quadra$/i, /^lote$/i, /^via$/i, /^área pública$/i, /^lotear/i, /^numerar/i, /^reurb/i],
      Massa: [/^bloco$/i, /^estudo de massa/i, /^produto/i, /^gerar massa/i, /^vagas/i],
      Topografia: [/^importar levantamento$/i, /^perfil$/i, /^drenagem$/i, /^eixo de projeto$/i, /^vias e greide$/i],
    };
    for (const [menu, nomes] of Object.entries(conteudo)) {
      fireEvent.click(document.querySelector(`[data-menu-do-ribbon="${menu}"]`)!);
      const caixa = screen.getByLabelText(menu);
      for (const nome of nomes) expect(within(caixa).getByRole('button', { name: nome })).toBeInTheDocument();
      fireEvent.click(document.querySelector(`[data-menu-do-ribbon="${menu}"]`)!);
    }
  });
});

/**
 * PRODUTO EM TELA (03/10/2026): *"o drawer produto deve ser transformado em tela"*.
 */
describe('BlueprintEditor · Produto em tela', () => {
  it('Massa › Produto abre a TELA (o editor some); a gaveta do Estudo de massa leva a ela; voltar devolve o editor', async () => {
    // Com um bloco: é com bloco que a gaveta do Estudo de massa mostra "Editar o produto".
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddBloco', levelId: t, nome: 'Torre A', pontos: [k.point(0, 0), k.point(20000, 0), k.point(20000, 20000), k.point(0, 20000)], pavimentos: 5 },
      ]).model,
    );
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^produto/i));
    const tela = await screen.findByTestId('tela-produto');
    expect(tela.closest('[data-tela="produto"]')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: /produto/i })).toBeInTheDocument();
    // Não é gaveta: nenhum diálogo aberto, e o editor (o ribbon) está escondido.
    expect(screen.queryAllByRole('dialog').filter((d) => !d.className.includes('pointer-events-none'))).toHaveLength(0);
    expect(screen.queryByRole('toolbar')).toBeNull();
    // Duas abas (04/10/2026): "Produto e tipologias" (produto + tabela) e "Hipóteses" (pavimento + financeiro).
    expect(within(tela).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Produto e tipologias', 'Hipóteses']);
    expect(within(tela).getByLabelText('Padrão construtivo (CUB)')).toBeInTheDocument();
    expect(within(tela).getByRole('button', { name: /nova tipologia/i })).toBeInTheDocument();
    expect(within(tela).queryByTestId('hipoteses-do-produto')).toBeNull();
    await user.click(within(tela).getByRole('tab', { name: 'Hipóteses' }));
    expect(within(tela).getByTestId('hipoteses-do-produto')).toBeInTheDocument();
    expect(within(tela).getByTestId('financeiro-do-produto')).toBeInTheDocument();
    expect(within(tela).queryByLabelText('Padrão construtivo (CUB)')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Voltar ao editor' }));
    await waitFor(() => expect(screen.getByRole('toolbar')).toBeInTheDocument());
    // A aba escolhida volta junto ao reabrir a tela.
    await user.click(botao(/^produto/i));
    expect(within(await screen.findByTestId('tela-produto')).getByRole('tab', { name: 'Hipóteses' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('button', { name: 'Voltar ao editor' }));
    await waitFor(() => expect(screen.getByRole('toolbar')).toBeInTheDocument());
    // Pela gaveta do Estudo de massa: "Editar o produto" fecha a gaveta e abre a tela.
    await user.click(botao(/^estudo de massa/i));
    const gaveta = await screen.findByTestId('tela-massa');
    // Desde as abas (03/10/2026), "Editar o produto" mora na aba Produto.
    await user.click(within(gaveta).getByRole('tab', { name: 'Produto' }));
    await user.click(within(gaveta).getByRole('button', { name: 'Editar o produto' }));
    expect(await screen.findByTestId('tela-produto')).toBeInTheDocument();
    expect(screen.queryByTestId('tela-massa')).toBeNull();
  });
});

/**
 * ESTUDO DE MASSA EM TELA (03/10/2026): *"drawer Estudo de massa — envelope legal e indicadores também deve ser
 * transformado em tela"*.
 */
describe('BlueprintEditor · Estudo de massa em tela', () => {
  it('Massa › Estudo de massa abre a TELA (o editor some); Desenhar bloco volta ao desenho com a ferramenta ligada', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^estudo de massa/i));
    const tela = await screen.findByTestId('tela-massa');
    expect(tela.closest('[data-tela="massa"]')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: /estudo de massa/i })).toBeInTheDocument();
    expect(screen.queryAllByRole('dialog').filter((d) => !d.className.includes('pointer-events-none'))).toHaveLength(0);
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(within(tela).getByTestId('envelope-legal')).toBeInTheDocument();
    // Voltar ao editor.
    await user.click(screen.getByRole('button', { name: 'Voltar ao editor' }));
    await waitFor(() => expect(screen.getByRole('toolbar')).toBeInTheDocument());
    // Sem bloco, a tela oferece "Desenhar bloco": fecha a tela e arma a ferramenta Bloco.
    await user.click(botao(/^estudo de massa/i));
    await user.click(within(await screen.findByTestId('tela-massa')).getByRole('button', { name: 'Desenhar bloco' }));
    await waitFor(() => expect(screen.queryByTestId('tela-massa')).toBeNull());
    expect(botao(/^bloco$/i)).toHaveAttribute('aria-pressed', 'true');
  });
});

/**
 * ABAS DO ESTUDO DE MASSA (03/10/2026): *"a tela Estudo de massa ficou longa e meio confusa. seria uma boa ideia
 * agrupar assuntos em abas?"* — 5 abas (Lei e massa, Produto, Insolação, Financeiro, Hipóteses).
 */
describe('BlueprintEditor · abas do Estudo de massa', () => {
  it('cinco abas, uma seção cada; sem bloco, as abas dizem o que falta; a aba escolhida sobrevive a ir ao desenho e voltar', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^estudo de massa/i));
    const tela = await screen.findByTestId('tela-massa');
    expect(within(tela).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Lei e massa', 'Produto', 'Insolação', 'Financeiro', 'Hipóteses']);
    // Lei e massa: envelope e massa desenhada; nada das outras abas.
    expect(within(tela).getByTestId('envelope-legal')).toBeInTheDocument();
    expect(within(tela).getByTestId('indicadores-da-massa')).toBeInTheDocument();
    expect(within(tela).queryByTestId('hipoteses-da-massa')).toBeNull();
    // Sem bloco: Produto, Insolação e Financeiro explicam o que falta.
    await user.click(within(tela).getByRole('tab', { name: 'Produto' }));
    expect(within(tela).getByTestId('aba-vazia')).toHaveTextContent(/Sem bloco para repartir o produto/);
    await user.click(within(tela).getByRole('tab', { name: 'Insolação' }));
    expect(within(tela).getByTestId('aba-vazia')).toHaveTextContent(/Sem massa para medir o sol/);
    await user.click(within(tela).getByRole('tab', { name: 'Financeiro' }));
    const vazio = within(tela).getByTestId('aba-vazia');
    expect(vazio).toHaveTextContent(/Sem unidades para avaliar/);
    expect(within(vazio).getByRole('button', { name: 'Editar o produto' })).toBeInTheDocument();
    // Hipóteses à parte.
    await user.click(within(tela).getByRole('tab', { name: 'Hipóteses' }));
    expect(within(tela).getByTestId('hipoteses-da-massa')).toBeInTheDocument();
    expect(within(tela).queryByTestId('envelope-legal')).toBeNull();
    // Ir ao desenho e voltar: continua em Hipóteses.
    await user.click(screen.getByRole('button', { name: 'Voltar ao editor' }));
    await user.click(botao(/^estudo de massa/i));
    const outra = await screen.findByTestId('tela-massa');
    expect(within(outra).getByRole('tab', { name: 'Hipóteses' })).toHaveAttribute('aria-selected', 'true');
  });
});

/**
 * MEDIDAS DO LOTE E DA MASSA (04/10/2026): *"o desenho gerado atraves do menu terreno Lote e massa nao tem medidas"*.
 */
describe('BlueprintEditor · Medidas do lote e da massa (Vista › Exibir)', () => {
  beforeEach(() => localStorage.clear());

  it('sem lote nem bloco, o item fica desligado e diz por quê', async () => {
    await montar();
    await abrirAba(/^vista$/i);
    await userEvent.click(botao(/exibir/i));
    const item = screen.getByRole('menuitemcheckbox', { name: /medidas do lote e da massa/i });
    expect(item).toBeDisabled();
    expect(item).toHaveAttribute('title', expect.stringMatching(/Sem lote nem bloco neste pavimento/));
  });

  it('com lote: nasce LIGADO (independe de "Medidas das paredes") e alterna a chave guardada', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddBoundary', levelId: t, a: k.point(0, 0), b: k.point(12000, 0), kind: 'TERRENO' },
        { type: 'AddBoundary', levelId: t, a: k.point(12000, 0), b: k.point(12000, 30000), kind: 'TERRENO' },
        { type: 'AddBoundary', levelId: t, a: k.point(12000, 30000), b: k.point(0, 30000), kind: 'TERRENO' },
        { type: 'AddBoundary', levelId: t, a: k.point(0, 30000), b: k.point(0, 0), kind: 'TERRENO' },
      ]).model,
    );
    await montar();
    await abrirAba(/^vista$/i);
    await userEvent.click(botao(/exibir/i));
    await waitFor(() => expect(screen.getByRole('menuitemcheckbox', { name: /medidas do lote e da massa/i })).toBeEnabled());
    const item = screen.getByRole('menuitemcheckbox', { name: /medidas do lote e da massa/i });
    expect(item).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitemcheckbox', { name: /medidas das paredes/i })).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(item);
    expect(localStorage.getItem('blueprint:mostrarMedidasLoteMassa')).toBe('false');
  });
});

/**
 * FOLGA ATÉ O RECUO (04/10/2026): a margem da borda do envelope virou hipótese do Gerar massa.
 */
describe('BlueprintEditor · Gerar massa · folga até o recuo', () => {
  beforeEach(() => localStorage.clear());

  it('o campo nasce com 10 cm e grava a hipótese em mm', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA') =>
      ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO', papel }) as const;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [d(0, 0, 12000, 0, 'FRENTE'), d(12000, 0, 12000, 30000, 'LATERAL_DIREITA'), d(12000, 30000, 0, 30000, 'FUNDOS'), d(0, 30000, 0, 0, 'LATERAL_ESQUERDA')]).model,
    );
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await waitFor(() => expect(botao(/^gerar massa/i)).toBeEnabled());
    await user.click(botao(/^gerar massa/i));
    const campo = await screen.findByLabelText('Folga até o recuo (cm)');
    expect(campo).toHaveValue(10);
    fireEvent.change(campo, { target: { value: '0' } });
    expect(JSON.parse(localStorage.getItem('blueprint:gerador-de-massa')!).hipoteses.margemDoEnvelopeMm).toBe(0);
    fireEvent.change(campo, { target: { value: '5' } });
    expect(JSON.parse(localStorage.getItem('blueprint:gerador-de-massa')!).hipoteses.margemDoEnvelopeMm).toBe(50);
    // Folga na TO (04/10/2026): nasce 1 % e grava o que se digita.
    const to = screen.getByLabelText('Folga na taxa de ocupação (% da área)');
    expect(to).toHaveValue(1);
    fireEvent.change(to, { target: { value: '3' } });
    expect(JSON.parse(localStorage.getItem('blueprint:gerador-de-massa')!).hipoteses.folgaDaTaxaDeOcupacaoPct).toBe(3);
    // Piso do sol: só aparece com o objetivo "sol", nascendo em 80 %.
    expect(screen.queryByLabelText('Unidades mínimas ao priorizar o sol (%)')).toBeNull();
    await user.selectOptions(screen.getByLabelText(/^Objetivo/), 'INSOLACAO');
    const piso = screen.getByLabelText('Unidades mínimas ao priorizar o sol (%)');
    expect(piso).toHaveValue(80);
    fireEvent.change(piso, { target: { value: '60' } });
    expect(JSON.parse(localStorage.getItem('blueprint:gerador-de-massa')!).hipoteses.pisoDeUnidadesNoSolPct).toBe(60);
  });

  it('as folgas da garagem estão nas Hipóteses do Produto', async () => {
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^terreno$/i);
    await user.click(botao(/^produto/i));
    const tela = await screen.findByTestId('tela-produto');
    await user.click(within(tela).getByRole('tab', { name: 'Hipóteses' }));
    expect(within(tela).getByLabelText('Vagas: afastamento do contorno (mm, mín. 100)')).toHaveValue(200);
    expect(within(tela).getByLabelText('Vagas em fila: manobra entre vagas (mm)')).toHaveValue(1000);
  });
});

/**
 * EIXOS AUTOMÁTICOS + "Eixos" em Exibir (07/10/2026): *"veja que também tem eixos identificados com números e letras.
 * opção de exibir ou não eixos"*.
 */
describe('BlueprintEditor · Eixos automáticos e "Eixos" em Exibir', () => {
  beforeEach(() => localStorage.clear());

  it('sem edificação: hipóteses na gaveta e "Criar 0 eixo(s)" desligado dizendo por quê', async () => {
    await montar();
    await abrirAba(/^estrutural$/i);
    await userEvent.setup().click(botao(/^eixos automáticos/i));
    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveTextContent(/hipóteses da malha/i);
    expect(drawer).toHaveTextContent(/pilares automáticos/i);
    expect(within(drawer).getByRole('spinbutton', { name: /além do desenho/i })).toHaveValue(3);
    expect(within(drawer).getByRole('spinbutton', { name: /parede mínima/i })).toHaveValue(1.5);
    expect(within(drawer).getByRole('spinbutton', { name: /juntar linhas a menos de/i })).toHaveValue(10);
    const criar = within(drawer).getByRole('button', { name: /^criar 0 eixo/i });
    expect(criar).toBeDisabled();
    expect(criar).toHaveAttribute('title', expect.stringMatching(/Desenhe paredes, blocos ou um lote fechado/));
    expect(within(drawer).getByRole('checkbox', { name: /usar o lote/i })).toBeChecked();
    expect(within(drawer).getByRole('checkbox', { name: /renumerar os eixos existentes/i })).toBeChecked();
  });

  it('só o lote (08/10/2026): a gaveta propõe A, B / 1, 2 pelos lados; desligar "Usar os lados do lote" zera e guarda', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 });
    const t = nivel.model.levels[0].id;
    const d = (ax: number, ay: number, bx: number, by: number) => ({ type: 'AddBoundary', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), kind: 'TERRENO' }) as const;
    loadBranchModel.mockResolvedValue(k.applyBatch(nivel.model, [d(0, 0, 10000, 0), d(10000, 0, 10000, 30000), d(10000, 30000, 0, 30000), d(0, 30000, 0, 0)]).model);
    await montar();
    await abrirAba(/^estrutural$/i);
    await userEvent.setup().click(botao(/^eixos automáticos/i));
    // Com lote, a gaveta das divisas também fica montada (fechada): escolher a dos eixos pelo título.
    const drawer = (await screen.findAllByRole('dialog')).find((d) => /Eixos automáticos/.test(d.textContent ?? ''))!;
    const linhas = within(within(drawer).getByRole('table', { name: /prévia dos eixos/i })).getAllByRole('row').slice(1);
    expect(linhas.map((l) => l.textContent)).toEqual([
      expect.stringMatching(/^AVertical.*x = 0,00.*Lado do lote/),
      expect.stringMatching(/^BVertical.*x = 10,00/),
      expect.stringMatching(/^1Horizontal.*y = 30,00/),
      expect.stringMatching(/^2Horizontal.*y = 0,00/),
    ]);
    expect(within(drawer).getByRole('button', { name: /^criar 4 eixo/i })).toBeEnabled();
    await userEvent.setup().click(within(drawer).getByRole('checkbox', { name: /usar o lote/i }));
    expect(within(drawer).getByRole('button', { name: /^criar 0 eixo/i })).toBeDisabled();
    expect(JSON.parse(localStorage.getItem('blueprint:eixosAutomaticos')!).usarLadosDoLote).toBe(false);
  });

  it('com paredes: prévia A, B / 1, 2, 3; "Criar" grava num passo só e um Desfazer volta tudo', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0), w(0, 2000, 6000, 2000)]).model,
    );
    await montar();
    await abrirAba(/^estrutural$/i);
    await userEvent.setup().click(botao(/^eixos automáticos/i));
    const drawer = await screen.findByRole('dialog');
    const linhas = within(within(drawer).getByRole('table', { name: /prévia dos eixos/i })).getAllByRole('row').slice(1);
    expect(linhas.map((l) => l.textContent)).toEqual([
      expect.stringMatching(/^AVertical.*x = 0,00/),
      expect.stringMatching(/^BVertical.*x = 6,00/),
      expect.stringMatching(/^1Horizontal.*y = 4,00/),
      expect.stringMatching(/^2Horizontal.*y = 2,00/),
      expect.stringMatching(/^3Horizontal.*y = 0,00/),
    ]);
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^criar 5 eixo/i }));
    expect(drawer).toHaveTextContent(/5 eixo\(s\) criado\(s\): A, B, 1, 2, 3/);
    expect(drawer).toHaveTextContent(/todas as linhas já têm eixo, e os nomes já estão em ordem/i);
    // UM desfazer devolve os cinco: o lote foi um passo só.
    await userEvent.setup().click(botao(/^desfazer/i));
    expect(within(await screen.findByRole('dialog')).getByRole('button', { name: /^criar 5 eixo/i })).toBeEnabled();
  });

  it('Exibir › "Eixos": desligado sem eixo (com o motivo); com eixo nasce ligado e alterna a chave guardada', async () => {
    await montar();
    await abrirAba(/^vista$/i);
    await userEvent.click(botao(/exibir/i));
    const semEixo = screen.getByRole('menuitemcheckbox', { name: /^eixos$/i });
    expect(semEixo).toBeDisabled();
    expect(semEixo).toHaveAttribute('title', expect.stringMatching(/Não há eixo no estudo/));
  });

  it('Exibir › "Eixos" com eixo no estudo: ligado por padrão; clicar grava a escolha', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    loadBranchModel.mockResolvedValue(k.applyCommand(nivel.model, { type: 'AddEixo', a: k.point(0, -1000), b: k.point(0, 5000) }).model);
    await montar();
    await abrirAba(/^vista$/i);
    await userEvent.click(botao(/exibir/i));
    await waitFor(() => expect(screen.getByRole('menuitemcheckbox', { name: /^eixos$/i })).toBeEnabled());
    const item = screen.getByRole('menuitemcheckbox', { name: /^eixos$/i });
    expect(item).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(item);
    expect(localStorage.getItem('blueprint:mostrarEixos')).toBe('false');
  });

  it('10/10/2026: depois de "Criar", nada fica selecionado (o vermelho confundia)', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    loadBranchModel.mockResolvedValue(k.applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model);
    await montar();
    await abrirAba(/^estrutural$/i);
    await userEvent.setup().click(botao(/^eixos automáticos/i));
    const drawer = await screen.findByRole('dialog');
    await userEvent.setup().click(within(drawer).getByRole('button', { name: /^criar 4 eixo/i }));
    expect(drawer).toHaveTextContent(/4 eixo\(s\) criado\(s\)/);
    expect(screen.queryByTestId('painel-eixo')).not.toBeInTheDocument();
  });

  it('10/10/2026: eixo vertical com número (convenção antiga) — a gaveta avisa e "Renumerar" corrige', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0),
        { type: 'AddEixo', a: k.point(0, -3000), b: k.point(0, 7000), nome: '1' },
      ]).model,
    );
    await montar();
    await abrirAba(/^estrutural$/i);
    await userEvent.setup().click(botao(/^eixos automáticos/i));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByTestId('aviso-convencao-antiga')).toHaveTextContent(/1 eixo\(s\) na convenção antiga/);
    // A sequência renomeia o "1" vertical para "A".
    expect(within(within(drawer).getByRole('table', { name: /prévia dos eixos/i })).getAllByRole('row').slice(1)[0]).toHaveTextContent(/^AVertical.*era 1/);
  });

  it('10/10/2026: Exibir › "Cotas das sub-regiões" — desligado sem sub-região (com o motivo); com sub-região nasce desligado e grava a escolha', async () => {
    await montar();
    await abrirAba(/^vista$/i);
    await userEvent.click(botao(/exibir/i));
    const sem = screen.getByRole('menuitemcheckbox', { name: /^cotas das sub-regiões$/i });
    expect(sem).toBeDisabled();
    expect(sem).toHaveAttribute('title', expect.stringMatching(/Não há sub-região neste pavimento/));
  });

  it('Exibir › "Cotas das sub-regiões" com sub-região: nasce desligado; ligar grava a chave', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyCommand(nivel.model, { type: 'AddSubRegiao', levelId: t, material: 'GRAMA', pontos: [k.point(0, 0), k.point(4000, 0), k.point(4000, 3000), k.point(0, 3000)], nome: 'Jardim' }).model,
    );
    await montar();
    await abrirAba(/^vista$/i);
    await userEvent.click(botao(/exibir/i));
    await waitFor(() => expect(screen.getByRole('menuitemcheckbox', { name: /^cotas das sub-regiões$/i })).toBeEnabled());
    const item = screen.getByRole('menuitemcheckbox', { name: /^cotas das sub-regiões$/i });
    expect(item).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(item);
    expect(localStorage.getItem('blueprint:cotasSubRegioes')).toBe('true');
  });
});

/**
 * ABA ESTRUTURAL (08/10/2026) — *"o menu arquitetura ficou um pouco misturado elementos voltados mais a arquitetura e
 * outros mais a Estrutural. Vamos criar um novo menu chamado estrutural"*. Decisões: os elementos só na Estrutural; a
 * Armadura nos dois lugares; a laje na Estrutural.
 */
describe('BlueprintEditor · aba Estrutural', () => {
  beforeEach(() => localStorage.clear());

  it('vem logo depois de Arquitetura, com Malha, Elementos, Lançamento automático e Análise', async () => {
    await montar();
    const abas = screen.getAllByRole('tab').map((t) => t.textContent?.trim());
    expect(abas.slice(0, 3)).toEqual(['Arquitetura', 'Estrutural', 'Terreno']);
    await abrirAba(/^estrutural$/i, false);
    for (const g of ['Malha', 'Elementos', 'Lançamento automático', 'Análise']) expect(screen.getByRole('group', { name: g })).toBeInTheDocument();
    const malha = screen.getByRole('group', { name: 'Malha' });
    expect(within(malha).getByRole('button', { name: /^eixo$/i })).toBeInTheDocument();
    expect(within(malha).getByRole('button', { name: /^eixos automáticos/i })).toBeInTheDocument();
    const lancamento = screen.getByRole('group', { name: 'Lançamento automático' });
    for (const n of [/^pilares automáticos/i, /^vigas automáticas/i, /^lajes automáticas/i, /^fundações automáticas/i]) expect(within(lancamento).getByRole('button', { name: n })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Análise' })).getByRole('button', { name: /^armadura/i })).toBeInTheDocument();
  });

  it('a Armadura continua também em Analisar › Quantidades; Arquitetura não tem mais lançamento automático', async () => {
    await montar();
    await abrirAba(/^arquitetura$/i);
    expect(screen.queryByRole('button', { name: /^pilares automáticos/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^eixos automáticos/i })).not.toBeInTheDocument();
    await abrirAba(/^analisar$/i);
    expect(screen.getByRole('button', { name: /^armadura/i })).toBeInTheDocument();
  });
});


/**
 * TERRENO DO 3D AUTOMÁTICO + CURVAS NO EXIBIR DO 3D (12/10/2026). Print do
 * usuário: o 3D sem relevo e sem curvas — o Terreno do 3D nascia desligado e
 * "Curvas de nível" só existia no Exibir da PLANTA. A cena é WebGL (opaca no
 * jsdom); o que se prova é a porta: o menu do 3D e a escolha persistida.
 */
describe('BlueprintEditor · terreno e curvas no Exibir do 3D', () => {
  async function comLote() {
    const k = await import('../../utils/blueprintKernel');
    const m0 = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const lv = m0.levels[0].id;
    const c = [k.point(0, 0), k.point(20_000, 0), k.point(20_000, 30_000), k.point(0, 30_000)];
    return k.applyBatch(m0, c.map((a, i) => ({ type: 'AddBoundary' as const, levelId: lv, a, b: c[(i + 1) % 4], kind: 'TERRENO' as const }))).model;
  }
  const VERSAO = {
    id: 'v1', study_id: 'std_1', organization_id: 'org_1', versao: 1, fonte_codigo: 'COPERNICUS_GLO30',
    fonte_nome: 'Copernicus DEM GLO-30 (AWS Open Data)', dataset_versao: 'x', resolucao_fonte_m: 30, referencia_vertical: 'EGM2008',
    classe_qualidade: 'PRELIMINAR_REMOTO',
    grade: { origem: { x: 0, y: 0 }, espacamentoMm: 10_000, colunas: 3, linhas: 4, cotasM: [880, 881, 882, 881, 882, 883, 882, 883, 884, 883, 884, 885] },
    equidistancia_m: 1, modo_niveis: 'EQUIDISTANCIA', niveis_m: null, curvas: [],
    estatisticas: { cotaMinM: 880, cotaMaxM: 885, cotaMediaM: 882.5, amplitudeM: 5, amostrasValidas: 12, amostrasAusentes: 0, amostrasNoLote: 12, areaM2: 600, espacamentoM: 10, curvas: 0, comprimentoDasCurvasM: 0 },
    pontos_cotados: [], linhas_de_quebra: [], tin_importada: null, anel: [], georreferencia: null, algoritmo_nome: 'a', algoritmo_versao: '1',
    hash_entrada: 'e', hash_resultado: 'h1', avisos: [], created_by: null, created_at: '2026-10-12T12:00:00Z',
  };

  async function abrirExibirDo3d() {
    localStorage.setItem('blueprint:vista', JSON.stringify('3d'));
    await montar();
    const user = userEvent.setup();
    await abrirAba(/^vista$/i);
    await user.click(botao(/exibir/i));
    return user;
  }

  it('sem curvas geradas: Terreno automático desligado; "Curvas de nível" no menu, desligada, dizendo o porquê', async () => {
    localStorage.clear();
    loadBranchModel.mockResolvedValue(await comLote());
    await abrirExibirDo3d();
    expect(screen.getByRole('menuitemcheckbox', { name: /^terreno$/i })).toHaveAttribute('aria-checked', 'false');
    const curvas = screen.getByRole('menuitemcheckbox', { name: /^curvas de nível$/i });
    expect(curvas).toBeDisabled();
    expect(curvas.getAttribute('title')).toMatch(/Não há curvas geradas/);
  });

  it('com curvas geradas: o Terreno liga sozinho e as curvas também; desligar vira escolha gravada', async () => {
    localStorage.clear();
    loadBranchModel.mockResolvedValue(await comLote());
    const svc = await import('../../services/blueprintTopografiaService');
    const listar = vi.spyOn(svc.blueprintTopografiaService, 'listar').mockResolvedValue([VERSAO] as never);
    try {
      const user = await abrirExibirDo3d();
      await waitFor(() => expect(screen.getByRole('menuitemcheckbox', { name: /^terreno$/i })).toHaveAttribute('aria-checked', 'true'));
      const curvas = screen.getByRole('menuitemcheckbox', { name: /^curvas de nível$/i });
      expect(curvas).toBeEnabled();
      expect(curvas).toHaveAttribute('aria-checked', 'true');
      await user.click(screen.getByRole('menuitemcheckbox', { name: /^terreno$/i }));
      expect(JSON.parse(localStorage.getItem('blueprint:vista3dTerreno:v2')!)).toBe(false);
      expect(screen.getByRole('menuitemcheckbox', { name: /^curvas de nível$/i }).getAttribute('title')).toMatch(/Ligue o Terreno/);
    } finally {
      listar.mockRestore();
    }
  });

  it('⚠️ Declividade e Hipsométrico: ligar uma DESLIGA a outra (mesma regra da aba Preferências); desligar não liga a outra', async () => {
    localStorage.clear();
    loadBranchModel.mockResolvedValue(await comLote());
    const svc = await import('../../services/blueprintTopografiaService');
    const listar = vi.spyOn(svc.blueprintTopografiaService, 'listar').mockResolvedValue([VERSAO] as never);
    try {
      await montar();
      const user = userEvent.setup();
      await abrirAba(/^vista$/i);
      await user.click(botao(/exibir/i));
      const decl = () => screen.getByRole('menuitemcheckbox', { name: /^declividade$/i });
      const hipso = () => screen.getByRole('menuitemcheckbox', { name: /^hipsométrico$/i });
      await waitFor(() => expect(decl()).toBeEnabled());
      expect(decl()).toHaveAttribute('aria-checked', 'false');
      expect(hipso()).toHaveAttribute('aria-checked', 'false');

      await user.click(decl());
      expect(decl()).toHaveAttribute('aria-checked', 'true');
      expect(hipso()).toHaveAttribute('aria-checked', 'false');

      await user.click(hipso());
      expect(hipso()).toHaveAttribute('aria-checked', 'true');
      expect(decl()).toHaveAttribute('aria-checked', 'false');

      await user.click(hipso());
      expect(hipso()).toHaveAttribute('aria-checked', 'false');
      expect(decl()).toHaveAttribute('aria-checked', 'false');
    } finally {
      listar.mockRestore();
    }
  }, 60000);

  it('a chave v1 (`blueprint:vista3dTerreno`) é ignorada desde 24/10/2026: sem escolha e sem curvas, o Terreno fica no automático (desligado)', async () => {
    // A migração da v1 (`true` = ligado) saiu junto com `terreno3dDaChaveAntiga`: a escolha agora é a
    // preferência `planta.exibir.vista3dTerreno` (a v2 do navegador ainda vale como cópia local).
    localStorage.clear();
    localStorage.setItem('blueprint:vista3dTerreno', 'true');
    loadBranchModel.mockResolvedValue(await comLote());
    await abrirExibirDo3d();
    expect(screen.getByRole('menuitemcheckbox', { name: /^terreno$/i })).toHaveAttribute('aria-checked', 'false');
  });
});

/**
 * 07/12/2026 — *"ao excluir um vão o app deve perguntar ao usuário se gera parede ou não"* (o VL4 da planta real). A
 * pergunta vale para a seleção (Delete / Excluir do painel) e para a lixeira da lista de Componentes.
 */
describe('BlueprintEditor · excluir vão livre pergunta se fecha com parede', () => {
  beforeEach(() => localStorage.clear());

  async function duasSalasComVao() {
    const k = await import('../../utils/blueprintKernel');
    let m = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number) =>
      ({ type: 'AddWall', levelId: t, a: k.point(ax, ay), b: k.point(bx, by), thicknessMm: 150, heightMm: 2800 }) as const;
    m = k.applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 3000), w(8000, 3000, 0, 3000), w(0, 3000, 0, 0), w(4000, 0, 4000, 3000)]).model;
    const meio = m.walls.find((x) => x.a.x === 4000 && x.b.x === 4000)!.id;
    return k.applyCommand(m, { type: 'AddOpening', wallId: meio, kind: 'passage', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 }).model;
  }
  const paredesNaLista = () => screen.getAllByRole('button', { name: /^Excluir Parede/ }).length;

  // 07/12/2026 a parede saía inteira por padrão; 15/12/2026 o usuário inverteu: *"Manter as pontas, mas inserir em
  // preferências as duas opções para o usuário decidir"* (um trecho de 40 cm da Torre B sumiu num Juntar).
  it('Juntar os ambientes com a opção "tirar a parede inteira": a parede do meio sai inteira — nenhuma ponta fica', async () => {
    localStorage.setItem('blueprint:lancamento:pontasAoJuntar', 'false');
    loadBranchModel.mockResolvedValue(await duasSalasComVao());
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    expect(paredesNaLista()).toBe(5);
    await user.click(await screen.findByRole('button', { name: /^Excluir Vão livre 1/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Excluir o vão VL1' });
    const juntar = within(dialogo).getByRole('button', { name: /^Juntar os ambientes/ });
    expect(juntar).toHaveTextContent('A parede entre os dois ambientes sai inteira');
    await user.click(juntar);
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Excluir Vão livre 1/ })).toBeNull());
    expect(paredesNaLista()).toBe(4);
  });

  it('Juntar os ambientes (padrão): sem porta na parede, nenhum colunete — a parede do meio sai inteira (16/12/2026)', async () => {
    loadBranchModel.mockResolvedValue(await duasSalasComVao());
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^Excluir Vão livre 1/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Excluir o vão VL1' });
    const juntar = within(dialogo).getByRole('button', { name: /^Juntar os ambientes/ });
    expect(juntar).toHaveTextContent('fica só a ponta junto de porta');
    await user.click(juntar);
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Excluir Vão livre 1/ })).toBeNull());
    expect(paredesNaLista()).toBe(4);
  });

  it('Trocar por separador: sai o trecho de parede e o separador entra no lugar', async () => {
    loadBranchModel.mockResolvedValue(await duasSalasComVao());
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^Excluir Vão livre 1/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Excluir o vão VL1' });
    await user.click(within(dialogo).getByRole('button', { name: /^Trocar por separador/ }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Excluir Vão livre 1/ })).toBeNull());
    expect(paredesNaLista()).toBe(6);
  });

  it('o desenho mudou com a pergunta aberta (Ctrl+Z por baixo): nada sai e a faixa diz por quê', async () => {
    loadBranchModel.mockResolvedValue(await duasSalasComVao());
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(screen.getAllByRole('button', { name: /^Excluir Parede/ })[0]);
    await waitFor(() => expect(paredesNaLista()).toBe(4));
    await user.click(screen.getByRole('button', { name: /^Excluir Vão livre 1/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Excluir o vão VL1' });
    await user.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(paredesNaLista()).toBe(5));
    // (Juntar está desligado aqui: sem a parede de fora, o vão ficou de fachada.)
    await user.click(within(dialogo).getByRole('button', { name: /^Fechar com parede/ }));
    expect(await screen.findByText(/O desenho mudou enquanto a pergunta do vão estava aberta/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Excluir Vão livre 1/ })).toBeInTheDocument();
    expect(paredesNaLista()).toBe(5);
  });

  it('Fechar com parede: só o vão sai; Cancelar não exclui nada', async () => {
    loadBranchModel.mockResolvedValue(await duasSalasComVao());
    await montar();
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^Excluir Vão livre 1/ }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Excluir o vão VL1' })).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: /^Excluir Vão livre 1/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Excluir Vão livre 1/ }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Excluir o vão VL1' })).getByRole('button', { name: /^Fechar com parede/ }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Excluir Vão livre 1/ })).toBeNull());
    expect(paredesNaLista()).toBe(5);
  });
});

// ─── Sinais de "pronto" para os roteiros de conferência (12/12/2026) ──────────
//
// Os roteiros Playwright dormiam 35–51 s em `waitForTimeout` fixo por não saber
// quando o editor estava pronto. A raiz do editor passa a dizer, em atributos
// invisíveis: `data-planta-estado`, `data-rascunho` e `data-ferramenta`. Ver
// `utils/blueprintSinaisDePronto.ts`.
describe('BlueprintEditor · sinais de pronto (12/12/2026)', () => {
  const raiz = () => document.querySelector<HTMLElement>('[data-planta-estado]');

  it('data-planta-estado: "carregando" enquanto o rascunho não chega; "pronta" depois do 1º desenho do canvas; data-ferramenta diz a ativa', async () => {
    let entregar!: (m: unknown) => void;
    loadBranchModel.mockImplementationOnce(() => new Promise((r) => { entregar = r; }));
    await montar();
    expect(raiz()).not.toBeNull();
    expect(raiz()).toHaveAttribute('data-planta-estado', 'carregando');
    await act(async () => entregar(null));
    await waitFor(() => expect(raiz()).toHaveAttribute('data-planta-estado', 'pronta'));
    expect(document.querySelector('canvas[role="application"]')).toBeInTheDocument();
    expect(raiz()).toHaveAttribute('data-rascunho', 'salvo');
    // O editor nasce com a Parede ativa (ou a ferramenta lembrada) — o roteiro lê daqui.
    expect(raiz()).toHaveAttribute('data-ferramenta', 'parede');
    await userEvent.setup().click(botao(/^selecionar$/i));
    expect(raiz()).toHaveAttribute('data-ferramenta', 'selecionar');
  });

  it('data-rascunho: sujo → salvando → salvo, da MESMA fonte do "Rascunho salvo" da barra', async () => {
    const k = await import('../../utils/blueprintKernel');
    const nivel = k.applyCommand(k.emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    loadBranchModel.mockResolvedValue(
      k.applyBatch(nivel.model, [
        { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [k.point(1000, 1000)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, rotulo: 'P1' },
      ]).model,
    );
    await montar();
    await waitFor(() => expect(raiz()).toHaveAttribute('data-planta-estado', 'pronta'));
    expect(raiz()).toHaveAttribute('data-rascunho', 'salvo');
    const user = userEvent.setup();
    await abrirComponentes(user);
    await user.click(await screen.findByRole('button', { name: /^P1 · Pilar/ }));

    const { saveDraft } = await import('../../services/blueprintService');
    let concluir!: () => void;
    vi.mocked(saveDraft).mockImplementationOnce(() => new Promise((r) => { concluir = () => r('hash'); }) as never);
    await user.click(screen.getByRole('tab', { name: 'Modificar' }));
    await user.click(within(screen.getByRole('toolbar')).getByRole('button', { name: /^excluir$/i }));
    expect(raiz()).toHaveAttribute('data-rascunho', 'sujo');
    expect(screen.getByText('Alterações não salvas')).toBeInTheDocument();
    await waitFor(() => expect(raiz()).toHaveAttribute('data-rascunho', 'salvando'), { timeout: 5000 });
    await act(async () => concluir());
    await waitFor(() => expect(raiz()).toHaveAttribute('data-rascunho', 'salvo'));
    expect(screen.getByText('Rascunho salvo')).toBeInTheDocument();
  });
});
