// hooks/useBlueprintEditor.ts
//
// Estado do editor de plantas (épico E3).
//
// Separa três coisas que costumam virar uma só e depois não se desemaranham:
//
//   • MODELO   — geometria canônica, só o kernel altera, sempre por comando.
//   • HISTÓRICO— pilha de estados para desfazer/refazer.
//   • RASCUNHO — o que está gravado no banco. Nem todo estado do histórico vira
//                rascunho: o autosave é debounced, senão cada gesto viraria uma
//                escrita.
//
// ADR-01 do PRD: o renderer não é o modelo. O canvas emite intenção
// ("adicionar parede daqui até ali"); quem valida e transforma é o kernel.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KERNEL_VERSION,
  KernelError,
  ModelHistory,
  type BlueprintModel,
  type Command,
  applyCommand,
  emptyModel,
  snapshotHash,
} from '../utils/blueprintKernel';
import {
  getBranch,
  loadBranchModel,
  getSnapshotIdentity,
  publishSnapshot,
  saveDraft,
} from '../services/blueprintService';
import { BlueprintRevisionConflict } from '../types/blueprint';
import { aplicarRemoto, type MensagemDeComando, type ResultadoRemoto } from '../utils/blueprintColaboracao';

/** Intervalo do autosave. RNF-004 exige reconhecimento em até 2 s. */
const AUTOSAVE_MS = 1500;

