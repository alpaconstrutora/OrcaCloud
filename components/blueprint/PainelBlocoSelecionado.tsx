/**
 * O BLOCO DE MASSA selecionado (Estudo de Massa, M1): nome, uso, pavimentos,
 * piso a piso e cota da base — e o que o motor diz dele (projeção, construída,
 * computável, altura, pavimentos fora do envelope/acima do gabarito).
 * Molde: `PainelVagaSelecionada`.
 *
 * M6a: o PAVIMENTO TIPO — o esquema que a divisão propõe (corredor, núcleo,
 * unidades com canto e orientação) e as duas saídas: criar uma alternativa com
 * o pavimento tipo montado, ou montar neste estudo (um lote; Ctrl+Z desfaz).
 *
 * Garagem (pendências de 03/10/2026): o bloco de GARAGEM lança os pavimentos dele com as vagas reais.
 *
 * Pavimento (27/10/2026): *"permitir clicar em cada pavimento e identificar em propriedades"* — o piso clicado no
 * 3D (ou escolhido nos botões daqui) com as cotas, a área e a conferência dele (`resumoDoPiso`).
 *
 * Empreendimento (27/10/2026): *"trazer tudo conforme está no empreendimento da aba torres e unidades"* — de qual
 * torre o bloco é, os pavimentos dela × os da planta, o nome de cada pavimento e o "Ajustar ao Empreendimento".
 *
 * Unidades (27/10/2026): *"… também de cada unidade em cada pavimento"* — o pavimento escolhido lista as unidades do
 * Empreendimento naquele andar; a clicada (aqui ou no 3D) mostra os dados dela.
 */
import React, { useState } from 'react';
import { ROTULO_DO_ESQUEMA, type DivisaoDoPavimento } from '../../utils/blueprintPavimentoTipoDaMassa';
import { ROTULO_DO_PONTO_CARDEAL } from '../../utils/blueprintGrafoEspacial';
import type { Bloco, UsoDoBloco } from '../../utils/blueprintKernel';
import { MAX_PAVIMENTOS_DO_BLOCO, ROTULO_DO_USO_DO_BLOCO, USOS_DO_BLOCO } from '../../utils/blueprintKernel';
import { resumoDoPiso, type MedidaDoBloco } from '../../utils/blueprintMassa';
import type { ConferenciaDaDistancia, LinhaDoAjuste, PapelDoBloco } from '../../utils/blueprintAjusteAoEmpreendimento';
import { chaveDaUnidade, type UnidadeDoPiso } from '../../utils/blueprintEstruturaDaTorre';
import { UNIT_STATUS_LABEL } from '../../utils/empreendimentoComercial';
import type { EscolhaDaArrumacao } from '../../utils/blueprintUnidadesNoPavimento';
import type { OrdemDasUnidadesNaPlanta } from '../../types/empreendimento';
import type { SituacaoDoPredioNoEspelho } from '../../utils/espelhoPlantaDaPlanta';
import IdentificadorDoElemento from './IdentificadorDoElemento';

