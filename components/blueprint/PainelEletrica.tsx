import React, { useMemo, useState } from 'react';
import { UNIDADE_DE_POTENCIA } from '../../utils/blueprintRede';
import { AlertTriangle, Crosshair, Plus, Zap } from 'lucide-react';
import SecaoTitulo from '../ui/SecaoTitulo';
import type { BlueprintModel, Command, CurvaDoDisjuntor, DispositivoDPS, DRDoQuadro, FaseDoCircuito, LigacaoDoCircuito, ObjectId, TipoDeQuadro } from '../../utils/blueprintKernel';
import { CURVAS_DO_DISJUNTOR, drDoCircuito, drsDoQuadro, rotuloDoDR } from '../../utils/blueprintKernel';
import { sugerirDRs } from '../../utils/blueprintNbr5410';
import { entradaDoQuadro } from '../../utils/blueprintEntradaDeEnergia';
import { LIGACOES_DO_CIRCUITO, SECOES_NOMINAIS_DE_CONDUTOR_MM2, composicaoDaRede, condutoresDoCircuito, quadroDeCargas, secoesDosCondutores } from '../../utils/blueprintKernel';
import {
  HIPOTESES_PADRAO,
  SERIE_COMERCIAL_DE_DISJUNTORES_A,
  preDimensionarCircuito,
  preDimensionarQuadroCompleto,
  sugerirInDoDR,
  sugerirDPS,
  sugerirCurva,
  ROTULO_DA_EXPOSICAO,
  type HipotesesEletricas,
  type PreDimensionamentoDoCircuito,
} from '../../utils/blueprintEletricaDimensionamento';
import { HipotesesDoPreDimensionamento, LinhaPreDimensionamento } from './PainelPreDimensionamento';
import PainelQuadroAlimentador from './PainelQuadroAlimentador';
import { usePersistedState } from '../ui/TableUtils';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { TabsBar, type TabsBarItem } from '../ui/TabsBar';
import ActionIconButton from '../ui/ActionIconButton';
import { pontosAPreencher } from '../../utils/blueprintPotenciaPadrao';
import { opcoesDeFase } from '../../utils/blueprintFasesEletricas';
import { planoDeBalanceamento } from '../../utils/blueprintBalanceamento';
import { centroDeCargas, comandosParaOCentro, trechosNoQuadro } from '../../utils/blueprintCentroDeCargas';
import LinhaCentroDeCargas from './LinhaCentroDeCargas';
import { proximoNumeroDeCircuito, renumerarCircuitos } from '../../utils/blueprintCircuitosAutomaticos';
import { comandosDoModelo, pendenciasDoComando } from '../../utils/blueprintComandos';
import { ROTULO_DO_INTERRUPTOR } from '../../utils/blueprintRede';
import {
  CRITERIOS_DE_AGRUPAMENTO,
  CRITERIO_SUGERIDO,
  ROTULO_DO_CRITERIO,
  agruparPontos,
  type CriterioDeAgrupamento,
} from '../../utils/blueprintAgrupamentoDePontos';

/**
 * O painel de ELÉTRICA — quadros, circuitos e o quadro de cargas.
 *
 * ─── ⚠️ O QUE ESTA TELA NÃO FAZ, E É DECISÃO ────────────────────────────────
 *
 * Ela não sugere disjuntor, não calcula seção de fio e não aplica fator de
 * demanda normativo. Tudo o que aparece aqui foi DECLARADO por alguém, e o que
 * a tela faz é somar e contar.
 *
 * A fronteira é fina e por isso está escrita: um número "sugerido" numa tela
 * vira decisão de projeto na cabeça de quem lê, e projeto elétrico tem norma,
 * responsabilidade técnica e ART atrás. Somar é registro; decidir é projeto.
 *
 * ─── ⚠️ E ELA MOSTRA O QUE FALTA, NÃO SÓ O QUE HÁ ───────────────────────────
 *
 * Ponto sem circuito e ponto sem potência aparecem em destaque. Uma soma que
 * esconde os pontos que não entraram nela parece completa — e é a pior espécie
 * de erro, porque o número sai plausível.
 *
 * ─── A FORMA (15/09/2026) ───────────────────────────────────────────────────
 *
 * Pedido: *"transformar Quadro de cargas e NBR 5410 em tabela e aplicar o
 * padrão ui_ux_guia_unificado.md no toolbar de abas + botão de ajuste de
 * colunas"*. A tela é `TabsBar` (§19.1) + `StandardTable` (§5.2 toolbar
 * acoplada com busca, engrenagem de colunas e autofit §6.1.2), como as
 * tabelas de RH e o Extrato:
 *
 *  - **Circuitos** — UMA tabela para todos os quadros (coluna Quadro + filtro
 *    por quadro na toolbar), uma linha por circuito com os campos DECLARADOS
 *    editáveis na célula e o pré-dimensionamento numa coluna própria;
 *  - **Pontos fora de circuito** — a pendência, com a contagem no badge da
 *    aba e a lista agrupada para ligar dali mesmo;
 *  - **Quadros** — a alimentação de cada quadro (F6);
 *  - **Conferência NBR 5410** — as regras, montadas por quem tem o estudo
 *    (`conferenciaSlot`), com faltas + avisos no badge;
 *  - **Hipóteses** — as do pré-dimensionamento.
 *
 * "Novo circuito" é a ação primária (§17) no slot da barra de abas.
 */
export type AbaDoQuadroDeCargas = 'circuitos' | 'pontos' | 'quadros' | 'comandos' | 'conferencia' | 'hipoteses';

/** Uma linha da aba Comandos (E2.1): a relação interruptor ↔ luz derivada das letras. */
interface LinhaDeComando {
  chave: string;
  letra: string;
  pavimento: string;
  global: boolean;
  interruptores: number;
  luzes: number;
  variantes: string;
  pendencias: string;
  ids: string[];
}

const COLUNAS_DE_COMANDO: StandardTableColumn[] = [
  { key: 'letra', label: 'Comando', width: 96 },
  { key: 'pavimento', label: 'Pavimento', width: 160 },
  { key: 'interruptores', label: 'Interruptores', width: 110, align: 'right' },
  { key: 'variantes', label: 'Variantes', width: 200 },
  { key: 'luzes', label: 'Luzes', width: 80, align: 'right' },
  { key: 'pendencias', label: 'Pendências', width: 220 },
];

/** Uma linha da tabela: o circuito do quadro de cargas + o que o kernel guarda + o pré-dim. */
interface LinhaDeCircuito {
  circuitoId: ObjectId;
  quadroId: ObjectId;
  quadroNome: string;
  nome: string;
  tipo: string | null;
  /** E4.1: circuito de reserva. */
  reserva: boolean;
  tensaoV: number | null;
  ligacao: LigacaoDoCircuito;
  /** A fase declarada (R/S/T) — só faz sentido em F-N dentro de quadro trifásico. */
  fase: FaseDoCircuito | null;
  /** E3.1: o DR que protege o circuito (peça, ou legado do `protecaoDR`); os DRs do quadro para o seletor. */
  dr: DRDoQuadro | null;
  drsDoQuadro: DRDoQuadro[];
  /** In de DR que o catálogo sugere para um DR individual novo (≥ disjuntor declarado/sugerido). */
  drInSugeridoA: number | null;
  disjuntorA: number | null;
  /** E3.3: curva declarada (`null` = a sugerida, que `curvaSugerida` mostra). */
  curva: CurvaDoDisjuntor | null;
  curvaSugerida: CurvaDoDisjuntor;
  secaoMm2: number | null;
  /** E2.3: declarados; `null` = a conta da norma, que `neutroDerivadoMm2`/`peDerivadoMm2` mostram. */
  secaoNeutroMm2: number | null;
  secaoPeMm2: number | null;
  neutroDerivadoMm2: number | null;
  peDerivadoMm2: number | null;
  /** E2.4: "F+N+T 2,5 mm² (PE 2,5) · 2 comandos" — o texto do quadro de cargas. */
  condutores: string;
  pontos: number;
  pontosSemPotencia: number;
  potenciaW: number;
  predim: PreDimensionamentoDoCircuito | null;
}

/**
 * Larguras iniciais somam ~1230 px com um quadro só — a largura útil da tela
 * (§6.1; o autofit ajusta). ⚠️ Cada célula tem `px-6` (48 px): um campo numérico
 * precisa de ~50 px livres para "220" não sair cortado — daí 100 nas colunas de
 * número, medido no app (15/09/2026). A coluna Quadro só entra com 2+ quadros.
 */