export type BlueprintTool =
  | 'selecionar'
  /**
   * MOVER A VISTA (17/09/2026: *"crie botão mover, mesma funcionalidade de
   * mover do botão direito do mouse"*). A mão do CAD: o botão esquerdo faz a
   * panorâmica que o direito e o do meio já fazem em qualquer ferramenta. Não
   * toca no modelo — é ferramenta só para quem não tem (ou não conhece) o
   * botão direito, como touchpad e caneta.
   */
  | 'mover'
  | 'parede'
  /** PAREDE CURVA (P2.12): três cliques — início, fim e um ponto por onde o arco passa. */
  | 'parede-curva'
  /** COBERTURA POR EXTRUSÃO (P2.13): dois cliques no EIXO em planta; o perfil vem da barra de opções. */
  | 'cobertura-extrusao'
  /** Contorno fechado de N lados iguais, criado num gesto só. */
  | 'poligono'
  /** Retângulo pelos dois cantos opostos — o gesto de fazer um cômodo. */
  | 'retangulo'
  | 'abertura'
  /**
   * Juntar duas pontas soltas num canto. NÃO desenha: leva cada ponta ao
   * cruzamento dos próprios eixos, movendo vértice. Por isso não tem prévia de
   * parede nova nem espessura própria — nada nasce, duas pontas se encontram.
   */
  | 'juntar'
  | 'calibrar'
  /** Formas MEDIDAS — afirmadas à mão, não derivadas do arranjo planar. */
  | 'medir-area'
  | 'medir-linha'
  | 'contar'
  /**
   * AMBIENTE COM UM CLIQUE (F2, 11/10/2026): passar o mouse realça o ambiente
   * fechado sob o cursor; clicar abre o nome dele na barra de opções. Não
   * desenha nada — o ambiente já existe (derivado das paredes e separadores);
   * a ferramenta só o nomeia (`NameSpace`).
   */
  | 'ambiente'
  /**
   * Contorno do LOTE. Os dois desenham limites (`Boundary`), não paredes — lote
   * é divisa jurídica, não construção, e não pode virar linha de alvenaria no
   * orçamento. A diferença entre eles é só o gesto e a prévia: `terreno` mostra
   * o lado de fechamento e a área se formando; `divisa` mostra só o lado em
   * curso. Os dois fecham voltando ao primeiro vértice.
   */
  | 'terreno'
  | 'divisa'
  /**
   * SEPARADOR DE AMBIENTE (F3, 11/10/2026): o gesto da `divisa`, sempre
   * `kind: 'DIVISA'` — linha sem material que reparte um espaço aberto (entrada
   * × sala) em dois ambientes. Não é parede: não entra no quantitativo.
   */
  | 'separador'
  /** CORTAR TRECHO (07/12/2026): dois cliques ao longo da parede selecionada; o trecho entre eles sai. */
  | 'cortar-trecho'
  /**
   * PERFIL altimétrico por linha desenhada (fase 4 da topografia). Cliques
   * encadeados como o terreno, mas NÃO cria entidade de kernel: a polilinha é
   * dado do mundo (vai para a premissa de terraplenagem), e o canvas só a
   * devolve ao editor ao terminar.
   */
  | 'perfil'
  /**
   * PLATÔ DESENHADO (25/11/2026, reel "Terrain Modification Tool"): cliques encadeados que FECHAM no 1º canto (ou
   * no duplo clique), sem entidade de kernel — o contorno vai para a premissa de terraplenagem (base DESENHADO).
   */
  | 'plato'
  /**
   * CONTORNO DE AMBIENTE (07/12/2026, tela Ambientes › Criar › Polígono de separadores): o gesto do platô — cliques
   * que FECHAM no 1º canto (ou no duplo clique) —, entregue em `onContornoDesenhado`. Quem grava decide o quê.
   */
  | 'contorno'
  /**
   * DRENAGEM traçada (fase 6 da topografia): polilinha no sentido do
   * escoamento, mesmo gesto do perfil; vira linha de drenagem na premissa.
   */
  | 'drenagem'
  /**
   * EIXO DE PROJETO de uma via (C2): polilinha com o mesmo gesto do perfil;
   * vira uma via de projeto (estacas, greide, seções, nota de serviço) em
   * `blueprint_study_vias` — dado de projeto geométrico, fora do kernel.
   * (`'eixo'` já é o eixo da malha estrutural.)
   */
  | 'eixo-via'
  /**
   * ESTRUTURA — pilar, viga, laje, estaca, bloco de coroamento, viga de
   * fundação.
   *
   * UM valor para os seis, e não seis valores. O tipo escolhido é estado da
   * BARRA (`tipoEstrutural` em `BlueprintEditor`), exatamente como
   * `tipoAbertura` já é para porta/janela/vão livre/correr — que também são
   * quatro coisas atrás de uma ferramenta só. Seis valores aqui obrigariam todo
   * `switch` de gesto no canvas a enumerá-los, e o sétimo tipo nasceria faltando
   * em metade deles.
   *
   * O gesto muda com a FORMA, não com o tipo: um clique no `PONTO`, dois na
   * `LINHA`, contorno que fecha na `AREA` — e a forma sai de `FORMA_ESTRUTURAL`,
   * que é fonte única.
   */
  | 'estrutural'
  /**
   * TELHADO — uma ÁGUA por gesto: o contorno em planta, que fecha voltando ao
   * primeiro vértice, exatamente como a laje. Inclinação, beiral e cota são
   * estado da BARRA e do painel, não da ferramenta (ver `Agua` em `model.ts`).
   */
  | 'telhado'
  /**
   * LINHA DE CORTE — dois cliques, como a viga. O que ela cria não é
   * construção: é o plano por onde a edificação será seccionada, e a marca
   * que aparece em planta. Por isso NÃO entra no menu Componentes.
   */
  | 'corte'
  /** F12: a câmera — dois cliques, posição e alvo. */
  | 'camera'
  /** EIXO da malha (E1.4): dois cliques, como o corte. */
  | 'eixo'
  /** GUARDA-CORPO / CORRIMÃO (E7.3): dois cliques, como o eixo; o tipo é estado da barra. */
  | 'guardacorpo'
  /** MURO (0.104.0): dois cliques. */
  | 'muro'
  /** TRECHO DE RODAPÉ (P2.21): dois cliques ao pé da parede; altura e item na barra/painel. */
  | 'rodape'
  /** ANOTAÇÃO (E8.1): texto (1 clique), leader (2), cota angular (3), linha e hachura (duplo clique fecha). */
  | 'anotacao'
  /**
   * ESCADA E RAMPA — polilinha do eixo, fechada com duplo clique. O tipo (escada
   * ou rampa) e a largura são estado da barra, como a inclinação do telhado.
   */
  | 'escada'
  /** GERAR ESCADA (F3, 16/12/2026): a caixa livre por dois cantos (ou duplo clique num ambiente retangular); o gerador propõe. */
  | 'gerar-escada'
  /** NÚCLEO VERTICAL (E2.4): shaft/elevador por dois cantos, como o retângulo. */
  | 'nucleo'
  /** SUB-REGIÃO DO TERRENO (P2.19): polígono com material de superfície; fecha voltando ao 1º vértice. */
  | 'subregiao'
  // LOTEAMENTO (B1)
  | 'quadra'
  | 'lote'
  | 'via'
  | 'area-publica'
  /** INCÊNDIO (E5.2): área de operação dos sprinklers — polígono, fecha no 1º vértice (Orto = retângulo). */
  | 'area-operacao'
  /** ESTUDO DE MASSA (M1): bloco volumétrico — polígono, fecha no 1º vértice (Orto = retângulo). */
  | 'bloco'
  /** VAGA DE GARAGEM (E2.5): um clique no centro; o tipo vem da barra. */
  | 'vaga'
  /** COMPONENTE (E7.1): mobiliário/louça/bancada, um clique no centro; o tipo vem do catálogo. */
  | 'componente'
  /**
   * INSTALAÇÕES — o TRECHO de rede, com dois cliques, como a viga.
   *
   * A disciplina é estado da BARRA (`disciplinaDeRede` em `BlueprintEditor`),
   * pela mesma razão que `estrutural` é uma ferramenta e não seis: quatro
   * valores aqui obrigariam todo `switch` de gesto do canvas a enumerá-los, e a
   * quinta disciplina — gás, incêndio — nasceria faltando em metade deles.
   *
   * ⚠️ Dois cliques NO MESMO PONTO é uma PRUMADA, e não um gesto inválido: as
   * duas cotas é que a definem. É o único lugar do editor onde repetir o ponto
   * cria alguma coisa, e é de propósito.
   */
  | 'rede'
  /** O TERMINAL — tomada, ponto de água, ralo. Um clique, como o pilar. */
  | 'terminal'
  /**
   * O QUADRO de distribuição. Um clique, como o terminal.
   *
   * Ferramenta própria, e não um `tipo` de terminal, porque ele é outra coisa:
   * o terminal CONSOME o circuito e o quadro o ORIGINA. Confundi-los faria uma
   * tomada poder ter circuitos pendurados nela.
   */
  | 'quadro';