interface Props {
  bloco: Bloco | null;
  /** A medida do motor para este bloco; null quando ainda não calculada. */
  medida: MedidaDoBloco | null;
  onProps: (campos: { nome?: string; uso?: UsoDoBloco; pavimentos?: number; peDireitoMm?: number; cotaBaseMm?: number }) => void;
  onExcluir: () => void;
  onAbrirEstudo: () => void;
  /** O pavimento em destaque (1 = o de baixo); null = nenhum. Clicar no 3D ou nos botões escolhe. */
  pisoSelecionado?: number | null;
  onPiso?: (indice: number | null) => void;
  /** As unidades do Empreendimento no pavimento escolhido; a escolhida (`chaveDaUnidade`) e a troca. */
  unidadesDoPiso?: UnidadeDoPiso[];
  unidadeSelecionada?: string | null;
  onUnidade?: (chave: string | null) => void;
  /**
   * Como as unidades se arrumam no andar (28/10/2026, *"pelas setas ou pela posição. O usuário escolhe"*): "Do
   * Empreendimento" segue a torre (`daTorre`, de Torres e Unidades); "Pela posição" e "Pelas setas" valem só para quem
   * escolheu.
   */
  arrumacaoDasUnidades?: {
    modo: EscolhaDaArrumacao;
    onModo: (modo: EscolhaDaArrumacao) => void;
    torre?: string | null;
    daTorre?: OrdemDasUnidadesNaPlanta | null;
    /** Arrastar na planta baixa (28/10/2026): vale para o pavimento ou para a coluna inteira; e o que a última troca fez. */
    alcance?: { valor: 'PAVIMENTO' | 'COLUNA'; onValor: (v: 'PAVIMENTO' | 'COLUNA') => void };
    mensagem?: { texto: string; erro: boolean } | null;
  };
  /** O que a posição/orientação do cadastro não deixou fazer neste pavimento (28/10/2026). */
  avisosDasUnidades?: string[];
  /** A torre do Empreendimento casada com o bloco (pelo nome), a comparação e o ajuste de todos os blocos. */
  empreendimento?: {
    nome: string;
    papel: PapelDoBloco | null;
    linha: LinhaDoAjuste | null;
    /** A distância às outras torres que o Empreendimento pede, medida nos blocos (28/10/2026). */
    distancias?: ConferenciaDaDistancia[];
    avisos: string[];
    /** Quantas mudanças o "Ajustar" faria; 0 = já segue. */
    pendentes: number;
    onAjustar: () => Promise<string | void>;
    /**
     * O CONTORNO DAS TORRES NO ESPELHO DE VENDAS 3D (F1b, 10/11/2026): os portais desenham a torre com o contorno que
     * a Planta envia ao Empreendimento. Ausente = a planta não tem bloco casado com torre.
     */
    contorno?: {
      /** Quantas torres têm bloco na planta. */
      total: number;
      /** Quantas estão com o contorno diferente do gravado (ou nunca enviado); 0 = o espelho já tem o desenho atual. */
      pendentes: number;
      /** Quando foi o último envio (ISO); null = nunca. */
      enviadoEm: string | null;
      onEnviar: () => Promise<string | void>;
    };
    /**
     * A PLANTA DOS ANDARES NO ESPELHO (P2, 12/12/2026): a situação pela assinatura do envio, o que fica de fora e o botão
     * que abre o envio. Ausente = a planta não tem torre do Empreendimento para receber.
     */
    predio?: {
      /** null = ainda lendo o que as torres têm. */
      situacao: SituacaoDoPredioNoEspelho | null;
      /** Pavimentos desenhados e andares que eles cobrem. */
      pavimentos: number;
      andares: number;
      /** Unidades do desenho sem ligação com uma unidade das torres (não aparecem no Espelho). */
      semLigacao: number;
      /** Por que não há o que enviar; null = pode enviar. */
      motivo: string | null;
      onAbrir: () => void;
    };
  } | null;
  /** M6a: a divisão do pavimento tipo deste bloco (ou o motivo de não haver) e as saídas. */
  pavimentoTipo?: {
    divisao: DivisaoDoPavimento | null;
    motivo: string | null;
    onCriarAlternativa: () => Promise<string | void>;
    onMontarAqui: () => Promise<string | void>;
    /** PA2 do prédio automático (13/11/2026): abre a tela que gera o prédio inteiro numa prévia (tipo, cópias e plantas). */
    onPredioAutomatico?: () => void;
  };
  /** M6b: a planta interna das unidades do pavimento tipo já montado (gerador da E6.2). */
  plantas?: {
    /** Quantas unidades ainda não têm planta interna; 0 = todas já têm. */
    pendentes: number;
    onGerar: () => Promise<string | void>;
  };
  /** Bloco de garagem: os pavimentos dele com as vagas reais (lançador da E2.5). */
  garagem?: {
    /** Pavimentos da garagem já lançados (0 = ainda não). */
    lancados: number;
    onLancar: () => Promise<string | void>;
  };
}

const DICA_DA_POSICAO = 'Pela Posição (frente, fundos, lateral) e a Orientação do cadastro; sem elas, pelo número (101 sobre 201), com as fileiras de áreas parecidas.';
const DICA_DAS_SETAS = 'Na ordem das setas ↑↓ da aba Torres e Unidades: a 1ª metade numa fileira, a 2ª na outra.';
const DICA_DO_ARRASTO = 'Onde cada unidade foi arrastada na planta baixa (arraste uma sobre a outra para trocar); andar nunca arrastado, pela posição.';
const ARRUMACOES: { modo: EscolhaDaArrumacao; rotulo: string; dica: string }[] = [
  { modo: 'DO_EMPREENDIMENTO', rotulo: 'Do Empreendimento', dica: 'Como cada torre está em Torres e Unidades › Unidades.' },
  { modo: 'AUTOMATICA', rotulo: 'Pela posição', dica: DICA_DA_POSICAO },
  { modo: 'EMPREENDIMENTO', rotulo: 'Pelas setas', dica: DICA_DAS_SETAS },
  { modo: 'ARRASTO', rotulo: 'Arrastado na planta', dica: DICA_DO_ARRASTO },
];
const DICA_DE: Record<OrdemDasUnidadesNaPlanta, string> = { POSICAO: DICA_DA_POSICAO, SETAS: DICA_DAS_SETAS, ARRASTO: DICA_DO_ARRASTO };
const COMO_NO_EMPREENDIMENTO: Record<OrdemDasUnidadesNaPlanta, string> = { POSICAO: 'pela posição', SETAS: 'pelas setas', ARRASTO: 'arrastado na planta' };
/** O texto sob os botões: o que a escolha faz e, fora de "Do Empreendimento", que vale só para quem escolheu. */
function dicaDaArrumacao(modo: EscolhaDaArrumacao, torre: string | null | undefined, daTorre: OrdemDasUnidadesNaPlanta | null | undefined): string {
  const daTorreOuPosicao: OrdemDasUnidadesNaPlanta = daTorre ?? 'POSICAO';
  const doEmpreendimento = COMO_NO_EMPREENDIMENTO[daTorreOuPosicao];
  const quem = torre ? `a ${torre}` : 'a torre';
  if (modo === 'DO_EMPREENDIMENTO') return `Como ${quem} está em Torres e Unidades › Unidades: ${doEmpreendimento}. ${DICA_DE[daTorreOuPosicao]}`;
  const dica = modo === 'EMPREENDIMENTO' ? DICA_DAS_SETAS : modo === 'ARRASTO' ? DICA_DO_ARRASTO : DICA_DA_POSICAO;
  return `${dica} Só na sua visualização — no Empreendimento, ${quem} está ${doEmpreendimento}.`;
}