const COLUNA_QUADRO: StandardTableColumn = { key: 'quadroNome', label: 'Quadro', width: 88 };
const COLUNAS_DE_CIRCUITO: StandardTableColumn[] = [
  { key: 'nome', label: 'Circuito', width: 160 },
  // E0.2 (29/09/2026): a DESCRIÇÃO (`Circuito.tipo`, texto livre) já existia no
  // modelo e não tinha coluna; a FASE só aparecia na aba Quadros.
  { key: 'tipo', label: 'Descrição', width: 160 },
  // E4.1: reserva — posição prevista sem ponto; conta no quadro e no unifilar.
  { key: 'reserva', label: 'Reserva', width: 72, align: 'center' },
  { key: 'tensaoV', label: 'Tensão (V)', width: 100, align: 'right' },
  { key: 'ligacao', label: 'Ligação', width: 124 },
  { key: 'fase', label: 'Fase', width: 64, align: 'center' },
  // E3.1: o DR é PEÇA do quadro — a célula escolhe qual DR protege o circuito (ou cria um individual de 30 mA).
  { key: 'protecaoDR', label: 'DR', width: 150 },
  { key: 'disjuntorA', label: 'Disjuntor (A)', width: 100, align: 'right' },
  // E3.3: a curva do disjuntor — em branco vale a sugerida (C; D com motor), e a célula diz.
  { key: 'curva', label: 'Curva', width: 96 },
  { key: 'secaoMm2', label: 'Seção (mm²)', width: 100, align: 'right' },
  // E2.3: neutro e PE — em branco vale a norma (neutro = fase; PE pela Tab. 58), e a célula diz o valor.
  { key: 'secaoNeutroMm2', label: 'Neutro (mm²)', width: 108, align: 'right' },
  { key: 'secaoPeMm2', label: 'PE (mm²)', width: 108, align: 'right' },
  // E2.4: o que sai do quadro por este circuito, pela fiação derivada — "F+N+T 2,5 mm² · 2 comandos".
  { key: 'condutores', label: 'Condutores', width: 190 },
  { key: 'pontos', label: 'Pontos', width: 72, align: 'right' },
  { key: 'potenciaW', label: `Carga (${UNIDADE_DE_POTENCIA})`, width: 92, align: 'right' },
  { key: 'predim', label: 'Pré-dimensionamento NBR 5410', width: 270, sortable: false },
];
const COLUNAS_COM_QUADRO: StandardTableColumn[] = [COLUNA_QUADRO, ...COLUNAS_DE_CIRCUITO];

const CAMPO_NA_CELULA =
  'w-full min-w-0 rounded border border-transparent bg-transparent px-1 py-0.5 text-sm hover:border-slate-300 focus:border-slate-400';