export type SaveState = 'limpo' | 'pendente' | 'salvando' | 'salvo' | 'erro';

/**
 * O que mudou o desenho por último (07/12/2026): uma edição (inclui colar e a edição de outra pessoa), o Ctrl+Z ou
 * o Ctrl+Y. `seq` cresce a cada uma — duas iguais seguidas são dois passos. Quem guarda coisa FORA do desenho (os
 * usos da organização) acompanha o histórico por aqui, sem confundir "colei de volta" com "desfiz".
 */
export interface AcaoDoHistorico {
  tipo: 'EDITAR' | 'DESFAZER' | 'REFAZER';
  seq: number;
  /** O passo do histórico DEPOIS da ação (`ModelHistory.posicao`): diz se um Ctrl+Z voltou para antes de algo. */
  passo: number;
  /** Troca quando o histórico é recriado (carregar, "Recarregar do servidor"): passos de gerações diferentes não se comparam. */
  geracao: number;
}

/** Resultado de `tentarLote`: aplicou (com os ids criados) ou foi recusado (com a mensagem). */
export type ResultadoDoLote = { ok: true; criados: string[] } | { ok: false; erro: string };

export interface UseBlueprintEditor {
  model: BlueprintModel;
  loading: boolean;
  tool: BlueprintTool;
  setTool: (t: BlueprintTool) => void;
  /**
   * A seleção. Guarda ids HETEROGÊNEOS: parede, abertura ou medição — quem
   * consome desambigua por lookup, como sempre foi.
   */
  selectedIds: string[];
  setSelectedIds: (ids: string[]) => void;
  /**
   * A seleção quando ela tem exatamente UM item; `null` caso contrário.
   *
   * Derivado, não estado. É o que mantém intactas as operações de cardinalidade
   * 1 — painel da parede, dividir, unir, espessura, esticar: todas continuam
   * lendo um id só, e com N selecionados simplesmente somem da tela, em vez de
   * agirem sobre um item arbitrário do conjunto.
   */
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;

