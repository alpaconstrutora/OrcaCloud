import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, Download, Mountain, Plus, Sparkles, Upload } from 'lucide-react';
import { sha256, type Point } from '../../utils/blueprintKernel';
import {
  detectarFormato,
  formatoPeloNome,
  importarPontos,
  type AncoragemDaImportacao,
  type FormatoDeImportacao,
  type OpcoesDeImportacao,
  type ContornoImportado,
  type ResultadoDaImportacao,
} from '../../utils/blueprintTopografiaImportacao';
import { referenciaSugerida, referenciasDeCota, type ReferenciaDeCota } from '../../utils/blueprintLoteDaTopografia';

/**
 * Lançar o lote do levantamento (P2.65; L2 14/12/2026): o contorno com nome, código e cota de cada vértice, e a
 * referência que o usuário escolheu — a cota dela vira a elevação do pavimento ativo (`null` = não mexe na cota).
 */
export type LancarLoteDoLevantamento = (
  contorno: ContornoImportado,
  referencia: ReferenciaDeCota | null,
  /** L3: o levantamento define o ponto de origem do projeto — o ponto do arquivo (m) que foi para o zero. */
  origemNoArquivo: { xM: number; yM: number } | null,
) => void;
import ActionIconButton from '../ui/ActionIconButton';
import { useConfirm } from '../ui/confirm';
import type { Topografia } from '../../hooks/useBlueprintTopografia';
import type { CodigoDaFonte } from '../../utils/blueprintElevacaoProvedores';
import { ALGORITMO_TOPOGRAFIA, amostradorDaGrade, type ModoDeNiveis, type QualidadeDaGrade } from '../../utils/blueprintTopografia';
import { FEICOES, fichaDaFeicao, interpolarSobreLinha, lerCodigo, pontuarPolilinha } from '../../utils/blueprintFeicoes';
import { lerTiff } from '../../utils/geo/tiff';
import { kmlDoKmz, lerZipDeShapefiles } from '../../utils/geo/shapefile';
import { resultadoDoDem, textoDoShapefile } from '../../utils/geo/importacaoGis';
import { converterDwgParaDxf } from '../../services/blueprintDwgService';
import {
  FAIXAS_DE_DECLIVIDADE,
  TIPOS_DE_DRENAGEM,
  areaDeSuperficie,
  volumeEntreSuperficies,
  type InclinacaoDoPlato,
  type AnaliseDaDrenagem,
  type Declividade,
  type LinhaDeDrenagem,
  type TipoDeDrenagem,
  type EstatisticasDoPerfil,
  type Hipsometria,
  type ParametrosDeTerraplenagem,
  type PontoDoPerfil,
  type TerraplenagemComTalude as ResultadoDaTerraplenagem,
  LARGURA_DO_TALUDE_SUAVE_PADRAO_M,
} from '../../utils/blueprintTopografiaAnalises';
import { EscolhaDaFormaDoTalude, EscolhaDoBalanco } from './EscolhasDoPlato';
import { avisoDaClasse, type CoresDaExportacao, type ExtrasDaTopografia } from '../../utils/blueprintTopografiaExport';
import {
  avisoExecutivo,
  type EmissaoExecutiva,
  type ResponsavelTecnico,
  type ResultadoDoExecutivo,
  type Sondagem,
} from '../../utils/blueprintTopografiaExecutivo';
import type { BlueprintProjetoExecutivoRow } from '../../types/blueprint';
import {
  intensidadeDeChuva,
  type DimensionamentoDoMuro,
  type DimensionamentoHidraulico,
  type ParametrosEstruturais,
  type ParametrosHidraulicos,
  type TipoDeMuro,
} from '../../utils/blueprintTopografiaDimensionamento';

/** O perfil altimétrico ao longo de um corte (fase 3) ou de uma linha desenhada (fase 4). */
export interface PerfilNoPainel {
  /** De onde vem a linha. `LINHA` só vale com uma linha desenhada. */
  origem: 'CORTE' | 'LINHA';
  onOrigem: (o: 'CORTE' | 'LINHA') => void;
  /** Quantas linhas desenhadas há (fase 5: várias), qual é a do perfil, e a troca. */
  linhas: number;
  linhaIndice: number;
  onLinha: (indice: number) => void;
  /** Liga a ferramenta Perfil na barra. */
  onTracarLinha: () => void;
  onApagarLinha: () => void;
  cortes: { id: string; rotulo: string }[];
  corteId: string;
  onCorte: (id: string) => void;
  pontos: PontoDoPerfil[] | null;
  estatisticas: EstatisticasDoPerfil | null;
  /** O gráfico pronto (`svgDoPerfil`), já na largura do painel. */
  svg: string | null;
  onExportar: (formato: 'svg' | 'csv') => void;
}

/** O que o painel precisa para a seção "Corte e aterro" (fase 2). */
/** A3: a mancha de inundação — a cota de cheia vive no editor (o canvas a pinta). */
export interface InundacaoNoPainel {
  cotaM: number | null;
  onCotaM: (v: number | null) => void;
  areaM2: number;
  laminaMaxM: number;
  /** Faixa de cotas da versão, para sugerir e limitar. */
  cotaMinM: number;
  cotaMaxM: number;
}

export interface TerraplenagemNoPainel {
  base: 'ENVELOPE' | 'LOTE' | 'CASA' | 'DESENHADO';
  onBase: (b: 'ENVELOPE' | 'LOTE' | 'CASA' | 'DESENHADO') => void;
  /** 25/11/2026: há um contorno DESENHADO guardado para escolher? */
  temDesenho?: boolean;
  /** Liga a ferramenta "Platô" da planta (desenhar o contorno). */
  onDesenharPlato?: () => void;
  /** Copia o anel em uso (envelope, lote ou casa) para o desenho — para ajustar a partir dele. */
  onEditarContorno?: () => void;
  /** Há anel em uso para copiar? Sem ele, "Editar contorno" fica desligado com o motivo. */
  podeEditarContorno?: boolean;
  /** Os taludes/muros por lado voltaram ao padrão porque o contorno mudou de `de` para `para` lados. */
  avisoDosLados?: { de: number; para: number } | null;
  onEsquecerAvisoDosLados?: () => void;
  /** O contorno desenhado foi recusado (por ex. se cruza): o motivo. */
  avisoDoPlato?: string | null;
  /** 25/11/2026: apaga o platô desenhado (depois da confirmação). */
  onExcluirDesenho?: () => void;
  /** Há envelope válido (recuos que cabem)? Sem ele, ENVELOPE cai no lote. */
  temEnvelope: boolean;
  /** F25: há o platô sob a casa (lançado pela casa automática) para escolher? */
  temPlatoDaCasa?: boolean;
  /** `null` = usando a cota de equilíbrio. */
  cotaPlatoM: number | null;
  onCotaPlatoM: (v: number | null) => void;
  /** C1: caimento do platô (`null` = horizontal). */
  inclinacao?: InclinacaoDoPlato | null;
  onInclinacao?: (v: InclinacaoDoPlato | null) => void;
  cotaDeEquilibrioM: number | null;
  resultado: ResultadoDaTerraplenagem | null;
  /** Talude, empolamento e contração (fase 3); banqueta, via e talude por aresta (fase 4). */
  parametros: ParametrosDeTerraplenagem;
  onParametros: (patch: Partial<ParametrosDeTerraplenagem>) => void;
  /** Comprimento de cada aresta do platô, em m — as linhas do talude por trecho. */
  arestasM: number[];
  /** Fase 7: o pré-dimensionamento de cada muro e as hipóteses. */
  murosDimensionados?: DimensionamentoDoMuro[];
  estrutura?: ParametrosEstruturais;
  onEstrutura?: (patch: Partial<ParametrosEstruturais>) => void;
  persistenciaIndisponivel: boolean;
}

/** A drenagem traçada (fase 6): as linhas, a análise de cada uma e os gestos. */
export interface DrenagemNoPainel {
  linhas: LinhaDeDrenagem[];
  analises: Record<string, AnaliseDaDrenagem>;
  ativa: string | null;
  onAtiva: (id: string | null) => void;
  /** Liga a ferramenta Drenagem na barra. */
  onTracar: () => void;
  /** Há platô calculado — as canaletas do talude podem ser geradas. */
  temPlato: boolean;
  onGerarDoPlato: () => void;
  onAlterar: (id: string, patch: Partial<Pick<LinhaDeDrenagem, 'nome' | 'tipo' | 'areaContribuinteM2'>>) => void;
  onRemover: (id: string) => void;
  caimentoMinPct: number;
  onCaimentoMin: (v: number) => void;
  /** Fase 7: seção e vazão por linha, área sugerida pela grade e as hipóteses da chuva. */
  dimensionamentos?: Record<string, DimensionamentoHidraulico>;
  areasSugeridasM2?: Record<string, number>;
  hidraulica?: ParametrosHidraulicos;
  onHidraulica?: (patch: Partial<ParametrosHidraulicos>) => void;
}

/** O projeto executivo com ART (fase 17): responsável, sondagem, verificações de norma e a emissão. */
export interface ExecutivoNoPainel {
  responsavel: ResponsavelTecnico;
  onResponsavel: (patch: Partial<ResponsavelTecnico>) => void;
  sondagem: Sondagem;
  onSondagem: (patch: Partial<Sondagem>) => void;
  /** As verificações refeitas com os fatores de norma sobre o que está na tela. */
  resultado: ResultadoDoExecutivo | null;
  emitidos: BlueprintProjetoExecutivoRow[];
  /** A emissão que vale para a base atual (hash confere), se houver. */
  emissaoValida: EmissaoExecutiva | null;
  hashDaBaseAtual: string;
  onEmitir: () => void;
  emitindo: boolean;
  erro: string | null;
  onBaixarMemorial: (row: BlueprintProjetoExecutivoRow) => void;
  persistenciaIndisponivel: boolean;
}

/** Como as classes hipsométricas são divididas (fase 4). */
export interface HipsometriaOpcoesNoPainel {
  modo: 'IGUAIS' | 'EQUIDISTANCIA' | 'CONTINUO';
  onModo: (m: 'IGUAIS' | 'EQUIDISTANCIA' | 'CONTINUO') => void;
  /** Fase 12: os níveis das curvas (para a legenda por nível), a cor de cada cota, e as duas opções do Contour Map Creator. */
  niveis?: number[];
  corDaCota?: (cotaM: number) => string;
  curvasPelaCota?: boolean;
  onCurvasPelaCota?: (v: boolean) => void;
  /** Casas decimais da legenda ("Rounding for legend"). */
  casas?: number;
  onCasas?: (n: number) => void;
  /** `null` = a equidistância da versão. */
  intervaloM: number | null;
  intervaloEfetivoM: number;
  onIntervalo: (v: number | null) => void;
}

/**
 * Seção "Curvas de nível" do painel do Terreno.
 *
 * Entra em `PainelTerreno` por slot (`topografiaSlot`), como a zona urbanística:
 * o editor monta o hook e este componente só apresenta. É a mesma caixa
 * `bg-slate-50` do terreno, então os controles seguem o vocabulário de lá
 * (`CampoNumero`, botões `rounded-md border-slate-300`, toggle de dois
 * botões do `PainelZonaUrbanistica`).
 *
 * ─── O QUE A TELA NÃO PODE ESCONDER ─────────────────────────────────────────
 *
 * RF-020 / CA-011: toda versão mostra a classe e o aviso — "preliminar, dado
 * remoto" ou "levantamento digitado, pendente de validação". E a proveniência
 * (fonte, dataset, resolução, referência vertical, algoritmo, hash) fica
 * visível, não atrás de um clique: é o que separa uma curva de nível de um
 * desenho bonito.
 */
