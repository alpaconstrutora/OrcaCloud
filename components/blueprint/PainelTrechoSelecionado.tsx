import React from 'react';
import { ArrowDownRight, MoveVertical, Trash2 } from 'lucide-react';
import type { DisciplinaDeRede, Terminal, Trecho } from '../../utils/blueprintKernel';
import type { OcupacaoDoEletroduto } from '../../utils/blueprintEletricaDimensionamento';
import { AGENTES_EXTINTORES, DISCIPLINAS, MATERIAIS_DA_DISCIPLINA, POSICOES_DO_SPRINKLER, TIPOS_COM_CAPACIDADE, TIPOS_COM_VAZAO, TIPOS_DE_EVAPORADORA, TIPOS_QUE_LIGAM_NA_CONDENSADORA, capacidadeExtintoraValida, materialPadraoDaDisciplina, type AgenteExtintor, type MaterialDeTubo, type PosicaoDoSprinkler } from '../../utils/blueprintKernel';
import { ROTULO_DO_AGENTE } from '../../utils/blueprintExtintores';
import { CATALOGO_DE_PLACAS } from '../../utils/blueprintSinalizacao';
import { FICHA_DO_MATERIAL } from '../../utils/blueprintHidraulicaPressao';
import {
  ROTULO_DA_DISCIPLINA,
  comprimentoDoTrecho,
  ehPrumada,
} from '../../utils/blueprintRede';
import { padraoDaTomada } from '../../utils/blueprintRede';
import { CampoMedida } from './PainelParedeSelecionada';
import CamposDeDimensao from './CamposDeDimensao';
import CamposDaBombaDeIncendio from './CamposDaBombaDeIncendio';
import {
  GRUPO_DO_PONTO_ELETRICO,
  MEDIDAS_PADRAO_TERMINAL,
  ROTULO_DO_INTERRUPTOR,
  ROTULO_DO_PONTO_ELETRICO,
  UNIDADE_DE_POTENCIA,
  secoesDoInterruptor,
  giroDaPeca,
  medidasDaPeca,
  terminalEhRedondo,
} from '../../utils/blueprintRede';
import {
  TIPOS_DE_INTERRUPTOR,
  TIPOS_DE_PONTO_ELETRICO,
  type TipoDeInterruptor,
  type TipoDePontoEletrico,
  type TipoDePontoHidraulico,
} from '../../utils/blueprintKernel';
import { FICHA_DO_PONTO_HIDRAULICO, leituraDaCapacidade, tiposHidraulicosDa } from '../../utils/blueprintHidraulica';
import { CampoInteiro } from './CamposQueAplicam';
import IdentificadorDoElemento from './IdentificadorDoElemento';
import SeletorDeTipo from './SeletorDeTipo';
import { propriedadesDoTerminal, type PropriedadesDeTerminal } from '../../utils/blueprintTipos';

/**
 * Caixa "Trecho selecionado" / "Ponto selecionado" do painel lateral.
 *
 * ─── AS DUAS COTAS SÃO CAMPOS SEPARADOS, E É O PONTO DESTE PAINEL ───────────
 *
 * A tentação é oferecer "altura" e um campo de inclinação. Seria pior de duas
 * formas: obrigaria a decidir de que ponta a inclinação parte (e a resposta
 * muda o desenho), e esconderia o caso em que as duas pontas estão em cotas
 * escolhidas uma a uma — que é o normal quando o cano desvia de uma viga.
 *
 * Com as duas cotas à vista, a PRUMADA e o CAIMENTO deixam de ser modos: são o
 * que os dois números dizem.
 *
 * ─── O COMPRIMENTO É LEITURA, NÃO CAMPO ─────────────────────────────────────
 *
 * Ele sai das duas pontas e das duas cotas. Um campo editável de comprimento
 * teria de decidir qual ponta mover para obedecer — e a escolha silenciosa
 * moveria o cano para longe do ponto em que ele está ligado.
 */