  /** Aplica um comando. Devolve os ids CRIADOS — vazio se o kernel recusou. */
  run: (command: Command) => string[];
  /** Vários comandos, UM passo de histórico. Devolve os ids criados no lote. */
  runBatch: (commands: Command[]) => string[];
  /**
   * O mesmo lote do `runBatch`, dizendo SE aplicou. `runBatch` devolve `[]` tanto na recusa quanto no
   * sucesso de um lote que não cria nada (atribuir unidade, mudar uso) — quem precisa distinguir usa este.
   */
  tentarLote: (commands: Command[]) => ResultadoDoLote;
  /**
   * PA5 do prédio automático: o lote JÁ APLICADO no Web Worker sobre o desenho de agora (`hashDaBase`) entra como UM
   * passo, sem reaplicar — as mesmas recusas, o autosave e a colaboração do `runBatch`. Base diferente: recusa.
   */
  runBatchPrevisto: (commands: Command[], hashDaBase: string, resultado: { model: BlueprintModel; diff: { created: string[] }; hash: string }) => string[];
  undo: () => void;
  redo: () => void;
  /** A última ação que mudou o desenho; `null` até a primeira. */
  ultimaAcaoDoHistorico: AcaoDoHistorico | null;
  canUndo: boolean;
  canRedo: boolean;

  saveState: SaveState;
  lastError: string | null;
  /** `true` quando o erro atual é conflito de revisão — a UI oferece recarregar. */
  hasConflict: boolean;
  clearError: () => void;
  reload: () => void;

  baseRevision: number;
  publishing: boolean;
  /** Devolve o id do snapshot publicado (`null` se não publicou). */
  publish: (notes?: string) => Promise<string | null>;
  publishedHash: string | null;
  /** A assinatura do desenho de agora (`snapshotHash`); `null` no estudo sem conteúdo. Quem precisar dela usa esta: no prédio grande cada uma custa 0,4 s. */
  hashDoDesenho: string | null;
  /**
   * Grava AGORA o rascunho que está esperando o debounce do autosave. Toda saída
   * do editor passa por aqui: ao desmontar, o temporizador é cancelado, e a
   * alteração feita nos últimos 1,5 s se perdia. `false` = a gravação falhou
   * (o estado vira 'erro') — quem ia sair deve ficar.
   */
  salvarPendente: () => Promise<boolean>;
  /** `true` quando há mudança não publicada em relação ao último snapshot. */
  dirtySincePublish: boolean;
  /**
   * MULTIUSUÁRIO (E10.1): aplica um lote vindo de OUTRA pessoa pelo canal —
   * sem passar pelos ganchos (não redifunde) e com idempotência por id de
   * mensagem. Devolve se aplicou e se o hash bateu com o do autor.
   */
  aplicarExterno: (msg: MensagemDeComando) => ResultadoRemoto;
}

/**
 * MULTIUSUÁRIO (E10.1): o editor pergunta ANTES de aplicar (trava de outra
 * pessoa? somente leitura?) e avisa DEPOIS (para difundir). Passados por
 * referência: a identidade da função não importa, só o valor atual.
 */
export interface GanchosDeColaboracao {
  /** Devolve a mensagem de recusa, ou `null` para deixar passar. */
  antesDeAplicar?: (comandos: Command[]) => string | null;
  /** Chamado com o lote aplicado e o hash resultante. */
  depoisDeAplicar?: (comandos: Command[], hashDepois: string) => void;
}