export default function PainelTopografia({
  topografia,
  temLoteFechado,
  temGeorreferencia,
  cotaDeOrigemInformada = true,
  declividade = null,
  terraplenagem = null,
  curvaSelecionada = null,
  onLimparCurva,
  hipsometria = null,
  hipsometriaOpcoes = null,
  perfil = null,
  drenagem = null,
  executivo = null,
  pedidoDeImportacao,
  onLancarLote,
  origemDoProjeto = null,
  inundacao = null,
  lotesDoLoteamento,
  viasDeProjeto,
}: {
  topografia: Topografia;
  /** A3: a mancha de inundação (cota de cheia informada). */
  inundacao?: InundacaoNoPainel | null;
  /** A3: os lotes do loteamento, que o Shapefile leva na camada `lotes`. */
  lotesDoLoteamento?: { quadra: string; numero: string; areaM2: number; pontos: Point[] }[];
  /** C3: as vias de projeto, para o LandXML. */
  viasDeProjeto?: NonNullable<ExtrasDaTopografia['vias']>;
  temLoteFechado: boolean;
  temGeorreferencia: boolean;
  /** Fase 17: o projeto executivo com ART. */
  executivo?: ExecutivoNoPainel | null;
  /** "Cota do terreno" de "Onde fica" preenchida — ancora o corte e o 3D. */
  cotaDeOrigemInformada?: boolean;
  /** Declividade da versão exibida (fase 2). */
  declividade?: Declividade | null;
  terraplenagem?: TerraplenagemNoPainel | null;
  /** A curva clicada na planta. */
  curvaSelecionada?: { cotaM: number; comprimentoM: number; mestra: boolean } | null;
  onLimparCurva?: () => void;
  /** Legenda do mapa hipsométrico — só quando a camada está ligada. */
  hipsometria?: Hipsometria | null;
  hipsometriaOpcoes?: HipsometriaOpcoesNoPainel | null;
  perfil?: PerfilNoPainel | null;
  drenagem?: DrenagemNoPainel | null;
  /**
   * PEDIDO DE IMPORTAÇÃO (25/09/2026, P2.64): número de SÉRIE vindo do botão
   * "Importar levantamento" da aba Terreno. Cada número novo abre a caixa de
   * arquivo aqui dentro; o mesmo número não reabre.
   *
   * ⚠️ Só a cópia do painel que está na GAVETA recebe isto. O mesmo painel é
   * montado duas vezes (dock com a divisa selecionada + gaveta), e um token
   * chegando aos dois abriria duas caixas de arquivo.
   */
  pedidoDeImportacao?: number;
  /**
   * P2.65 — lançar as DIVISAS do lote a partir do contorno que veio no arquivo.
   * *"o levantamento topográfico já vem com o contorno do lote"*: exigir que
   * alguém desenhasse o contorno antes de importar era trabalho em dobro.
   * Ausente = o editor não oferece. Com lote no estudo, o editor pergunta se substitui (L1).
   */
  onLancarLote?: LancarLoteDoLevantamento;
  /** L3 (14/12/2026): o ponto do arquivo (m) que é a origem do projeto; `null` = ainda não definida. */
  origemDoProjeto?: { xM: number; yM: number } | null;
}) {
  const t = topografia;
  const confirmar = useConfirm();

  const apagar = async (id: string, versao: number) => {
    const ok = await confirmar({
      title: `Apagar a versão v${versao}?`,
      message: 'A versão não pode ser editada — apagar é a única forma de removê-la. As outras versões ficam.',
      variant: 'danger',
      confirmLabel: 'Apagar',
    });
    if (!ok) return;
    await t.apagarVersao(id);
  };

  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="painel-topografia">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <Mountain className="h-3.5 w-3.5" />
          Curvas de nível
        </p>
        {t.versoes.length > 0 && (
          <span className="text-[11px] text-slate-400">
            {t.versoes.length} {t.versoes.length === 1 ? 'versão' : 'versões'}
          </span>
        )}
      </div>

      {t.persistenciaIndisponivel && (
        <p className="mt-1.5 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            As versões não estão sendo gravadas (tabela de topografia ainda não aplicada). O
            que você gerar aparece agora e some ao recarregar.
          </span>
        </p>
      )}

      {!temLoteFechado ? (
        /* P2.65: sem lote não se geram curvas — mas o arquivo do topógrafo
           traz o contorno, então é daqui que o lote pode nascer. Fechar esta
           porta era mandar o usuário desenhar à mão o que ele já tem medido. */
        <div className="mt-1.5" data-testid="topografia-sem-lote">
          <p className="text-xs text-slate-500">
            Ainda não há contorno de lote. Importe o levantamento: se o arquivo trouxer o
            perímetro (polilinha fechada do DXF, <code>Polygon</code> do GeoJSON/KML,{' '}
            <code>Parcel</code> do LandXML ou pontos com código de divisa), dá para lançar as
            divisas a partir dele — e aí as curvas de nível ficam liberadas.
          </p>
          <PontosCotados
            topografia={t}
            linhaDoPerfil={perfil?.pontos ?? null}
            pedidoDeImportacao={pedidoDeImportacao}
            onLancarLote={onLancarLote}
            origemDoProjeto={origemDoProjeto}
            semLote
          />
        </div>
      ) : (
        <>
          {/* Fonte — um botão por fonte, como a origem da zona: a escolha decide se
              o resultado é levantamento ou DEM (90 m ou 30 m, fase 8). */}
          <div className="mt-1.5 flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5">
            {/* Fonte não oferecida só aparece quando já é a ativa: "DEM do arquivo" (A3) vem
                de um GeoTIFF; "DEM 90 m" (Open-Meteo, fora em 11/10/2026) de uma versão antiga. */}
            {t.fontes.filter((f) => f.oferecida || t.fonteCodigo === f.codigo).map((f) => (
              <button
                key={f.codigo}
                type="button"
                aria-pressed={t.fonteCodigo === f.codigo}
                onClick={() => t.setFonteCodigo(f.codigo as CodigoDaFonte)}
                title={f.descricao}
                className={`flex-1 rounded-[4px] px-2 py-1 text-xs font-medium transition-all ${
                  t.fonteCodigo === f.codigo
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                {f.rotuloCurto}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">{t.fonte.descricao}</p>

          {t.fonte.tipo === 'LOCAL' ? (
            <PontosCotados
              topografia={t}
              linhaDoPerfil={perfil?.pontos ?? null}
              pedidoDeImportacao={pedidoDeImportacao}
              // L1: com lote, o levantamento também lança o lote — o editor pergunta se substitui.
              onLancarLote={onLancarLote}
              origemDoProjeto={origemDoProjeto}
            />
          ) : (
            <div className="mt-1.5 space-y-1 text-xs text-slate-600">
              <p>
                {t.fonte.nome} · célula de {t.fonte.resolucaoNominalM} m · referência vertical:{' '}
                {t.fonte.referenciaVertical ?? 'não informada'}.
              </p>
              {!temGeorreferencia && (
                <p className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Esta fonte precisa da latitude e longitude do lote — informe em{' '}
                    <strong className="font-semibold">Onde fica</strong>, acima.
                  </span>
                </p>
              )}
              <p className="text-slate-500">{t.fonte.licenca}</p>
            </div>
          )}

          {/* Níveis (fase 12): equidistância, número de níveis ou lista — os três
              modos do Contour Map Creator. */}
          <div className="mt-2 flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5" data-testid="modo-de-niveis">
            {(
              [
                ['EQUIDISTANCIA', 'Equidistância'],
                ['INTERVALO', 'Intervalo'],
                ['NUMERO', 'Número'],
                ['PERSONALIZADO', 'Lista'],
              ] as [ModoDeNiveis, string][]
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                aria-pressed={t.modoNiveis === valor}
                onClick={() => t.setModoNiveis(valor)}
                className={`flex-auto rounded-[4px] px-2 py-1 text-xs font-medium transition-all ${
                  t.modoNiveis === valor ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>
          <div className="mt-2 space-y-1">
            {t.modoNiveis === 'NUMERO' && (
              <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span className="shrink-0">Número de níveis</span>
                <span className="flex items-center gap-1">
                  <input
                    type="number"
                    step="1"
                    min="1"
                    max="200"
                    value={t.numeroDeNiveis}
                    aria-label="Número de níveis"
                    onChange={(e) => {
                      const v = Math.floor(Number(e.target.value));
                      if (Number.isFinite(v) && v >= 1) t.setNumeroDeNiveis(Math.min(200, v));
                    }}
                    className="w-28 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                  />
                  <span className="w-6" />
                </span>
              </label>
            )}
            {t.modoNiveis === 'NUMERO' && (
              <p className="text-[11px] text-slate-500">
                {t.numeroDeNiveis} cotas igualmente espaçadas entre o mínimo e o máximo do terreno; todas saem com a cota escrita.
              </p>
            )}
            {t.modoNiveis === 'PERSONALIZADO' && (
              <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span className="shrink-0">Níveis (m)</span>
                <span className="flex items-center gap-1">
                  <input
                    type="text"
                    value={t.niveisTexto}
                    placeholder="380, 400, 420"
                    aria-label="Níveis personalizados (m)"
                    onChange={(e) => t.setNiveisTexto(e.target.value)}
                    className="w-28 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                  />
                  <span className="w-6 text-slate-400">m</span>
                </span>
              </label>
            )}
            {t.modoNiveis === 'PERSONALIZADO' && (
              <p className="text-[11px] text-slate-500">Cotas separadas por vírgula; só as que caem dentro do terreno viram curva.</p>
            )}
            {t.modoNiveis === 'INTERVALO' && (
              <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span className="shrink-0">Intervalo</span>
                <span className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.25"
                    min="0.05"
                    value={t.equidistanciaM ?? ''}
                    placeholder={t.sugestaoEquidistanciaM !== null ? formatar(t.sugestaoEquidistanciaM) : 'auto'}
                    aria-label="Intervalo a partir do mínimo (m)"
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      t.setEquidistanciaM(v === '' ? null : Number(v));
                    }}
                    className="w-28 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                  />
                  <span className="w-6 text-slate-400">m</span>
                </span>
              </label>
            )}
            {t.modoNiveis === 'INTERVALO' && (
              <p className="text-[11px] text-slate-500">
                Passo fixo contado a partir da cota mínima do terreno, como o "Interval" do Contour Map Creator — as cotas não saem redondas.
                {t.equidistanciaM === null && t.sugestaoEquidistanciaM !== null ? ` Vazio usa ${formatar(t.sugestaoEquidistanciaM)} m.` : ''}
              </p>
            )}
            {t.modoNiveis === 'EQUIDISTANCIA' && (
            <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
              <span className="shrink-0">Equidistância</span>
              <span className="flex items-center gap-1">
                <input
                  type="number"
                  step="0.25"
                  min="0.05"
                  value={t.equidistanciaM ?? ''}
                  placeholder={t.sugestaoEquidistanciaM !== null ? formatar(t.sugestaoEquidistanciaM) : 'auto'}
                  aria-label="Equidistância entre curvas (m)"
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    t.setEquidistanciaM(v === '' ? null : Number(v));
                  }}
                  className="w-28 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                />
                <span className="w-6 text-slate-400">m</span>
              </span>
            </label>
            )}
            {t.modoNiveis === 'EQUIDISTANCIA' && t.equidistanciaM === null && t.sugestaoEquidistanciaM !== null && (
              <p className="text-[11px] text-slate-500">
                Vazio usa a sugestão pela amplitude: {formatar(t.sugestaoEquidistanciaM)} m.
              </p>
            )}
            <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
              <span className="shrink-0">Área</span>
              <span className="flex items-center gap-1">
                <select
                  value={t.areaDasCurvas}
                  onChange={(e) => t.setAreaDasCurvas(e.target.value as 'LOTE' | 'RETANGULO')}
                  aria-label="Área coberta pelas curvas"
                  className="w-28 rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                >
                  <option value="LOTE">Só o lote</option>
                  <option value="RETANGULO">Retângulo inteiro</option>
                </select>
                <span className="w-6" />
              </span>
            </label>
            <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
              <span className="shrink-0">Grade</span>
              <span className="flex items-center gap-1">
                <select
                  value={t.qualidade}
                  onChange={(e) => t.setQualidade(e.target.value as QualidadeDaGrade)}
                  aria-label="Densidade da grade de amostragem"
                  className="w-28 rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                >
                  <option value="RAPIDA">Rápida</option>
                  <option value="EQUILIBRADA">Equilibrada</option>
                  <option value="DETALHADA">Detalhada</option>
                </select>
                <span className="w-6" />
              </span>
            </label>
          </div>

          <button
            type="button"
            disabled={t.gerando}
            onClick={() => void t.gerar()}
            className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t.gerando ? 'Gerando…' : t.versoes.length > 0 ? 'Gerar nova versão' : 'Gerar curvas'}
          </button>

          {t.erro && (
            <p className="mt-2 flex items-start gap-1.5 rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{t.erro}</span>
            </p>
          )}
        </>
      )}

      {t.selecionada && (
        <Resultado
          topografia={t}
          onApagar={apagar}
          cotaDeOrigemInformada={cotaDeOrigemInformada}
          emissao={executivo?.emissaoValida ?? null}
          // Fase 8: drenagem e muros vão junto no KML e no DXF.
          extras={{
            drenagem: drenagem?.linhas.map((l) => ({ nome: l.nome, tipo: l.tipo, pontos: l.pontos })),
            lotes: lotesDoLoteamento,
            vias: viasDeProjeto,
            muros: terraplenagem?.resultado?.muros.map((m) => ({ a: m.a, b: m.b, normal: m.normal })),
            // Fase 12: com o hipsométrico em arco-íris ligado, o SVG e o KML
            // saem coloridos e com a legenda por nível, como no Contour Map Creator.
            cores:
              hipsometriaOpcoes?.modo === 'CONTINUO' && hipsometriaOpcoes.corDaCota && hipsometriaOpcoes.niveis
                ? { corDaCota: hipsometriaOpcoes.corDaCota, niveis: hipsometriaOpcoes.niveis, casas: hipsometriaOpcoes.casas ?? 2 }
                : undefined,
          }}
        />
      )}

      {t.selecionada && curvaSelecionada && (
        <div
          className="mt-2 flex items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-2 py-1.5 text-xs text-blue-800"
          data-testid="topografia-curva-selecionada"
        >
          <span>
            Curva {curvaSelecionada.mestra ? 'mestra ' : ''}
            <strong className="font-semibold">{formatar(curvaSelecionada.cotaM)} m</strong> ·{' '}
            {formatar(curvaSelecionada.comprimentoM, 1)} m de comprimento
          </span>
          {onLimparCurva && (
            <button
              type="button"
              onClick={onLimparCurva}
              className="text-[11px] text-blue-700 transition-colors hover:text-blue-900"
            >
              Limpar
            </button>
          )}
        </div>
      )}

      {t.selecionada && declividade && <SecaoDeclividade declividade={declividade} />}

      {t.selecionada && hipsometria && (
        <SecaoHipsometria hipsometria={hipsometria} opcoes={hipsometriaOpcoes} />
      )}
      {t.selecionada && inundacao && <SecaoInundacao i={inundacao} />}

      {t.selecionada && perfil && <SecaoPerfil p={perfil} />}

      {t.selecionada && terraplenagem && <SecaoTerraplenagem t={terraplenagem} />}
      {t.selecionada && terraplenagem && <SecaoVolumeEntreVersoes t={t} />}
      {t.selecionada && drenagem && <SecaoDrenagem d={drenagem} />}
      {t.selecionada && executivo && <SecaoProjetoExecutivo e={executivo} />}
    </div>
  );
}