export default function PainelEletrica({
  model,
  onAddCircuito,
  onCircuitoProps,
  onDR,
  onSelecionar,
  onLigarAoCircuito,
  onCriarCircuitoELigar,
  onExcluirCircuito,
  onAceitarSugeridas,
  onPreencherPotencias,
  hipoteses = HIPOTESES_PADRAO,
  onHipoteses,
  onQuadroProps,
  onRenumerarCircuitos,
  executivoSlot,
  conferenciaSlot,
  conferenciaPendencias,
  centroDeCargasNaPlanta = null,
  onCentroDeCargasNaPlanta,
}: {
  model: BlueprintModel;
  onAddCircuito: (quadroId: ObjectId, nome: string) => void;
  /**
   * Renumera C1…Cn por quadro, na ordem atual (E0.2). Recebe o quadro do
   * filtro, ou null para todos. O editor roda `renumerarCircuitos` num lote.
   */
  onRenumerarCircuitos?: (quadroId: ObjectId | null) => void;
  onCircuitoProps: (
    circuitoId: ObjectId,
    campos: {
      /** Mover para outro quadro (E0.2). */
      quadroId?: ObjectId;
      /** E2.3: neutro e PE declarados; `null` volta à norma. */
      secaoNeutroMm2?: number | null;
      secaoPeMm2?: number | null;
      nome?: string;
      tipo?: string | null;
      tensaoV?: number | null;
      disjuntorA?: number | null;
      secaoMm2?: number | null;
      ligacao?: LigacaoDoCircuito | null;
      protecaoDR?: boolean | null;
      fase?: FaseDoCircuito | null;
      /** E3.3: curva do disjuntor; `null` volta à sugerida. */
      curva?: CurvaDoDisjuntor | null;
      /** E4.1: circuito de reserva. */
      reserva?: boolean | null;
    },
  ) => void;
  /**
   * E3.1: grava DRs (AddDR / SetDRProps / DeleteDR) num lote — um passo de
   * undo. Sem ele, a coluna DR cai no legado `protecaoDR` do circuito.
   */
  onDR?: (comandos: Command[]) => void;
  /**
   * E6.2: qual centro de cargas está marcado na planta (id do quadro; 'TODOS'
   * sem quadro; null nenhum) e quem marca/desmarca. "Levar ao centro" é um lote
   * pelo mesmo `onDR` (o `runBatch` do editor). Sem os dois, a linha não aparece.
   */
  centroDeCargasNaPlanta?: ObjectId | 'TODOS' | null;
  onCentroDeCargasNaPlanta?: (alvo: ObjectId | 'TODOS' | null) => void;
  /** Hipóteses do pré-dimensionamento — ver `HipotesesEletricas`. */
  hipoteses?: HipotesesEletricas;
  onHipoteses?: (h: HipotesesEletricas) => void;
  /** F6: a alimentação do quadro (ligação, tensão, metros até a origem) — declarações. */
  onQuadroProps?: (
    quadroId: ObjectId,
    campos: { ligacao?: LigacaoDoCircuito | null; tensaoV?: number | null; alimentadorM?: number | null; dps?: DispositivoDPS | null; icnKa?: number | null; tipo?: TipoDeQuadro | null; quadroPaiId?: ObjectId | null; unidadeId?: ObjectId | null },
  ) => void;
  /** F7: o projeto executivo elétrico com ART, montado por quem tem o estudo em mãos. */
  executivoSlot?: React.ReactNode;
  /** A conferência NBR 5410 (aba própria), montada por quem tem o estudo e o pavimento. */
  conferenciaSlot?: React.ReactNode;
  /** O que vai no badge da aba de conferência. */
  conferenciaPendencias?: { faltas: number; avisos: number };
  onSelecionar?: (id: string) => void;
  /** Liga um ponto solto a um circuito, direto daqui. */
  onLigarAoCircuito?: (terminalId: ObjectId, circuitoId: ObjectId) => void;
  /**
   * Exclui um circuito (14/09/2026: "como exclui circuito do quadro de
   * cargas?" — não havia como). Os pontos e eletrodutos dele ficam SEM
   * circuito, não são apagados; quem confirma é o editor, que conhece a
   * contagem e o `useConfirm`.
   */
  onExcluirCircuito?: (circuitoId: ObjectId) => void;
  /**
   * "Criar novo…" no seletor (13/09/2026): cria o circuito no quadro e já liga
   * os pontos, sem ir ao quadro de cargas criar antes. Quem implementa é o
   * editor (o id do circuito novo só existe depois do comando).
   */
  onCriarCircuitoELigar?: (quadroId: ObjectId, nome: string, terminalIds: ObjectId[]) => void;
  /** Tira a marca de SUGERIDA de todos os pontos — "onde estão está bom". */
  onAceitarSugeridas?: () => void;
  /**
   * Preenche a potência da NBR 5410 nos pontos que estão SEM potência (os
   * criados antes do padrão de 13/09/2026). Nunca sobrescreve o declarado.
   */
  onPreencherPotencias?: () => void;
}) {
  const cargas = quadroDeCargas(model);
  /** A aba aberta. Estado local: a tela nasce em Circuitos a cada abertura. */
  const [aba, setAba] = useState<AbaDoQuadroDeCargas>('circuitos');
  /** Filtro por quadro na toolbar da tabela ('' = todos). */
  const [quadroFiltro, setQuadroFiltro] = useState<ObjectId | ''>('');
  /**
   * COMO a lista de pontos fora de circuito se agrupa (13/09/2026). Escolha
   * do usuário, persistida; "ambiente" é a sugestão — é como um projeto
   * elétrico se lê (cômodo a cômodo), e é a divisão que a NBR 5410 usa.
   */
  const [agrupamento, setAgrupamento] = usePersistedState<CriterioDeAgrupamento>(
    'blueprint:agruparPontosSoltos',
    CRITERIO_SUGERIDO,
  );
  const gruposDeSoltos = agruparPontos(model, cargas.soltos, agrupamento);
  /**
   * A POTÊNCIA de cada ponto solto (13/09/2026: "incluir coluna com Potência
   * (VA), já que cada ponto vem com VA definido por padrão pela NBR 5410").
   * Lida do terminal, nunca somada em silêncio: ponto sem potência mostra "—"
   * e o grupo diz quantos ficaram fora da soma.
   */
  const potenciaDoPonto = new Map((model.terminais ?? []).map((t) => [t.id, t.potenciaW ?? null]));
  const somaDoGrupo = (itens: readonly { terminalId: string }[]) => {
    let soma = 0;
    let sem = 0;
    for (const s of itens) {
      const p = potenciaDoPonto.get(s.terminalId) ?? null;
      if (p == null) sem++;
      else soma += p;
    }
    return { soma, sem };
  };
  const va = (n: number) => `${n.toLocaleString('pt-BR')} ${UNIDADE_DE_POTENCIA}`;
  /**
   * Quantos pontos a norma sabe valorar e estão sem potência — o LEGADO
   * ("verifique por que alguns pontos não têm potência", 13/09/2026: eram
   * anteriores ao padrão). O botão preenche todos de uma vez.
   */
  const semPotenciaPreenchivel = pontosAPreencher(model, null);
  const botaoPreencher =
    onPreencherPotencias && semPotenciaPreenchivel > 0 ? (
      <button
        type="button"
        onClick={onPreencherPotencias}
        title="Tomadas e luzes sem potência recebem o padrão da NBR 5410 (100/600 VA; luz pelo mínimo do cômodo), e tomadas de banheiro/cozinha abaixo de 600 VA sobem ao mínimo enquanto houver vaga nos três pontos. O resto não é tocado."
        className="rounded border border-amber-400 bg-white px-1.5 py-0.5 text-sm font-medium text-amber-800 hover:bg-amber-100"
      >
        Preencher potência pela norma ({semPotenciaPreenchivel})
      </button>
    ) : null;
  /**
   * O mini-formulário de "Criar novo…" — para QUAIS pontos e com que nome
   * sugerido. Um só de cada vez: abrir outro fecha o anterior. Com
   * `terminalIds` vazio é o "Novo circuito" da barra de abas: cria sem ligar.
   */
  const [criando, setCriando] = useState<{ terminalIds: ObjectId[]; sugestao: string } | null>(null);
  const quadros = model.quadros ?? [];
  /** "C3", ou "C3 — Ambiente 1" quando é o grupo inteiro: o próximo número livre no quadro. */
  const nomeSugerido = (quadroId: ObjectId | undefined, sufixo: string | null) => {
    // A mesma conta dos Circuitos automáticos — os dois caminhos numeram igual.
    const n = proximoNumeroDeCircuito(model, quadroId ?? null);
    return sufixo ? `C${n} — ${sufixo}` : `C${n}`;
  };
  const NOVO = '__novo__';
  /** Só há o que criar com um quadro para o circuito nascer e alguém para criá-lo. */
  const podeCriar = quadros.length > 0 && !!onCriarCircuitoELigar;
  const mesmosIds = (a: readonly ObjectId[], b: readonly ObjectId[]) =>
    a.length === b.length && a.every((id, i) => id === b[i]);
  // ⚠️ A pendência das SUGERIDAS aparece com ou sem quadro: são pontos que o
  // sistema pôs e ninguém confirmou. Ver `Terminal.sugerida`.
  const sugeridas = (model.terminais ?? []).filter((t) => t.sugerida).length;
  const avisoSugeridas =
    sugeridas > 0 ? (
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-blue-700">
        <span>
          <strong>{sugeridas}</strong> {sugeridas === 1 ? 'tomada sugerida' : 'tomadas sugeridas'} pelo
          sistema {sugeridas === 1 ? 'aguarda' : 'aguardam'} posição — mover confirma.
        </span>
        {onAceitarSugeridas && (
          <button
            type="button"
            onClick={onAceitarSugeridas}
            title="Confirma todas onde estão — a marca de sugerida some"
            className="rounded border border-blue-300 bg-white px-1.5 py-0.5 text-sm font-medium text-blue-700 hover:bg-blue-50"
          >
            Aceitar todas
          </button>
        )}
      </p>
    ) : null;

  /**
   * As LINHAS da tabela — todos os circuitos de todos os quadros. Memoizado
   * pela identidade: o `StandardTable` ordena e busca em cima deste array.
   */
  // E2.4: a fiação derivada, uma vez por modelo — para contar os comandos de cada circuito.
  const fiacao = useMemo(() => composicaoDaRede(model), [model]);
  const linhas = useMemo<LinhaDeCircuito[]>(() => {
    const porId = new Map((model.circuitos ?? []).map((c) => [c.id, c]));
    return cargas.quadros.flatMap((q) =>
      q.circuitos.map((c) => {
        const circuito = porId.get(c.circuitoId) ?? null;
        return {
          circuitoId: c.circuitoId,
          quadroId: q.quadroId,
          quadroNome: q.nome,
          nome: c.nome,
          tipo: circuito?.tipo ?? null,
          reserva: circuito?.reserva === true,
          tensaoV: c.tensaoV ?? null,
          ligacao: circuito?.ligacao ?? 'FN',
          fase: circuito?.fase ?? null,
          dr: circuito ? drDoCircuito(model, circuito) : null,
          drsDoQuadro: drsDoQuadro(model, q.quadroId),
          drInSugeridoA: (() => {
            const predim = circuito ? preDimensionarCircuito(model, circuito, hipoteses) : null;
            const inDisj = c.disjuntorA ?? predim?.disjuntorSugeridoA ?? null;
            return inDisj != null ? sugerirInDoDR(inDisj, hipoteses.catalogoDeDrA) : null;
          })(),
          disjuntorA: c.disjuntorA ?? null,
          curva: circuito?.curva ?? null,
          curvaSugerida: sugerirCurva((model.terminais ?? []).filter((t) => t.circuitoId === c.circuitoId)),
          secaoMm2: c.secaoMm2 ?? null,
          secaoNeutroMm2: circuito?.secaoNeutroMm2 ?? null,
          secaoPeMm2: circuito?.secaoPeMm2 ?? null,
          ...(() => {
            const predim = circuito ? preDimensionarCircuito(model, circuito, hipoteses) : null;
            const fase = c.secaoMm2 ?? predim?.secaoCalculada?.secaoMm2 ?? null;
            const sec = secoesDosCondutores(circuito ?? {}, fase);
            return {
              neutroDerivadoMm2: sec.neutroMm2,
              peDerivadoMm2: sec.peMm2,
              condutores: circuito ? condutoresDoCircuito(circuito, fase, fiacao).texto : '—',
            };
          })(),
          pontos: c.pontos,
          pontosSemPotencia: c.pontosSemPotencia,
          potenciaW: c.potenciaW,
          predim: circuito ? preDimensionarCircuito(model, circuito, hipoteses) : null,
        };
      }),
    );
  }, [model, cargas, hipoteses, fiacao]);
  const linhasVisiveis = useMemo(
    () => (quadroFiltro ? linhas.filter((l) => l.quadroId === quadroFiltro) : linhas),
    [linhas, quadroFiltro],
  );
  const totais = useMemo(
    () =>
      linhasVisiveis.reduce(
        (t, l) => ({
          pontos: t.pontos + l.pontos,
          potenciaW: t.potenciaW + l.potenciaW,
          semPotencia: t.semPotencia + l.pontosSemPotencia,
        }),
        { pontos: 0, potenciaW: 0, semPotencia: 0 },
      ),
    [linhasVisiveis],
  );

  /**
   * SEM QUADRO: a aba Circuitos explica onde criar um — e as outras abas
   * continuam (a conferência de ambientes e os pontos soltos não dependem de
   * quadro). ⚠️ Os pontos soltos aparecem AQUI TAMBÉM: sem isto, um desenho
   * com tomadas e sem quadro escondia a pendência por inteiro.
   */
  const semQuadro = cargas.quadros.length === 0;
  const centroSemQuadro = semQuadro && onCentroDeCargasNaPlanta && onDR ? centroDeCargas(model, null) : null;
  const avisoSemQuadro = (
    <div className="space-y-1.5 rounded-[10px] border border-gray-100 bg-white p-4 shadow-sm">
      <p className="text-sm text-slate-500">
        Nenhum quadro de distribuição ainda. Use <strong>Componentes → Instalações →
        Quadro de distribuição</strong> para colocar um; os circuitos nascem dele.
      </p>
      {/* E6.2: sem quadro, o centro de cargas de TODOS os pontos com potência — e o quadro pode nascer nele. */}
      {semQuadro && onCentroDeCargasNaPlanta && onDR && (
        <div className="text-sm">
          <LinhaCentroDeCargas
            nomeDoQuadro={null}
            centro={centroSemQuadro}
            naPlanta={centroDeCargasNaPlanta === 'TODOS'}
            onMostrarNaPlanta={(v) => onCentroDeCargasNaPlanta(v ? 'TODOS' : null)}
            comandos={centroSemQuadro ? comandosParaOCentro(model, centroSemQuadro) : []}
            onLevar={onDR}
          />
        </div>
      )}
      {cargas.pontosSemCircuito > 0 && (
        <p className="text-sm text-amber-700">
          E há <strong>{cargas.pontosSemCircuito}</strong>{' '}
          {cargas.pontosSemCircuito === 1 ? 'ponto elétrico' : 'pontos elétricos'} esperando
          circuito:{' '}
          {cargas.soltos
            .map((s) => {
              const p = potenciaDoPonto.get(s.terminalId);
              return p == null ? `${s.rotulo} (sem potência)` : `${s.rotulo} (${va(p)})`;
            })
            .join(', ')}
          .
        </p>
      )}
    </div>
  );

  /** Todos os circuitos, com o quadro junto — "QDC · C1" é o que se reconhece. */
  const todosOsCircuitos = (model.circuitos ?? []).map((c) => ({
    id: c.id,
    nome: c.nome,
    quadro: (model.quadros ?? []).find((q) => q.id === c.quadroId)?.nome ?? '',
  }));

  const pendenciasDaConferencia = (conferenciaPendencias?.faltas ?? 0) + (conferenciaPendencias?.avisos ?? 0);

  const linhasDeComando = useMemo<LinhaDeComando[]>(() => {
    const nomeDoNivel = new Map(model.levels.map((l) => [l.id, l.name]));
    return comandosDoModelo(model).map((c) => ({
      chave: c.chave,
      letra: c.letra,
      pavimento: c.global ? `todos (${c.levelIds.map((id) => nomeDoNivel.get(id) ?? '?').join(', ')})` : (nomeDoNivel.get(c.levelIds[0]) ?? '?'),
      global: c.global,
      interruptores: c.interruptorIds.length,
      luzes: c.luzIds.length,
      variantes: c.variantes.map((v) => ROTULO_DO_INTERRUPTOR[v]).join(', '),
      pendencias: pendenciasDoComando(c).join(' · '),
      ids: [...c.interruptorIds, ...c.luzIds],
    }));
  }, [model]);
  const abas: TabsBarItem<AbaDoQuadroDeCargas>[] = [
    { id: 'circuitos', label: 'Circuitos', badge: linhas.length },
    {
      id: 'pontos',
      label: 'Pontos fora de circuito',
      badge: cargas.pontosSemCircuito,
      icon: cargas.pontosSemCircuito > 0 ? <AlertTriangle className="h-3.5 w-3.5 text-amber-600" /> : undefined,
    },
    { id: 'quadros', label: 'Quadros', badge: cargas.quadros.length },
    // E2.1: a relação interruptor ↔ luz, derivada das letras — o "objeto de comando" do AltoQi.
    { id: 'comandos', label: 'Comandos', badge: linhasDeComando.length },
    ...(conferenciaSlot ? [{ id: 'conferencia' as const, label: 'Conferência NBR 5410', badge: pendenciasDaConferencia }] : []),
    ...(onHipoteses ? [{ id: 'hipoteses' as const, label: 'Hipóteses' }] : []),
  ];

  const numeroOuNulo = (v: string) => (v === '' ? null : Number(v));

  const celula = (key: string, l: LinhaDeCircuito): React.ReactNode => {
    switch (key) {
      case 'quadroNome':
        // MOVER o circuito de quadro (E0.2): um seletor na própria célula. Os
        // pontos vão junto; os eletrodutos foram traçados até o quadro antigo e
        // precisam ser relançados — o title diz isso antes do clique.
        return quadros.length > 1 ? (
          <select
            value={l.quadroId}
            onChange={(e) => onCircuitoProps(l.circuitoId, { quadroId: e.target.value })}
            aria-label={`Quadro do circuito ${l.nome}`}
            title="Mover o circuito para outro quadro — os pontos vão junto; eletrodutos já lançados até o quadro antigo precisam ser relançados (Instalações › Eletrodutos)"
            className={CAMPO_NA_CELULA}
          >
            {quadros.map((q) => (
              <option key={q.id} value={q.id}>
                {q.nome}
              </option>
            ))}
          </select>
        ) : (
          <span className="block truncate text-sm text-gray-700" title={l.quadroNome}>
            {l.quadroNome}
          </span>
        );
      case 'tipo':
        return (
          <input
            type="text"
            value={l.tipo ?? ''}
            onChange={(e) => onCircuitoProps(l.circuitoId, { tipo: e.target.value || null })}
            placeholder="descrição"
            aria-label={`Descrição do circuito ${l.nome}`}
            title={l.tipo ?? undefined}
            className={CAMPO_NA_CELULA}
          />
        );
      case 'reserva':
        return (
          <input
            type="checkbox"
            checked={l.reserva}
            onChange={(e) => onCircuitoProps(l.circuitoId, { reserva: e.target.checked || null })}
            aria-label={`Circuito ${l.nome} de reserva`}
            title="Reserva: posição prevista no quadro sem ponto ligado — não é pendência de 'circuito sem pontos'"
            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
        );
      case 'fase':
        // F-N escolhe uma fase; F-F um PAR (E6.1 — gravado pela 1ª fase, ver `blueprintFasesEletricas.ts`); F-F-F usa as três.
        return l.ligacao !== 'FFF' ? (
          <select
            value={l.fase ?? ''}
            onChange={(e) => onCircuitoProps(l.circuitoId, { fase: (e.target.value || null) as FaseDoCircuito | null })}
            aria-label={`Fase do circuito ${l.nome}`}
            title={l.ligacao === 'FF' ? 'Par de fases do circuito F-F no quadro trifásico — o balanceamento soma metade em cada' : 'Fase do circuito F-N no quadro trifásico (R/S/T) — o balanceamento soma por fase'}
            className={`${CAMPO_NA_CELULA} text-center`}
          >
            <option value="">—</option>
            {opcoesDeFase(l.ligacao).map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.rotulo}
              </option>
            ))}
          </select>
        ) : (
          <span className="block text-center text-sm text-gray-400" title="Circuito trifásico: usa as três fases (R, S e T)">
            RST
          </span>
        );
      case 'nome':
        return (
          <input
            type="text"
            value={l.nome}
            onChange={(e) => onCircuitoProps(l.circuitoId, { nome: e.target.value })}
            aria-label="Nome do circuito"
            title={l.nome}
            className={CAMPO_NA_CELULA}
          />
        );
      // ⚠️ Campos DECLARADOS, e vazios quando ninguém informou — nunca um valor
      // de partida "recomendado". A sugestão vive na coluna de pré-dimensionamento.
      case 'tensaoV':
        return (
          <input
            type="number"
            value={l.tensaoV ?? ''}
            onChange={(e) => onCircuitoProps(l.circuitoId, { tensaoV: numeroOuNulo(e.target.value) })}
            placeholder="V"
            aria-label={`Tensão do circuito ${l.nome}, em volts`}
            className={`${CAMPO_NA_CELULA} text-right`}
          />
        );
      case 'ligacao':
        return (
          <select
            value={l.ligacao}
            onChange={(e) => onCircuitoProps(l.circuitoId, { ligacao: e.target.value as LigacaoDoCircuito })}
            aria-label={`Ligação do circuito ${l.nome}`}
            className={CAMPO_NA_CELULA}
          >
            {LIGACOES_DO_CIRCUITO.map((lig) => (
              <option key={lig} value={lig}>
                {lig === 'FN' ? 'F-N' : lig === 'FF' ? 'F-F' : 'trifásico'}
              </option>
            ))}
          </select>
        );
      case 'protecaoDR': {
        // E3.1: qual DR do quadro protege este circuito. "—" tira; um DR
        // existente (não geral) inclui; "novo" cria um individual de 30 mA com
        // In do catálogo. Geral cobre tudo e não se escolhe por circuito.
        if (l.dr?.geral) {
          return (
            <span className="text-sm text-gray-700" title="DR geral do quadro — protege todos os circuitos; edite no bloco Alimentação do quadro">
              geral · {rotuloDoDR(l.dr)}
            </span>
          );
        }
        const escolha = l.dr ? (l.dr.legado ? 'legado' : l.dr.id) : '';
        const trocar = (v: string) => {
          if (!onDR) {
            // Sem quem grave a peça, vale o legado do circuito.
            onCircuitoProps(l.circuitoId, { protecaoDR: v ? true : null });
            return;
          }
          const cmds: Command[] = [];
          if (l.dr?.legado) cmds.push({ type: 'SetCircuitoProps', circuitoId: l.circuitoId, protecaoDR: null });
          if (l.dr && !l.dr.legado) cmds.push({ type: 'SetDRProps', drId: l.dr.id, circuitoIds: l.dr.circuitoIds.filter((x) => x !== l.circuitoId) });
          if (v === 'novo') cmds.push({ type: 'AddDR', quadroId: l.quadroId, idnMa: 30, inA: l.drInSugeridoA, circuitoIds: [l.circuitoId] });
          else if (v && v !== 'legado') {
            const alvo = l.drsDoQuadro.find((d) => d.id === v);
            if (alvo && !alvo.geral && !alvo.legado) cmds.push({ type: 'SetDRProps', drId: alvo.id, circuitoIds: [...alvo.circuitoIds.filter((x) => x !== l.circuitoId), l.circuitoId] });
          }
          if (cmds.length) onDR(cmds);
        };
        return (
          <select
            value={escolha}
            onChange={(e) => trocar(e.target.value)}
            aria-label={`Proteção DR do circuito ${l.nome}`}
            title={l.dr ? `${rotuloDoDR(l.dr)}${l.dr.circuitoIds.length > 1 ? ' — compartilhado' : ''}${l.dr.legado ? ' — declarado no circuito (sem In); escolha "novo" para virar peça' : ''}` : 'Sem DR. A NBR 5410 (5.1.3.2.2) exige 30 mA em banheiro, cozinha/serviço, área externa e chuveiro'}
            className={`${CAMPO_NA_CELULA} ${l.dr ? '' : 'text-gray-500'}`}
          >
            <option value="">—</option>
            {l.dr?.legado && <option value="legado">30 mA (no circuito)</option>}
            {l.drsDoQuadro
              .filter((d) => !d.geral && !d.legado)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {rotuloDoDR(d)}
                  {d.circuitoIds.length > (d.circuitoIds.includes(l.circuitoId) ? 1 : 0) ? ' (grupo)' : ''}
                </option>
              ))}
            <option value="novo">{onDR ? `novo DR individual${l.drInSugeridoA != null ? ` ${l.drInSugeridoA} A /` : ''} 30 mA` : 'DR 30 mA (declarar no circuito)'}</option>
          </select>
        );
      }
      case 'disjuntorA': {
        // SELETOR com a série comercial (15/09/2026: "aba disjuntor (A), trazer
        // disjuntores 10A … 200A"), não campo livre: disjuntor é peça de
        // catálogo, e um valor fora da série (15 A) era erro de digitação que
        // o pré-dim não pegava. Um valor legado fora da série continua visível,
        // marcado — nunca some em silêncio.
        const serie = hipoteses.catalogoDeDisjuntoresA.length ? hipoteses.catalogoDeDisjuntoresA : SERIE_COMERCIAL_DE_DISJUNTORES_A;
        const foraDaSerie = l.disjuntorA != null && !serie.includes(l.disjuntorA);
        return (
          <select
            value={l.disjuntorA ?? ''}
            onChange={(e) => onCircuitoProps(l.circuitoId, { disjuntorA: numeroOuNulo(e.target.value) })}
            aria-label={`Disjuntor do circuito ${l.nome}, em ampères`}
            title={foraDaSerie ? `${l.disjuntorA} A não é da série comercial — escolha um da lista` : undefined}
            className={`${CAMPO_NA_CELULA} ${foraDaSerie ? 'text-amber-700' : ''}`}
          >
            <option value="">—</option>
            {foraDaSerie && <option value={l.disjuntorA as number}>{l.disjuntorA} A (fora da série)</option>}
            {serie.map((inA) => (
              <option key={inA} value={inA}>
                {inA} A
              </option>
            ))}
          </select>
        );
      }
      case 'curva':
        return (
          <select
            value={l.curva ?? ''}
            onChange={(e) => onCircuitoProps(l.circuitoId, { curva: (e.target.value || null) as CurvaDoDisjuntor | null })}
            aria-label={`Curva do circuito ${l.nome}`}
            title="B: 3–5·In (cargas resistivas, cabos longos); C: 5–10·In (o usual — tomadas e iluminação); D: 10–20·In (motores, compressores). Em branco vale a sugerida"
            className={`${CAMPO_NA_CELULA} ${l.curva == null ? 'text-gray-500' : ''}`}
          >
            <option value="">{l.curvaSugerida} (sug.)</option>
            {CURVAS_DO_DISJUNTOR.map((cv) => (
              <option key={cv} value={cv}>
                {cv}
              </option>
            ))}
          </select>
        );
      case 'secaoMm2':
        return (
          <input
            type="number"
            step="0.5"
            value={l.secaoMm2 ?? ''}
            onChange={(e) => onCircuitoProps(l.circuitoId, { secaoMm2: numeroOuNulo(e.target.value) })}
            aria-label={`Seção do circuito ${l.nome}, em mm²`}
            className={`${CAMPO_NA_CELULA} text-right`}
          />
        );
      case 'secaoNeutroMm2':
      case 'secaoPeMm2': {
        // E2.3: em branco = a norma (o valor derivado aparece); um valor vence a conta.
        const declarado = l[key];
        const derivado = key === 'secaoNeutroMm2' ? l.neutroDerivadoMm2 : l.peDerivadoMm2;
        const rotulo = key === 'secaoNeutroMm2' ? 'neutro' : 'PE';
        return (
          <select
            value={declarado ?? ''}
            onChange={(e) => onCircuitoProps(l.circuitoId, { [key]: numeroOuNulo(e.target.value) } as { secaoNeutroMm2?: number | null; secaoPeMm2?: number | null })}
            aria-label={`Seção do ${rotulo} do circuito ${l.nome}, em mm²`}
            title={key === 'secaoNeutroMm2' ? 'Em branco: igual à fase (NBR 5410 6.2.6.2)' : 'Em branco: pela Tabela 58 da NBR 5410 (≤16 = fase; 16–35 = 16; >35 = metade)'}
            className={`${CAMPO_NA_CELULA} text-right ${declarado == null ? 'text-gray-500' : ''}`}
          >
            <option value="">{derivado != null ? `${String(derivado).replace('.', ',')} (norma)` : '— (norma)'}</option>
            {SECOES_NOMINAIS_DE_CONDUTOR_MM2.filter((s) => s >= 1.5).map((s) => (
              <option key={s} value={s}>
                {String(s).replace('.', ',')}
              </option>
            ))}
          </select>
        );
      }
      case 'pontos':
        return (
          <span className="text-sm tabular-nums text-gray-700">
            {l.pontos}
            {l.pontosSemPotencia > 0 && (
              <span className="ml-1 text-amber-700" title={`${l.pontosSemPotencia} sem potência informada`}>
                ⚠
              </span>
            )}
          </span>
        );
      case 'potenciaW':
        return <span className="text-sm tabular-nums text-gray-700">{l.potenciaW.toLocaleString('pt-BR')}</span>;
      case 'condutores':
        return (
          <span className="text-sm text-gray-700" title="Os condutores que saem do quadro por este circuito (ligação), a seção da fase, o PE e o neutro quando diferem, e quantos comandos (retornos) a fiação derivada encontrou">
            {l.condutores}
          </span>
        );
      case 'predim':
        // As DECLARAÇÕES (tensão, ligação, DR) ficam nas colunas ao lado; aqui o
        // que a norma pede para elas. Declarado e calculado lado a lado, nunca
        // um no lugar do outro (item 6, 13/09/2026).
        return l.predim ? (
          <div className="-mx-2 -mb-1.5">
            <LinhaPreDimensionamento
              r={l.predim}
              hipoteses={hipoteses}
              onUsarSugerido={(campos) => onCircuitoProps(l.circuitoId, campos)}
            />
          </div>
        ) : null;
      default:
        return null;
    }
  };

  const valorParaOrdenar = (key: string, l: LinhaDeCircuito) => {
    switch (key) {
      case 'protecaoDR':
        return l.dr ? rotuloDoDR(l.dr) : null;
      case 'predim':
        return l.predim?.achados.filter((a) => a.nivel === 'FALTA').length ?? null;
      default:
        return (l as unknown as Record<string, string | number | null>)[key];
    }
  };

  /**
   * RENUMERAR (E0.2): C1…Cn por quadro, na ordem atual. Desligado quando já
   * está em sequência — e o title diz isso, porque botão desligado sem motivo
   * é uma pergunta sem resposta.
   */
  const comandosDeRenumeracao = onRenumerarCircuitos ? renumerarCircuitos(model, quadroFiltro || null).length : 0;
  const botaoRenumerar = onRenumerarCircuitos ? (
    <button
      type="button"
      onClick={() => onRenumerarCircuitos(quadroFiltro || null)}
      disabled={comandosDeRenumeracao === 0}
      title={
        comandosDeRenumeracao === 0
          ? 'Os circuitos já estão numerados em sequência (C1…Cn) — nada a renumerar'
          : `Renumera C1…Cn por quadro, na ordem atual (${comandosDeRenumeracao} ${comandosDeRenumeracao === 1 ? 'muda' : 'mudam'}) — Ctrl+Z desfaz`
      }
      className="flex h-9 items-center rounded-[6px] border border-gray-200 bg-white px-3 text-[13px] font-medium text-gray-700 transition-all hover:bg-gray-50 active:scale-95 disabled:opacity-40 disabled:active:scale-100"
    >
      Renumerar
    </button>
  ) : null;

  const botaoNovoCircuito = (
    <button
      type="button"
      onClick={() => setCriando({ terminalIds: [], sugestao: nomeSugerido(quadros[0]?.id, null) })}
      disabled={semQuadro}
      title={semQuadro ? 'Insira um Quadro de distribuição primeiro — o circuito nasce dele' : undefined}
      className="flex h-9 items-center gap-1.5 pointer-coarse:p-2 rounded-[6px] bg-blue-600 px-3.5 text-[13px] font-medium text-white transition-all hover:bg-blue-700 active:scale-95 disabled:opacity-40 disabled:active:scale-100"
    >
      <Plus className="h-[15px] w-[15px]" />
      Novo circuito
    </button>
  );

  return (
    <div>
      {(avisoSugeridas || botaoPreencher) && (
        <div className="mb-3 space-y-1.5">
          {avisoSugeridas}
          {botaoPreencher && (
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-amber-800">
              <span>
                <strong>{semPotenciaPreenchivel}</strong>{' '}
                {semPotenciaPreenchivel === 1 ? 'ponto' : 'pontos'} sem potência ou abaixo do mínimo da
                norma — anteriores ao padrão, ou criados antes de o cômodo receber o tipo.
              </span>
              {botaoPreencher}
            </p>
          )}
        </div>
      )}

      <TabsBar tabs={abas} value={aba} onChange={setAba}>
        {aba === 'circuitos' && botaoRenumerar}
        {botaoNovoCircuito}
      </TabsBar>

      {criando && criando.terminalIds.length === 0 && (
        <div className="mb-3">
          <FormularioNovoCircuito
            quadros={quadros}
            sugestao={criando.sugestao}
            quantos={0}
            onCriar={(quadroId, nome) => {
              onAddCircuito(quadroId, nome);
              setCriando(null);
            }}
            onCancelar={() => setCriando(null)}
          />
        </div>
      )}

      {aba === 'circuitos' && semQuadro && avisoSemQuadro}

      {aba === 'circuitos' && !semQuadro && (
        <StandardTable<LinhaDeCircuito>
          columns={cargas.quadros.length > 1 ? COLUNAS_COM_QUADRO : COLUNAS_DE_CIRCUITO}
          storageKey="blueprint:quadroDeCargas"
          rows={linhasVisiveis}
          rowKey={(l) => l.circuitoId}
          renderCell={celula}
          sortValue={valorParaOrdenar}
          searchText={(l) => `${l.quadroNome} ${l.nome} ${l.tipo ?? ''}`}
          searchPlaceholder="Buscar circuito..."
          filters={
            cargas.quadros.length > 1 ? (
              <select
                value={quadroFiltro}
                onChange={(e) => setQuadroFiltro(e.target.value)}
                aria-label="Filtrar por quadro"
                className="h-9 rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-gray-700 enabled:hover:border-gray-400"
              >
                <option value="">Todos os quadros</option>
                {cargas.quadros.map((q) => (
                  <option key={q.quadroId} value={q.quadroId}>
                    {q.nome}
                  </option>
                ))}
              </select>
            ) : undefined
          }
          actions={
            onExcluirCircuito
              ? {
                  width: 72,
                  render: (l) => (
                    // A LIXEIRA do circuito (14/09/2026). Os pontos ficam sem
                    // circuito — o editor confirma quando há.
                    <ActionIconButton
                      kind="delete"
                      onClick={() => onExcluirCircuito(l.circuitoId)}
                      aria-label={`Excluir circuito ${l.nome}`}
                      title={
                        l.pontos > 0
                          ? `Excluir o circuito ${l.nome} — ${l.pontos === 1 ? 'o ponto dele fica' : `os ${l.pontos} pontos dele ficam`} sem circuito`
                          : `Excluir o circuito ${l.nome}`
                      }
                    />
                  ),
                }
              : undefined
          }
          empty={{
            title: 'Sem circuitos ainda',
            subtitle: 'Crie um em "Novo circuito", ou deixe Instalações › Circuitos automáticos propor pelos pontos.',
          }}
          renderTotals={(n) => (
            <tr className="border-t border-gray-200 bg-white text-sm font-semibold text-gray-700">
              <td colSpan={n} className="px-6 py-2.5">
                <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span>Total {quadroFiltro ? 'do quadro' : 'dos quadros'}</span>
                  <span className="tabular-nums">
                    {totais.pontos} {totais.pontos === 1 ? 'ponto' : 'pontos'} · {va(totais.potenciaW)}
                  </span>
                </span>
              </td>
            </tr>
          )}
          footer={
            totais.semPotencia > 0 || cargas.pontosSemCircuito > 0 ? (
              <div className="space-y-0.5 border-t border-gray-100 px-6 py-2.5 text-xs text-amber-700">
                {totais.semPotencia > 0 && (
                  <p>
                    ⚠ {totais.semPotencia} {totais.semPotencia === 1 ? 'ponto entra' : 'pontos entram'} na contagem e{' '}
                    <strong>não</strong> na carga — sem potência informada. A soma acima está incompleta.
                  </p>
                )}
                {/* ⚠️ A pendência dos pontos soltos aparece TAMBÉM aqui, junto da
                    soma: uma soma que esconde os pontos que não entraram nela
                    parece completa. */}
                {cargas.pontosSemCircuito > 0 && (
                  <p>
                    ⚠ {cargas.pontosSemCircuito} {cargas.pontosSemCircuito === 1 ? 'ponto elétrico está' : 'pontos elétricos estão'} fora de
                    circuito e não {cargas.pontosSemCircuito === 1 ? 'entra' : 'entram'} em soma nenhuma —{' '}
                    <button type="button" onClick={() => setAba('pontos')} className="font-medium underline hover:text-amber-900">
                      ver a lista
                    </button>
                    .
                  </p>
                )}
              </div>
            ) : undefined
          }
          maxHeight="none"
        />
      )}

      {aba === 'pontos' &&
        (cargas.pontosSemCircuito === 0 ? (
          <div className="rounded-[10px] border border-gray-100 bg-white p-6 text-center text-sm text-gray-500 shadow-sm">
            Nenhum ponto fora de circuito. Todo ponto elétrico deste desenho entra na soma de algum circuito.
          </div>
        ) : (
          <div className="rounded-[10px] border border-gray-100 bg-white p-4 shadow-sm">
            <p className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-sm text-slate-700">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
              <span>
                <strong>{cargas.pontosSemCircuito}</strong>{' '}
                {cargas.pontosSemCircuito === 1 ? 'ponto elétrico' : 'pontos elétricos'} fora de
                circuito.
                <span className="mt-0.5 block text-xs text-slate-600">
                  Eles não entram em soma nenhuma.
                </span>
                {/* ⚠️ A LISTA, e não só o número.
                    O aviso dizia "selecione o ponto e escolha o circuito no painel
                    dele" — e quem lia tinha de ACHAR o ponto no desenho, que é
                    justamente o que ninguém consegue quando ele está fora de
                    circuito por ter passado despercebido. Relato de uso, 09/09/2026:
                    "porém não encontrou como conectar a um circuito". */}
                {/* O CRITÉRIO é do usuário (13/09/2026): "ofereça a forma que ele
                    quer agrupar; sugira por ambiente e ele decide". */}
                <label className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600">
                  Agrupar por
                  <select
                    value={agrupamento}
                    onChange={(e) => setAgrupamento(e.target.value as CriterioDeAgrupamento)}
                    aria-label="Agrupar os pontos fora de circuito por"
                    className="rounded border border-gray-300 bg-white px-1 py-0.5 text-xs enabled:hover:border-gray-400"
                  >
                    {CRITERIOS_DE_AGRUPAMENTO.map((c) => (
                      <option key={c} value={c}>
                        {ROTULO_DO_CRITERIO[c]}
                        {c === CRITERIO_SUGERIDO ? ' (sugerido)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {/* As colunas, nomeadas uma vez: ponto · potência · circuito. */}
                <span className="mt-1.5 flex items-center gap-1.5 text-xs uppercase tracking-wide text-slate-500">
                  <span className="min-w-0 flex-1">Ponto</span>
                  <span className="w-20 shrink-0 text-right">Potência</span>
                  <span className="w-40 shrink-0">Circuito</span>
                </span>
                <span className="mt-1 block space-y-2">
                  {gruposDeSoltos.map((g) => (
                    <span key={g.chave} className="block space-y-1">
                      {g.titulo && (
                        <span className="flex items-center gap-1.5 border-b border-amber-200 pb-0.5">
                          <span className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-slate-600">
                            {g.titulo}
                            <span className="ml-1 font-normal normal-case tracking-normal text-slate-500">
                              ({g.itens.length})
                            </span>
                          </span>
                          {/* A SOMA do grupo — e quantos ficaram fora dela. */}
                          {(() => {
                            const { soma, sem } = somaDoGrupo(g.itens);
                            return (
                              <span
                                className="w-20 shrink-0 text-right text-sm font-semibold normal-case tabular-nums tracking-normal text-slate-700"
                                title={sem > 0 ? `${sem} sem potência — fora da soma` : 'Soma das potências declaradas'}
                              >
                                {va(soma)}
                                {sem > 0 && <span className="text-amber-700"> ⚠</span>}
                              </span>
                            );
                          })()}
                          {/* Ligar o GRUPO inteiro num gesto: é o caso comum — os
                              pontos de um cômodo vão para o mesmo circuito. */}
                          {(todosOsCircuitos.length > 0 || podeCriar) && g.itens.length > 1 && (
                            <select
                              value=""
                              aria-label={`Circuito de todos em ${g.titulo}`}
                              onChange={(e) => {
                                if (!e.target.value) return;
                                if (e.target.value === NOVO) {
                                  setCriando({
                                    terminalIds: g.itens.map((s) => s.terminalId),
                                    sugestao: nomeSugerido(quadros[0]?.id, g.titulo),
                                  });
                                  return;
                                }
                                for (const s of g.itens) onLigarAoCircuito?.(s.terminalId, e.target.value);
                              }}
                              className="w-40 shrink-0 rounded border border-gray-300 bg-white px-1 py-0.5 text-sm enabled:hover:border-gray-400"
                            >
                              <option value="">Ligar todos a…</option>
                              {todosOsCircuitos.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.quadro} · {c.nome}
                                </option>
                              ))}
                              {podeCriar && <option value={NOVO}>Criar novo…</option>}
                            </select>
                          )}
                        </span>
                      )}
                      {criando && g.itens.length > 1 && mesmosIds(criando.terminalIds, g.itens.map((s) => s.terminalId)) && (
                        <FormularioNovoCircuito
                          quadros={quadros}
                          sugestao={criando.sugestao}
                          quantos={criando.terminalIds.length}
                          onCriar={(quadroId, nome) => {
                            onCriarCircuitoELigar?.(quadroId, nome, criando.terminalIds);
                            setCriando(null);
                          }}
                          onCancelar={() => setCriando(null)}
                        />
                      )}
                      {g.itens.map((s) => (
                        <React.Fragment key={s.terminalId}>
                        <span className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelecionar?.(s.terminalId)}
                            title="Selecionar este ponto no desenho"
                            className="min-w-0 flex-1 truncate text-left text-sm text-blue-700 hover:underline"
                          >
                            {s.rotulo}
                          </button>
                          <span
                            className={`w-20 shrink-0 text-right text-sm tabular-nums ${
                              potenciaDoPonto.get(s.terminalId) == null ? 'text-amber-700' : 'text-slate-700'
                            }`}
                            title={
                              potenciaDoPonto.get(s.terminalId) == null
                                ? 'Sem potência declarada — informe no painel do ponto'
                                : 'Potência declarada (o padrão da NBR 5410 veio ao criar; editável no ponto)'
                            }
                          >
                            {potenciaDoPonto.get(s.terminalId) == null ? '—' : va(potenciaDoPonto.get(s.terminalId) as number)}
                          </span>
                          {todosOsCircuitos.length === 0 && !podeCriar ? (
                            <span className="shrink-0 text-xs text-slate-500">
                              crie um circuito em “Novo circuito”
                            </span>
                          ) : (
                            <select
                              value=""
                              aria-label={`Circuito de ${s.rotulo}`}
                              onChange={(e) => {
                                if (!e.target.value) return;
                                if (e.target.value === NOVO) {
                                  setCriando({ terminalIds: [s.terminalId], sugestao: nomeSugerido(quadros[0]?.id, null) });
                                  return;
                                }
                                onLigarAoCircuito?.(s.terminalId, e.target.value);
                              }}
                              className="w-40 shrink-0 rounded border border-gray-300 bg-white px-1 py-0.5 text-sm enabled:hover:border-gray-400"
                            >
                              <option value="">Ligar a…</option>
                              {todosOsCircuitos.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.quadro} · {c.nome}
                                </option>
                              ))}
                              {/* "Criar novo…" (13/09/2026): o circuito que ainda não existe
                                  nasce daqui, sem ir ao quadro criar antes. */}
                              {podeCriar && <option value={NOVO}>Criar novo…</option>}
                            </select>
                          )}
                        </span>
                        {criando && criando.terminalIds.length === 1 && criando.terminalIds[0] === s.terminalId && (
                          <FormularioNovoCircuito
                            quadros={quadros}
                            sugestao={criando.sugestao}
                            quantos={1}
                            onCriar={(quadroId, nome) => {
                              onCriarCircuitoELigar?.(quadroId, nome, criando.terminalIds);
                              setCriando(null);
                            }}
                            onCancelar={() => setCriando(null)}
                          />
                        )}
                        </React.Fragment>
                      ))}
                    </span>
                  ))}
                </span>
              </span>
            </p>
          </div>
        ))}

      {aba === 'quadros' && semQuadro && avisoSemQuadro}

      {aba === 'quadros' && !semQuadro && (
        <div className="space-y-3">
          {cargas.quadros.map((q) => {
            const quadro = quadros.find((x) => x.id === q.quadroId);
            // E4.1: o pré-dim do quadro sai mesmo sem circuito próprio — um QGBT só com filhos tem demanda.
            const pq = onQuadroProps ? preDimensionarQuadroCompleto(model, q.quadroId, hipoteses) : null;
            return (
              <section key={q.quadroId} aria-label={`Quadro ${q.nome}`} className="rounded-[10px] border border-gray-100 bg-white shadow-sm">
                <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-2.5">
                  <Zap className="h-4 w-4 shrink-0 text-amber-500" />
                  {/* ⚠️ TEXTO, e não campo. O nome é PROPRIEDADE da peça, e propriedade
                      de peça tem um lugar só: "Quadro selecionado", em Componentes.
                      Editável nos dois seria duas verdades sobre o mesmo campo. */}
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">{q.nome}</span>
                  <span className="text-xs tabular-nums text-gray-500">
                    {q.circuitos.length} {q.circuitos.length === 1 ? 'circuito' : 'circuitos'} · {q.pontos}{' '}
                    {q.pontos === 1 ? 'ponto' : 'pontos'} · {va(q.potenciaW)}
                  </span>
                  {onSelecionar && (
                    <button
                      type="button"
                      onClick={() => onSelecionar(q.quadroId)}
                      className="shrink-0 text-xs font-medium text-blue-700 hover:underline"
                    >
                      ver no desenho
                    </button>
                  )}
                </div>
                <div className="space-y-8 p-6">
                  {pq && quadro && onQuadroProps ? (
                    // F6 — o QUADRO: alimentação declarada, demanda, alimentador, fases.
                    <PainelQuadroAlimentador
                      q={pq}
                      ligacaoDeclarada={quadro.ligacao ?? null}
                      tensaoDeclarada={quadro.tensaoV ?? null}
                      alimentadorM={quadro.alimentadorM ?? null}
                      onQuadro={(campos) => onQuadroProps(q.quadroId, campos)}
                      fasesDosCircuitos={(model.circuitos ?? [])
                        .filter((c) => c.quadroId === q.quadroId)
                        .map((c) => ({ circuitoId: c.id, nome: c.nome, ligacao: c.ligacao ?? 'FN', fase: c.fase ?? null }))}
                      onFase={(circuitoId, fase) => onCircuitoProps(circuitoId, { fase })}
                      drs={drsDoQuadro(model, q.quadroId)}
                      sugestoesDeDR={sugerirDRs(model, q.quadroId, hipoteses)}
                      catalogoDeDrA={hipoteses.catalogoDeDrA}
                      onDR={onDR}
                      // E6.1: o balanceamento é um lote como o do DR (o mesmo `runBatch`, um passo de Ctrl+Z).
                      balanceamento={pq.fases ? planoDeBalanceamento(model, q.quadroId, hipoteses) : undefined}
                      onBalancear={onDR}
                      dps={quadro.dps ?? null}
                      dpsSugerido={sugerirDPS(hipoteses)}
                      exposicao={ROTULO_DA_EXPOSICAO[hipoteses.exposicaoARaios]}
                      catalogoDeDisjuntoresA={hipoteses.catalogoDeDisjuntoresA}
                      icnKa={quadro.icnKa ?? null}
                      ikEntradaKa={hipoteses.ikEntradaKa}
                      tipo={quadro.tipo ?? null}
                      quadroPaiId={quadro.quadroPaiId ?? null}
                      entrada={entradaDoQuadro(model, q.quadroId, hipoteses)}
                      unidadeId={quadro.unidadeId ?? null}
                      unidades={(model.unidades ?? []).map((u) => ({ id: u.id, numero: u.numero }))}
                      quadrosDisponiveis={(() => {
                        // Quem pode alimentar este: qualquer quadro que não seja ele nem um descendente dele (senão fecha ciclo).
                        const descendentes = new Set<ObjectId>();
                        const pilha = [quadro.id];
                        while (pilha.length) {
                          const atual = pilha.pop() as ObjectId;
                          for (const x of quadros) if (x.quadroPaiId === atual && !descendentes.has(x.id)) { descendentes.add(x.id); pilha.push(x.id); }
                        }
                        return quadros.filter((x) => x.id !== quadro.id && !descendentes.has(x.id)).map((x) => ({ id: x.id, nome: x.nome }));
                      })()}
                    />
                  ) : q.circuitos.length === 0 ? (
                    <p className="text-sm text-gray-500">Sem circuitos ainda.</p>
                  ) : (
                    <p className="text-sm text-gray-500">
                      {q.pontos} {q.pontos === 1 ? 'ponto' : 'pontos'} · {va(q.potenciaW)}
                    </p>
                  )}
                  {/* E6.2 — CENTRO DE CARGAS do quadro: onde ele está, o ganho, marcar na planta, levar ao centro. */}
                  {onCentroDeCargasNaPlanta && onDR && (() => {
                    const c = centroDeCargas(model, q.quadroId);
                    return (
                      <section className="space-y-4 text-sm">
                        <SecaoTitulo icon={Crosshair} titulo="Centro de cargas" />
                        <LinhaCentroDeCargas
                          semRotulo
                          nomeDoQuadro={q.nome}
                          centro={c}
                          naPlanta={centroDeCargasNaPlanta === q.quadroId}
                          onMostrarNaPlanta={(v) => onCentroDeCargasNaPlanta(v ? q.quadroId : null)}
                          comandos={c ? comandosParaOCentro(model, c) : []}
                          trechosNoQuadro={trechosNoQuadro(model, q.quadroId)}
                          onLevar={onDR}
                        />
                      </section>
                    );
                  })()}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {aba === 'comandos' && (
        <StandardTable<LinhaDeComando>
          columns={COLUNAS_DE_COMANDO}
          storageKey="blueprint:comandos"
          rows={linhasDeComando}
          rowKey={(l) => l.chave}
          renderCell={(key, l) => {
            switch (key) {
              case 'letra':
                return (
                  <span className="text-sm text-gray-800">
                    <span className="italic">{l.letra}</span>
                    {l.global && <span className="ml-1 text-xs text-blue-700" title="A letra vale no desenho inteiro (escada)">entre pavimentos</span>}
                  </span>
                );
              case 'pendencias':
                return <span className={`text-sm ${l.pendencias ? 'text-red-700' : 'text-emerald-700'}`}>{l.pendencias || 'completo'}</span>;
              case 'interruptores':
              case 'luzes':
                return <span className="block text-right text-sm tabular-nums text-gray-700">{l[key]}</span>;
              default:
                return <span className="text-sm text-gray-700">{String((l as unknown as Record<string, string>)[key] ?? '')}</span>;
            }
          }}
          sortValue={(key, l) => (l as unknown as Record<string, string | number | boolean>)[key]}
          searchText={(l) => `${l.letra} ${l.pavimento} ${l.variantes} ${l.pendencias}`}
          searchPlaceholder="Buscar comando..."
          empty={{ title: 'Nenhum comando', subtitle: 'Dê a mesma letra a um interruptor e à luz que ele acende — no painel do ponto ou por Distribuir › Completar pela norma.' }}
          actions={
            onSelecionar
              ? {
                  width: 72,
                  render: (l) => (
                    <button type="button" onClick={() => onSelecionar(l.ids[0])} title="Seleciona as peças do comando no desenho" className="text-xs font-medium text-blue-700 hover:underline">
                      ver
                    </button>
                  ),
                }
              : undefined
          }
        />
      )}

      {aba === 'conferencia' && conferenciaSlot && (
        <div className="rounded-[10px] border border-gray-100 bg-white p-4 shadow-sm">{conferenciaSlot}</div>
      )}

      {aba === 'hipoteses' && onHipoteses && (
        <div className="rounded-[10px] border border-gray-100 bg-white p-4 shadow-sm">
          <HipotesesDoPreDimensionamento hipoteses={hipoteses} onChange={onHipoteses} />
        </div>
      )}

      {executivoSlot}

      {!semQuadro && (
      <p className="mt-3 text-xs text-slate-500">
        Disjuntor e seção são <strong>o que você declarou</strong>. O pré-dimensionamento ao lado
        de cada circuito é o que a NBR 5410 pede para a carga declarada, com as hipóteses
        escritas — ele sugere; quem grava é você. Dimensionamento é do responsável técnico.
      </p>
      )}
    </div>
  );
}

/**
 * O mini-formulário de "Criar novo…" (13/09/2026): nome sugerido (o próximo
 * número livre, com o ambiente quando é o grupo inteiro), o quadro quando há
 * mais de um, e "Criar e ligar". Nasce onde o seletor foi acionado — abaixo do
 * ponto ou do cabeçalho do grupo — para não obrigar a procurar o quadro de
 * cargas e voltar. Com `quantos` 0 é o "Novo circuito" da barra: só cria.
 */
function FormularioNovoCircuito({
  quadros,
  sugestao,
  quantos,
  onCriar,
  onCancelar,
}: {
  quadros: readonly { id: ObjectId; nome: string }[];
  sugestao: string;
  quantos: number;
  onCriar: (quadroId: ObjectId, nome: string) => void;
  onCancelar: () => void;
}) {
  const [nome, setNome] = useState(sugestao);
  const [quadroId, setQuadroId] = useState<ObjectId>(quadros[0]?.id ?? '');
  const podeCriar = !!nome.trim() && !!quadroId;
  return (
    <span
      role="group"
      aria-label="Novo circuito"
      className="flex flex-wrap items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2 py-1.5"
    >
      <input
        type="text"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && podeCriar) onCriar(quadroId, nome.trim());
          if (e.key === 'Escape') onCancelar();
        }}
        autoFocus
        aria-label="Nome do circuito a criar"
        className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-1.5 py-0.5 text-sm enabled:hover:border-gray-400"
      />
      {quadros.length > 1 && (
        <select
          value={quadroId}
          onChange={(e) => setQuadroId(e.target.value)}
          aria-label="Quadro do novo circuito"
          className="shrink-0 rounded border border-gray-300 bg-white px-1 py-0.5 text-xs enabled:hover:border-gray-400"
        >
          {quadros.map((q) => (
            <option key={q.id} value={q.id}>
              {q.nome}
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        onClick={() => onCriar(quadroId, nome.trim())}
        disabled={!podeCriar}
        className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-blue-600 px-2 py-0.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
      >
        <Plus className="h-3 w-3" />
        {quantos > 1 ? `Criar e ligar ${quantos}` : quantos === 1 ? 'Criar e ligar' : 'Criar circuito'}
      </button>
      <button
        type="button"
        onClick={onCancelar}
        className="shrink-0 rounded-[6px] px-1.5 py-0.5 text-sm text-slate-600 hover:bg-white"
      >
        Cancelar
      </button>
    </span>
  );
}