export function useBlueprintEditor(branchId: string | null, ganchos?: GanchosDeColaboracao): UseBlueprintEditor {
  const historyRef = useRef<ModelHistory>(new ModelHistory(emptyModel()));
  const ganchosRef = useRef<GanchosDeColaboracao | undefined>(ganchos);
  ganchosRef.current = ganchos;
  const [model, setModel] = useState<BlueprintModel>(historyRef.current.current);
  const [ultimaAcaoDoHistorico, setUltimaAcaoDoHistorico] = useState<AcaoDoHistorico | null>(null);
  const geracaoDoHistoricoRef = useRef(0);
  const marcarAcao = useCallback((tipo: AcaoDoHistorico['tipo']) => {
    const passo = historyRef.current.posicao;
    const geracao = geracaoDoHistoricoRef.current;
    setUltimaAcaoDoHistorico((a) => ({ tipo, seq: (a?.seq ?? 0) + 1, passo, geracao }));
  }, []);
  const [loading, setLoading] = useState(true);
  const [tool, setTool] = useState<BlueprintTool>('parede');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const setSelectedId = useCallback((id: string | null) => setSelectedIds(id ? [id] : []), []);

  const [saveState, setSaveState] = useState<SaveState>('limpo');
  const [lastError, setLastError] = useState<string | null>(null);
  const [baseRevision, setBaseRevision] = useState(0);
  const [publishing, setPublishing] = useState(false);
  const [publishedHash, setPublishedHash] = useState<string | null>(null);
  const [hasConflict, setHasConflict] = useState(false);
  const [recarga, setRecarga] = useState(0);

  const [, force] = useState(0);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** O modelo que o temporizador vai gravar — para `salvarPendente` gravar o mesmo, já. */
  const pendenteRef = useRef<BlueprintModel | null>(null);

  // ── Carregar ──────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelado = false;

    async function carregar() {
      if (!branchId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [carregado, branch] = await Promise.all([
          loadBranchModel(branchId),
          getBranch(branchId),
        ]);
        if (cancelado) return;

        // A referência do "já publicado" é o hash do SNAPSHOT, buscado do banco.
        //
        // DEFEITO REAL, encontrado em uso: aqui estava `snapshotHash(inicial)`,
        // e `inicial` é o RASCUNHO. O editor comparava o desenho consigo mesmo,
        // concluía "sem alterações" e DESABILITAVA o botão Publicar — deixando
        // o usuário sem nenhuma forma de publicar o que tinha desenhado, e ainda
        // afirmando que já estava publicado. Três paredes ficaram presas no
        // rascunho por causa desta linha.
        const publicado = branch?.parent_snapshot_id
          ? await getSnapshotIdentity(branch.parent_snapshot_id)
          : null;
        if (cancelado) return;

        // Planta sem nivel nao aceita parede — o kernel recusa. Criar o padrao
        // aqui, ANTES do historico existir, e o que impede que ele vire um passo
        // desfazivel: o usuario nunca pediu esse nivel, entao desfaze-lo nao faz
        // sentido. Quando isso era um comando, "Desfazer" numa planta nova
        // apagava o nivel, `levelId` virava nulo e desenhar parede passava a nao
        // fazer NADA, em silencio.
        let inicial = carregado ?? emptyModel();
        if (inicial.levels.length === 0) {
          inicial = applyCommand(inicial, {
            type: 'AddLevel',
            name: 'Térreo',
            elevationMm: 0,
            defaultHeightMm: 2800,
          }).model;
        }
        historyRef.current = new ModelHistory(inicial);
        geracaoDoHistoricoRef.current += 1;
        setModel(inicial);
        // Carregar (e o "Recarregar do servidor") troca o desenho sem ser Ctrl+Z/Ctrl+Y — e zera o histórico.
        marcarAcao('EDITAR');
        setBaseRevision(branch?.base_revision ?? 0);
        // Kernel diferente = hash INCOMPARÁVEL. O payload canônico mudou de
        // formato entre versões do kernel, então o hash gravado sob 0.2.0 nunca
        // vai bater com o que o 0.3.0 calcula, mesmo para a mesma geometria.
        //
        // Nesse caso o certo é `null` — "não sei se está publicado" — que deixa
        // o botão Publicar HABILITADO. Errar para o lado de oferecer publicar é
        // recuperável; errar para o lado de esconder o botão prende o trabalho
        // do usuário, que foi o defeito que isto corrige.
        setPublishedHash(
          publicado && publicado.kernel_version === KERNEL_VERSION ? publicado.hash : null,
        );
        setSaveState('limpo');
        setHasConflict(false);
      } catch (e) {
        if (!cancelado) setLastError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelado) setLoading(false);
      }
    }

    carregar();
    return () => {
      cancelado = true;
    };
  }, [branchId, recarga, marcarAcao]);

  // ── Autosave ──────────────────────────────────────────────────────────────
  const agendarAutosave = useCallback(
    (atual: BlueprintModel) => {
      if (!branchId) return;
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);

      setSaveState('pendente');
      pendenteRef.current = atual;
      autosaveTimer.current = setTimeout(async () => {
        autosaveTimer.current = null;
        pendenteRef.current = null;
        setSaveState('salvando');
        try {
          await saveDraft(branchId, atual);
          setSaveState('salvo');
        } catch (e) {
          setSaveState('erro');
          setLastError(e instanceof Error ? e.message : String(e));
        }
      }, AUTOSAVE_MS);
    },
    [branchId],
  );

  const salvarPendente = useCallback(async (): Promise<boolean> => {
    const pendente = pendenteRef.current;
    if (!branchId || !autosaveTimer.current || !pendente) return true;
    clearTimeout(autosaveTimer.current);
    autosaveTimer.current = null;
    pendenteRef.current = null;
    setSaveState('salvando');
    try {
      await saveDraft(branchId, pendente);
      setSaveState('salvo');
      return true;
    } catch (e) {
      setSaveState('erro');
      setLastError(e instanceof Error ? e.message : String(e));
      return false;
    }
  }, [branchId]);

  useEffect(
    () => () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    },
    [],
  );

  // ── Comandos ──────────────────────────────────────────────────────────────
  //
  // O RETORNO É OS IDS CRIADOS, e isso não é conveniência.
  //
  // Quem precisa do id do que acabou de criar não pode ler `model` depois de
  // chamar: `model` é estado de React e, dentro do mesmo tratador de evento, ele
  // ainda é o modelo ANTERIOR. Foi assim que "fechar vão com porta" ficou sem
  // porta — a parede era criada, a leitura seguinte devolvia `undefined` e o
  // comando da abertura simplesmente não acontecia, sem erro nenhum na tela.
  const tentar = useCallback(
    (comandos: Command[], executar: () => { model: BlueprintModel; diff: { created: string[] }; hash: string }): ResultadoDoLote => {
      // MULTIUSUÁRIO: trava de outra pessoa ou somente leitura recusam ANTES do kernel.
      const recusa = ganchosRef.current?.antesDeAplicar?.(comandos) ?? null;
      if (recusa) {
        setLastError(recusa);
        force((n) => n + 1);
        return { ok: false, erro: recusa };
      }
      try {
        const resultado = executar();
        setModel(resultado.model);
        marcarAcao('EDITAR');
        setLastError(null);
        agendarAutosave(resultado.model);
        force((n) => n + 1);
        ganchosRef.current?.depoisDeAplicar?.(comandos, resultado.hash);
        return { ok: true, criados: resultado.diff.created };
      } catch (e) {
        // KernelError é recusa esperada (parede degenerada, abertura fora da
        // parede). Vira mensagem, não quebra a tela.
        const erro = e instanceof KernelError ? e.message : e instanceof Error ? e.message : String(e);
        setLastError(erro);
        force((n) => n + 1);
        return { ok: false, erro };
      }
    },
    [agendarAutosave, marcarAcao],
  );
  const aplicar = useCallback(
    (comandos: Command[], executar: () => { model: BlueprintModel; diff: { created: string[] }; hash: string }): string[] => {
      const r = tentar(comandos, executar);
      return r.ok ? r.criados : [];
    },
    [tentar],
  );

  const run = useCallback(
    (command: Command) => aplicar([command], () => historyRef.current.apply(command)),
    [aplicar],
  );

  const runBatch = useCallback(
    (commands: Command[]) =>
      commands.length === 0 ? [] : aplicar(commands, () => historyRef.current.applyMany(commands)),
    [aplicar],
  );

  const tentarLote = useCallback(
    (commands: Command[]): ResultadoDoLote =>
      commands.length === 0 ? { ok: true, criados: [] } : tentar(commands, () => historyRef.current.applyMany(commands)),
    [tentar],
  );

  const runBatchPrevisto = useCallback(
    (commands: Command[], hashDaBase: string, resultado: { model: BlueprintModel; diff: { created: string[] }; hash: string }) =>
      commands.length === 0 ? [] : aplicar(commands, () => historyRef.current.applyPrecomputed(hashDaBase, { model: resultado.model, diff: { created: resultado.diff.created, updated: [], deleted: [], ancestry: {} }, hash: resultado.hash })),
    [aplicar],
  );

  const aplicarExterno = useCallback(
    (msg: MensagemDeComando): ResultadoRemoto => {
      const r = aplicarRemoto(historyRef.current, msg);
      const atual = historyRef.current.current;
      setModel(atual);
      marcarAcao('EDITAR');
      agendarAutosave(atual);
      force((n) => n + 1);
      return r;
    },
    [agendarAutosave, marcarAcao],
  );

  const undo = useCallback(() => {
    if (!historyRef.current.canUndo) return;
    const atual = historyRef.current.undo();
    setModel(atual);
    marcarAcao('DESFAZER');
    setSelectedIds([]);
    agendarAutosave(atual);
    force((n) => n + 1);
  }, [agendarAutosave, marcarAcao]);

  const redo = useCallback(() => {
    if (!historyRef.current.canRedo) return;
    const atual = historyRef.current.redo();
    setModel(atual);
    marcarAcao('REFAZER');
    setSelectedIds([]);
    agendarAutosave(atual);
    force((n) => n + 1);
  }, [agendarAutosave, marcarAcao]);

  // ── Publicar ──────────────────────────────────────────────────────────────
  const publish = useCallback(
    async (notes?: string): Promise<string | null> => {
      if (!branchId) return null;
      setPublishing(true);
      setLastError(null);

      // Escrever o rascunho antes de publicar evita perder o que ainda estava
      // no debounce se a publicação falhar.
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
      autosaveTimer.current = null;
      pendenteRef.current = null;

      try {
        await saveDraft(branchId, model);
        const snapshotId = await publishSnapshot({ branchId, baseRevision, model, notes });

        const branch = await getBranch(branchId);
        setBaseRevision(branch?.base_revision ?? baseRevision + 1);
        setPublishedHash(snapshotHash(model));
        setSaveState('salvo');
        return snapshotId;
      } catch (e) {
        if (e instanceof BlueprintRevisionConflict) {
          setHasConflict(true);
          setLastError(
            `${e.message} Outra pessoa publicou neste estudo enquanto você editava.`,
          );
        } else {
          setLastError(e instanceof Error ? e.message : String(e));
        }
        return null;
      } finally {
        setPublishing(false);
      }
    },
    [branchId, baseRevision, model],
  );

  // "Há o que publicar": desenho (paredes, divisas) OU o que o estudo SEM desenho tem — unidades e
  // ambientes declarados (Áreas NBR 12721, 14/10/2026). Sem isso, o estudo criado a partir do
  // Empreendimento nunca liberava "Publicar versão" e, portanto, nunca chegava à aprovação.
  // Uma vez por DESENHO, e não por redesenho da tela (19/12/2026): no prédio de 12 andares cada zoom e cada seleção pagava 0,4 s.
  const hashDoDesenho = useMemo(() => {
    const temConteudo = model.walls.length || model.boundaries.length || (model.unidades ?? []).length || (model.ambientesDeclarados ?? []).length;
    return temConteudo ? snapshotHash(model) : null;
  }, [model]);

  return {
    model,
    loading,
    tool,
    setTool,
    selectedIds,
    setSelectedIds,
    selectedId,
    setSelectedId,
    run,
    runBatch,
    tentarLote,
    runBatchPrevisto,
    undo,
    redo,
    ultimaAcaoDoHistorico,
    canUndo: historyRef.current.canUndo,
    canRedo: historyRef.current.canRedo,
    saveState,
    lastError,
    hasConflict,
    clearError: () => {
      setLastError(null);
      setHasConflict(false);
    },
    // Recarrega do banco. Descarta o que estava em edição — por isso a UI só
    // oferece isso no conflito, onde continuar editando por cima do desatualizado
    // é que seria o caminho perigoso.
    reload: () => {
      setHasConflict(false);
      setLastError(null);
      setRecarga((n) => n + 1);
    },
    baseRevision,
    publishing,
    publish,
    publishedHash,
    hashDoDesenho,
    salvarPendente,
    dirtySincePublish: hashDoDesenho !== null && hashDoDesenho !== publishedHash,
    aplicarExterno,
  };
}