interface Props {
  trecho: Trecho | null;
  terminal: Terminal | null;
  /** Campo omitido fica como está — o painel edita uma coisa por vez. */
  /** E4.3/E4.4: os quadros para ligar a entrada/medidor e as unidades para o medidor. */
  quadrosParaEntrada?: { id: string; nome: string }[];
  unidadesParaMedidor?: { id: string; numero: string }[];
  /** F9: a ocupação do eletroduto, calculada por quem tem o modelo. `undefined` = não mostrar. */
  ocupacao?: { ocupacao: OcupacaoDoEletroduto | null; motivo: string | null } | null;
  /**
   * E2.2: a fiação DERIVADA do trecho (resumo "C1: F N 2R T"), a origem e a
   * divergência com a contagem declarada. `undefined` = não mostrar.
   */
  fiacao?: { resumo: string; derivados: number; declarados: number | null; origem: 'DERIVADO' | 'DECLARADO' | 'BASE'; divergente: boolean } | null;
  onTrecho: (campos: {
    disciplina?: DisciplinaDeRede;
    cotaAMm?: number;
    cotaBMm?: number;
    bitolaMm?: number;
    /** Climatização E3.2: sucção da linha frigorígena e isolamento (linha, dreno, duto). `null` apaga. */
    bitolaSuccaoMm?: number | null;
    /** Climatização E7.1: a altura do duto retangular. `null` volta a redondo. */
    alturaDutoMm?: number | null;
    isolamentoMm?: number | null;
    itemCode?: string | null;
    rotulo?: string | null;
    circuitoIds?: string[] | null;
    condutores?: number | null;
    material?: MaterialDeTubo | null;
  }) => void;
  onTerminal: (campos: {
    tipo?: string;
    cotaMm?: number;
    itemCode?: string | null;
    rotulo?: string | null;
    circuitoId?: string | null;
    /** E4.3/E4.4: o quadro da entrada/medidor e a unidade que o medidor mede. */
    quadroId?: string | null;
    unidadeId?: string | null;
    potenciaW?: number | null;
    interruptor?: TipoDeInterruptor | null;
    comando?: string | null;
    /** E2.1: a letra vale no desenho inteiro (escada). */
    comandoGlobal?: boolean | null;
    tipoEletrico?: TipoDePontoEletrico | null;
    /** Classificação hidráulica (18/09/2026). `null` volta a "a classificar". */
    tipoHidraulico?: TipoDePontoHidraulico | null;
    /** Volume do reservatório em litros. */
    volumeL?: number | null;
    /** Papel e forma do reservatório (E4.2). `null` = SUPERIOR / PRISMA. */
    papelReservatorio?: 'SUPERIOR' | 'INFERIOR' | null;
    formaReservatorio?: 'PRISMA' | 'CILINDRO' | null;
    /** Incêndio E1.4: fator K e posição do sprinkler. `null` = o da ficha. */
    fatorK?: number | null;
    /** Incêndio E3.2: a reserva de incêndio na caixa de água fria. `null` apaga. */
    volumeRtiL?: number | null;
    /** Incêndio E4.1: curva, NPSH requerido e principal da jockey. */
    curvaBomba?: { vazaoLmin: number; alturaMm: number }[] | null;
    npshrMm?: number | null;
    bombaPrincipalId?: string | null;
    posicaoSprinkler?: PosicaoDoSprinkler | null;
    /** Incêndio E7.1: o extintor. `null` apaga. */
    agenteExtintor?: AgenteExtintor | null;
    cargaExtintorKg?: number | null;
    capacidadeExtintora?: string | null;
    /** Incêndio E7.2: o código da placa. `null` apaga. */
    codigoPlaca?: string | null;
    /** Incêndio E7.3: a autonomia da luminária de emergência. `null` = a da ficha. */
    autonomiaMin?: number | null;
    /** Incêndio E7.4: a central do laço de alarme. `null` = fora de laço. */
    centralAlarmeId?: string | null;
    /** Climatização E3.1: a capacidade declarada (BTU/h) e a condensadora da evaporadora. `null` apaga. */
    capacidadeBtuH?: number | null;
    /** Climatização E7.2: a vazão de ar declarada (m³/h). `null` volta a derivada. */
    vazaoM3h?: number | null;
    condensadoraId?: string | null;
    larguraMm?: number | null;
    alturaMm?: number | null;
    profundidadeMm?: number | null;
    rotacaoGraus?: number | null;
  }) => void;
  /**
   * Os circuitos do desenho, para o ponto elétrico escolher o seu. Tensão e
   * ligação (E1.3) vêm do circuito ou do quadro dele — o ponto não as tem, e
   * o painel as mostra DERIVADAS, com o padrão da tomada (NBR 14136).
   */
  /** Incêndio E7.2: o nome do equipamento que a placa sinaliza (EXT-2, H-1). */
  nomeDoAlvo?: (id: string) => string;
  /** Incêndio E7.4: as centrais de alarme do desenho, para o dispositivo escolher a do laço dele. */
  centraisDeAlarme?: { id: string; nome: string }[];
  /** Climatização E3.1: as condensadoras do desenho (nome = número derivado), para a evaporadora escolher o sistema. */
  condensadoras?: { id: string; nome: string }[];
  circuitos?: { id: string; nome: string; quadroNome: string; tensaoV?: number | null; ligacao?: 'FN' | 'FF' | 'FFF' | null }[];
  /** TIPO × INSTÂNCIA (E1.1): copia as propriedades de um tipo salvo para este ponto. */
  onAplicarTipoDoTerminal?: (propriedades: PropriedadesDeTerminal) => void;
  /**
   * E4.2: com uma caixa d'água selecionada, o que falta lançar junto dela (boia,
   * extravasor, limpeza) e o botão que lança. `resumo` vazio = já tem tudo.
   */
  pecasDaCaixa?: { resumo: string[]; onLancar: () => void };
  /**
   * 11/10/2026 (teste no app real): a evaporadora de parede fora do encosto (metade dentro da
   * alvenaria, ou sem giro) — o botão que a encosta na face e leva o ponto de força escondido
   * para o lado. Ausente = já encostada (ou sem parede ao alcance): nada a oferecer.
   */
  encostoDaEvaporadora?: { onEncostar: () => void };
  /** Incêndio E4.1: as bombas principais do desenho, para a jockey escolher a sua. */
  bombasPrincipais?: { id: string; nome: string }[];
  /** Incêndio E1.4: o número da peça (H-2) e se é derivado ou declarado. `undefined` = não é numerada. */
  numeroDeIncendio?: { numero: string; origem: 'DECLARADO' | 'DERIVADO' } | null;
  comAMesmaAssinatura?: number;
  /**
   * Exclui a peça selecionada — como os painéis de parede, estrutura e escada
   * já ofereciam (13/09/2026: "não consigo excluir TUG"). Opcional pela razão
   * de sempre: chamadas antigas não a conhecem.
   */
  onExcluir?: () => void;
}

/** O botão de excluir dos painéis de seleção, no mesmo vocabulário dos irmãos. */
/**
 * Os fatores K de catálogo, L/min/bar^½ (incêndio E1.4). Valores comerciais
 * usuais — o K de cada modelo vem do fabricante; CONFERIR no catálogo.
 */
const FATORES_K_COMERCIAIS = [57, 80, 115, 161, 202, 242, 363] as const;
const ROTULO_DA_POSICAO: Record<PosicaoDoSprinkler, string> = { PENDENTE: 'Pendente', EM_PE: 'Em pé (upright)', LATERAL: 'Lateral' };

function BotaoExcluir({ rotulo, onClick }: { rotulo: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-2 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
    >
      <Trash2 className="h-3.5 w-3.5" />
      {rotulo}
    </button>
  );
}