const fmtElevacao = (mm: number) => `${mm < 0 ? '-' : '+'}${(Math.abs(mm) / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const n2 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PainelBlocoSelecionado({ bloco, medida, onProps, onExcluir, onAbrirEstudo, pisoSelecionado = null, onPiso, unidadesDoPiso = [], unidadeSelecionada = null, onUnidade, arrumacaoDasUnidades, avisosDasUnidades = [], empreendimento = null, pavimentoTipo, plantas, garagem }: Props) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [resultado, setResultado] = useState<string | null>(null);
  /** De qual ação é o `resultado` — cada seção mostra só o seu. */
  const [deQuem, setDeQuem] = useState<string | null>(null);
  if (!bloco) return null;
  /** "10/11/2026 14:32" — quando o contorno foi enviado. */
  const quandoFoi = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const agir = async (nome: string, fn: () => Promise<string | void>) => {
    setOcupado(nome);
    setDeQuem(nome);
    setResultado(null);
    try {
      setResultado((await fn()) || null);
    } catch (e) {
      setResultado(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  };
  const dv = pavimentoTipo?.divisao ?? null;
  const campo = 'rounded-md border border-gray-300 px-2 py-1 text-xs font-normal text-slate-800 bg-white enabled:hover:border-gray-400';
  const foraDoEnvelope = medida?.pisos.filter((p) => p.cabe === false) ?? [];
  const acimaDoGabarito = medida?.pisos.filter((p) => p.acimaDoGabarito) ?? [];
  const nomesDosPisos = empreendimento?.papel?.nomesDosPisos;
  const resumo = medida && pisoSelecionado !== null ? resumoDoPiso(medida, pisoSelecionado, nomesDosPisos) : null;
  // A elevação do pavimento no Empreendimento (27/10/2026): não deixa dúvida de que andar é este.
  const pisoDoEmpreendimento = pisoSelecionado !== null ? (empreendimento?.papel?.pisos[pisoSelecionado - 1] ?? null) : null;
  const linha = empreendimento?.linha ?? null;
  const unidade = unidadesDoPiso.find((u) => chaveDaUnidade(u) === unidadeSelecionada) ?? null;
  const ORIENTACAO: Record<string, string> = { NORTE: 'Norte', SUL: 'Sul', LESTE: 'Leste', OESTE: 'Oeste' };
  const POSICAO: Record<string, string> = { FRENTE: 'frente', LATERAL: 'lateral', FUNDOS: 'fundos' };
  const ESTADO_DA_LINHA: Record<LinhaDoAjuste['estado'], string> = { OK: 'confere', AJUSTAR: 'a ajustar', SEM_BLOCO: 'sem bloco', SEM_PAVIMENTOS: 'sem pavimentos' };
  const FONTE: Record<LinhaDoAjuste['fonte'], string> = { CADASTRO: 'pelo cadastro de pavimentos', UNIDADES: 'pelos andares das unidades', FLOORS_COUNT: 'pelo número de pavimentos da torre', NENHUMA: 'sem dados' };
  return (
    <div className="border-b border-slate-200 px-4 py-3" data-testid="painel-bloco">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-700">
            Bloco de massa · {bloco.nome}
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {ROTULO_DO_USO_DO_BLOCO[bloco.uso]} · {bloco.pavimentos} pav × {n2(bloco.peDireitoMm / 1000)} m
            {medida ? ` · ${n2(medida.projecaoM2)} m² de projeção · ${n2(medida.areaConstruidaM2)} m² construídos` : ''}
          </p>
          <IdentificadorDoElemento uid={bloco.uid} familia="bloco" />
        </div>
        <button type="button" onClick={onExcluir} className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700">
          Excluir
        </button>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 text-xs font-semibold text-slate-500">
        <label className="col-span-2 flex flex-col gap-1">
          Nome
          <input
            type="text"
            key={`${bloco.id}-nome-${bloco.nome}`}
            defaultValue={bloco.nome}
            maxLength={40}
            aria-label="Nome do bloco"
            onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== bloco.nome && onProps({ nome: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className={campo}
          />
        </label>
        <label className="flex flex-col gap-1">
          Uso
          <select value={bloco.uso} onChange={(e) => onProps({ uso: e.target.value as UsoDoBloco })} aria-label="Uso do bloco" className={campo}>
            {USOS_DO_BLOCO.map((u) => (
              <option key={u} value={u}>{ROTULO_DO_USO_DO_BLOCO[u]}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Pavimentos
          <input
            type="number"
            min={1}
            max={MAX_PAVIMENTOS_DO_BLOCO}
            step={1}
            key={`${bloco.id}-pav-${bloco.pavimentos}`}
            defaultValue={bloco.pavimentos}
            aria-label="Número de pavimentos do bloco"
            onBlur={(e) => {
              const v = Math.round(Number(e.target.value));
              if (v >= 1 && v <= MAX_PAVIMENTOS_DO_BLOCO && v !== bloco.pavimentos) onProps({ pavimentos: v });
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className={campo}
          />
        </label>
        <label className="flex flex-col gap-1">
          Piso a piso (m)
          <input
            type="number"
            min={2}
            max={15}
            step={0.05}
            key={`${bloco.id}-pd-${bloco.peDireitoMm}`}
            defaultValue={bloco.peDireitoMm / 1000}
            aria-label="Piso a piso do bloco (m)"
            onBlur={(e) => {
              const mm = Math.round(Number(e.target.value) * 1000);
              if (mm >= 2000 && mm <= 15000 && mm !== bloco.peDireitoMm) onProps({ peDireitoMm: mm });
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className={campo}
          />
        </label>
        <label className="flex flex-col gap-1" title="Relativa ao pavimento em que o bloco foi desenhado. Negativa = subsolo; a torre sobre um podium de 3 pavimentos de 3 m começa em 9.">
          Cota da base (m)
          <input
            type="number"
            step={0.05}
            key={`${bloco.id}-cota-${bloco.cotaBaseMm}`}
            defaultValue={bloco.cotaBaseMm / 1000}
            aria-label="Cota da base do bloco (m)"
            onBlur={(e) => {
              const mm = Math.round(Number(e.target.value) * 1000);
              if (Number.isFinite(mm) && mm !== bloco.cotaBaseMm) onProps({ cotaBaseMm: mm });
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className={campo}
          />
        </label>
      </div>

      {medida && (
        <ul className="mt-2 space-y-0.5 text-[11px]" data-testid="conferencia-do-bloco">
          <li className="text-slate-600">
            Topo a {n2(medida.topoMm / 1000)} m · computável {n2(medida.areaComputavelM2)} m²
            {medida.apoiadoEm ? ' · apoiado em outro bloco (o gabarito conta os pavimentos de baixo)' : ''}
          </li>
          {foraDoEnvelope.length > 0 ? (
            <li className="text-red-700">
              Fora do envelope: {foraDoEnvelope.map((p) => `${p.indice}º`).join(', ')}
              {foraDoEnvelope.some((p) => p.subsolo) ? ' (no subsolo, confere-se só o lote)' : ''}
            </li>
          ) : medida.pisos.some((p) => p.cabe === null) ? (
            <li className="text-slate-500">Sem lote fechado: o envelope não pôde ser conferido.</li>
          ) : (
            <li className="text-emerald-700">Todos os pavimentos cabem no envelope.</li>
          )}
          {acimaDoGabarito.length > 0 && <li className="text-red-700">Acima do gabarito: {acimaDoGabarito.map((p) => p.motivoDoGabarito).filter(Boolean)[0]} ({acimaDoGabarito.length} pav.)</li>}
        </ul>
      )}
      {medida && onPiso && (
        <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-2 text-[11px]" data-testid="pavimento-do-bloco">
          <p className="text-xs font-semibold text-slate-700">Pavimento</p>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Pavimentos do bloco">
            {medida.pisos.map((p) => {
              const ativo = p.indice === pisoSelecionado;
              const problema = p.cabe === false || p.acimaDoGabarito;
              return (
                <button
                  key={p.indice}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => onPiso(ativo ? null : p.indice)}
                  title={`${p.indice}º pavimento${nomesDosPisos?.[p.indice - 1] ? ` — ${nomesDosPisos[p.indice - 1]}` : ''}${p.subsolo ? ' (subsolo)' : ''}${problema ? ' — com problema' : ''}`}
                  className={`min-w-[2rem] rounded-md border px-1.5 py-0.5 font-medium transition-colors ${
                    ativo
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : problema
                        ? 'border-red-300 text-red-700 hover:bg-red-50'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {p.indice}º
                </button>
              );
            })}
          </div>
          {resumo ? (
            <div data-testid="resumo-do-pavimento">
              <p className="font-semibold text-slate-700">{resumo.titulo}</p>
              {pisoDoEmpreendimento && (
                <p className="text-slate-700" data-testid="elevacao-do-pavimento">
                  Elevação {fmtElevacao(pisoDoEmpreendimento.elevacaoMm)} m{' '}
                  <span className="text-slate-500">({pisoDoEmpreendimento.elevacaoDigitada ? 'digitada' : 'calculada'} no Empreendimento)</span>
                </p>
              )}
              <ul className="space-y-0.5">
                {resumo.linhas.map((l) => (
                  <li key={l} className={/^(Fora|Acima)/.test(l) ? 'text-red-700' : 'text-slate-600'}>{l}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-slate-500">Clique num pavimento no 3D, ou escolha acima, para ver os dados dele.</p>
          )}
          {resumo && unidadesDoPiso.length > 0 && onUnidade && (
            <div className="space-y-1" data-testid="unidades-do-pavimento">
              <p className="font-semibold text-slate-700">Unidades deste pavimento ({unidadesDoPiso.length})</p>
              {arrumacaoDasUnidades && (
                <div className="space-y-0.5" data-testid="arrumacao-das-unidades">
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Arrumação das unidades no pavimento">
                    {ARRUMACOES.map((a) => (
                      <button
                        key={a.modo}
                        type="button"
                        aria-pressed={arrumacaoDasUnidades.modo === a.modo}
                        onClick={() => arrumacaoDasUnidades.onModo(a.modo)}
                        title={a.dica}
                        className={`rounded-md border px-1.5 py-0.5 font-medium transition-colors ${
                          arrumacaoDasUnidades.modo === a.modo ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {a.rotulo}
                      </button>
                    ))}
                  </div>
                  <p className="text-slate-500">{dicaDaArrumacao(arrumacaoDasUnidades.modo, arrumacaoDasUnidades.torre, arrumacaoDasUnidades.daTorre)}</p>
                  {arrumacaoDasUnidades.alcance && (
                    <div className="flex flex-wrap items-center gap-1" data-testid="alcance-do-arrasto">
                      <span className="text-slate-600">Arrastar na planta vale para:</span>
                      <div className="flex gap-1" role="group" aria-label="Alcance do arrasto na planta">
                        {(
                          [
                            ['PAVIMENTO', 'Este pavimento', 'Só as unidades deste pavimento trocam de lugar.'],
                            ['COLUNA', 'A coluna inteira', 'Leva junto as unidades de mesmo final nos pavimentos com as mesmas unidades (107 com 207, 307…).'],
                          ] as const
                        ).map(([valor, rotulo, dica]) => (
                          <button
                            key={valor}
                            type="button"
                            aria-pressed={arrumacaoDasUnidades.alcance!.valor === valor}
                            onClick={() => arrumacaoDasUnidades.alcance!.onValor(valor)}
                            title={dica}
                            className={`rounded-md border px-1.5 py-0.5 font-medium transition-colors ${
                              arrumacaoDasUnidades.alcance!.valor === valor ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {rotulo}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {arrumacaoDasUnidades.mensagem && (
                    <p
                      className={`rounded-md border px-2 py-1 ${arrumacaoDasUnidades.mensagem.erro ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}
                      data-testid="mensagem-do-arrasto"
                    >
                      {arrumacaoDasUnidades.mensagem.texto}
                    </p>
                  )}
                  {avisosDasUnidades.length > 0 && (
                    <ul className="space-y-0.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800" data-testid="avisos-das-unidades">
                      {avisosDasUnidades.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-1" role="group" aria-label="Unidades do pavimento">
                {unidadesDoPiso.map((u) => {
                  const chave = chaveDaUnidade(u);
                  const ativa = chave === unidadeSelecionada;
                  return (
                    <button
                      key={chave}
                      type="button"
                      aria-pressed={ativa}
                      onClick={() => onUnidade(ativa ? null : chave)}
                      title={[u.tipologia, u.areaPrivativaM2 ? `${n2(u.areaPrivativaM2)} m²` : null].filter(Boolean).join(' · ') || undefined}
                      className={`rounded-md border px-1.5 py-0.5 font-medium transition-colors ${
                        ativa ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {u.nome}
                    </button>
                  );
                })}
              </div>
              {unidade ? (
                <ul className="space-y-0.5 text-slate-600" data-testid="unidade-escolhida">
                  <li className="font-semibold text-slate-700">
                    Unidade {unidade.nome}
                    {unidade.tipologia ? ` · ${unidade.tipologia}` : ''}
                  </li>
                  <li>
                    {unidade.areaPrivativaM2 ? `${n2(unidade.areaPrivativaM2)} m² privativos` : 'Sem área privativa no cadastro'}
                    {unidade.dormitorios ? ` · ${unidade.dormitorios} dorm.` : ''}
                    {unidade.vagas ? ` · ${unidade.vagas} vaga(s)` : ''}
                  </li>
                  {(unidade.orientacao || unidade.posicao) && (
                    <li>
                      {unidade.orientacao ? `Sol: ${ORIENTACAO[unidade.orientacao] ?? unidade.orientacao}` : ''}
                      {unidade.orientacao && unidade.posicao ? ' · ' : ''}
                      {unidade.posicao ? `Posição: ${POSICAO[unidade.posicao] ?? unidade.posicao}` : ''}
                    </li>
                  )}
                  {unidade.status && <li>Situação: {UNIT_STATUS_LABEL[unidade.status as keyof typeof UNIT_STATUS_LABEL] ?? unidade.status}</li>}
                </ul>
              ) : (
                <p className="text-slate-500">Clique numa unidade no 3D, ou escolha acima, para ver os dados dela.</p>
              )}
            </div>
          )}
        </div>
      )}
      {empreendimento && (
        <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-2 text-[11px]" data-testid="empreendimento-do-bloco">
          <p className="text-xs font-semibold text-slate-700">Empreendimento "{empreendimento.nome}"</p>
          {empreendimento.papel && linha ? (
            <p className="text-slate-600" data-testid="torre-do-bloco">
              {empreendimento.papel.tipo === 'GARAGEM' ? `Garagem da ${linha.torre}` : linha.torre}: {linha.acima} pavimento(s)
              {linha.alturaAcimaM > 0 ? ` (${n2(linha.alturaAcimaM)} m)` : ''}
              {linha.garagens ? ` + ${linha.garagens} garagem(ns)` : ''} {FONTE[linha.fonte]} · na planta {linha.pavimentosNaPlanta ?? '—'}
              {linha.garagensNaPlanta ? ` + ${linha.garagensNaPlanta}` : ''} ·{' '}
              <span className={linha.estado === 'OK' ? 'text-emerald-700' : 'text-amber-800'}>{ESTADO_DA_LINHA[linha.estado]}</span>
            </p>
          ) : (
            <p className="text-slate-500">Este bloco não corresponde a nenhuma torre do Empreendimento.</p>
          )}
          {empreendimento.papel && (empreendimento.distancias?.length ?? 0) > 0 && (
            <ul className="space-y-0.5" data-testid="distancias-entre-torres">
              {empreendimento.distancias!.map((d) => {
                const outra = d.torreA === empreendimento.papel!.torre ? d.torreB : d.torreA;
                return (
                  <li key={outra} className={d.ok ? 'text-emerald-700' : 'text-red-700'}>
                    Distância à {outra}: {n2(d.medidaMm / 1000)} m {d.ok ? `(pede ${n2(d.exigidaMm / 1000)} m)` : `— o Empreendimento pede ${n2(d.exigidaMm / 1000)} m`}
                  </li>
                );
              })}
            </ul>
          )}
          {empreendimento.avisos.length > 0 && (
            <ul className="space-y-0.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800" data-testid="avisos-do-empreendimento">
              {empreendimento.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
          <button
            type="button"
            disabled={!!ocupado || empreendimento.pendentes === 0}
            onClick={() => void agir('ajustar', empreendimento.onAjustar)}
            title={
              empreendimento.pendentes === 0
                ? 'Os blocos já seguem as torres do Empreendimento — nada a ajustar'
                : 'Nome, pavimentos e garagem de cada torre como na aba Torres e Unidades (todos os blocos; Ctrl+Z desfaz)'
            }
            className="rounded-md bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:bg-slate-300"
            data-testid="ajustar-ao-empreendimento"
          >
            {ocupado === 'ajustar' ? 'Ajustando…' : 'Ajustar ao Empreendimento'}
          </button>
          {resultado && deQuem === 'ajustar' && <p className="text-slate-700" data-testid="ajuste-resultado">{resultado}</p>}
          {empreendimento.contorno && empreendimento.contorno.total > 0 && (
            <div className="space-y-1 border-t border-slate-200 pt-1.5" data-testid="contorno-no-espelho">
              <p className="text-slate-700">
                Espelho de Vendas 3D:{' '}
                {empreendimento.contorno.pendentes === 0
                  ? `o contorno ${empreendimento.contorno.total === 1 ? 'da torre' : `das ${empreendimento.contorno.total} torres`} é o deste desenho${empreendimento.contorno.enviadoEm ? ` (enviado em ${quandoFoi(empreendimento.contorno.enviadoEm)})` : ''}.`
                  : empreendimento.contorno.enviadoEm
                    ? `o desenho mudou desde o último envio (${quandoFoi(empreendimento.contorno.enviadoEm)}) — ${empreendimento.contorno.pendentes} torre(s) com o contorno antigo nos portais.`
                    : `${empreendimento.contorno.pendentes === 1 ? '1 torre ainda aparece esquemática' : `${empreendimento.contorno.pendentes} torres ainda aparecem esquemáticas`} nos portais — o contorno nunca foi enviado.`}
              </p>
              <button
                type="button"
                disabled={!!ocupado || empreendimento.contorno.pendentes === 0}
                onClick={() => void agir('contorno', empreendimento.contorno!.onEnviar)}
                title={
                  empreendimento.contorno.pendentes === 0
                    ? 'O Espelho de Vendas 3D já tem o contorno deste desenho — nada a enviar'
                    : 'Grava no Empreendimento o contorno de cada torre como está desenhado: é a forma do prédio no Portal do Corretor e no do Investidor'
                }
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:border-slate-500 disabled:border-slate-200 disabled:text-slate-400"
                data-testid="enviar-contorno"
              >
                {ocupado === 'contorno' ? 'Enviando…' : 'Enviar contorno ao Espelho 3D'}
              </button>
              {resultado && deQuem === 'contorno' && <p className="text-slate-700" data-testid="contorno-resultado">{resultado}</p>}
            </div>
          )}
          {empreendimento.predio && (
            <div className="space-y-1 border-t border-slate-200 pt-1.5" data-testid="predio-no-espelho">
              <p className="text-slate-700">
                Planta dos andares no Espelho:{' '}
                {empreendimento.predio.situacao === null
                  ? 'conferindo o que as torres têm…'
                  : empreendimento.predio.situacao.tipo === 'NUNCA'
                    ? 'nunca enviada — nos portais, o "Planta do andar" fica desligado.'
                    : empreendimento.predio.situacao.tipo === 'EM_DIA'
                      ? `em dia${empreendimento.predio.situacao.enviadoEm ? ` (enviada em ${quandoFoi(empreendimento.predio.situacao.enviadoEm)})` : ''}.`
                      : `desatualizada — o desenho ou as ligações mudaram depois do envio${empreendimento.predio.situacao.enviadoEm ? ` (${quandoFoi(empreendimento.predio.situacao.enviadoEm)})` : ''}: ${empreendimento.predio.situacao.desatualizadas.join(', ')}.`}
              </p>
              {empreendimento.predio.pavimentos > 0 && (
                <p className="text-slate-600">
                  {empreendimento.predio.pavimentos === 1 ? '1 pavimento desenhado' : `${empreendimento.predio.pavimentos} pavimentos desenhados`} para {empreendimento.predio.andares === 1 ? '1 andar' : `${empreendimento.predio.andares} andares`}.
                </p>
              )}
              {empreendimento.predio.semLigacao > 0 && (
                <p className="text-amber-800" data-testid="predio-sem-ligacao-no-painel">
                  {empreendimento.predio.semLigacao === 1 ? '1 unidade sem ligação fica' : `${empreendimento.predio.semLigacao} unidades sem ligação ficam`} fora — ligue em Ambientes › "Trazer unidades do Empreendimento".
                </p>
              )}
              {empreendimento.predio.motivo && <p className="text-slate-600">{empreendimento.predio.motivo}</p>}
              <button
                type="button"
                disabled={!!ocupado || !!empreendimento.predio.motivo}
                onClick={empreendimento.predio.onAbrir}
                title={empreendimento.predio.motivo ?? 'Desenha cada pavimento com unidade ligada nos três estilos e grava nas torres: é a "Planta do andar" dos portais'}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:border-slate-500 disabled:border-slate-200 disabled:text-slate-400"
                data-testid="enviar-predio"
              >
                Enviar prédio ao Espelho
              </button>
            </div>
          )}
        </div>
      )}
      <button type="button" onClick={onAbrirEstudo} className="mt-2 text-xs font-medium text-blue-600 hover:text-blue-800">
        Ver o estudo de massa
      </button>

      {garagem && (
        <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-2 text-[11px]" data-testid="garagem-do-bloco">
          <p className="text-xs font-semibold text-slate-700">Garagem</p>
          <p className="text-slate-600">
            {garagem.lancados > 0
              ? `Vagas já lançadas em ${garagem.lancados} pavimento(s).`
              : `${bloco.pavimentos} pavimento(s) com o contorno do bloco e as vagas do lançador (fileiras, circulação, PCD e idoso).`}
          </p>
          <button
            type="button"
            disabled={!!ocupado || garagem.lancados > 0}
            onClick={() => void agir('garagem', garagem.onLancar)}
            title={garagem.lancados > 0 ? 'As vagas já estão lançadas — para refazer, remova os pavimentos da garagem' : 'Cria os pavimentos da garagem com as paredes do contorno e as vagas confirmadas (um lote: Ctrl+Z desfaz)'}
            className="rounded-md bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:bg-slate-300"
            data-testid="lancar-garagem"
          >
            {ocupado === 'garagem' ? 'Lançando…' : 'Lançar as vagas'}
          </button>
          {resultado && deQuem !== 'ajustar' && !pavimentoTipo && <p className="text-slate-700" data-testid="garagem-resultado">{resultado}</p>}
        </div>
      )}

      {pavimentoTipo && (
        <div className="mt-3 space-y-1.5 border-t border-slate-200 pt-2 text-[11px]" data-testid="pavimento-tipo-do-bloco">
          <p className="text-xs font-semibold text-slate-700">Pavimento tipo</p>
          {dv ? (
            <>
              <p className="text-slate-600">
                {ROTULO_DO_ESQUEMA[dv.esquema]} · {dv.unidades.length} unidade(s), {dv.unidades.filter((u) => u.canto).length} de canto
                {dv.elevadores ? ` · núcleo com ${dv.elevadores} elevador(es)` : ''}
              </p>
              <ul className="max-h-28 space-y-0.5 overflow-y-auto text-slate-600">
                {dv.unidades.map((u) => (
                  <li key={u.numero}>
                    {u.numero} · {u.tipologiaNome} · {n2(u.areaM2)} m² · {ROTULO_DO_PONTO_CARDEAL[u.orientacao].toLowerCase()}
                    {u.canto ? ' · canto' : ''}
                  </li>
                ))}
              </ul>
              {dv.avisos.map((a) => (
                <p key={a} className="text-amber-800">{a}</p>
              ))}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {pavimentoTipo.onPredioAutomatico && (
                  <button
                    type="button"
                    disabled={!!ocupado}
                    onClick={pavimentoTipo.onPredioAutomatico}
                    className="rounded-md bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:bg-slate-300"
                    data-testid="abrir-predio-automatico"
                    title="Tipo, cópias e a planta das unidades numa prévia, antes de lançar (um lote: Ctrl+Z desfaz)"
                  >
                    Prédio automático
                  </button>
                )}
                <button
                  type="button"
                  disabled={!!ocupado}
                  onClick={() => void agir('criar', pavimentoTipo.onCriarAlternativa)}
                  className={pavimentoTipo.onPredioAutomatico ? 'rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50' : 'rounded-md bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:bg-slate-300'}
                  data-testid="pavimento-tipo-criar-alternativa"
                >
                  {ocupado === 'criar' ? 'Criando…' : 'Criar alternativa com o pavimento tipo'}
                </button>
                <button
                  type="button"
                  disabled={!!ocupado}
                  onClick={() => void agir('montar', pavimentoTipo.onMontarAqui)}
                  className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  data-testid="pavimento-tipo-montar-aqui"
                  title="Paredes, portas, núcleo, escada e unidades entram neste estudo (um lote: Ctrl+Z desfaz)"
                >
                  {ocupado === 'montar' ? 'Montando…' : 'Montar neste estudo'}
                </button>
              </div>
              <p className="text-slate-500">O térreo fica com o projetista; os demais pavimentos entram como cópias vivas do tipo. A planta interna de cada unidade vem depois (gerador).</p>
            </>
          ) : (
            <p className="text-slate-500" data-testid="pavimento-tipo-motivo">{pavimentoTipo.motivo ?? 'Sem divisão possível.'}</p>
          )}
          {plantas && (
            <div className="space-y-1 pt-1" data-testid="plantas-das-unidades">
              <p className="text-slate-600">
                {plantas.pendentes > 0
                  ? `${plantas.pendentes} unidade(s) do tipo ainda sem planta interna.`
                  : 'Todas as unidades do tipo já têm planta interna.'}
              </p>
              <button
                type="button"
                disabled={!!ocupado || plantas.pendentes === 0}
                onClick={() => void agir('plantas', plantas.onGerar)}
                title={plantas.pendentes === 0 ? 'Todas as unidades já têm planta interna — para refazer, apague as paredes internas da unidade' : 'O gerador de plantas dentro de cada unidade: cômodos, portas internas e janelas na fachada (um lote: Ctrl+Z desfaz)'}
                className="rounded-md bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:bg-slate-300"
                data-testid="gerar-plantas-das-unidades"
              >
                {ocupado === 'plantas' ? 'Gerando as plantas…' : 'Gerar a planta das unidades'}
              </button>
            </div>
          )}
          {resultado && deQuem !== 'ajustar' && <p className="text-slate-700" data-testid="pavimento-tipo-resultado">{resultado}</p>}
        </div>
      )}
    </div>
  );
}