const formatar = (v: number, casas = 2) => v.toFixed(casas).replace('.', ',');
const comSinal = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${formatar(Math.abs(v))}`;

/**
 * A COTA DE REFERÊNCIA DO LOTE (L2, 14/12/2026). O usuário escolhe o ponto; a cota dele é a elevação do pavimento em
 * que o lote entra, e a faixa das cotas dos vértices aparece relativa a ele — é o que diz se o terreno sobe ou desce.
 */
function CotaDeReferenciaDoLote({
  referencias,
  escolhida,
  onEscolher,
}: {
  referencias: ReferenciaDeCota[];
  escolhida: number;
  onEscolher: (i: number) => void;
}) {
  const ref = referencias[escolhida] ?? null;
  const sugerida = referenciaSugerida(referencias);
  const dosVertices = referencias.filter((r) => r.origem === 'VERTICE').map((r) => r.cotaM);
  return (
    <div className="mt-1.5 w-full basis-full rounded-md border border-slate-300 bg-white px-2 py-1.5" data-testid="cota-de-referencia-do-lote">
      <label className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold">Cota de referência</span>
        <select
          value={escolhida}
          onChange={(e) => onEscolher(Number(e.target.value))}
          aria-label="Cota de referência do lote"
          className="h-9 rounded-md border border-gray-300 bg-white px-2 text-xs text-slate-900"
        >
          {referencias.map((r, i) => (
            <option key={`${r.origem}-${i}`} value={i}>
              {r.rotulo} — {formatar(r.cotaM, 3)} m{i === sugerida ? ' (sugerida)' : ''}
            </option>
          ))}
          <option value={-1}>Não amarrar a cota</option>
        </select>
      </label>
      <span className="mt-0.5 block text-slate-500">
        {ref
          ? `A cota de ${ref.rotulo} vira a elevação do pavimento ativo; as demais ficam relativas a ela` +
            (dosVertices.length > 1
              ? ` (os vértices vão de ${comSinal(Math.min(...dosVertices) - ref.cotaM)} a ${comSinal(Math.max(...dosVertices) - ref.cotaM)} m).`
              : '.')
          : 'O lote entra sem mexer na cota do zero do desenho.'}
      </span>
    </div>
  );
}

/** Os pontos do levantamento, um por linha: X, Y (m do desenho) e cota (m). */
function PontosCotados({
  topografia: t,
  linhaDoPerfil,
  pedidoDeImportacao,
  onLancarLote,
  origemDoProjeto = null,
  semLote = false,
}: {
  topografia: Topografia;
  linhaDoPerfil: PontoDoPerfil[] | null;
  pedidoDeImportacao?: number;
  onLancarLote?: LancarLoteDoLevantamento;
  origemDoProjeto?: { xM: number; yM: number } | null;
  /** Sem contorno de lote no desenho (P2.65): muda o que dá para fazer aqui. */
  semLote?: boolean;
}) {
  return (
    <div className="mt-2">
      {/* `flex-wrap`: a prévia da importação (basis-full) quebra para uma linha
          inteira abaixo dos botões, em vez de se espremer ao lado deles. */}
      <div className="flex flex-wrap items-center gap-1">
        <p className="mr-auto text-xs font-medium text-slate-700">
          Pontos cotados{t.pontosCotados.length > 0 ? ` (${t.pontosCotados.length})` : ''}
        </p>
        <button
          type="button"
          onClick={t.usarVerticesDoLote}
          disabled={semLote}
          title={semLote ? 'Não há lote desenhado ainda — importe o levantamento ou desenhe o contorno com a ferramenta Terreno' : undefined}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Usar vértices do lote
        </button>
        <button
          type="button"
          onClick={t.adicionarPonto}
          aria-label="Adicionar ponto cotado"
          title="Adicionar ponto cotado"
          className="inline-flex items-center rounded-md border border-slate-300 bg-white p-1 pointer-coarse:p-2 text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <ImportarPontos
          topografia={t}
          linhaDoPerfil={linhaDoPerfil}
          pedidoDeImportacao={pedidoDeImportacao}
          onLancarLote={onLancarLote}
          origemDoProjeto={origemDoProjeto}
        />
      </div>

      {t.origemDosPontos && t.pontosCotados.length > 0 && (
        <p className="mt-1 text-[11px] text-slate-500" data-testid="origem-dos-pontos">
          {t.origemDosPontos.quantos} pontos de <strong className="font-semibold">{t.origemDosPontos.arquivo}</strong> ·{' '}
          <span className="font-mono">{t.origemDosPontos.sha256.slice(0, 12)}</span> — vai na proveniência da versão.
        </p>
      )}

      {(t.linhasDeQuebra.length > 0 || t.tinImportada) && (
        <p className="mt-1 flex items-center gap-2 text-[11px] text-slate-600" data-testid="quebras-e-tin">
          <span className="min-w-0 flex-1">
            {t.linhasDeQuebra.length > 0 &&
              `${t.linhasDeQuebra.length} linha${t.linhasDeQuebra.length === 1 ? '' : 's'} de quebra (${t.linhasDeQuebra.reduce((s, l) => s + l.pontos.length, 0)} vértices)`}
            {t.linhasDeQuebra.length > 0 && t.tinImportada && ' · '}
            {t.tinImportada && `TIN importada (${t.tinImportada.faces.length / 3} faces) — usada como está; editar um ponto a descarta`}
          </span>
          <button type="button" onClick={t.limparQuebrasETin} className="shrink-0 text-blue-700 transition-colors hover:text-blue-900">
            Remover
          </button>
        </p>
      )}

      {t.pontosCotados.length === 0 ? (
        <p className="mt-1.5 text-xs text-slate-500">
          Nenhum ponto. Use os vértices do lote e digite a cota de cada um, importe o arquivo do
          levantamento (CSV/TXT, GeoJSON, KML, DXF, SVG ou LandXML), ou adicione os pontos à mão.
        </p>
      ) : (
        <ListaDePontos t={t} />
      )}
      {t.levantamento && t.pontosCotados.length > 0 && <SecaoDoLevantamento t={t} linhaDoPerfil={linhaDoPerfil} />}
    </div>
  );
}

const ROTULO_DO_GRUPO: Record<string, string> = {
  RESPONSAVEL: 'Responsável técnico',
  SONDAGEM: 'Sondagem e água',
  MURO: 'Muros de arrimo',
  DRENAGEM: 'Drenagem',
  TALUDE: 'Taludes',
};

function CampoTexto({ rotulo, valor, onMudar, placeholder, largura = 'w-full' }: { rotulo: string; valor: string; onMudar: (v: string) => void; placeholder?: string; largura?: string }) {
  return (
    <label className="block text-[11px] text-slate-500">
      {rotulo}
      <input
        type="text"
        value={valor}
        placeholder={placeholder}
        aria-label={rotulo}
        onChange={(e) => onMudar(e.target.value)}
        className={`mt-0.5 ${largura} rounded-md border border-gray-300 bg-white px-1.5 py-1 text-xs text-slate-800 enabled:hover:border-gray-400`}
      />
    </label>
  );
}

/**
 * Projeto executivo com ART (fase 17). O software não emite projeto: o
 * responsável técnico se identifica, entra a sondagem e a água, as
 * verificações são refeitas com os fatores de norma, e só com tudo
 * atendido a emissão é registrada — imutável e amarrada ao hash da base.
 */
function SecaoProjetoExecutivo({ e }: { e: ExecutivoNoPainel }) {
  const r = e.responsavel;
  const s = e.sondagem;
  const res = e.resultado;
  const sigla = r.conselho === 'CAU' ? 'RRT' : 'ART';
  const grupos = res ? [...new Set(res.verificacoes.map((v) => v.grupo))] : [];
  const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="projeto-executivo">
      <p className="text-xs font-medium text-slate-700">Projeto executivo ({sigla})</p>
      <p className="mt-0.5 text-[11px] text-slate-500">
        A emissão é do responsável técnico. O programa refaz as verificações com os fatores de norma (NBR 11682, 16903, 6122, 8036)
        e com o nível d’água, registra a emissão e amarra ao hash da topografia, das premissas e da sondagem.
      </p>

      {e.emissaoValida ? (
        <p className="mt-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] text-emerald-800" data-testid="executivo-emitido">
          <strong className="font-semibold">Emitido</strong> — {sigla} nº {e.emissaoValida.artNumero} · {e.emissaoValida.responsavel} ({e.emissaoValida.conselho}{' '}
          {e.emissaoValida.registro}) · {dataBr(e.emissaoValida.emitidoEm)}. As exportações desta versão saem com a {sigla}.
        </p>
      ) : (
        <>
          <p className="mt-2 text-[11px] font-medium text-slate-600">Responsável técnico</p>
          <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1" data-testid="executivo-responsavel">
            <CampoTexto rotulo="Nome" valor={r.nome} onMudar={(v) => e.onResponsavel({ nome: v })} />
            <CampoTexto rotulo="Título" valor={r.titulo} onMudar={(v) => e.onResponsavel({ titulo: v })} />
            <label className="block text-[11px] text-slate-500">
              Conselho
              <select
                value={r.conselho}
                aria-label="Conselho"
                onChange={(ev) => e.onResponsavel({ conselho: ev.target.value as ResponsavelTecnico['conselho'] })}
                className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-xs text-slate-800 enabled:hover:border-gray-400"
              >
                <option value="CREA">CREA</option>
                <option value="CAU">CAU</option>
              </select>
            </label>
            <CampoTexto rotulo="Registro" valor={r.registro} onMudar={(v) => e.onResponsavel({ registro: v })} placeholder="5069…" />
            <CampoTexto rotulo={`Número da ${sigla}`} valor={r.artNumero} onMudar={(v) => e.onResponsavel({ artNumero: v })} placeholder="28027230…" />
            <label className="block text-[11px] text-slate-500">
              Data da {sigla}
              <input
                type="date"
                value={r.artData}
                aria-label={`Data da ${sigla}`}
                onChange={(ev) => e.onResponsavel({ artData: ev.target.value })}
                className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-xs text-slate-800 enabled:hover:border-gray-400"
              />
            </label>
          </div>

          <p className="mt-2 text-[11px] font-medium text-slate-600">Sondagem e nível d’água</p>
          <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1" data-testid="executivo-sondagem">
            <label className="block text-[11px] text-slate-500">
              Furos
              <input
                type="number"
                min="0"
                step="1"
                value={s.furos}
                aria-label="Furos de sondagem"
                onChange={(ev) => e.onSondagem({ furos: Math.max(0, Math.floor(Number(ev.target.value)) || 0) })}
                className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-right text-xs text-slate-800 enabled:hover:border-gray-400"
              />
            </label>
            <label className="block text-[11px] text-slate-500">
              NSPT médio
              <input
                type="number"
                min="0"
                step="1"
                value={s.nsptMedio ?? ''}
                aria-label="NSPT médio"
                onChange={(ev) => e.onSondagem({ nsptMedio: ev.target.value.trim() === '' ? null : Math.max(0, Number(ev.target.value)) })}
                className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-right text-xs text-slate-800 enabled:hover:border-gray-400"
              />
            </label>
            <label className="block text-[11px] text-slate-500">
              Solo
              <select
                value={s.tipoDeSolo ?? ''}
                aria-label="Tipo de solo"
                onChange={(ev) => e.onSondagem({ tipoDeSolo: (ev.target.value || null) as Sondagem['tipoDeSolo'] })}
                className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-xs text-slate-800 enabled:hover:border-gray-400"
              >
                <option value="">—</option>
                <option value="ARGILA">Argila</option>
                <option value="SILTE">Silte</option>
                <option value="AREIA">Areia</option>
                <option value="ROCHA">Rocha</option>
                <option value="ATERRO">Aterro</option>
              </select>
            </label>
            <label className="block text-[11px] text-slate-500">
              Nível d’água
              <select
                value={!s.nivelDagua.informado ? 'NAO_INFORMADO' : s.nivelDagua.encontrado ? 'ENCONTRADO' : 'NAO_ENCONTRADO'}
                aria-label="Nível d'água"
                onChange={(ev) => {
                  const v = ev.target.value;
                  e.onSondagem({ nivelDagua: { informado: v !== 'NAO_INFORMADO', encontrado: v === 'ENCONTRADO', profundidadeM: v === 'ENCONTRADO' ? (s.nivelDagua.profundidadeM ?? 0) : null } });
                }}
                className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-xs text-slate-800 enabled:hover:border-gray-400"
              >
                <option value="NAO_INFORMADO">não informado</option>
                <option value="NAO_ENCONTRADO">não encontrado</option>
                <option value="ENCONTRADO">encontrado a…</option>
              </select>
            </label>
            {s.nivelDagua.informado && s.nivelDagua.encontrado && (
              <label className="block text-[11px] text-slate-500">
                Profundidade (m)
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={s.nivelDagua.profundidadeM ?? 0}
                  aria-label="Profundidade do nível d'água (m)"
                  onChange={(ev) => e.onSondagem({ nivelDagua: { ...s.nivelDagua, profundidadeM: Math.max(0, Number(ev.target.value) || 0) } })}
                  className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-right text-xs text-slate-800 enabled:hover:border-gray-400"
                />
              </label>
            )}
            <CampoTexto rotulo="Laudo" valor={s.laudo} onMudar={(v) => e.onSondagem({ laudo: v })} placeholder="empresa / nº" />
          </div>

          {res && (
            <ul className="mt-2 space-y-0.5" data-testid="executivo-verificacoes">
              {grupos.map((g) => (
                <li key={g}>
                  <p className="text-[11px] font-medium text-slate-600">{ROTULO_DO_GRUPO[g] ?? g}</p>
                  <ul className="space-y-0.5">
                    {res.verificacoes
                      .filter((v) => v.grupo === g)
                      .map((v, i) => (
                        <li key={i} className={`flex items-start gap-1.5 text-[11px] ${v.atende ? 'text-slate-700' : 'text-red-700'}`}>
                          <span className="mt-px shrink-0">{v.atende ? '✓' : '✗'}</span>
                          <span className="min-w-0">
                            {v.item} <span className="text-slate-400">({v.norma})</span> — exigido {v.exigido}; obtido {v.obtido}
                          </span>
                        </li>
                      ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={e.onEmitir}
            disabled={!res || !res.podeEmitir || e.emitindo || e.persistenciaIndisponivel}
            className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Check className="h-3.5 w-3.5" />
            {e.emitindo ? 'Emitindo…' : `Emitir projeto executivo (${sigla})`}
          </button>
          {res && !res.podeEmitir && (
            <p className="mt-1 text-[11px] text-slate-500">
              {res.pendencias.length} verificação(ões) pendente(s): a emissão só é registrada com todas atendidas.
            </p>
          )}
          {e.persistenciaIndisponivel && <p className="mt-1 text-[11px] text-amber-700">Sem a tabela do projeto executivo no banco, a emissão não é registrada.</p>}
          {e.erro && <p className="mt-1 text-[11px] text-red-700">{e.erro}</p>}
        </>
      )}

      {e.emitidos.length > 0 && (
        <ul className="mt-2 space-y-1" data-testid="executivo-emitidos">
          {e.emitidos.map((row) => {
            const vale = row.hash_da_base === e.hashDaBaseAtual;
            const resp = row.responsavel;
            return (
              <li key={row.id} className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                <span className="min-w-0">
                  {resp.conselho === 'CAU' ? 'RRT' : 'ART'} {resp.artNumero} · {resp.nome} · {row.emitido_em ? dataBr(row.emitido_em) : ''} · topografia v{row.topografia_versao ?? '?'}{' '}
                  <span className={vale ? 'text-emerald-700' : 'text-amber-700'}>{vale ? '(vale para a base atual)' : '(a base mudou desde a emissão)'}</span>
                </span>
                <button type="button" onClick={() => e.onBaixarMemorial(row)} className="shrink-0 text-blue-700 transition-colors hover:text-blue-900">
                  Memorial (PDF)
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Mais que isto não se desenha: 500 pontos em inputs travam o painel. O filtro acha o resto. */
const LIMITE_DA_LISTA = 100;

/**
 * A lista editável (A2): o NOME no lugar do número da linha (vazio mostra o
 * número), X/Y/cota, apagar; a cor da feição na borda do nome e o código com a
 * descrição no title. Com muitos pontos, filtra por nome, código ou descrição.
 */
function ListaDePontos({ t }: { t: Topografia }) {
  const [filtro, setFiltro] = useState('');
  const termo = filtro.trim().toUpperCase();
  const visiveis = useMemo(() => {
    const todos = t.pontosCotados.map((p, i) => ({ p, i }));
    if (!termo) return todos;
    return todos.filter(({ p }) => [p.nome, p.codigo, p.descricao].some((v) => (v ?? '').toUpperCase().includes(termo)));
  }, [t.pontosCotados, termo]);
  const mostrados = visiveis.slice(0, LIMITE_DA_LISTA);
  return (
    <div className="mt-1.5 space-y-1" data-testid="lista-de-pontos">
      {t.pontosCotados.length > 20 && (
        <input
          type="search"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          placeholder="Filtrar por nome, código ou descrição"
          aria-label="Filtrar pontos"
          className="w-full rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
        />
      )}
      <div className="flex items-center gap-1 text-[11px] text-slate-400">
        <span className="w-11">Nome</span>
        <span className="w-16 text-right">X (m)</span>
        <span className="w-16 text-right">Y (m)</span>
        <span className="w-16 text-right">Cota (m)</span>
      </div>
      {mostrados.map(({ p, i }) => {
        const { feicao } = lerCodigo(p.codigo);
        const ficha = feicao ? fichaDaFeicao(feicao) : null;
        const dica = [p.codigo && `código ${p.codigo}`, ficha?.rotulo, p.descricao].filter(Boolean).join(' · ');
        return (
          <div key={i} className="flex items-center gap-1">
            <input
              type="text"
              value={p.nome ?? ''}
              placeholder={String(i + 1)}
              aria-label={`Nome do ponto ${i + 1}`}
              title={dica || undefined}
              onChange={(e) => t.alterarPonto(i, { nome: e.target.value || undefined })}
              className={`w-11 min-w-0 rounded-md border border-gray-300 px-1 py-1 text-[11px] text-slate-800 ${ficha ? 'border-l-4' : ''} bg-white enabled:hover:border-gray-400`}
              style={ficha ? { borderLeftColor: ficha.cor } : undefined}
            />
            <CampoDoPonto rotulo={`X do ponto ${i + 1} (m)`} valor={p.x / 1000} onMudar={(v) => t.alterarPonto(i, { x: Math.round(v * 1000) })} />
            <CampoDoPonto rotulo={`Y do ponto ${i + 1} (m)`} valor={p.y / 1000} onMudar={(v) => t.alterarPonto(i, { y: Math.round(v * 1000) })} />
            <CampoDoPonto rotulo={`Cota do ponto ${i + 1} (m)`} valor={p.cotaM} onMudar={(v) => t.alterarPonto(i, { cotaM: v })} />
            <ActionIconButton kind="delete" size="sm" title="Remover ponto" aria-label={`Remover ponto ${i + 1}`} onClick={() => t.removerPonto(i)} />
          </div>
        );
      })}
      {visiveis.length > mostrados.length && (
        <p className="text-[11px] text-slate-500">
          Mostrando {mostrados.length} de {visiveis.length} — filtre por nome ou código para achar os outros.
        </p>
      )}
      {termo && visiveis.length === 0 && <p className="text-[11px] text-slate-500">Nenhum ponto com "{filtro.trim()}".</p>}
    </div>
  );
}

/** Tira os pontos colineares de uma linha amostrada: sobram os vértices de verdade. */
function verticesDaAmostra(pts: { x: number; y: number }[]): { x: number; y: number }[] {
  if (pts.length <= 2) return pts;
  const saida = [pts[0]];
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = saida[saida.length - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const cruz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const base = Math.hypot(c.x - a.x, c.y - a.y) || 1;
    if (Math.abs(cruz) / base > 5) saida.push(b);
  }
  saida.push(pts[pts.length - 1]);
  return saida;
}

/**
 * FEIÇÕES DO LEVANTAMENTO (A2): o que os códigos dizem — por feição, quantos
 * pontos e linhas, mostrar/esconder na planta, adensar as linhas; duplicados;
 * pontuar a linha do perfil sobre a versão; exportar os pontos. E o estado da
 * gravação: o levantamento agora sobrevive a recarregar a página.
 */
function SecaoDoLevantamento({ t, linhaDoPerfil }: { t: Topografia; linhaDoPerfil: PontoDoPerfil[] | null }) {
  const lev = t.levantamento!;
  const [passoM, setPassoM] = useState(5);
  const c = lev.contagem;
  const presentes = FEICOES.filter((f) => (c.porFeicao[f.id] ?? 0) > 0);
  const repetidosNaPosicao = lev.duplicados.filter((d) => d.motivo === 'POSICAO');
  const nomesRepetidos = lev.duplicados.filter((d) => d.motivo === 'NOME');
  const grade = t.selecionada?.grade ?? null;
  const motivoSemPontuar = !grade
    ? 'Gere uma versão da topografia primeiro: os pontos saem com a cota da superfície dela'
    : !linhaDoPerfil || linhaDoPerfil.length < 2
      ? 'Trace uma linha de perfil (Terreno › Perfil) ou escolha um corte no Perfil altimétrico: é ela que se pontua'
      : null;
  const rotuloDoEstado =
    lev.estado === 'SALVO'
      ? 'gravado — volta ao recarregar'
      : lev.estado === 'SALVANDO'
        ? 'gravando…'
        : lev.estado === 'INDISPONIVEL'
          ? 'sem a tabela do levantamento: só nesta aba'
          : '';
  return (
    <div className="mt-3 border-y border-slate-200 py-3" data-testid="levantamento-feicoes">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-700">Feições do levantamento</p>
        {rotuloDoEstado && (
          <span className={`text-[11px] ${lev.estado === 'INDISPONIVEL' ? 'text-amber-700' : 'text-slate-500'}`} data-testid="estado-do-levantamento">
            {rotuloDoEstado}
          </span>
        )}
      </div>

      {presentes.length === 0 ? (
        <p className="mt-1 text-[11px] text-slate-500">
          Nenhum ponto com código de feição. Os códigos lidos são os usuais — CE (cerca), MU (muro), MF (meio-fio), ED
          (edificação), ES (estrada), RIO, TA (talude), DIV (divisa), PO (poste), AR (árvore), PV, MC (marco); o número depois
          do código separa duas linhas (CE1, CE2). LQ continua sendo linha de quebra.
        </p>
      ) : (
        <ul className="mt-1 space-y-1">
          {presentes.map((f) => {
            const linhas = lev.linhas.filter((l) => l.feicao === f.id);
            const visivel = !lev.feicoesOcultas.has(f.id);
            return (
              <li key={f.id} className="flex items-center gap-2 text-[11px] text-slate-600">
                <input type="checkbox" checked={visivel} onChange={() => lev.alternarFeicao(f.id)} aria-label={`Mostrar ${f.rotulo} na planta`} />
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: f.cor }} />
                <span className="min-w-0 flex-1">
                  {f.rotulo} · {c.porFeicao[f.id]} {c.porFeicao[f.id] === 1 ? 'ponto' : 'pontos'}
                  {f.tipo === 'LINHA' && ` · ${linhas.length} ${linhas.length === 1 ? 'linha' : 'linhas'}`}
                </span>
                {f.tipo === 'LINHA' && linhas.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      lev.acrescentarPontos(
                        linhas.flatMap((l, k) => interpolarSobreLinha(l.pontos, passoM * 1000, `${f.aliases[0]}${k + 1}-`)),
                      )
                    }
                    title={`Acrescenta pontos a cada ${formatar(passoM, 1)} m sobre as linhas medidas, com a cota em rampa entre os vértices`}
                    className="shrink-0 text-blue-700 transition-colors hover:text-blue-900"
                  >
                    Adensar
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {c.semFeicao > 0 && (
        <p className="mt-1 text-[11px] text-slate-500">
          {c.semFeicao} {c.semFeicao === 1 ? 'ponto' : 'pontos'} com código fora do catálogo ({c.codigosDesconhecidos.slice(0, 8).join(', ')}
          {c.codigosDesconhecidos.length > 8 ? '…' : ''}) — ficam como ponto cotado comum.
        </p>
      )}

      {(repetidosNaPosicao.length > 0 || nomesRepetidos.length > 0) && (
        <div className="mt-2 rounded-md bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800" data-testid="duplicados">
          {repetidosNaPosicao.length > 0 && (
            <p className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                {repetidosNaPosicao.length} {repetidosNaPosicao.length === 1 ? 'ponto repetido' : 'pontos repetidos'} na mesma posição (até 1 cm de outro).
              </span>
              <button type="button" onClick={lev.removerDuplicados} className="shrink-0 font-medium text-blue-700 transition-colors hover:text-blue-900">
                Remover repetidos
              </button>
            </p>
          )}
          {nomesRepetidos.length > 0 && (
            <p>
              {nomesRepetidos.length} {nomesRepetidos.length === 1 ? 'nome repetido' : 'nomes repetidos'} em posições diferentes (
              {[...new Set(nomesRepetidos.map((d) => t.pontosCotados[d.repetido]?.nome))].slice(0, 6).join(', ')}) — renomeie na lista; não se apaga um ponto medido.
            </p>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-end gap-2">
        <CampoParametro rotulo="Passo" valor={passoM} passo="1" min="0.5" sufixo="m" onMudar={setPassoM} />
        <button
          type="button"
          disabled={!!motivoSemPontuar}
          title={motivoSemPontuar ?? `Um ponto a cada ${formatar(passoM, 1)} m sobre a linha do perfil, com a cota da versão v${t.selecionada?.versao}`}
          onClick={() => {
            if (!grade || !linhaDoPerfil) return;
            const linha = verticesDaAmostra(linhaDoPerfil.map((q) => ({ x: q.x, y: q.y })));
            lev.acrescentarPontos(pontuarPolilinha(linha, passoM * 1000, amostradorDaGrade(grade), `PP${t.pontosCotados.length + 1}-`));
          }}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Pontuar a linha do perfil
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-slate-600">
        <span className="mr-1">Exportar pontos:</span>
        {(['csv', 'kml', 'dxf'] as const).map((f) => {
          const semGeo = f === 'kml' && !t.georreferencia;
          return (
            <button
              key={f}
              type="button"
              disabled={semGeo}
              onClick={() => lev.exportar(f)}
              title={
                semGeo
                  ? 'Informe latitude/longitude em "Onde fica": o KML precisa saber onde o lote está no mundo'
                  : f === 'csv'
                    ? 'ponto;norte;este;cota;codigo;descricao em metros — o Importar levantamento lê de volta com os mesmos nomes'
                    : f === 'kml'
                      ? 'Um marcador por ponto, uma pasta por feição, e as linhas das feições'
                      : 'Pontos com cota e nome, e cada feição na sua camada LEV-*'
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> {f.toUpperCase()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CampoDoPonto({
  rotulo,
  valor,
  onMudar,
}: {
  rotulo: string;
  valor: number;
  onMudar: (v: number) => void;
}) {
  return (
    <input
      type="number"
      step="0.01"
      value={Number.isFinite(valor) ? valor : ''}
      aria-label={rotulo}
      onChange={(e) => {
        const v = Number(e.target.value);
        if (Number.isFinite(v)) onMudar(v);
      }}
      // w-16: "100,60" com o spinner do number cabe em 64 px; em 56 px o
      // último dígito morria atrás do controle — visto no print do harness.
      className="w-16 min-w-0 rounded-md border border-gray-300 px-1.5 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
    />
  );
}

const ROTULO_DO_FORMATO: Record<FormatoDeImportacao, string> = {
  TEXTO: 'texto (CSV/TXT)',
  GEOJSON: 'GeoJSON',
  KML: 'KML',
  DXF: 'DXF',
  SVG: 'SVG',
  PERFIL_SVG: 'perfil do ÒPURA (SVG)',
  PERFIL_CSV: 'perfil do ÒPURA (CSV)',
  CURVAS_SVG: 'curvas de nível do ÒPURA (SVG)',
  LANDXML: 'LandXML (superfície, linhas de quebra, pontos)',
};

/**
 * Importar pontos cotados de arquivo (fase 9). O arquivo é lido no navegador;
 * a prévia mostra o que foi reconhecido e deixa acertar ordem N/E, unidade,
 * ancoragem e (no SVG) a escala antes de entrar. Nada vai ao banco aqui: os
 * pontos entram na lista e a proveniência (nome + sha256) acompanha a próxima
 * versão gerada.
 */
function ImportarPontos({
  topografia: t,
  linhaDoPerfil,
  pedidoDeImportacao,
  onLancarLote,
  origemDoProjeto = null,
}: {
  topografia: Topografia;
  linhaDoPerfil: PontoDoPerfil[] | null;
  pedidoDeImportacao?: number;
  onLancarLote?: LancarLoteDoLevantamento;
  origemDoProjeto?: { xM: number; yM: number } | null;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const caixa = useRef<HTMLButtonElement>(null);
  const [apontado, setApontado] = useState(false);
  const [arquivo, setArquivo] = useState<{
    nome: string;
    texto: string;
    formato: FormatoDeImportacao;
    sha256: string;
    /** A3: o que o arquivo ERA (KMZ, Shapefile, GeoTIFF) quando virou outro formato para o importador. */
    rotulo?: string;
    /** A3: resultado já pronto (DEM) — as opções de leitura não se aplicam. */
    pronto?: ResultadoDaImportacao;
    avisosExtras?: string[];
    fonte?: CodigoDaFonte;
  } | null>(null);
  const [opcoes, setOpcoes] = useState<OpcoesDeImportacao>({});
  const [resultado, setResultado] = useState<ResultadoDaImportacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // DWG: a conversão no servidor leva segundos — a tela diz que está andando.
  const [convertendo, setConvertendo] = useState<string | null>(null);
  /**
   * P2.65: lançar as divisas junto. Marcado sozinho quando o arquivo TRAZ o
   * polígono (ou os marcos de divisa); ⚠️ a envoltória convexa entra
   * DESMARCADA — ela é palpite, e um palpite que costuma dar área maior que a
   * da escritura não pode virar divisa sem alguém olhar.
   */
  const [lancarLote, setLancarLote] = useState(false);
  /**
   * L2 (14/12/2026): a COTA DE REFERÊNCIA — *"Ponto que eu escolher"*: um vértice do lote ou uma RN do arquivo, cuja
   * cota vira a elevação do pavimento ativo. Índice em `referencias`; -1 = não amarrar a cota.
   */
  const referencias = useMemo(() => (resultado?.contorno ? referenciasDeCota(resultado.contorno, resultado.pontos) : []), [resultado]);
  const [referencia, setReferencia] = useState(-1);
  /** L3: sem origem do projeto, o levantamento que lança o lote a define (coordenada local em m/mm). */
  const [definirOrigem, setDefinirOrigem] = useState(true);
  const deslocamento = resultado?.detectado.deslocamentoMm ?? null;
  const podeDefinirOrigem = !origemDoProjeto && !!deslocamento;

  /**
   * O botão "Importar levantamento" do ribbon (P2.64) chega aqui: traz o bloco
   * à vista e abre a caixa de arquivo.
   *
   * ⚠️ O `.click()` programático só abre a caixa dentro da ATIVAÇÃO TRANSITÓRIA
   * do navegador (alguns segundos depois de um clique de verdade). Em geral
   * abre; quando não abre, o fluxo não pode morrer — daí o `scrollIntoView` e o
   * realce de 2 s: o botão fica à vista, apontado, a um clique.
   */
  useEffect(() => {
    if (!pedidoDeImportacao) return;
    caixa.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setApontado(true);
    const fim = setTimeout(() => setApontado(false), 2000);
    entrada.current?.click();
    return () => clearTimeout(fim);
  }, [pedidoDeImportacao]);

  const rodar = (arq: NonNullable<typeof arquivo>, op: OpcoesDeImportacao) => {
    if (arq.pronto) {
      setResultado(arq.pronto);
      setLancarLote(false);
      setReferencia(-1);
      setErro(null);
      return;
    }
    try {
      const lido = importarPontos(
        arq.texto,
        arq.formato,
        { anel: t.anelDoLote, georreferencia: t.georreferencia, linhaDoPerfil: linhaDoPerfil?.filter((q) => q.cotaM !== null || true) ?? null, origemDoProjeto },
        op,
      );
      const r = arq.avisosExtras?.length ? { ...lido, avisos: [...arq.avisosExtras, ...lido.avisos] } : lido;
      setResultado(r);
      // ⚠️ Marcado só quando o arquivo TRAZ o contorno. A envoltória convexa é
      // palpite — e palpite não vira divisa sem alguém olhar.
      setLancarLote(!!onLancarLote && !!r.contorno && r.contorno.origem !== 'ENVOLTORIA');
      setReferencia(r.contorno ? referenciaSugerida(referenciasDeCota(r.contorno, r.pontos)) : -1);
      setErro(null);
    } catch (e) {
      setResultado(null);
      setErro(e instanceof Error ? e.message : String(e));
    }
  };

  const aoEscolher = (lista: FileList | null) => {
    const f = lista?.[0];
    if (!f) return;
    // A3: os binários — KMZ (zip do KML), Shapefile em .zip, DEM GeoTIFF.
    const extensao = f.name.toLowerCase().slice(f.name.lastIndexOf('.'));
    // DWG (26/09/2026): vira DXF na Edge Function `dwg-converter` (a mesma do
    // "Importar do DXF/DWG" de paredes) e segue pelo leitor de DXF do
    // levantamento. A proveniência é o hash do DWG — o arquivo que o
    // topógrafo entregou —, não o do DXF gerado.
    if (extensao === '.dwg') {
      setErro(null);
      setArquivo(null);
      setResultado(null);
      setConvertendo(f.name);
      void (async () => {
        try {
          const bytes = new Uint8Array(await f.arrayBuffer());
          const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
          const c = await converterDwgParaDxf(f);
          const arq: NonNullable<typeof arquivo> = {
            nome: f.name,
            texto: c.dxf,
            formato: 'DXF',
            sha256: hash,
            rotulo: `DWG ${c.versao} · ${c.release}, convertido para DXF no servidor`,
            ...(c.codigoLibredwg > 0
              ? { avisosExtras: [`O conversor de DWG avisou (código ${c.codigoLibredwg}): entidades que ele não conhece foram ignoradas. Confira os pontos antes de aplicar.`] }
              : {}),
          };
          setArquivo(arq);
          setOpcoes({});
          rodar(arq, {});
        } catch (e) {
          setErro(e instanceof Error ? e.message : String(e));
          setArquivo(null);
          setResultado(null);
        } finally {
          setConvertendo(null);
        }
      })();
      return;
    }
    if (['.zip', '.kmz', '.tif', '.tiff'].includes(extensao)) {
      void (async () => {
        try {
          const bytes = new Uint8Array(await f.arrayBuffer());
          const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
          let arq: NonNullable<typeof arquivo>;
          if (extensao === '.kmz') {
            arq = { nome: f.name, texto: await kmlDoKmz(bytes), formato: 'KML', sha256: hash, rotulo: 'KMZ (KML zipado)' };
          } else if (extensao === '.zip') {
            const camadas = await lerZipDeShapefiles(bytes);
            const conv = textoDoShapefile(camadas);
            arq = {
              nome: f.name,
              texto: conv.texto,
              formato: conv.formato,
              sha256: hash,
              rotulo: `Shapefile (${camadas.map((c) => c.nome).join(', ')} · ${conv.crs ?? 'sem .prj'})`,
              avisosExtras: conv.avisos,
            };
          } else {
            const dem = resultadoDoDem(await lerTiff(bytes), t.georreferencia, t.anelDoLote);
            arq = {
              nome: f.name,
              texto: '',
              formato: 'TEXTO',
              sha256: hash,
              rotulo: `DEM GeoTIFF (${dem.resolucaoM.toFixed(1).replace('.', ',')} m · ${dem.crs}${dem.preliminar ? ' · PRELIMINAR' : ''})`,
              pronto: dem.resultado,
              ...(dem.preliminar ? { fonte: 'DEM_ARQUIVO' as const } : {}),
            };
          }
          setArquivo(arq);
          setOpcoes({});
          rodar(arq, {});
        } catch (e) {
          setErro(e instanceof Error ? e.message : String(e));
          setArquivo(null);
          setResultado(null);
        }
      })();
      return;
    }
    const formatoBase = formatoPeloNome(f.name);
    if (!formatoBase) {
      setErro(`Não sei ler "${f.name}": use CSV/TXT, GeoJSON, KML/KMZ, DXF/DWG, SVG, LandXML, Shapefile (.zip) ou DEM GeoTIFF.`);
      setArquivo(null);
      setResultado(null);
      return;
    }
    const leitor = new FileReader();
    leitor.onload = () => {
      const texto = String(leitor.result ?? '');
      // Pelo conteúdo: o SVG e o CSV de perfil do ÒPURA têm marcas próprias.
      const formato = detectarFormato(f.name, texto) ?? formatoBase;
      const arq = { nome: f.name, texto, formato, sha256: sha256(texto) };
      const op: OpcoesDeImportacao = {};
      setArquivo(arq);
      setOpcoes(op);
      rodar(arq, op);
    };
    leitor.onerror = () => setErro('Não consegui ler o arquivo.');
    leitor.readAsText(f);
  };

  const mudar = (patch: Partial<OpcoesDeImportacao>) => {
    if (!arquivo) return;
    const op = { ...opcoes, ...patch };
    setOpcoes(op);
    rodar(arquivo, op);
  };

  const aplicar = (modo: 'SUBSTITUIR' | 'ACRESCENTAR') => {
    if (!arquivo || !resultado || resultado.pontos.length === 0) return;
    // As divisas primeiro: os pontos cotados só fazem sentido dentro de um lote.
    if (lancarLote && resultado.contorno && onLancarLote) {
      const origemNoArquivo = podeDefinirOrigem && definirOrigem && deslocamento ? { xM: (0 - deslocamento.dx) / 1000, yM: (0 - deslocamento.dy) / 1000 } : null;
      onLancarLote(resultado.contorno, referencias[referencia] ?? null, origemNoArquivo);
    }
    t.definirPontosCotados(
      // A2: nome, código e descrição do caderno de campo vão junto.
      resultado.pontos.map((p) => ({
        x: p.x,
        y: p.y,
        cotaM: p.cotaM,
        ...(p.nome ? { nome: p.nome } : {}),
        ...(p.codigo ? { codigo: p.codigo } : {}),
        ...(p.descricao ? { descricao: p.descricao } : {}),
      })),
      {
        arquivo: arquivo.nome,
        formato: arquivo.rotulo ?? ROTULO_DO_FORMATO[arquivo.formato],
        sha256: arquivo.sha256,
        quantos: resultado.pontos.length,
        // A3: DEM grosso escolhe a fonte preliminar — a classe da versão diz de onde veio.
        ...(arquivo.fonte ? { fonte: arquivo.fonte } : {}),
      },
      modo,
      // Fase 15: as linhas de quebra e a TIN do mesmo arquivo vão junto.
      { linhasDeQuebra: resultado.linhasDeQuebra, tinImportada: resultado.tinImportada },
    );
    setArquivo(null);
    setResultado(null);
    setLancarLote(false);
    if (entrada.current) entrada.current.value = '';
  };

  const fechar = () => {
    setArquivo(null);
    setResultado(null);
    setErro(null);
    if (entrada.current) entrada.current.value = '';
  };

  return (
    <>
      <input
        ref={entrada}
        type="file"
        accept=".csv,.txt,.pnezd,.dat,.pts,.xyz,.geojson,.json,.kml,.kmz,.dxf,.dwg,.svg,.xml,.zip,.tif,.tiff"
        aria-label="Arquivo de pontos cotados"
        className="hidden"
        onChange={(e) => aoEscolher(e.target.files)}
      />
      <button
        ref={caixa}
        type="button"
        data-apontado={apontado ? '' : undefined}
        onClick={() => entrada.current?.click()}
        disabled={!!convertendo}
        title={
          convertendo
            ? `Aguarde: convertendo ${convertendo} de DWG para DXF no servidor`
            : 'Importar pontos de arquivo: CSV/TXT de estação total (código LQ1, LQ2… marca linha de quebra), GeoJSON, KML, DXF ou DWG (blocos, polilinhas com Z, 3DFACE — o DWG é convertido no servidor), SVG ou LandXML'
        }
        className={`inline-flex items-center gap-1 rounded-md border bg-white px-2 py-1 text-[11px] text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-wait disabled:opacity-50 ${
          apontado ? 'border-blue-400 ring-2 ring-blue-400' : 'border-slate-300'
        }`}
      >
        <Upload className="h-3.5 w-3.5" />
        Importar
      </button>
      {convertendo && (
        <p className="mt-2 w-full basis-full text-[11px] text-slate-500" data-testid="convertendo-dwg">
          Convertendo {convertendo} de DWG para DXF no servidor…
        </p>
      )}
      {(arquivo || erro) && (
        <div className="mt-2 w-full basis-full rounded-md border border-blue-200 bg-blue-50 p-2 text-[11px] text-slate-700" data-testid="previa-da-importacao">
          {arquivo && (
            <p>
              <strong className="font-semibold">{arquivo.nome}</strong> · {arquivo.rotulo ?? ROTULO_DO_FORMATO[arquivo.formato]}
              {resultado && (
                <>
                  {' '}
                  · {resultado.detectado.linhasLidas} pontos lidos
                  {resultado.detectado.linhasIgnoradas > 0 && `, ${resultado.detectado.linhasIgnoradas} linhas ignoradas`}
                  {resultado.detectado.separador && ` · separador ${resultado.detectado.separador}`}
                  {resultado.detectado.cabecalho && ' · com cabeçalho'}
                  {resultado.detectado.curvasLidas !== undefined && resultado.detectado.curvasLidas > 0 && (
                    <>
                      {' · '}
                      <strong className="font-semibold">{resultado.detectado.curvasLidas} curvas de nível</strong>
                      {(resultado.detectado.curvasSemCota ?? 0) > 0 && ` (+${resultado.detectado.curvasSemCota} sem cota)`}
                    </>
                  )}
                  {(resultado.detectado.linhasDeQuebra ?? 0) > 0 && (
                    <>
                      {' · '}
                      <strong className="font-semibold" data-testid="previa-quebras">{resultado.detectado.linhasDeQuebra} linhas de quebra</strong>
                    </>
                  )}
                  {(resultado.detectado.faces ?? 0) > 0 && (
                    <>
                      {' · '}
                      <strong className="font-semibold" data-testid="previa-tin">TIN com {resultado.detectado.faces} faces</strong>
                    </>
                  )}
                  {' · '}
                  <strong className="font-semibold">{resultado.dentroDoLote} dentro do lote</strong>
                </>
              )}
            </p>
          )}
          {erro && <p className="mt-1 text-red-700">{erro}</p>}
          {arquivo && (
            <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1">
              {!arquivo.pronto && arquivo.formato === 'TEXTO' && resultado?.detectado.ordem !== 'GEO' && !resultado?.detectado.cabecalho && (
                <label>
                  <span className="block text-slate-500">Ordem das colunas</span>
                  <select
                    value={opcoes.ordem ?? 'AUTO'}
                    aria-label="Ordem das colunas do arquivo"
                    onChange={(e) => mudar({ ordem: e.target.value as OpcoesDeImportacao['ordem'] })}
                    className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-xs text-slate-800 enabled:hover:border-gray-400"
                  >
                    <option value="AUTO">Automática (P, N, E, Z)</option>
                    <option value="NEZ">N, E, Z (PNEZD)</option>
                    <option value="ENZ">E, N, Z / X, Y, Z</option>
                  </select>
                </label>
              )}
              {!arquivo.pronto && (arquivo.formato === 'TEXTO' || arquivo.formato === 'DXF') && resultado?.detectado.ordem !== 'GEO' && (
                <label>
                  <span className="block text-slate-500">Unidade</span>
                  <select
                    value={opcoes.unidade ?? 'AUTO'}
                    aria-label="Unidade das coordenadas do arquivo"
                    onChange={(e) => mudar({ unidade: e.target.value as OpcoesDeImportacao['unidade'] })}
                    className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-xs text-slate-800 enabled:hover:border-gray-400"
                  >
                    <option value="AUTO">Automática ({resultado ? resultado.detectado.unidade : '…'})</option>
                    <option value="M">metros (local)</option>
                    <option value="MM">milímetros do desenho</option>
                    <option value="UTM">UTM (m)</option>
                  </select>
                </label>
              )}
              {arquivo.formato === 'SVG' && (
                <label>
                  <span className="block text-slate-500">mm por unidade do SVG</span>
                  <input
                    type="number"
                    step="1"
                    min="0.001"
                    value={opcoes.escalaSvgMmPorUnidade ?? 1000}
                    aria-label="Escala do SVG (mm do desenho por unidade)"
                    onChange={(e) => mudar({ escalaSvgMmPorUnidade: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-right text-xs text-slate-800 enabled:hover:border-gray-400"
                  />
                </label>
              )}
              {resultado && resultado.detectado.ancoragem !== 'GEORREFERENCIA' && !arquivo.formato.startsWith('PERFIL') && (
                <label>
                  <span className="block text-slate-500">Onde cai no desenho</span>
                  <select
                    value={opcoes.ancoragem ?? 'AUTO'}
                    aria-label="Ancoragem dos pontos no desenho"
                    onChange={(e) => mudar({ ancoragem: e.target.value as AncoragemDaImportacao })}
                    className="mt-0.5 w-full rounded-md border border-gray-300 bg-white px-1.5 py-1 text-xs text-slate-800 enabled:hover:border-gray-400"
                  >
                    <option value="AUTO">
                      Automático (
                      {resultado.detectado.ancoragem === 'DIRETO'
                        ? 'direto'
                        : resultado.detectado.ancoragem === 'PONTO_DE_ORIGEM'
                          ? 'ponto de origem do projeto'
                          : resultado.detectado.ancoragem === 'CANTO_NA_ORIGEM'
                            ? 'canto do lote no zero'
                            : 'centro do lote'})
                    </option>
                    <option value="PONTO_DE_ORIGEM" disabled={!origemDoProjeto}>
                      Ponto de origem do projeto{origemDoProjeto ? '' : ' (ainda não definido)'}
                    </option>
                    <option value="DIRETO">Direto: já são coordenadas do desenho</option>
                    <option value="CENTRO_DO_LOTE">Centro dos pontos no centro do lote</option>
                    <option value="CANTO_NA_ORIGEM">Encostar na origem: o canto do lote no zero do desenho</option>
                  </select>
                </label>
              )}
            </div>
          )}
          {resultado?.avisos.map((a) => (
            <p key={a} className="mt-1 text-amber-700">
              {a}
            </p>
          ))}
          {resultado?.contorno && onLancarLote && (
            <label
              className="mt-2 flex w-full basis-full items-start gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1.5"
              data-testid="lancar-lote-do-arquivo"
            >
              <input
                type="checkbox"
                checked={lancarLote}
                onChange={(e) => setLancarLote(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5"
              />
              <span>
                <strong className="font-semibold">Lançar o lote do arquivo</strong> —{' '}
                {resultado.contorno.pontos.length} lados ·{' '}
                {formatar(resultado.contorno.areaM2)} m² · {formatar(resultado.contorno.perimetroM)} m de perímetro
                {resultado.contorno.camada && ` · camada ${resultado.contorno.camada}`}
                <span className="mt-0.5 block text-slate-500">
                  {resultado.contorno.origem === 'POLIGONO_DO_ARQUIVO'
                    ? 'O perímetro desenhado pelo topógrafo. As divisas entram como estão; papel de cada lado e medidas da escritura ficam para o Quadro de divisas.'
                    : resultado.contorno.origem === 'CODIGO_DOS_PONTOS'
                      ? 'Pelos pontos com código de divisa (M1, M2…), na ordem do arquivo.'
                      : '⚠️ Palpite: a envoltória dos pontos. O levantamento costuma passar da divisa (a rua, o vizinho), então a área tende a sair MAIOR que a da escritura — confira antes.'}
                </span>
              </span>
            </label>
          )}
          {resultado?.contorno && onLancarLote && lancarLote && referencias.length > 0 && (
            <CotaDeReferenciaDoLote referencias={referencias} escolhida={referencia} onEscolher={setReferencia} />
          )}
          {resultado?.contorno && onLancarLote && lancarLote && podeDefinirOrigem && (
            <label className="mt-1.5 flex w-full basis-full items-start gap-1.5" data-testid="levantamento-define-origem">
              <input type="checkbox" checked={definirOrigem} onChange={(e) => setDefinirOrigem(e.target.checked)} className="mt-0.5 h-3.5 w-3.5" />
              <span>
                Este levantamento define o ponto de origem do projeto — os próximos arquivos do mesmo sistema de coordenadas
                (o DWG do arquiteto, outro levantamento) caem na mesma posição
              </span>
            </label>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!resultado || resultado.pontos.length === 0}
              onClick={() => aplicar('SUBSTITUIR')}
              className="rounded-md bg-blue-600 px-2 py-1 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              Substituir os pontos
            </button>
            <button
              type="button"
              disabled={!resultado || resultado.pontos.length === 0 || t.pontosCotados.length === 0}
              onClick={() => aplicar('ACRESCENTAR')}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Acrescentar aos existentes
            </button>
            <button
              type="button"
              onClick={fechar}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
            >
              Cancelar
            </button>
          </div>
          <p className="mt-1.5 text-slate-500">
            A versão gerada continua "Levantamento importado — pendente de validação": o arquivo entra
            na proveniência com nome e hash, e a precisão é a do levantamento de origem.
          </p>
        </div>
      )}
    </>
  );
}

/** A versão selecionada: estatísticas, proveniência, aviso e exportação. */
function Resultado({
  topografia: t,
  onApagar,
  cotaDeOrigemInformada,
  extras: extrasBase,
  emissao = null,
}: {
  topografia: Topografia;
  onApagar: (id: string, versao: number) => void;
  cotaDeOrigemInformada: boolean;
  extras?: ExtrasDaTopografia & { cores?: CoresDaExportacao };
  /** Fase 17: a emissão executiva válida para esta versão — troca o aviso nas exportações. */
  emissao?: EmissaoExecutiva | null;
}) {
  const extras = { ...extrasBase, executivo: emissao };
  const v = t.selecionada!;
  const est = v.estatisticas;
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const timer = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(timer);
  }, [copiado]);

  const copiarHash = async () => {
    try {
      await navigator.clipboard?.writeText(v.hash_resultado);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  };

  const data = new Date(v.created_at);
  const quando = Number.isNaN(data.getTime())
    ? v.created_at
    : data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="topografia-resultado">
      <div className="flex items-center gap-1.5">
        <select
          value={v.id}
          onChange={(e) => t.selecionar(e.target.value)}
          aria-label="Versão da topografia exibida"
          className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
        >
          {t.versoes.map((x) => (
            <option key={x.id} value={x.id}>
              v{x.versao} · {x.fonte_codigo === 'PONTOS_COTADOS' ? 'pontos cotados' : 'DEM'} ·{' '}
              {new Date(x.created_at).toLocaleDateString('pt-BR')}
            </option>
          ))}
        </select>
        <ActionIconButton
          kind="delete"
          size="sm"
          title="Apagar esta versão"
          aria-label={`Apagar a versão v${v.versao}`}
          onClick={() => onApagar(v.id, v.versao)}
        />
      </div>

      {/* Rótulo em cima, valor embaixo: rótulo e valor na mesma linha, em duas
          colunas, quebram "Amplitude 12,50 m" no meio (achado do quadro de
          divisas, 21/08). */}
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
        <Medida rotulo="Cota mínima" valor={`${formatar(est.cotaMinM)} m`} />
        <Medida rotulo="Cota máxima" valor={`${formatar(est.cotaMaxM)} m`} />
        <Medida rotulo="Cota média" valor={`${formatar(est.cotaMediaM)} m`} />
        <Medida rotulo="Amplitude" valor={`${formatar(est.amplitudeM)} m`} />
        <Medida
          rotulo="Curvas"
          valor={
            v.modo_niveis === 'NUMERO' && v.niveis_m
              ? `${est.curvas} em ${v.niveis_m.length} níveis`
              : v.modo_niveis === 'PERSONALIZADO' && v.niveis_m
                ? `${est.curvas} na lista de ${v.niveis_m.length}`
                : v.modo_niveis === 'INTERVALO'
                  ? `${est.curvas} · ${formatar(v.equidistancia_m)} m do mínimo`
                  : `${est.curvas} a cada ${formatar(v.equidistancia_m)} m`
          }
        />
        <Medida rotulo="Grade" valor={`${formatar(est.espacamentoM)} m`} />
        <Medida
          rotulo="Amostras no lote"
          valor={`${est.amostrasValidas}${est.amostrasAusentes > 0 ? ` (+${est.amostrasAusentes} sem cota)` : ''}`}
        />
        <Medida rotulo="Área analisada" valor={`${formatar(est.areaM2)} m²`} />
      </dl>

      {!cotaDeOrigemInformada && (
        <p className="mt-2 text-[11px] text-slate-500">
          No corte e no 3D, o zero do desenho está na cota média ({formatar(est.cotaMediaM)} m).
          Para ancorar de verdade, informe a <strong className="font-semibold">Cota do terreno</strong>{' '}
          em "Onde fica".
        </p>
      )}

      {v.avisos.length > 0 && (
        <ul className="mt-2 space-y-1">
          {v.avisos.map((a, i) => (
            <li
              key={i}
              className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{a}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 space-y-0.5 text-[11px] text-slate-500">
        <p>
          <span className="font-semibold text-slate-600">Fonte</span> {v.fonte_nome}
          {v.dataset_versao ? ` · ${v.dataset_versao}` : ''}
        </p>
        <p>
          <span className="font-semibold text-slate-600">Resolução nominal</span>{' '}
          {v.resolucao_fonte_m ? `${v.resolucao_fonte_m} m` : 'a do levantamento'} ·{' '}
          <span className="font-semibold text-slate-600">Ref. vertical</span>{' '}
          {v.referencia_vertical ?? 'não informada'}
        </p>
        <p>
          <span className="font-semibold text-slate-600">Gerado</span> {quando} ·{' '}
          <span className="font-semibold text-slate-600">Algoritmo</span> {v.algoritmo_nome}@
          {v.algoritmo_versao || ALGORITMO_TOPOGRAFIA.versao}
        </p>
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-600">Hash</span>
          <span className="font-mono text-[10px] text-slate-400" title={v.hash_resultado}>
            {v.hash_resultado.slice(0, 12)}
          </span>
          <ActionIconButton
            kind="duplicate"
            size="sm"
            title={copiado ? 'Copiado' : 'Copiar hash completo'}
            aria-label="Copiar hash completo"
            icon={
              copiado ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )
            }
            onClick={copiarHash}
          />
        </div>
      </div>

      <p className="mt-2 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          <strong className="font-semibold">
            {v.classe_qualidade === 'PRELIMINAR_REMOTO'
              ? 'Preliminar — dado público remoto.'
              : 'Levantamento digitado — pendente de validação.'}
          </strong>{' '}
          {emissao ? avisoExecutivo(emissao) : avisoDaClasse(v.classe_qualidade)}
        </span>
      </p>

      {/* `flex-wrap`: quatro formatos não cabem em 307 px numa linha só, e sem
          a quebra o rótulo do meio dobrava em três linhas (visto no print). */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => t.exportar('svg', extras)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          SVG
        </button>
        <button
          type="button"
          onClick={() => t.exportar('csv', { executivo: emissao })}
          title="Grade de cotas, um nó por linha"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          CSV
        </button>
        <button
          type="button"
          onClick={() => t.exportar('dxf', extras)}
          title="Curvas, drenagem e muros em mm do desenho, camadas TOPO-* — cai sobre o DXF da planta"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          DXF
        </button>
        <button
          type="button"
          disabled={!v.georreferencia}
          onClick={() => t.exportar('kml', extras)}
          title={
            v.georreferencia
              ? 'Curvas em latitude/longitude, para Google Earth e GIS'
              : 'Sem georreferência não há onde pôr o lote no mundo — informe em "Onde fica" e gere de novo.'
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          KML
        </button>
        <button
          type="button"
          disabled={!v.georreferencia}
          onClick={() => t.exportar('kmz', extras)}
          title={
            v.georreferencia
              ? 'O mesmo KML, zipado — o que o Google Earth e o CAR preferem'
              : 'Sem georreferência não há onde pôr o lote no mundo — informe em "Onde fica" e gere de novo.'
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          KMZ
        </button>
        <button
          type="button"
          onClick={() => t.exportar('shp', extras)}
          title={
            v.georreferencia
              ? 'Shapefile (.zip): curvas, pontos cotados, lote, drenagem e lotes — SIRGAS 2000 / UTM do fuso do lote, com .prj'
              : 'Shapefile (.zip) em coordenadas LOCAIS do desenho, sem .prj — informe "Onde fica" para sair em SIRGAS 2000 / UTM'
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          SHP
        </button>
        <button
          type="button"
          onClick={() => t.exportar('landxml', extras)}
          title={
            'LandXML: a superfície (TIN), os eixos das vias com o greide e os lotes — para Civil 3D, TopoGRAPH e afins. ' +
            (v.georreferencia ? 'Em SIRGAS 2000 / UTM do fuso do lote.' : 'Sem georreferência, em metros LOCAIS do desenho.')
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          LandXML
        </button>
      </div>
    </div>
  );
}

/**
 * MANCHA DE INUNDAÇÃO (A3): até onde a água chega numa cheia informada. A cota
 * mora no editor (a planta pinta a mancha); aqui só se digita e se lê.
 */
function SecaoInundacao({ i }: { i: InundacaoNoPainel }) {
  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="topografia-inundacao">
      <p className="text-xs font-medium text-slate-700">Mancha de inundação</p>
      <label className="mt-1.5 flex items-center justify-between gap-2 text-xs text-slate-600">
        <span>Cota de cheia</span>
        <span className="flex items-center gap-1">
          <input
            type="number"
            step="0.1"
            value={i.cotaM ?? ''}
            placeholder={formatar((i.cotaMinM + i.cotaMaxM) / 2)}
            aria-label="Cota de cheia (m)"
            onChange={(e) => {
              const v = e.target.value.trim();
              i.onCotaM(v === '' ? null : Number(v));
            }}
            className="w-24 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
          />
          <span className="w-6 text-slate-400">m</span>
        </span>
      </label>
      {i.cotaM === null ? (
        <p className="mt-1 text-[11px] text-slate-500">
          Informe a cota que a água atinge (a máxima de cheia conhecida, a do projeto de drenagem da prefeitura). O terreno vai de{' '}
          {formatar(i.cotaMinM)} a {formatar(i.cotaMaxM)} m.
        </p>
      ) : (
        <>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
            <Medida rotulo="Área alagada" valor={`${formatar(i.areaM2)} m²`} />
            <Medida rotulo="Lâmina máxima" valor={`${formatar(i.laminaMaxM)} m`} />
          </dl>
          <p className="mt-1 text-[11px] text-slate-500">
            Toda célula abaixo da cota, pintada de azul na planta. Não é modelo hidráulico: não sabe se a água chega ali (um dique, uma
            depressão isolada), nem de vazão — é a leitura de "até que cota".
          </p>
        </>
      )}
    </div>
  );
}

/** Legenda das faixas com a área de cada uma dentro do lote. */
function SecaoDeclividade({ declividade: d }: { declividade: Declividade }) {
  const total = d.areaAnalisadaM2 || 1;
  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="topografia-declividade">
      <p className="text-xs font-medium text-slate-700">Declividade</p>
      <p className="mt-0.5 text-[11px] text-slate-500">
        Média {formatar(d.mediaP, 1)} % · máxima {formatar(d.maximaP, 1)} %. Ligue em Exibir ›
        Declividade para ver as faixas na planta.
      </p>
      <ul className="mt-1.5 space-y-1">
        {FAIXAS_DE_DECLIVIDADE.map((f, i) => (
          <li key={f.rotulo} className="flex items-center gap-2 text-xs text-slate-700">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-[3px] border border-slate-300"
              style={{ backgroundColor: f.cor }}
              aria-hidden
            />
            <span className="w-14 shrink-0">{f.rotulo}</span>
            <span className="text-slate-800">{formatar(d.areaPorFaixaM2[i])} m²</span>
            <span className="text-slate-400">({formatar((d.areaPorFaixaM2[i] / total) * 100, 0)} %)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Platô: base, cota (com a sugestão de equilíbrio) e os volumes. */
function SecaoTerraplenagem({ t }: { t: TerraplenagemNoPainel }) {
  const r = t.resultado;
  const confirmar = useConfirm();
  const excluirDesenho = async () => {
    const ok = await confirmar({
      title: 'Excluir o platô desenhado?',
      message: mensagemDeExcluirPlatoDesenhado(t.base === 'DESENHADO'),
      variant: 'danger',
      confirmLabel: 'Excluir',
    });
    if (ok) t.onExcluirDesenho?.();
  };
  const usandoEquilibrio = t.cotaPlatoM === null;
  // Talude SUAVE (25/11/2026): a largura em planta no lugar do 1:h; banquetas não se aplicam.
  const suave = t.parametros.formaDoTalude === 'SUAVE';
  const modoDoBalanco = t.parametros.modoDoBalanco ?? 'CORTE_E_ATERRO';
  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="topografia-terraplenagem">
      <p className="text-xs font-medium text-slate-700">Corte e aterro (preliminar)</p>

      <div className="mt-1.5 flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5">
        {(
          [
            ['ENVELOPE', 'No envelope'],
            ['LOTE', 'No lote inteiro'],
            // F25: o platô sob a casa só existe depois de a casa automática lançá-lo.
            ...(t.temPlatoDaCasa || t.base === 'CASA' ? [['CASA', 'Sob a casa']] : []),
            // 25/11/2026: o desenhado só existe depois de desenhado (ou de "Editar contorno").
            ...(t.temDesenho || t.base === 'DESENHADO' ? [['DESENHADO', 'Desenhado']] : []),
          ] as ['ENVELOPE' | 'LOTE' | 'CASA' | 'DESENHADO', string][]
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={t.base === valor}
            onClick={() => t.onBase(valor)}
            className={`flex-1 rounded-[4px] px-2 py-1 text-xs font-medium transition-all ${
              t.base === valor ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {t.base === 'ENVELOPE' && !t.temEnvelope && (
        <p className="mt-1 text-[11px] text-amber-700">
          Sem envelope válido (recuos ausentes ou que não cabem): o platô usa o lote inteiro.
        </p>
      )}

      {/* 25/11/2026: o platô de forma livre — desenhar na planta, ajustar no 3D. */}
      {(t.onDesenharPlato || t.onEditarContorno) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {t.onDesenharPlato && (
            <button
              type="button"
              onClick={t.onDesenharPlato}
              title="Clique os cantos do platô na planta; feche no primeiro canto ou com duplo clique. Depois ajuste cantos e cota no 3D (a seta sobe e desce; com Shift, ajuste fino)."
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 transition-colors hover:bg-slate-50"
            >
              Desenhar platô
            </button>
          )}
          {t.onEditarContorno && (
            <button
              type="button"
              onClick={t.onEditarContorno}
              disabled={!t.podeEditarContorno}
              title={
                t.podeEditarContorno
                  ? 'Copia o contorno em uso (envelope, lote ou casa) para o Desenhado — ajuste os cantos no 3D'
                  : 'Não há contorno em uso para copiar: feche o lote (ferramenta Terreno) ou desenhe o platô'
              }
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Editar contorno
            </button>
          )}
          {t.onExcluirDesenho && t.temDesenho && (
            <button
              type="button"
              onClick={() => void excluirDesenho()}
              title="Apaga o contorno desenhado do platô (pede confirmação)"
              className="rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] text-red-700 transition-colors hover:bg-red-50"
            >
              Excluir platô desenhado
            </button>
          )}
        </div>
      )}
      {t.avisoDoPlato && <p className="mt-1.5 text-[11px] text-amber-700">{t.avisoDoPlato}</p>}
      {t.avisoDosLados && (
        <div className="mt-1.5 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
          <p className="flex-1">
            Os muros e taludes por lado voltaram ao padrão (o contorno mudou de {t.avisoDosLados.de} para {t.avisoDosLados.para} lados).
          </p>
          {t.onEsquecerAvisoDosLados && (
            <button type="button" onClick={t.onEsquecerAvisoDosLados} className="shrink-0 font-medium text-amber-900 underline-offset-2 hover:underline">
              Entendi
            </button>
          )}
        </div>
      )}

      <label className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-600">
        <span className="shrink-0">Cota do platô</span>
        <span className="flex items-center gap-1">
          <input
            type="number"
            step="0.05"
            // Ao centímetro: a cota vem digitada, mas pode voltar do banco
            // como numeric longo — e dez casas num campo de 112 px é ruído.
            value={t.cotaPlatoM === null ? '' : Math.round(t.cotaPlatoM * 100) / 100}
            placeholder={t.cotaDeEquilibrioM !== null ? formatar(t.cotaDeEquilibrioM) : '—'}
            aria-label="Cota do platô (m)"
            onChange={(e) => {
              const v = e.target.value.trim();
              t.onCotaPlatoM(v === '' ? null : Number(v));
            }}
            className="w-28 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
          />
          <span className="w-6 text-slate-400">m</span>
        </span>
      </label>
      <p className="mt-1 text-[11px] text-slate-500">
        {usandoEquilibrio
          ? t.cotaDeEquilibrioM !== null
            ? `Vazio usa a cota de equilíbrio (${formatar(t.cotaDeEquilibrioM)} m): corte ≈ aterro.`
            : 'Sem cota conhecida no platô.'
          : t.cotaDeEquilibrioM !== null
            ? `Equilíbrio em ${formatar(t.cotaDeEquilibrioM)} m.`
            : ''}
        {modoDoBalanco !== 'CORTE_E_ATERRO' && (
          <> {modoDoBalanco === 'CORTE' ? 'Só corta' : 'Só aterra'}: corte e aterro não se compensam — a cota de equilíbrio é só referência; fixe a cota.</>
        )}
        {!usandoEquilibrio && t.cotaDeEquilibrioM !== null && modoDoBalanco === 'CORTE_E_ATERRO' && (
          <>
            {' '}
            <button
              type="button"
              onClick={() => t.onCotaPlatoM(null)}
              className="text-blue-700 transition-colors hover:text-blue-900"
            >
              Usar o equilíbrio
            </button>
          </>
        )}
      </p>

      {/* Platô inclinado (C1): caimento em duas direções; a cota acima é a do centro. */}
      {t.onInclinacao && (
        <div className="mt-2" data-testid="topografia-plato-inclinado">
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={t.inclinacao !== null && t.inclinacao !== undefined}
              aria-label="Platô inclinado"
              onChange={(e) => t.onInclinacao?.(e.target.checked ? { declividadeLongPct: 1, declividadeTransvPct: 0, azimuteDeg: 0 } : null)}
            />
            <span>Platô inclinado</span>
          </label>
          {t.inclinacao && (
            <>
              <div className="mt-1 grid grid-cols-3 gap-x-2 gap-y-1">
                <CampoParametro
                  rotulo="Longitudinal"
                  valor={t.inclinacao.declividadeLongPct}
                  passo="0.1"
                  min="-20"
                  sufixo="%"
                  onMudar={(v) => t.onInclinacao?.({ ...t.inclinacao!, declividadeLongPct: Math.max(-20, Math.min(20, v)) })}
                />
                <CampoParametro
                  rotulo="Transversal"
                  valor={t.inclinacao.declividadeTransvPct}
                  passo="0.1"
                  min="-20"
                  sufixo="%"
                  onMudar={(v) => t.onInclinacao?.({ ...t.inclinacao!, declividadeTransvPct: Math.max(-20, Math.min(20, v)) })}
                />
                <CampoParametro
                  rotulo="Azimute"
                  valor={t.inclinacao.azimuteDeg}
                  passo="1"
                  min="0"
                  sufixo="°"
                  onMudar={(v) => t.onInclinacao?.({ ...t.inclinacao!, azimuteDeg: ((v % 360) + 360) % 360 })}
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                A cota informada é a do centro do platô; o plano sobe no sentido do azimute (0° = norte do desenho) e, na
                transversal, para a direita dele. Até ±20 %.
              </p>
            </>
          )}
        </div>
      )}

      {/* Balanço de massa e forma do talude (25/11/2026, reel da Hektar) — os mesmos cartões do painel do platô no 3D. */}
      <p className="mt-3 text-xs font-medium text-slate-700">Balanço de massa</p>
      <div className="mt-1">
        <EscolhaDoBalanco valor={t.parametros.modoDoBalanco ?? 'CORTE_E_ATERRO'} onEscolher={(v) => t.onParametros({ modoDoBalanco: v })} />
      </div>
      <p className="mt-3 text-xs font-medium text-slate-700">Forma do talude</p>
      <div className="mt-1">
        <EscolhaDaFormaDoTalude valor={t.parametros.formaDoTalude ?? 'RETO'} onEscolher={(v) => t.onParametros({ formaDoTalude: v })} />
      </div>

      {/* Talude e material — os parâmetros de PROJETO (fase 3). */}
      <p className="mt-3 text-xs font-medium text-slate-700">Talude e material</p>
      <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
        {suave ? (
          <CampoParametro
            rotulo="Largura do talude (m)"
            valor={t.parametros.larguraDoTaludeSuaveM ?? LARGURA_DO_TALUDE_SUAVE_PADRAO_M}
            passo="0.5"
            min="0.5"
            onMudar={(v) => t.onParametros({ larguraDoTaludeSuaveM: v })}
          />
        ) : (
          <>
            <CampoParametro
              rotulo="Talude corte 1:"
              valor={t.parametros.taludeCorteH}
              passo="0.25"
              min="0.1"
              onMudar={(v) => t.onParametros({ taludeCorteH: v })}
            />
            <CampoParametro
              rotulo="Talude aterro 1:"
              valor={t.parametros.taludeAterroH}
              passo="0.25"
              min="0.1"
              onMudar={(v) => t.onParametros({ taludeAterroH: v })}
            />
          </>
        )}
        <CampoParametro
          rotulo="Empolamento"
          valor={t.parametros.empolamentoPct}
          passo="1"
          min="0"
          sufixo="%"
          onMudar={(v) => t.onParametros({ empolamentoPct: v })}
        />
        <CampoParametro
          rotulo="Contração"
          valor={t.parametros.contracaoPct}
          passo="1"
          min="0"
          sufixo="%"
          onMudar={(v) => t.onParametros({ contracaoPct: v })}
        />
        {/* Fase 4: banqueta e via de serviço. Zero desliga. Banqueta só no talude RETO. */}
        {!suave && (
          <>
            <CampoParametro
              rotulo="Banqueta a cada"
              valor={t.parametros.alturaDoLanceM ?? 0}
              passo="0.5"
              min="0"
              sufixo="m"
              onMudar={(v) => t.onParametros({ alturaDoLanceM: v })}
            />
            <CampoParametro
              rotulo="Largura da banqueta"
              valor={t.parametros.larguraDaBanquetaM ?? 0}
              passo="0.5"
              min="0"
              sufixo="m"
              onMudar={(v) => t.onParametros({ larguraDaBanquetaM: v })}
            />
          </>
        )}
        <CampoParametro
          rotulo="Via de serviço"
          valor={t.parametros.larguraDaViaM ?? 0}
          passo="0.5"
          min="0"
          sufixo="m"
          onMudar={(v) => t.onParametros({ larguraDaViaM: v })}
        />
      </div>

      {/* Talude por TRECHO: uma linha por aresta do platô. Vazio herda o padrão. */}
      {t.arestasM.length >= 3 && (
        <div className="mt-2" data-testid="talude-por-aresta">
          <p className="text-[11px] text-slate-500">
            Talude por lado do platô (1:h); nos cantos o h muda aos poucos de um lado ao outro. Vazio herda {formatar(t.parametros.taludeCorteH, 2)} /{' '}
            {formatar(t.parametros.taludeAterroH, 2)}. <strong className="font-semibold">Muro</strong> troca o
            talude do lado por muro de arrimo: a borda encontra o terreno na vertical.
          </p>
          <div className="mt-1 grid grid-cols-[auto_1fr_1fr_auto] items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
            <span />
            <span className="text-right">Corte 1:</span>
            <span className="text-right">Aterro 1:</span>
            <span className="text-center">Muro</span>
            {t.arestasM.map((compM, i) => {
              const atual = t.parametros.taludePorAresta?.[i] ?? null;
              const mudar = (campo: 'corteH' | 'aterroH' | 'muro', v: number | boolean | null) => {
                const lista = [...(t.parametros.taludePorAresta ?? [])];
                while (lista.length < t.arestasM.length) lista.push(null);
                lista[i] = { ...(lista[i] ?? {}), [campo]: v };
                t.onParametros({ taludePorAresta: lista });
              };
              const muro = !!atual?.muro;
              return (
                <React.Fragment key={i}>
                  <span className="whitespace-nowrap">
                    Lado {i + 1} · {formatar(compM, 1)} m
                  </span>
                  <CampoDeAresta rotulo={`Talude de corte do lado ${i + 1}`} valor={atual?.corteH ?? null} desabilitado={muro} onMudar={(v) => mudar('corteH', v)} />
                  <CampoDeAresta rotulo={`Talude de aterro do lado ${i + 1}`} valor={atual?.aterroH ?? null} desabilitado={muro} onMudar={(v) => mudar('aterroH', v)} />
                  <input
                    type="checkbox"
                    checked={muro}
                    aria-label={`Muro de arrimo no lado ${i + 1}`}
                    onChange={(e) => mudar('muro', e.target.checked)}
                    className="mx-auto h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* Muros de arrimo (fase 6): o que se orça de cada um. */}
      {r && r.muros.length > 0 && (
        <div className="mt-2" data-testid="muros-de-arrimo">
          <p className="text-xs font-medium text-slate-700">Muros de arrimo</p>
          <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600">
            {r.muros.map((m) => (
              <li key={m.aresta} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium text-slate-700">Lado {m.aresta + 1}</span>
                <span>{formatar(m.comprimentoM, 1)} m</span>
                <span>
                  {m.lado === 'CORTE'
                    ? `contém o terreno · h máx. ${formatar(m.alturaMaxCorteM)} m`
                    : m.lado === 'ATERRO'
                      ? `contém o aterro · h máx. ${formatar(m.alturaMaxAterroM)} m`
                      : m.lado === 'MISTO'
                        ? `terreno e aterro · h máx. ${formatar(Math.max(m.alturaMaxCorteM, m.alturaMaxAterroM))} m`
                        : 'terreno na cota do platô'}
                </span>
                <span className="text-slate-500">face {formatar(m.areaDeFaceM2)} m²</span>
                {(() => {
                  const d = t.murosDimensionados?.find((x) => x.aresta === m.aresta);
                  if (!d) return null;
                  return (
                    <span className="block w-full" data-testid="muro-dimensionado">
                      <span className={d.atende ? 'font-medium text-emerald-700' : 'font-medium text-red-700'}>
                        {d.atende ? 'Fecha' : 'Não fecha'}
                      </span>
                      {' · '}
                      {d.tipo === 'GRAVIDADE' ? 'gravidade' : 'flexão (L)'} · H {formatar(d.alturaM)} m · base {formatar(d.baseM)} m
                      {d.tipo === 'GRAVIDADE' ? ` · topo ${formatar(d.topoM)} m` : ` · fuste ${formatar(d.topoM)} m · sapata ${formatar(d.sapataM ?? 0)} m`}
                      {' · '}
                      FS tomb. {formatar(d.fsTombamento, 2)} · FS desl. {formatar(d.fsDeslizamento, 2)}
                      {d.denteM > 0 && ` (dente ${formatar(d.denteM)} m)`} · σ {formatar(d.tensaoMaxKPa, 0)} kPa
                      {Number.isFinite(d.fsGlobal) && ` · FS global ${formatar(d.fsGlobal, 2)}`}
                      {' · '}
                      concreto {formatar(d.volumeDeConcretoM3, 1)} m³
                      {d.armaduraKg > 0 && ` · aço ${formatar(d.armaduraKg, 0)} kg`}
                      {d.barbacas > 0 && ` · ${d.barbacas} barbacãs · dreno ${formatar(d.drenoDePeM, 1)} m`}
                      {d.avisos.map((a) => (
                        <span key={a} className="block text-amber-700">
                          {a}
                        </span>
                      ))}
                    </span>
                  );
                })()}
              </li>
            ))}
          </ul>
          <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1.5">
            <Medida rotulo="Muros (total)" valor={`${formatar(r.murosComprimentoM, 1)} m`} />
            <Medida rotulo="Face de muro" valor={`${formatar(r.murosAreaDeFaceM2)} m²`} />
            {t.murosDimensionados && t.murosDimensionados.length > 0 && (
              <>
                <Medida
                  rotulo="Concreto dos muros"
                  valor={`${formatar(t.murosDimensionados.reduce((s, d) => s + d.volumeDeConcretoM3, 0), 1)} m³`}
                />
                <Medida
                  rotulo="Aço dos muros"
                  valor={`${formatar(t.murosDimensionados.reduce((s, d) => s + d.armaduraKg, 0), 0)} kg`}
                />
              </>
            )}
          </dl>
          {t.estrutura && t.onEstrutura && (
            <div className="mt-2" data-testid="hipoteses-do-muro">
              <p className="text-[11px] text-slate-500">
                Hipóteses do muro (Rankine, empuxo ativo com sobrecarga; tombamento ≥ 2,0 gravidade / 1,5
                flexão, deslizamento ≥ 1,5 — com dente na base quando só ele falha —, tensão na base ≤
                admissível, estabilidade global ≥ 1,5 por Bishop; a base cresce até fechar).
              </p>
              <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
                <label className="text-[11px] text-slate-500">
                  <span className="block">Tipo de muro</span>
                  <select
                    value={t.estrutura.tipo}
                    aria-label="Tipo de muro"
                    onChange={(e) => t.onEstrutura?.({ tipo: e.target.value as TipoDeMuro })}
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-1.5 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                  >
                    <option value="AUTO">Automático (≤ 3 m gravidade)</option>
                    <option value="GRAVIDADE">Gravidade (ciclópico)</option>
                    <option value="FLEXAO">Flexão (L, armado)</option>
                  </select>
                </label>
                <CampoParametro rotulo="Atrito do solo φ" valor={t.estrutura.anguloDeAtritoGraus} passo="1" min="5" sufixo="°" onMudar={(v) => t.onEstrutura?.({ anguloDeAtritoGraus: v })} />
                <CampoParametro rotulo="Peso do solo" valor={t.estrutura.pesoDoSoloKNm3} passo="0.5" min="10" sufixo="kN/m³" onMudar={(v) => t.onEstrutura?.({ pesoDoSoloKNm3: v })} />
                <CampoParametro rotulo="Sobrecarga" valor={t.estrutura.sobrecargaKNm2} passo="1" min="0" sufixo="kN/m²" onMudar={(v) => t.onEstrutura?.({ sobrecargaKNm2: v })} />
                <CampoParametro rotulo="Tensão admissível" valor={t.estrutura.tensaoAdmissivelKPa} passo="10" min="50" sufixo="kPa" onMudar={(v) => t.onEstrutura?.({ tensaoAdmissivelKPa: v })} />
                <CampoParametro rotulo="Embutimento" valor={t.estrutura.embutimentoM} passo="0.1" min="0" sufixo="m" onMudar={(v) => t.onEstrutura?.({ embutimentoM: v })} />
                <CampoParametro rotulo="Coesão c (global)" valor={t.estrutura.coesaoKPa} passo="1" min="0" sufixo="kPa" onMudar={(v) => t.onEstrutura?.({ coesaoKPa: v })} />
              </div>
            </div>
          )}
        </div>
      )}

      {r && (
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
          <Medida rotulo="Corte no platô" valor={`${formatar(r.corteM3, 1)} m³`} />
          <Medida rotulo="Aterro no platô" valor={`${formatar(r.aterroM3, 1)} m³`} />
          <Medida rotulo="Talude de corte" valor={`${formatar(r.taludeCorteM3, 1)} m³`} />
          <Medida rotulo="Talude de aterro" valor={`${formatar(r.taludeAterroM3, 1)} m³`} />
          <Medida rotulo="Corte total (banco)" valor={`${formatar(r.corteTotalM3, 1)} m³`} />
          <Medida rotulo="Aterro total" valor={`${formatar(r.aterroTotalM3, 1)} m³`} />
          <Medida rotulo="Solto (transporte)" valor={`${formatar(r.corteSoltoM3, 1)} m³`} />
          <Medida rotulo="Banco p/ aterro" valor={`${formatar(r.aterroEmBancoM3, 1)} m³`} />
          <Medida
            rotulo={r.saldoEmBancoM3 >= 0 ? 'Bota-fora' : 'Empréstimo'}
            valor={`${formatar(r.saldoEmBancoM3 >= 0 ? r.botaForaM3 : r.emprestimoM3, 1)} m³`}
          />
          <Medida rotulo="Área platô + talude" valor={`${formatar(r.areaPlatoM2 + r.areaViaM2 + r.areaTaludeM2)} m²`} />
          <Medida rotulo="Corte máx." valor={`${formatar(r.alturaMaxCorteM)} m`} />
          <Medida rotulo="Aterro máx." valor={`${formatar(r.alturaMaxAterroM)} m`} />
          {r.areaViaM2 > 0 && <Medida rotulo="Área da via de serviço" valor={`${formatar(r.areaViaM2)} m²`} />}
          {r.areaBanquetasM2 > 0 && <Medida rotulo="Banquetas" valor={`${formatar(r.areaBanquetasM2)} m²`} />}
          <Medida rotulo="Canaleta pé de corte" valor={`${formatar(r.canaletaPeDeCorteM, 1)} m`} />
          <Medida rotulo="Canaleta crista de aterro" valor={`${formatar(r.canaletaCristaDeAterroM, 1)} m`} />
          {r.canaletaDeBanquetaM > 0 && (
            <Medida rotulo="Canaleta de banqueta" valor={`${formatar(r.canaletaDeBanquetaM, 1)} m`} />
          )}
        </dl>
      )}

      <p className="mt-2 text-[11px] text-slate-500">
        Volume geométrico por célula da grade: platô plano na cota escolhida, via de serviço na
        mesma cota, e taludes 1:h saindo da borda até encontrar o terreno, com banqueta a cada
        lance. Empolamento converte o corte em volume solto (transporte); contração é o banco que
        o aterro compactado consome. Canaletas em metros lineares: pé de corte e crista de aterro
        ao longo da borda, e o eixo de cada banqueta completa (patamar em que o terreno é
        encontrado no meio não conta). Muro de arrimo: altura = terreno − platô ao longo do lado;
        a face é o que se constrói, e o pré-dimensionamento (tipo, base, verificações e
        quantitativos) usa as hipóteses declaradas acima. É pré-dimensionamento com hipóteses
        declaradas, não o projeto executivo com responsabilidade técnica.
      </p>
      {t.persistenciaIndisponivel && (
        <p className="mt-1 text-[11px] text-amber-700">
          A cota do platô não está sendo gravada (tabela ainda não aplicada).
        </p>
      )}
    </div>
  );
}

/** A confirmação de "Excluir platô desenhado" — a mesma no painel Terreno e no painel do platô no 3D. */
export function mensagemDeExcluirPlatoDesenhado(emUso: boolean): string {
  return emUso
    ? 'O contorno desenhado é apagado e o terreno volta ao natural ("Corte e aterro", em Vista › Exibir, desliga). Para um platô novo, desenhe de novo — ou ligue "Corte e aterro" para usar o envelope, na cota de equilíbrio.'
    : 'O contorno desenhado (guardado, sem uso agora) é apagado. A forma em uso não muda.';
}

/** Um parâmetro numérico curto: rótulo em cima, campo embaixo (cabe em 2 colunas). */
function CampoParametro({
  rotulo,
  valor,
  passo,
  min,
  sufixo,
  onMudar,
}: {
  rotulo: string;
  valor: number;
  passo: string;
  min: string;
  sufixo?: string;
  onMudar: (v: number) => void;
}) {
  return (
    <label className="text-[11px] text-slate-500">
      <span className="block">{rotulo}</span>
      <span className="mt-0.5 flex items-center gap-1">
        <input
          type="number"
          step={passo}
          min={min}
          value={valor}
          aria-label={rotulo}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= Number(min)) onMudar(v);
          }}
          className="w-20 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
        />
        {sufixo && <span className="text-slate-400">{sufixo}</span>}
      </span>
    </label>
  );
}

/**
 * Drenagem traçada (fase 6): cada linha com o perfil na superfície de projeto
 * — comprimento, cotas, caimento médio, trechos em contra-caimento e o
 * deságue. A que não atende sai marcada; na planta, em vermelho.
 */
function SecaoDrenagem({ d }: { d: DrenagemNoPainel }) {
  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="topografia-drenagem">
      <p className="text-xs font-medium text-slate-700">Drenagem</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={d.onTracar}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
        >
          Traçar canaleta
        </button>
        <button
          type="button"
          onClick={d.onGerarDoPlato}
          disabled={!d.temPlato}
          title={d.temPlato ? undefined : 'Defina a cota do platô em Corte e aterro'}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Gerar canaletas do platô
        </button>
      </div>
      <label className="mt-1.5 flex items-center justify-between gap-2 text-xs text-slate-600">
        <span className="shrink-0">Caimento mínimo</span>
        <span className="flex items-center gap-1">
          <input
            type="number"
            step="0.1"
            min="0"
            value={d.caimentoMinPct}
            aria-label="Caimento mínimo das canaletas (%)"
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= 0) d.onCaimentoMin(v);
            }}
            className="w-28 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
          />
          <span className="w-6 text-slate-400">%</span>
        </span>
      </label>
      <p className="mt-1 text-[11px] text-slate-500">
        Na barra, <strong className="font-semibold">Drenagem</strong>: trace no sentido do
        escoamento, até o deságue. O perfil é o da superfície de projeto (platô, via, talude ou
        terreno); o fundo desce pelo menos o caimento mínimo e acompanha a superfície onde ela
        desce mais — escoa enquanto a profundidade não passa do limite (canaleta 0,6 m, tubo
        1,5 m). "Gerar do platô" traça as canaletas de pé de corte e crista de aterro.
      </p>

      {d.hidraulica && d.onHidraulica && (
        <div className="mt-2" data-testid="chuva-de-projeto">
          <p className="text-[11px] text-slate-500">
            Chuva de projeto (Método Racional Q = C·i·A; IDF i = k·T^a/(t+b)^c; seção por Manning com
            lâmina de {Math.round(d.hidraulica.laminaMax * 100)} %): i ={' '}
            <strong className="font-semibold">{formatar(intensidadeDeChuva(d.hidraulica), 0)} mm/h</strong>
            {d.hidraulica.intensidadeMmH !== null ? ' (informada)' : ' (IDF)'}.
          </p>
          <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
            <CampoParametro rotulo="Coeficiente C" valor={d.hidraulica.coeficienteDeEscoamento} passo="0.05" min="0" onMudar={(v) => d.onHidraulica?.({ coeficienteDeEscoamento: Math.min(1, v) })} />
            <CampoParametro rotulo="Tempo de retorno T" valor={d.hidraulica.tempoDeRetornoAnos} passo="1" min="1" sufixo="anos" onMudar={(v) => d.onHidraulica?.({ tempoDeRetornoAnos: v })} />
            <label className="text-[11px] text-slate-500">
              <span className="block">Tempo de concentração t</span>
              <select
                value={d.hidraulica.tempoDeConcentracao}
                aria-label="Como obter o tempo de concentração"
                onChange={(e) => d.onHidraulica?.({ tempoDeConcentracao: e.target.value as 'INFORMADO' | 'KIRPICH' })}
                className="mt-0.5 w-full rounded-md border border-gray-300 px-1.5 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
              >
                <option value="KIRPICH">Kirpich, por linha (L e S da linha)</option>
                <option value="INFORMADO">Informado</option>
              </select>
            </label>
            {d.hidraulica.tempoDeConcentracao === 'INFORMADO' ? (
              <CampoParametro rotulo="t informado" valor={d.hidraulica.tempoDeConcentracaoMin} passo="1" min="1" sufixo="min" onMudar={(v) => d.onHidraulica?.({ tempoDeConcentracaoMin: v })} />
            ) : (
              <p className="self-end text-[11px] text-slate-500">t = 0,0195·L^0,77·S^−0,385, mín. 5 min; i sai por linha.</p>
            )}
            <label className="text-[11px] text-slate-500">
              <span className="block">Intensidade i (vazio = IDF)</span>
              <span className="mt-0.5 flex items-center gap-1">
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={d.hidraulica.intensidadeMmH ?? ''}
                  placeholder={formatar(intensidadeDeChuva({ ...d.hidraulica, intensidadeMmH: null }), 0)}
                  aria-label="Intensidade da chuva (mm/h)"
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    d.onHidraulica?.({ intensidadeMmH: v === '' ? null : Number(v) });
                  }}
                  className="w-full min-w-0 rounded-md border border-gray-300 px-1.5 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                />
                <span className="w-10 shrink-0 text-slate-400">mm/h</span>
              </span>
            </label>
            <CampoParametro rotulo="IDF k" valor={d.hidraulica.idf.k} passo="1" min="0" onMudar={(v) => d.onHidraulica?.({ idf: { ...d.hidraulica!.idf, k: v } })} />
            <CampoParametro rotulo="IDF a" valor={d.hidraulica.idf.a} passo="0.01" min="0" onMudar={(v) => d.onHidraulica?.({ idf: { ...d.hidraulica!.idf, a: v } })} />
            <CampoParametro rotulo="IDF b" valor={d.hidraulica.idf.b} passo="1" min="0" onMudar={(v) => d.onHidraulica?.({ idf: { ...d.hidraulica!.idf, b: v } })} />
            <CampoParametro rotulo="IDF c" valor={d.hidraulica.idf.c} passo="0.01" min="0" onMudar={(v) => d.onHidraulica?.({ idf: { ...d.hidraulica!.idf, c: v } })} />
            <CampoParametro rotulo="Manning n" valor={d.hidraulica.manningN} passo="0.001" min="0.005" onMudar={(v) => d.onHidraulica?.({ manningN: v })} />
          </div>
        </div>
      )}

      {d.linhas.length === 0 ? (
        <p className="mt-1.5 text-[11px] text-slate-500">Nenhuma linha de drenagem ainda.</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {d.linhas.map((l) => {
            const a = d.analises[l.id];
            const ativa = l.id === d.ativa;
            return (
              <li
                key={l.id}
                data-testid="linha-de-drenagem"
                className={`rounded-md border px-2 py-1.5 ${ativa ? 'border-blue-300 bg-blue-50' : 'border-slate-200 bg-white'}`}
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={l.nome}
                    aria-label={`Nome da linha de drenagem ${l.nome}`}
                    onFocus={() => d.onAtiva(l.id)}
                    onChange={(e) => d.onAlterar(l.id, { nome: e.target.value })}
                    className="min-w-0 flex-1 rounded-md border border-gray-300 px-1.5 py-0.5 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                  />
                  <select
                    value={l.tipo}
                    aria-label={`Tipo da linha de drenagem ${l.nome}`}
                    onFocus={() => d.onAtiva(l.id)}
                    onChange={(e) => d.onAlterar(l.id, { tipo: e.target.value as TipoDeDrenagem })}
                    className="rounded-md border border-gray-300 px-1 py-0.5 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                  >
                    {TIPOS_DE_DRENAGEM.map((t) => (
                      <option key={t.valor} value={t.valor}>
                        {t.rotulo}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => d.onRemover(l.id)}
                    aria-label={`Apagar a linha de drenagem ${l.nome}`}
                    className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-xs text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    Apagar
                  </button>
                </div>
                {a && (
                  <button
                    type="button"
                    onClick={() => d.onAtiva(ativa ? null : l.id)}
                    className="mt-1 w-full text-left text-[11px] text-slate-600"
                  >
                    <span className={a.atende ? 'font-medium text-emerald-700' : 'font-medium text-red-700'}>
                      {a.atende ? 'Escoa' : a.caimentoMedioP === null ? 'Sem cota' : 'Não escoa'}
                    </span>
                    {' · '}
                    {formatar(a.comprimentoM, 1)} m
                    {a.cotaInicioM !== null && a.cotaFimM !== null && (
                      <>
                        {' · '}
                        {formatar(a.cotaInicioM)} → {formatar(a.cotaFimM)} m
                      </>
                    )}
                    {a.caimentoMedioP !== null && (
                      <>
                        {' · '}
                        superfície {formatar(a.caimentoMedioP, 2)} %
                      </>
                    )}
                    {a.caimentoMedioP !== null && (
                      <>
                        {' · '}
                        fundo a {formatar(a.caimentoMinP, 1)} %: queda {formatar(a.quedaDeExecucaoM)} m, profundidade
                        máx. {formatar(a.profundidadeMaxM)} m
                        {!a.atende && ` (limite ${formatar(a.profundidadeLimiteM, 1)} m)`}
                      </>
                    )}
                    {a.contraCaimentoM > 0 && (
                      <span className={a.atende ? 'text-amber-700' : 'text-red-700'}>
                        {' '}
                        · {formatar(a.contraCaimentoM, 1)} m com a superfície subindo
                      </span>
                    )}
                    {a.desague.cotaM !== null && ` · deságue a ${formatar(a.desague.cotaM)} m`}
                    {a.pontosSemCota > 0 && ` · ${a.pontosSemCota} pontos fora da grade`}
                  </button>
                )}
                {(() => {
                  const dim = d.dimensionamentos?.[l.id];
                  if (!dim) return null;
                  const sugerida = d.areasSugeridasM2?.[l.id] ?? 0;
                  return (
                    <div className="mt-1" data-testid="drenagem-dimensionada">
                      <label className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                        <span className="shrink-0">Área contribuinte</span>
                        <span className="flex items-center gap-1">
                          <input
                            type="number"
                            step="10"
                            min="0"
                            value={l.areaContribuinteM2 ?? ''}
                            placeholder={formatar(sugerida, 0)}
                            aria-label={`Área contribuinte da linha ${l.nome} (m²)`}
                            onChange={(e) => {
                              const v = e.target.value.trim();
                              d.onAlterar(l.id, { areaContribuinteM2: v === '' ? null : Math.max(0, Number(v)) });
                            }}
                            className="w-24 rounded-md border border-gray-300 px-1.5 py-0.5 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                          />
                          <span className="w-6 text-slate-400">m²</span>
                        </span>
                      </label>
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        <span className={dim.atende ? 'font-medium text-emerald-700' : 'font-medium text-red-700'}>
                          {dim.secao ? dim.secao.rotulo : 'Sem seção'}
                        </span>
                        {' · '}Q {formatar(dim.vazaoM3s * 1000, 1)} L/s · {formatar(dim.declividadeP, 2)} % · ocupação{' '}
                        {formatar(dim.ocupacao * 100, 0)} % · v {formatar(dim.velocidadeMs, 2)} m/s · t{' '}
                        {formatar(dim.tempoDeConcentracaoMin, 1)} min · i {formatar(dim.intensidadeMmH, 0)} mm/h
                        {l.areaContribuinteM2 === null || l.areaContribuinteM2 === undefined ? ' · área sugerida pela grade' : ''}
                        {dim.avisos.map((av) => (
                          <span key={av} className="block text-amber-700">
                            {av}
                          </span>
                        ))}
                      </p>
                    </div>
                  );
                })()}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Campo do talude por aresta: vazio = herda o padrão (não é zero). */
function CampoDeAresta({
  rotulo,
  valor,
  desabilitado = false,
  onMudar,
}: {
  rotulo: string;
  valor: number | null;
  desabilitado?: boolean;
  onMudar: (v: number | null) => void;
}) {
  return (
    <input
      type="number"
      step="0.25"
      min="0.1"
      value={valor ?? ''}
      placeholder={desabilitado ? 'muro' : '—'}
      disabled={desabilitado}
      aria-label={rotulo}
      onChange={(e) => {
        const t = e.target.value.trim();
        if (t === '') return onMudar(null);
        const v = Number(t);
        if (Number.isFinite(v) && v >= 0.1) onMudar(v);
      }}
      className="w-full min-w-0 rounded-md border border-gray-300 px-1.5 py-1 text-right text-xs text-slate-800 disabled:bg-slate-100 bg-white enabled:hover:border-gray-400"
    />
  );
}

/** Legenda do mapa hipsométrico: uma linha por classe de cota, com a área. */
function SecaoHipsometria({
  hipsometria: h,
  opcoes,
}: {
  hipsometria: Hipsometria;
  opcoes: HipsometriaOpcoesNoPainel | null;
}) {
  const total = h.classes.reduce((a, c) => a + c.areaM2, 0) || 1;
  const porEquidistancia = opcoes?.modo === 'EQUIDISTANCIA';
  const continuo = opcoes?.modo === 'CONTINUO';
  const casas = Math.max(0, Math.min(3, opcoes?.casas ?? 2));
  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="topografia-hipsometria">
      <p className="text-xs font-medium text-slate-700">Hipsometria</p>
      {opcoes && (
        <div className="mt-1.5 flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5">
          {(
            [
              ['IGUAIS', '8 iguais'],
              ['EQUIDISTANCIA', 'Por equidistância'],
              ['CONTINUO', 'Arco-íris'],
            ] as ['IGUAIS' | 'EQUIDISTANCIA' | 'CONTINUO', string][]
          ).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={opcoes.modo === valor}
              onClick={() => opcoes.onModo(valor)}
              className={`flex-auto rounded-[4px] px-2 py-1 text-xs font-medium transition-all ${
                opcoes.modo === valor ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              {rotulo}
            </button>
          ))}
        </div>
      )}
      {opcoes && porEquidistancia && (
        <label className="mt-1.5 flex items-center justify-between gap-2 text-xs text-slate-600">
          <span className="shrink-0">Intervalo das classes</span>
          <span className="flex items-center gap-1">
            <input
              type="number"
              step="0.25"
              min="0.05"
              value={opcoes.intervaloM ?? ''}
              placeholder={formatar(opcoes.intervaloEfetivoM)}
              aria-label="Intervalo das classes hipsométricas (m)"
              onChange={(e) => {
                const v = e.target.value.trim();
                opcoes.onIntervalo(v === '' ? null : Number(v));
              }}
              className="w-28 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
            />
            <span className="w-6 text-slate-400">m</span>
          </span>
        </label>
      )}
      {opcoes && continuo && (
        <div className="mt-1.5 space-y-1" data-testid="hipsometria-arco-iris">
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={!!opcoes.curvasPelaCota}
              aria-label="Curvas coloridas pela cota"
              onChange={(e) => opcoes.onCurvasPelaCota?.(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
            />
            Curvas coloridas pela cota
          </label>
          <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span className="shrink-0">Casas na legenda</span>
            <span className="flex items-center gap-1">
              <input
                type="number"
                step="1"
                min="0"
                max="3"
                value={casas}
                aria-label="Casas decimais da legenda"
                onChange={(e) => {
                  const v = Math.floor(Number(e.target.value));
                  if (Number.isFinite(v)) opcoes.onCasas?.(Math.max(0, Math.min(3, v)));
                }}
                className="w-28 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
              />
              <span className="w-6" />
            </span>
          </label>
        </div>
      )}
      <p className="mt-0.5 text-[11px] text-slate-500">
        {continuo
          ? `Rampa contínua do azul (${formatar(opcoes!.niveis?.[0] ?? h.minM, casas)} m, o nível mais baixo) ao vermelho (${formatar(opcoes!.niveis?.[(opcoes!.niveis?.length ?? 1) - 1] ?? h.maxM, casas)} m, o mais alto), como no Contour Map Creator; abaixo e acima satura.`
          : porEquidistancia
            ? `Classes em cotas redondas, de ${formatar(opcoes!.intervaloEfetivoM)} em ${formatar(opcoes!.intervaloEfetivoM)} m (vazio usa a equidistância da versão; acima de 12 classes o intervalo dobra).`
            : `Classes de cota de ${formatar(h.minM)} a ${formatar(h.maxM)} m, em intervalos iguais.`}
      </p>
      {continuo && opcoes?.niveis && opcoes.niveis.length > 0 && opcoes.corDaCota ? (
        <ul className="mt-1.5 space-y-0.5" data-testid="legenda-por-nivel">
          {[...opcoes.niveis].reverse().map((n) => (
            <li key={n} className="flex items-center gap-2 text-xs text-slate-700">
              <span
                className="inline-block h-3.5 w-3.5 shrink-0 rounded-[3px] border border-slate-300"
                style={{ backgroundColor: opcoes.corDaCota!(n) }}
                aria-hidden
              />
              <span>{formatar(n, casas)} m</span>
            </li>
          ))}
        </ul>
      ) : (
      <ul className="mt-1.5 space-y-1">
        {[...h.classes].reverse().map((c) => (
          <li key={c.deM} className="flex items-center gap-2 text-xs text-slate-700">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-[3px] border border-slate-300"
              style={{ backgroundColor: c.cor }}
              aria-hidden
            />
            <span className="w-28 shrink-0">
              {formatar(c.deM, 1)}–{formatar(c.ateM, 1)} m
            </span>
            <span className="text-slate-800">{formatar(c.areaM2)} m²</span>
            <span className="text-slate-400">({formatar((c.areaM2 / total) * 100, 0)} %)</span>
          </li>
        ))}
      </ul>
      )}
    </div>
  );
}

/** Perfil altimétrico ao longo de um corte: gráfico, estatísticas e exportação. */
function SecaoPerfil({ p }: { p: PerfilNoPainel }) {
  const e = p.estatisticas;
  const temLinha = p.linhas > 0;
  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="topografia-perfil">
      <p className="text-xs font-medium text-slate-700">Perfil altimétrico</p>

      {/* Origem da linha (fase 4): um corte, ou a linha desenhada com a ferramenta Perfil. */}
      <div className="mt-1.5 flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5">
        {(
          [
            ['CORTE', 'Linha de um corte'],
            ['LINHA', 'Linha desenhada'],
          ] as ['CORTE' | 'LINHA', string][]
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={p.origem === valor}
            disabled={valor === 'LINHA' && !temLinha}
            title={valor === 'LINHA' && !temLinha ? 'Trace uma linha com a ferramenta Perfil' : undefined}
            onClick={() => p.onOrigem(valor)}
            className={`flex-1 rounded-[4px] px-2 py-1 text-xs font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
              p.origem === valor ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={p.onTracarLinha}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
        >
          {temLinha ? 'Traçar outra linha' : 'Traçar linha'}
        </button>
        {temLinha && (
          <button
            type="button"
            onClick={p.onApagarLinha}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
          >
            {p.linhas > 1 ? `Apagar linha ${p.linhaIndice + 1}` : 'Apagar linha'}
          </button>
        )}
      </div>
      {p.origem === 'LINHA' && p.linhas > 1 && (
        <label className="mt-1.5 flex items-center justify-between gap-2 text-xs text-slate-600">
          <span className="shrink-0">Ao longo de</span>
          <select
            value={p.linhaIndice}
            onChange={(ev) => p.onLinha(Number(ev.target.value))}
            aria-label="Linha desenhada ao longo da qual o perfil é traçado"
            className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
          >
            {Array.from({ length: p.linhas }, (_, i) => (
              <option key={i} value={i}>
                Linha {i + 1}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="mt-1 text-[11px] text-slate-500">
        Na barra, <strong className="font-semibold">Perfil</strong>: cliques encadeados; clicar no
        último vértice (ou duplo clique) termina; Esc cancela. Cada traçado vira mais uma linha,
        numerada na planta; a linha pode sair do lote.
      </p>

      {p.origem === 'CORTE' && p.cortes.length === 0 ? (
        <p className="mt-1.5 text-[11px] text-slate-500">
          Sem corte no desenho: trace um <strong className="font-semibold">Corte</strong> (dois
          cliques) ou desenhe a linha do perfil.
        </p>
      ) : (
        <>
          {p.origem === 'CORTE' && (
            <label className="mt-1.5 flex items-center justify-between gap-2 text-xs text-slate-600">
              <span className="shrink-0">Ao longo de</span>
              <select
                value={p.corteId}
                onChange={(ev) => p.onCorte(ev.target.value)}
                aria-label="Corte ao longo do qual o perfil é traçado"
                className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
              >
                {p.cortes.map((c) => (
                  <option key={c.id} value={c.id}>
                    Corte {c.rotulo}
                  </option>
                ))}
              </select>
            </label>
          )}
          {p.svg && (
            // Como IMAGEM (data URL), não como HTML injetado: `<img>` não executa
            // script nem entra no DOM como nó — é o mesmo arquivo que a
            // exportação baixa, mostrado sem abrir um sink de HTML. O build
            // recusa `dangerouslySetInnerHTML` sem `sanitizeHtml()`
            // (`scripts/check-xss-sinks.sh`), e sanitizar um SVG mutilaria
            // o gráfico.
            <img
              alt="Perfil altimétrico"
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.svg)}`}
              className="mt-1.5 block w-full rounded-md border border-slate-200 bg-white"
            />
          )}
          {e && (
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
              <Medida rotulo="Comprimento" valor={`${formatar(e.comprimentoM)} m`} />
              <Medida
                rotulo="Desnível"
                valor={e.desnivelM === null ? '—' : `${e.desnivelM > 0 ? '+' : ''}${formatar(e.desnivelM)} m`}
              />
              <Medida
                rotulo="Cotas"
                valor={
                  e.cotaInicioM === null || e.cotaFimM === null
                    ? '—'
                    : `${formatar(e.cotaInicioM)} → ${formatar(e.cotaFimM)} m`
                }
              />
              <Medida rotulo="Sobe / desce" valor={`${formatar(e.subidaM)} / ${formatar(e.descidaM)} m`} />
              <Medida
                rotulo="Declividade média"
                valor={e.declividadeMediaP === null ? '—' : `${formatar(e.declividadeMediaP, 1)} %`}
              />
              <Medida rotulo="Declividade máx." valor={`${formatar(e.declividadeMaxP, 1)} %`} />
            </dl>
          )}
          {e && e.pontosSemCota > 0 && (
            <p className="mt-1 text-[11px] text-amber-700">
              {e.pontosSemCota} ponto{e.pontosSemCota === 1 ? '' : 's'} da linha fora da grade — o
              gráfico quebra ali.
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => p.onExportar('svg')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              SVG do perfil
            </button>
            <button
              type="button"
              onClick={() => p.onExportar('csv')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              CSV do perfil
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Volume entre duas versões da topografia (C1): a medição da terraplenagem
 * EXECUTADA — levantamento de antes × levantamento de depois, célula a célula.
 * A conta é pura (`volumeEntreSuperficies`) e só vale entre versões na mesma
 * malha; malha diferente é dito, não interpolado.
 */
function SecaoVolumeEntreVersoes({ t }: { t: Topografia }) {
  const versoes = t.versoes;
  const atual = t.selecionada;
  const [antesId, setAntesId] = useState<string>('');
  const [depoisId, setDepoisId] = useState<string>('');
  // Padrão: "antes" = a versão anterior à selecionada; "depois" = a selecionada.
  const antes = versoes.find((v) => v.id === antesId) ?? versoes.find((v) => atual && v.versao < atual.versao) ?? null;
  const depois = versoes.find((v) => v.id === depoisId) ?? atual;
  const conta = useMemo(() => {
    if (!antes || !depois) return null;
    try {
      const anel = depois.anel.length >= 3 ? depois.anel : null;
      return { ok: true as const, v: volumeEntreSuperficies(antes.grade, depois.grade, anel), a: areaDeSuperficie(depois.grade, anel) };
    } catch (e) {
      return { ok: false as const, erro: e instanceof Error ? e.message : String(e) };
    }
  }, [antes, depois]);
  if (versoes.length < 2) return null;
  const rotulo = (v: (typeof versoes)[number]) => `v${v.versao} · ${new Date(v.created_at).toLocaleDateString('pt-BR')}`;
  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="topografia-volume-entre-versoes">
      <p className="text-xs font-medium text-slate-700">Volume entre versões (executado)</p>
      <p className="mt-0.5 text-[11px] text-slate-500">
        Levantamento de antes × de depois do serviço: o que saiu (corte) e o que entrou (aterro).
      </p>
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        <label className="text-[11px] text-slate-500">
          <span className="block">Antes</span>
          <select
            value={antes?.id ?? ''}
            aria-label="Versão de antes"
            onChange={(e) => setAntesId(e.target.value)}
            className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
          >
            {versoes.map((v) => (
              <option key={v.id} value={v.id}>
                {rotulo(v)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] text-slate-500">
          <span className="block">Depois</span>
          <select
            value={depois?.id ?? ''}
            aria-label="Versão de depois"
            onChange={(e) => setDepoisId(e.target.value)}
            className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
          >
            {versoes.map((v) => (
              <option key={v.id} value={v.id}>
                {rotulo(v)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {conta && !conta.ok && <p className="mt-1.5 text-[11px] text-amber-700">{conta.erro}</p>}
      {conta && conta.ok && (
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
          <Medida rotulo="Corte executado" valor={`${formatar(conta.v.corteM3, 1)} m³`} />
          <Medida rotulo="Aterro executado" valor={`${formatar(conta.v.aterroM3, 1)} m³`} />
          <Medida rotulo={conta.v.saldoM3 >= 0 ? 'Saldo (entrou)' : 'Saldo (saiu)'} valor={`${formatar(Math.abs(conta.v.saldoM3), 1)} m³`} />
          <Medida rotulo="Área comparada" valor={`${formatar(conta.v.areaM2)} m²`} />
          <Medida rotulo="Área real (depois)" valor={`${formatar(conta.a.areaM2)} m²`} />
          <Medida rotulo="Área projetada" valor={`${formatar(conta.a.areaProjetadaM2)} m²`} />
          {conta.v.celulasSemCota > 0 && (
            <Medida rotulo="Células sem cota" valor={`${conta.v.celulasSemCota} fora da conta`} />
          )}
        </dl>
      )}
    </div>
  );
}

function Medida({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-[11px] text-slate-500">{rotulo}</dt>
      <dd className="text-xs font-medium text-slate-800">{valor}</dd>
    </div>
  );
}