export default function PainelTrechoSelecionado({
  quadrosParaEntrada,
  unidadesParaMedidor,
  ocupacao,
  trecho,
  terminal,
  onAplicarTipoDoTerminal,
  pecasDaCaixa,
  encostoDaEvaporadora,
  comAMesmaAssinatura,
  onTrecho,
  onTerminal,
  fiacao,
  circuitos = [],
  onExcluir,
  numeroDeIncendio,
  nomeDoAlvo,
  centraisDeAlarme,
  condensadoras,
  bombasPrincipais = [],
}: Props) {
  if (terminal) {
    return (
      <div className="border-b border-slate-200 px-4 py-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Ponto selecionado
        </h3>
        <p className="mt-1 text-[11px] text-slate-500">
          {ROTULO_DA_DISCIPLINA[terminal.disciplina]} · {terminal.tipo}
        </p>

        <div className="mt-2 space-y-2">
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">Tipo</span>
            <input
              type="text"
              value={terminal.tipo}
              onChange={(e) => onTerminal({ tipo: e.target.value })}
              className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
            />
          </label>
          <CampoMedida
            rotulo="Cota"
            valor={terminal.cotaMm}
            casas={0}
            sufixo="mm"
            chave={`cota-${terminal.id}`}
            aoAplicar={(v) => onTerminal({ cotaMm: v })}
            ariaLabel="Cota do ponto, em milímetros do piso"
          />
          {onAplicarTipoDoTerminal && (
            <SeletorDeTipo
              familia="TERMINAL"
              atual={propriedadesDoTerminal(terminal)}
              onAplicar={(p) => onAplicarTipoDoTerminal(p as PropriedadesDeTerminal)}
              comAMesmaAssinatura={comAMesmaAssinatura}
            />
          )}
          <CamposDeDimensao
            id={terminal.id}
            medidas={medidasDaPeca(terminal, MEDIDAS_PADRAO_TERMINAL)}
            declarado={
              terminal.larguraMm != null ||
              terminal.alturaMm != null ||
              terminal.profundidadeMm != null
            }
            rotacaoGraus={giroDaPeca(terminal)}
            giroVisivelEmPlanta={!terminalEhRedondo(terminal)}
            onMedidas={onTerminal}
          />
          {/* ⚠️ O TIPO vem ANTES do circuito e da potência: ele é o que a peça
              É, e é dele que saem o grupo, a contagem por família e o símbolo.
              Um ponto sem tipo aparece como "a classificar" — estado legítimo,
              e visível. */}
          {/* A SUGERIDA diz o que é e o que pede. Mover limpa; aqui não há
              botão de "confirmar uma" — o gesto de decidir é mover. */}
          {terminal.sugerida && (
            <p className="rounded-md border border-dashed border-blue-300 bg-blue-50 px-2 py-1 text-[11px] text-blue-800">
              <strong>Posição sugerida</strong> pelo sistema
              {terminal.rotulo ? ` — ${terminal.rotulo.toLowerCase()}` : ''}. Mover confirma.
            </p>
          )}
          {terminal.disciplina === 'ELETRICA' && (
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">Tipo do ponto</span>
              <select
                value={terminal.tipoEletrico ?? ''}
                onChange={(e) =>
                  onTerminal({ tipoEletrico: (e.target.value || null) as TipoDePontoEletrico | null })
                }
                aria-label="Tipo do ponto elétrico"
                className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
              >
                <option value="">A classificar</option>
                {TIPOS_DE_PONTO_ELETRICO.map((t) => (
                  <option key={t} value={t}>
                    {GRUPO_DO_PONTO_ELETRICO[t].replace('Elétrica — ', '')} ·{' '}
                    {ROTULO_DO_PONTO_ELETRICO[t]}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* O TIPO HIDRÁULICO (18/09/2026): a lista é a das classificações que
              ESTA disciplina admite — um vaso sanitário não aparece para a
              água quente. A ficha (peso NBR 5626, UHC NBR 8160, DN mínimo)
              é leitura: é o que o lançamento automático vai usar. */}
          {terminal.disciplina !== 'ELETRICA' && (
            <>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">Tipo do ponto</span>
                <select
                  value={terminal.tipoHidraulico ?? ''}
                  onChange={(e) =>
                    onTerminal({ tipoHidraulico: (e.target.value || null) as TipoDePontoHidraulico | null })
                  }
                  aria-label="Tipo do ponto hidráulico"
                  className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                >
                  <option value="">A classificar</option>
                  {tiposHidraulicosDa(terminal.disciplina).map((t) => (
                    <option key={t} value={t}>
                      {FICHA_DO_PONTO_HIDRAULICO[t].grupo.replace('Hidráulica — ', '')} · {FICHA_DO_PONTO_HIDRAULICO[t].rotulo}
                    </option>
                  ))}
                </select>
              </label>
              {terminal.tipoHidraulico === 'RESERVATORIO' && (
                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">Volume (L)</span>
                  <input
                    type="number"
                    min={1}
                    step={50}
                    value={terminal.volumeL ?? ''}
                    onChange={(e) => onTerminal({ volumeL: e.target.value === '' ? null : Math.max(1, Math.round(Number(e.target.value))) })}
                    aria-label="Volume do reservatório em litros"
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs tabular-nums bg-white enabled:hover:border-gray-400"
                  />
                </label>
              )}
              {/* INCÊNDIO E3.2: a RTI dentro da caixa de água fria compartilhada — o consumo
                  conta só o volume acima dela, e a rede de incêndio a cobra na conferência. */}
              {terminal.tipoHidraulico === 'RESERVATORIO' && terminal.disciplina === 'AGUA_FRIA' && (
                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">Reserva de incêndio (L)</span>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={terminal.volumeRtiL ?? ''}
                    placeholder="nenhuma"
                    onChange={(e) => {
                      const v = Math.round(Number(e.target.value));
                      onTerminal({ volumeRtiL: e.target.value === '' || !(v > 0) ? null : terminal.volumeL != null ? Math.min(v, terminal.volumeL) : v });
                    }}
                    aria-label="Reserva técnica de incêndio na caixa, em litros"
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs tabular-nums bg-white enabled:hover:border-gray-400"
                  />
                </label>
              )}
              {terminal.tipoHidraulico === 'RESERVATORIO' && terminal.disciplina === 'INCENDIO' && (
                <p className="text-[11px] text-slate-500" data-testid="caixa-de-incendio">
                  Caixa só de incêndio: o volume inteiro é reserva técnica, e sem bomba ela é a fonte por gravidade.
                </p>
              )}
              {terminal.tipoHidraulico === 'RESERVATORIO' && pecasDaCaixa && (
                <div className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600" data-testid="pecas-da-caixa">
                  {pecasDaCaixa.resumo.length === 0 ? (
                    'Boia, extravasor e limpeza já lançados.'
                  ) : (
                    <>
                      <span>Falta: {pecasDaCaixa.resumo.join(', ')}.</span>
                      <button
                        type="button"
                        onClick={pecasDaCaixa.onLancar}
                        className="ml-1 font-medium text-blue-700 hover:underline"
                      >
                        Lançar
                      </button>
                    </>
                  )}
                </div>
              )}
              {encostoDaEvaporadora && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800" data-testid="encosto-da-evaporadora">
                  <span>Fora do encosto: parte do aparelho entra na parede (ou não sopra para o ambiente).</span>
                  <button type="button" onClick={encostoDaEvaporadora.onEncostar} className="ml-1 font-medium text-blue-700 hover:underline">
                    Encostar na parede
                  </button>
                </div>
              )}
              {terminal.tipoHidraulico === 'RESERVATORIO' && (
                <div className="grid grid-cols-2 gap-2">
                  {/* E4.2: o papel (quem distribui) e a forma (o 3D e o volume). */}
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Papel</span>
                    <select
                      value={terminal.papelReservatorio ?? 'SUPERIOR'}
                      onChange={(e) => onTerminal({ papelReservatorio: e.target.value === 'SUPERIOR' ? null : (e.target.value as 'INFERIOR') })}
                      aria-label="Papel do reservatório"
                      className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                    >
                      <option value="SUPERIOR">Superior (distribui)</option>
                      <option value="INFERIOR">Inferior (recalcado)</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Forma</span>
                    <select
                      value={terminal.formaReservatorio ?? 'PRISMA'}
                      onChange={(e) => onTerminal({ formaReservatorio: e.target.value === 'PRISMA' ? null : (e.target.value as 'CILINDRO') })}
                      aria-label="Forma do reservatório"
                      className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                    >
                      <option value="PRISMA">Prismática</option>
                      <option value="CILINDRO">Cilíndrica</option>
                    </select>
                  </label>
                </div>
              )}
              {/* INCÊNDIO E1.4: o número da peça (derivado; declarar o rótulo fixa) e,
                  no sprinkler, o fator K e a posição — o K liga vazão e pressão (Q = K·√P). */}
              {numeroDeIncendio && (
                <p className="text-[11px] text-slate-600" data-testid="numero-de-incendio">
                  Número <strong>{numeroDeIncendio.numero}</strong>{' '}
                  {numeroDeIncendio.origem === 'DERIVADO'
                    ? '— derivado da posição; declare o rótulo da peça para fixá-lo'
                    : '— declarado no rótulo da peça'}
                </p>
              )}
              {(terminal.tipoHidraulico === 'BOMBA_INCENDIO' || terminal.tipoHidraulico === 'BOMBA_JOCKEY') && (
                <CamposDaBombaDeIncendio terminal={terminal} principais={bombasPrincipais.filter((b) => b.id !== terminal.id)} onBomba={(c) => onTerminal(c)} />
              )}
              {terminal.tipoHidraulico && ['DETECTOR_FUMACA', 'DETECTOR_TEMPERATURA', 'DETECTOR_CHAMA', 'ACIONADOR_MANUAL', 'AVISADOR'].includes(terminal.tipoHidraulico) && (
                <label className="block" data-testid="campos-do-laco">
                  <span className="text-[11px] font-medium text-slate-600">Laço (central)</span>
                  <select
                    value={terminal.centralAlarmeId ?? ''}
                    onChange={(e) => onTerminal({ centralAlarmeId: e.target.value || null })}
                    aria-label="Central do laço"
                    className={`mt-0.5 w-full rounded-md border px-2 py-1 text-xs ${terminal.centralAlarmeId ? 'border-gray-300' : 'border-red-300 text-red-700'} bg-white`}
                  >
                    <option value="">Fora do laço</option>
                    {(centraisDeAlarme ?? []).map((c) => (
                      <option key={c.id} value={c.id}>{c.nome}</option>
                    ))}
                  </select>
                </label>
              )}
              {terminal.tipoHidraulico === 'LUMINARIA_EMERGENCIA' && (
                <label className="block" data-testid="campos-da-luminaria-de-emergencia">
                  <span className="text-[11px] font-medium text-slate-600">Autonomia (min)</span>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    step={10}
                    value={terminal.autonomiaMin ?? ''}
                    placeholder="60"
                    onChange={(e) => {
                      if (e.target.value === '') return onTerminal({ autonomiaMin: null });
                      const x = Math.round(Number(e.target.value));
                      if (Number.isFinite(x) && x >= 1 && x <= 600) onTerminal({ autonomiaMin: x });
                    }}
                    aria-label="Autonomia da luminária de emergência (min)"
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs tabular-nums bg-white enabled:hover:border-gray-400"
                  />
                </label>
              )}
              {/* CLIMATIZAÇÃO E3.1 (04/10/2026): a CAPACIDADE declarada de quem troca calor e o
                  SISTEMA da evaporadora (a condensadora que a serve). Vazio = não declarada —
                  a E4 sugere pela carga térmica; a evaporadora sem condensadora fica avisada. */}
              {/* CLIMATIZAÇÃO E7.2 (05/10/2026): a VAZÃO de ar declarada do terminal. Vazio = a tarefa
                  "Dutos e ventilação" deriva do ambiente (calor sensível, renovação ou exaustão). */}
              {terminal.tipoHidraulico && (TIPOS_COM_VAZAO as readonly string[]).includes(terminal.tipoHidraulico) && (
                <label className="block" data-testid="campo-vazao">
                  <span className="text-[11px] font-medium text-slate-600">Vazão de ar (m³/h)</span>
                  {/* 10/10/2026: aplica ao terminar (Enter/sair), não a cada tecla. */}
                  <CampoInteiro
                    valor={terminal.vazaoM3h ?? null}
                    chave={`vazao-${terminal.id}`}
                    aoAplicar={(v) => onTerminal({ vazaoM3h: v })}
                    placeholder="derivada do ambiente"
                    ariaLabel="Vazão de ar do terminal (m³/h)"
                    className="mt-0.5 w-full"
                  />
                </label>
              )}
              {terminal.tipoHidraulico && (TIPOS_COM_CAPACIDADE as readonly string[]).includes(terminal.tipoHidraulico) && (
                <label className="block" data-testid="campo-capacidade">
                  <span className="text-[11px] font-medium text-slate-600">Capacidade (BTU/h)</span>
                  {/* 10/10/2026: aplica ao terminar (Enter/sair) — um passo de Ctrl+Z, e a potência do
                      ponto acompanha uma vez só; o número aparece com o separador de milhar. */}
                  <CampoInteiro
                    valor={terminal.capacidadeBtuH ?? null}
                    chave={`capacidade-${terminal.id}`}
                    aoAplicar={(v) => onTerminal({ capacidadeBtuH: v })}
                    placeholder="não declarada"
                    ariaLabel="Capacidade do equipamento (BTU/h)"
                    className="mt-0.5 w-full"
                  />
                  {terminal.capacidadeBtuH != null &&
                    (() => {
                      const l = leituraDaCapacidade(terminal.capacidadeBtuH, terminal.tipoHidraulico);
                      return (
                        <>
                          <span className="mt-0.5 block text-[11px] text-slate-500 tabular-nums" data-testid="leitura-da-capacidade">{l.texto}</span>
                          {l.aviso && <span className="mt-0.5 block text-[11px] text-amber-700" data-testid="aviso-da-capacidade">{l.aviso}</span>}
                        </>
                      );
                    })()}
                </label>
              )}
              {terminal.tipoHidraulico && (TIPOS_QUE_LIGAM_NA_CONDENSADORA as readonly string[]).includes(terminal.tipoHidraulico) && (
                <label className="block" data-testid="campo-condensadora">
                  <span className="text-[11px] font-medium text-slate-600">Condensadora (sistema)</span>
                  <select
                    value={terminal.condensadoraId ?? ''}
                    onChange={(e) => onTerminal({ condensadoraId: e.target.value || null })}
                    aria-label="Condensadora desta evaporadora"
                    className={`mt-0.5 w-full rounded-md border px-2 py-1 text-xs ${terminal.condensadoraId ? 'border-gray-300' : 'border-red-300 text-red-700'} bg-white`}
                  >
                    <option value="">{(condensadoras ?? []).length ? 'Sem sistema' : 'Sem condensadora no desenho'}</option>
                    {(condensadoras ?? []).filter((c) => c.id !== terminal.id).map((c) => (
                      <option key={c.id} value={c.id}>{c.nome}</option>
                    ))}
                  </select>
                </label>
              )}
              {terminal.tipoHidraulico === 'PLACA' && (
                <div className="space-y-1" data-testid="campos-da-placa">
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Código (NBR 13434)</span>
                    <select
                      value={terminal.codigoPlaca ?? ''}
                      onChange={(e) => onTerminal({ codigoPlaca: e.target.value || null })}
                      aria-label="Código da placa"
                      className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                    >
                      <option value="">A declarar</option>
                      {Object.entries(CATALOGO_DE_PLACAS).map(([cod, p]) => (
                        <option key={cod} value={cod}>
                          {cod} — {p.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                  {terminal.codigoPlaca && CATALOGO_DE_PLACAS[terminal.codigoPlaca]?.categoria === 'EQUIPAMENTO' && (
                    <p className={`text-[11px] ${terminal.alvoId ? 'text-slate-500' : 'text-red-700'}`} data-testid="alvo-da-placa">
                      {terminal.alvoId ? `Sinaliza ${nomeDoAlvo?.(terminal.alvoId) ?? terminal.alvoId}.` : 'Sem equipamento: o que ela sinalizava foi apagado.'}
                    </p>
                  )}
                  {terminal.codigoPlaca && CATALOGO_DE_PLACAS[terminal.codigoPlaca]?.categoria === 'ORIENTACAO' && (
                    <p className="text-[11px] text-slate-500">A seta aponta a rotação da peça.</p>
                  )}
                </div>
              )}
              {terminal.tipoHidraulico === 'EXTINTOR' && (
                <div className="grid grid-cols-3 gap-2" data-testid="campos-do-extintor">
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Agente</span>
                    <select
                      value={terminal.agenteExtintor ?? ''}
                      onChange={(e) => onTerminal({ agenteExtintor: (e.target.value || null) as AgenteExtintor | null })}
                      aria-label="Agente do extintor"
                      className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                    >
                      <option value="">A declarar</option>
                      {AGENTES_EXTINTORES.map((x) => (
                        <option key={x} value={x}>{ROTULO_DO_AGENTE[x]}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Carga (kg/L)</span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={terminal.cargaExtintorKg ?? ''}
                      onChange={(e) => {
                        if (e.target.value === '') return onTerminal({ cargaExtintorKg: null });
                        const x = Number(e.target.value);
                        if (Number.isFinite(x) && x > 0) onTerminal({ cargaExtintorKg: x });
                      }}
                      aria-label="Carga do extintor"
                      className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs tabular-nums bg-white enabled:hover:border-gray-400"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Capacidade</span>
                    <input
                      type="text"
                      defaultValue={terminal.capacidadeExtintora ?? ''}
                      key={terminal.id + (terminal.capacidadeExtintora ?? '')}
                      placeholder="2-A:20-B:C"
                      onBlur={(e) => {
                        const v = e.target.value.trim().toUpperCase();
                        if (v === '') onTerminal({ capacidadeExtintora: null });
                        else if (capacidadeExtintoraValida(v)) onTerminal({ capacidadeExtintora: v });
                        else e.target.value = terminal.capacidadeExtintora ?? '';
                      }}
                      aria-label="Capacidade extintora"
                      title='Como no extintor: "2-A:20-B:C" (A, B, C nessa ordem)'
                      className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                    />
                  </label>
                </div>
              )}
              {terminal.tipoHidraulico === 'SPRINKLER' && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Fator K (L/min/bar½)</span>
                    <select
                      value={terminal.fatorK ?? ''}
                      onChange={(e) => onTerminal({ fatorK: e.target.value === '' ? null : Number(e.target.value) })}
                      aria-label="Fator K do sprinkler"
                      className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                    >
                      <option value="">Padrão ({FICHA_DO_PONTO_HIDRAULICO.SPRINKLER.fatorK})</option>
                      {FATORES_K_COMERCIAIS.filter((k) => k !== FICHA_DO_PONTO_HIDRAULICO.SPRINKLER.fatorK).map((k) => (
                        <option key={k} value={k}>
                          K {k}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">Posição</span>
                    <select
                      value={terminal.posicaoSprinkler ?? 'PENDENTE'}
                      onChange={(e) => onTerminal({ posicaoSprinkler: e.target.value === 'PENDENTE' ? null : (e.target.value as PosicaoDoSprinkler) })}
                      aria-label="Posição do sprinkler"
                      className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                    >
                      {POSICOES_DO_SPRINKLER.map((p) => (
                        <option key={p} value={p}>
                          {ROTULO_DA_POSICAO[p]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {terminal.tipoHidraulico && (
                <p className="text-[11px] text-slate-500" data-testid="ficha-hidraulica">
                  {(() => {
                    const f = FICHA_DO_PONTO_HIDRAULICO[terminal.tipoHidraulico];
                    const partes: string[] = [];
                    if (f.pesoNbr5626 != null && terminal.disciplina !== 'ESGOTO') partes.push(`peso ${String(f.pesoNbr5626).replace('.', ',')} (NBR 5626)`);
                    if (f.uhcNbr8160 != null && terminal.disciplina === 'ESGOTO') partes.push(`${f.uhcNbr8160} UHC (NBR 8160)`);
                    const dn = f.dnMinimoMm[terminal.disciplina];
                    if (dn != null) partes.push(`DN mínimo ${dn} mm`);
                    return partes.length > 0 ? partes.join(' · ') : f.ajuda;
                  })()}
                </p>
              )}
            </>
          )}

          {/* E4.3/E4.4: ENTRADA DE SERVIÇO e MEDIDOR não têm circuito — têm o QUADRO
              a que se ligam, e o medidor tem a UNIDADE que mede. */}
          {terminal.disciplina === 'ELETRICA' && (terminal.tipoEletrico === 'ENTRADA_SERVICO' || terminal.tipoEletrico === 'MEDIDOR') && (
            <>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">Quadro (entrada / medição)</span>
                <select
                  value={terminal.quadroId ?? ''}
                  onChange={(e) => onTerminal({ quadroId: e.target.value || null })}
                  aria-label="Quadro da entrada"
                  className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                >
                  <option value="">Sem quadro</option>
                  {(quadrosParaEntrada ?? []).map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.nome}
                    </option>
                  ))}
                </select>
              </label>
              {terminal.tipoEletrico === 'MEDIDOR' && (
                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">Unidade medida</span>
                  <select
                    value={terminal.unidadeId ?? ''}
                    onChange={(e) => onTerminal({ unidadeId: e.target.value || null })}
                    aria-label="Unidade medida"
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                  >
                    <option value="">— (medidor geral / serviço)</option>
                    {(unidadesParaMedidor ?? []).map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.numero}
                      </option>
                    ))}
                  </select>
                  {(unidadesParaMedidor ?? []).length === 0 && <span className="mt-0.5 block text-[10px] text-slate-500">Sem unidades no Empreendimento ainda.</span>}
                </label>
              )}
            </>
          )}
          {/* ⚠️ CIRCUITO e POTÊNCIA só no ponto ELÉTRICO. Num ponto de água
              eles não significam nada, e um campo que não significa nada é um
              convite a preencher com qualquer coisa. */}
          {terminal.disciplina === 'ELETRICA' && (
            <>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">Circuito</span>
                <select
                  value={terminal.circuitoId ?? ''}
                  onChange={(e) => onTerminal({ circuitoId: e.target.value || null })}
                  className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                >
                  <option value="">Sem circuito</option>
                  {circuitos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.quadroNome} · {c.nome}
                    </option>
                  ))}
                </select>
                {circuitos.length === 0 && (
                  <span className="mt-0.5 block text-[10px] text-slate-500">
                    Nenhum circuito ainda — crie um no painel <strong>Elétrica</strong>.
                  </span>
                )}
                {/* E1.3: tensão e ligação DERIVADAS do circuito (o ponto não as
                    guarda — duas verdades divergiriam), e o padrão da tomada
                    pela corrente. */}
                {(() => {
                  const c = circuitos.find((x) => x.id === terminal.circuitoId);
                  if (!c || (c.tensaoV == null && !c.ligacao)) return null;
                  const ehTomada = terminal.tipoEletrico === 'TUG' || terminal.tipoEletrico === 'TUE';
                  const padrao = ehTomada ? padraoDaTomada(terminal.potenciaW, c.tensaoV) : null;
                  return (
                    <span className="mt-0.5 block text-[10px] text-slate-600" data-testid="derivado-do-circuito">
                      Do circuito: {c.tensaoV != null ? `${c.tensaoV} V` : 'tensão não declarada'}
                      {c.ligacao ? ` · ${c.ligacao === 'FN' ? 'F-N' : c.ligacao === 'FF' ? 'F-F' : 'trifásico'}` : ''}
                      {padrao ? ` · tomada ${padrao}` : ''}
                    </span>
                  );
                })()}
              </label>

              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">
                  Potência declarada ({UNIDADE_DE_POTENCIA})
                </span>
                <input
                  type="number"
                  min={0}
                  value={terminal.potenciaW ?? ''}
                  onChange={(e) =>
                    onTerminal({ potenciaW: e.target.value === '' ? null : Number(e.target.value) })
                  }
                  placeholder={UNIDADE_DE_POTENCIA}
                  className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                />
                {/* ⚠️ Vazio é DIFERENTE de zero, e a frase existe para isso: em
                    branco o ponto entra na contagem e não na carga, e o quadro
                    de cargas o mostra como incompleto. */}
                <span className="mt-0.5 block text-[10px] text-slate-500">
                  Em branco é <strong>não informado</strong>, não zero: o ponto conta e a
                  carga dele fica de fora da soma.
                </span>
              </label>

              {/* ── A VARIANTE DO INTERRUPTOR ─────────────────────────────
                  Uma, duas ou três seções, paralelo, intermediário — cada uma
                  com o seu símbolo (simbologia informada em 10/09/2026). */}
              {terminal.tipoEletrico === 'INTERRUPTOR' && (
                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">Interruptor</span>
                  <select
                    value={terminal.interruptor ?? 'UMA_SECAO'}
                    onChange={(e) => onTerminal({ interruptor: e.target.value as TipoDeInterruptor })}
                    aria-label="Variante do interruptor"
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                  >
                    {TIPOS_DE_INTERRUPTOR.map((v) => (
                      <option key={v} value={v}>
                        {ROTULO_DO_INTERRUPTOR[v]}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* ── A LETRA DO COMANDO ────────────────────────────────────
                  "a", "b", "c": o interruptor `a` comanda a luminária `a`. É a
                  convenção da prancha, e é uma RELAÇÃO escrita como texto —
                  ver o cabeçalho do campo no kernel. */}
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">Comando</span>
                <input
                  type="text"
                  maxLength={4}
                  value={terminal.comando ?? ''}
                  onChange={(e) => onTerminal({ comando: e.target.value || null })}
                  placeholder="a"
                  aria-label="Letra do comando"
                  className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
                />
                <span className="mt-0.5 block text-[10px] text-slate-500">
                  {terminal.tipoEletrico === 'INTERRUPTOR' && secoesDoInterruptor(terminal) > 1 ? (
                    <>
                      Uma letra por seção, na ordem do símbolo:{' '}
                      <strong>{secoesDoInterruptor(terminal) === 2 ? 'ab' : 'abc'}</strong>. Cada
                      letra comanda a luminária de mesma letra.
                    </>
                  ) : (
                    <>
                      A letra que liga interruptor e ponto de luz: o interruptor{' '}
                      <strong>a</strong> comanda a luminária <strong>a</strong>. Ela aparece ao
                      lado do símbolo no desenho.
                    </>
                  )}
                </span>
              </label>
              {/* E2.1: a ESCADA — o paralelo de baixo e o de cima comandam a mesma
                  luz. Marcado, a letra deste ponto vale no desenho inteiro; sem
                  a marca, a letra é do pavimento (o "a" do térreo não é o "a" do
                  andar de cima). Só com letra. */}
              {(terminal.tipoEletrico === 'INTERRUPTOR' || terminal.tipoEletrico?.startsWith('ILUMINACAO')) && (
                <label className="flex items-center gap-2 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={terminal.comandoGlobal === true}
                    disabled={!terminal.comando?.trim()}
                    onChange={(e) => onTerminal({ comandoGlobal: e.target.checked })}
                    aria-label="Comando entre pavimentos"
                    title={terminal.comando?.trim() ? 'A letra vale no desenho inteiro — o par do paralelo ou a luz podem estar em outro pavimento (escada)' : 'Dê uma letra ao comando primeiro'}
                    className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  Comando entre pavimentos (escada)
                </label>
              )}
            </>
          )}

          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">Item de catálogo</span>
            <input
              type="text"
              value={terminal.itemCode ?? ''}
              onChange={(e) => onTerminal({ itemCode: e.target.value })}
              placeholder="ex.: 91953"
              className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
            />
          </label>
        </div>

        {onExcluir && <BotaoExcluir rotulo="Excluir ponto" onClick={onExcluir} />}
        <IdentificadorDoElemento uid={terminal.uid} familia="terminal" />
      </div>
    );
  }

  if (!trecho) return null;

  const prumada = ehPrumada(trecho);
  const desnivelMm = trecho.cotaBMm - trecho.cotaAMm;
  const plantaMm = Math.hypot(trecho.b.x - trecho.a.x, trecho.b.y - trecho.a.y);
  const comprimentoM = comprimentoDoTrecho(trecho) / 1000;
  // A inclinação em porcentagem — o número que quem faz esgoto procura. Sem
  // percurso em planta não há inclinação: uma prumada é vertical, não é uma
  // rampa de 100%.
  const inclinacaoPct = plantaMm > 0 ? (desnivelMm / plantaMm) * 100 : null;

  return (
    <div className="border-b border-slate-200 px-4 py-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {trecho.disciplina === 'ELETRICA' ? 'Eletroduto selecionado' : 'Tubulação selecionada'}
      </h3>

      {/* O RESULTADO EM PALAVRAS, antes dos campos — como no painel da escada. */}
      <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-600">
        {prumada ? (
          <MoveVertical className="h-3 w-3 shrink-0" />
        ) : (
          <ArrowDownRight className="h-3 w-3 shrink-0" />
        )}
        <span>
          {prumada ? (
            <>
              <strong>Prumada</strong> de {comprimentoM.toFixed(3)} m
            </>
          ) : (
            <>
              {comprimentoM.toFixed(3)} m
              {desnivelMm !== 0 && inclinacaoPct !== null && (
                <>
                  {' '}
                  com caimento de <strong>{Math.abs(inclinacaoPct).toFixed(1)}%</strong>
                </>
              )}
            </>
          )}
        </span>
      </p>

      <div className="mt-2 space-y-2">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Disciplina</span>
          <select
            value={trecho.disciplina}
            onChange={(e) => onTrecho({ disciplina: e.target.value as DisciplinaDeRede })}
            className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
          >
            {DISCIPLINAS.map((d) => (
              <option key={d} value={d}>
                {ROTULO_DA_DISCIPLINA[d]}
              </option>
            ))}
          </select>
        </label>

        {/* CLIMATIZAÇÃO E7.1 (05/10/2026): o duto é redondo (a bitola é o diâmetro) ou
            retangular (a bitola é a LARGURA e a altura vem ao lado). O flexível é só redondo. */}
        {trecho.disciplina === 'MECANICA' && (
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">Seção do duto</span>
            <select
              value={trecho.alturaDutoMm != null ? 'RETANGULAR' : 'REDONDA'}
              onChange={(e) => onTrecho({ alturaDutoMm: e.target.value === 'RETANGULAR' ? Math.max(100, Math.round(trecho.bitolaMm / 2)) : null })}
              disabled={trecho.material === 'DUTO_FLEXIVEL'}
              title={trecho.material === 'DUTO_FLEXIVEL' ? 'duto flexível é sempre redondo — troque o material para fazer retangular' : undefined}
              aria-label="Seção do duto"
              className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-50 bg-white enabled:hover:border-gray-400 disabled:bg-gray-50"
            >
              <option value="REDONDA">Redonda</option>
              <option value="RETANGULAR">Retangular</option>
            </select>
          </label>
        )}
        <CampoMedida
          rotulo={trecho.disciplina === 'MECANICA' ? (trecho.alturaDutoMm != null ? 'Largura' : 'Diâmetro') : 'Bitola'}
          valor={trecho.bitolaMm}
          casas={0}
          sufixo="mm"
          chave={`bitola-${trecho.id}`}
          aoAplicar={(v) => onTrecho({ bitolaMm: v })}
          ariaLabel="Bitola do trecho, em milímetros"
        />
        {trecho.disciplina === 'MECANICA' && trecho.alturaDutoMm != null && (
          <CampoMedida
            rotulo="Altura"
            valor={trecho.alturaDutoMm}
            casas={0}
            sufixo="mm"
            chave={`altura-duto-${trecho.id}`}
            aoAplicar={(v) => onTrecho({ alturaDutoMm: v > 0 ? Math.round(v) : null })}
            ariaLabel="Altura do duto retangular, em milímetros"
          />
        )}
        {/* CLIMATIZAÇÃO E3.2 (04/10/2026): a linha frigorígena é UM trecho com dois diâmetros —
            a bitola é a de líquido e esta a de sucção; o isolamento vale na linha, no dreno e no duto. */}
        {trecho.disciplina === 'FRIGORIGENA' && (
          <CampoMedida
            rotulo="Sucção"
            valor={trecho.bitolaSuccaoMm ?? trecho.bitolaMm}
            casas={0}
            sufixo="mm"
            chave={`succao-${trecho.id}`}
            aoAplicar={(v) => onTrecho({ bitolaSuccaoMm: v > 0 ? Math.round(v) : null })}
            ariaLabel="Diâmetro da linha de sucção, em milímetros"
          />
        )}
        {(trecho.disciplina === 'FRIGORIGENA' || trecho.disciplina === 'DRENO_AC' || trecho.disciplina === 'MECANICA') && (
          <CampoMedida
            rotulo="Isolamento"
            valor={trecho.isolamentoMm ?? 0}
            casas={0}
            sufixo="mm"
            chave={`isolamento-${trecho.id}`}
            aoAplicar={(v) => onTrecho({ isolamentoMm: v > 0 ? Math.round(v) : null })}
            ariaLabel="Espessura do isolamento térmico, em milímetros"
          />
        )}

        {/* MATERIAL (28/09/2026, E1.1 do roadmap hidrossanitário): só no cano de
            água, que é onde ele muda o diâmetro interno e a perda de carga. O
            vazio é o padrão da rede (PVC na fria, CPVC na quente), dito na opção. */}
        {/* Incêndio E1.2: a rede de incêndio também tem material (aço, CPVC de sprinkler) —
            e cada rede só oferece os materiais que ela admite. */}
        {MATERIAIS_DA_DISCIPLINA[trecho.disciplina] && (
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">Material</span>
            <select
              value={trecho.material ?? ''}
              onChange={(e) => onTrecho({ material: (e.target.value || null) as MaterialDeTubo | null })}
              aria-label="Material do tubo"
              className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
            >
              {/* E7.1: o duto tem materiais mas NÃO tem padrão (dar um mudaria a chave de quantitativo dos dutos existentes). */}
              <option value="">{materialPadraoDaDisciplina(trecho.disciplina) ? `Padrão da rede (${FICHA_DO_MATERIAL[materialPadraoDaDisciplina(trecho.disciplina)!].rotulo})` : 'Não declarado'}</option>
              {(MATERIAIS_DA_DISCIPLINA[trecho.disciplina] ?? []).map((m) => (
                <option key={m} value={m}>
                  {FICHA_DO_MATERIAL[m].rotulo}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* ⚠️ CIRCUITO e CONDUTORES só no trecho ELÉTRICO: num cano de água eles
            não significam nada, e campo que não significa nada é convite a
            preencher com qualquer coisa. */}
        {trecho.disciplina === 'ELETRICA' && (
          <>
            {/* VÁRIOS circuitos no mesmo eletroduto (15/09/2026): a norma admite,
                e o tronco que sai do quadro é compartilhado por construção. Cada
                caixa liga/desliga um circuito neste trecho. A SEÇÃO escrita ao
                lado do traço continua sendo a do circuito — não se digita aqui. */}
            <fieldset className="block">
              <legend className="text-[11px] font-medium text-slate-600">
                Circuitos neste eletroduto
                <span className="ml-1 font-normal text-slate-400">({(trecho.circuitoIds ?? []).length})</span>
              </legend>
              {circuitos.length === 0 ? (
                <p className="mt-0.5 text-xs text-slate-400">Nenhum circuito criado — crie no Quadro de cargas.</p>
              ) : (
                <ul className="mt-0.5 max-h-40 space-y-0.5 overflow-y-auto rounded-md border border-slate-200 px-2 py-1">
                  {circuitos.map((c) => {
                    const ligado = (trecho.circuitoIds ?? []).includes(c.id);
                    return (
                      <li key={c.id}>
                        <label className="flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={ligado}
                            aria-label={`Circuito ${c.nome} neste trecho`}
                            onChange={(e) => {
                              const atuais = trecho.circuitoIds ?? [];
                              onTrecho({
                                circuitoIds: e.target.checked ? [...atuais, c.id] : atuais.filter((id) => id !== c.id),
                              });
                            }}
                          />
                          <span className="truncate">
                            {c.quadroNome} · {c.nome}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>
            <CampoMedida
              rotulo="Condutores"
              valor={trecho.condutores ?? 0}
              casas={0}
              sufixo="fios"
              chave={`cond-${trecho.id}`}
              aoAplicar={(v) => onTrecho({ condutores: v > 0 ? Math.round(v) : null })}
              ariaLabel="Quantos condutores passam no eletroduto"
            />
            <span className="block text-[10px] text-slate-500">
              São os traços cruzando a linha na prancha. <strong>Em branco, a fiação é DERIVADA</strong> dos
              esquemas de ligação (fase, neutro, retorno, terra pelo caminho até o quadro e até o
              interruptor); um número aqui vence a derivação — e aparece como divergência.
            </span>
            {/* E2.2: a composição derivada, e a divergência quando o declarado vence. */}
            {fiacao && (
              <p
                className={`text-[10px] ${fiacao.divergente ? 'text-amber-700' : fiacao.origem === 'BASE' ? 'text-slate-400' : 'text-slate-600'}`}
                aria-label="Fiação derivada"
                data-testid="fiacao-derivada"
              >
                {fiacao.origem === 'BASE'
                  ? `Fiação pela base da ligação (${fiacao.resumo || 'sem circuito'}) — nenhum ponto deste trecho tem caminho até o quadro.`
                  : `Fiação derivada: ${fiacao.resumo} (${fiacao.derivados} ${fiacao.derivados === 1 ? 'condutor' : 'condutores'})`}
                {fiacao.divergente && fiacao.declarados != null && (
                  <>
                    {' · '}
                    <span className="font-medium">declarado {fiacao.declarados} ≠ derivado {fiacao.derivados}</span>
                    {' · '}
                    <button type="button" onClick={() => onTrecho({ condutores: null })} className="font-medium text-blue-700 hover:underline">
                      usar derivado
                    </button>
                  </>
                )}
              </p>
            )}
            {/* F9 — a taxa de ocupação (6.2.11.1.6), calculada pelo editor com a
                seção do circuito e as tabelas de catálogo das hipóteses. */}
            {ocupacao !== undefined && (
              <p
                className={`text-[10px] ${ocupacao?.ocupacao ? (ocupacao.ocupacao.atende ? 'text-emerald-700' : 'text-red-700') : 'text-slate-400'}`}
                aria-label="Ocupação do eletroduto"
              >
                {ocupacao?.ocupacao
                  ? `Ocupação ${ocupacao.ocupacao.ocupacaoPct.toFixed(0)} % (${ocupacao.ocupacao.condutores} × ${String(ocupacao.ocupacao.secaoMm2).replace('.', ',')} mm² em Ø${ocupacao.ocupacao.bitolaMm}) · limite ${ocupacao.ocupacao.limitePct} % (6.2.11.1.6)${ocupacao.ocupacao.atende ? ' ✓' : ocupacao.ocupacao.bitolaQueAtendeMm ? ` ✗ — Ø${ocupacao.ocupacao.bitolaQueAtendeMm} atenderia` : ' ✗'}`
                  : `Ocupação não avaliada: ${ocupacao?.motivo ?? '—'}.`}
              </p>
            )}
          </>
        )}

        {/* ⚠️ AS DUAS COTAS, lado a lado e independentes. É o que faz a prumada
            e o caimento existirem — ver o cabeçalho deste arquivo. */}
        <div className="grid grid-cols-2 gap-2">
          <CampoMedida
            rotulo="Cota início"
            valor={trecho.cotaAMm}
            casas={0}
            sufixo="mm"
            chave={`cotaA-${trecho.id}`}
            aoAplicar={(v) => onTrecho({ cotaAMm: v })}
            ariaLabel="Cota da ponta inicial, em milímetros do piso"
          />
          <CampoMedida
            rotulo="Cota fim"
            valor={trecho.cotaBMm}
            casas={0}
            sufixo="mm"
            chave={`cotaB-${trecho.id}`}
            aoAplicar={(v) => onTrecho({ cotaBMm: v })}
            ariaLabel="Cota da ponta final, em milímetros do piso"
          />
        </div>
        <p className="text-[10px] text-slate-500">
          Em milímetros <strong>do piso do pavimento</strong>. Negativo é abaixo dele —
          é onde o esgoto corre.
        </p>

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Item de catálogo</span>
          <input
            type="text"
            value={trecho.itemCode ?? ''}
            onChange={(e) => onTrecho({ itemCode: e.target.value })}
            placeholder="ex.: 91834"
            className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
          />
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Rótulo</span>
          <input
            type="text"
            value={trecho.rotulo ?? ''}
            onChange={(e) => onTrecho({ rotulo: e.target.value })}
            placeholder="ex.: AF-1, Coluna 3"
            className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
          />
        </label>
      </div>

      {onExcluir && <BotaoExcluir rotulo="Excluir trecho" onClick={onExcluir} />}
      <IdentificadorDoElemento uid={trecho.uid} familia="trecho" />
    </div>
  );
}
