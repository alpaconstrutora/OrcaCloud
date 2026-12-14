import { ROTULO_DA_RESTRICAO_DO_LOTE, TIPOS_DE_RESTRICAO_DO_LOTE, type TipoDeRestricaoDoLote } from '../../utils/blueprintKernel';
import type { AvisoDoLote } from '../../utils/blueprintZonaUrbanistica';
import type { EnvelopeVertical } from '../../utils/blueprintEnvelope3d';
import type { QuadroDeSubRegioes } from '../../utils/blueprintSubRegioes';
import React, { useMemo, useState } from 'react';
import {
  CATALOGO_DE_CRS,
  crsPorCodigo,
  conferirFuso,
  convergenciaMeridiana,
  fatorDeEscala,
  desvioDaAreaEmUtm,
  gmsTexto,
} from '../../utils/geo';
import { AlertTriangle, Keyboard, LandPlot, MapPinned, Save, Table2 } from 'lucide-react';
import FichaDoTerrenoNaPlanta, { type FichaNoPainel } from './FichaDoTerrenoNaPlanta';
import type { Boundary, BoundaryPapel, Georreferencia, OrigemDoProjeto } from '../../utils/blueprintKernel';
import {
  areaEmM2,
  PAPEIS_DE_DIVISA,
  ROTULO_DO_PAPEL,
  type Aproveitamento,
  type Envelope,
  type Recuos,
  type Terreno,
} from '../../utils/blueprintTerreno';
import { CampoEmMetros } from './CamposQueAplicam';

/**
 * Caixa "Terreno" do painel de Ambientes.
 *
 * Duas coisas moram aqui, e elas são de naturezas diferentes:
 *
 *   • O LOTE — área, perímetro e erro de fechamento. Derivado das divisas.
 *   • A DIVISA selecionada — comprimento editável e papel (frente/fundos/
 *     laterais), que é o que alimenta os recuos.
 *
 * Extraído de `BlueprintEditor.tsx` pela mesma razão de
 * `PainelParedeSelecionada`: selecionar divisa exige clique no canvas, opaco em
 * jsdom. Com a caixa isolada, o campo de comprimento fica testável sem simular
 * um clique que jsdom não sabe dar.
 */

const PAPEIS: { valor: BoundaryPapel | ''; rotulo: string }[] = [
  { valor: '', rotulo: 'Sem papel' },
  ...PAPEIS_DE_DIVISA.map((p) => ({ valor: p, rotulo: ROTULO_DO_PAPEL[p] })),
];

/** Lê "3,5" ou vazio como número não negativo. `null` se não for número. */
function lerNaoNegativo(texto: string): number | null {
  const normalizado = texto.trim().replace(',', '.');
  if (normalizado === '') return 0;
  const valor = Number(normalizado);
  return Number.isFinite(valor) && valor >= 0 ? valor : null;
}

/** Fração para porcentagem com uma casa: 0,4567 → "45,7%". */
function pct(fracao: number): string {
  return `${(fracao * 100).toFixed(1).replace('.', ',')}%`;
}

/**
 * Um indicador com o limite da zona ao lado, DIGITADO.
 *
 * O limite não vem da base regulatória de propósito: o produto tem duas, com
 * tipos incompatíveis (`plant_urban_rulesets` em NUMERIC, `regulatory_map_zones`
 * em TEXT livre, que aceita "N.A."), e uma delas tem a DDL em
 * `migrations_pending_review/`. Digitar destrava a conferência hoje; a ligação
 * entra quando essa bagunça for resolvida.
 *
 * Sem limite informado não se pinta nada de vermelho — afirmar que estourou um
 * limite que ninguém informou é pior do que não afirmar nada.
 */
function Indicador({
  rotulo,
  valor,
  limite,
  atual,
  sufixo,
  aoMudarLimite,
  ariaLabel,
  acimaEAviso = false,
  minimo = false,
}: {
  rotulo: string;
  valor: string;
  limite: number | null;
  atual: number;
  sufixo: string;
  aoMudarLimite: (v: number | null) => void;
  ariaLabel: string;
  /** Passar do limite não é infração, é um aviso (o CA básico: acima dele, outorga). Âmbar, não vermelho. */
  acimaEAviso?: boolean;
  /** O limite é um PISO (o CA mínimo): estoura quem fica ABAIXO. */
  minimo?: boolean;
}) {
  const estourou = limite !== null && (minimo ? atual < limite : atual > limite);
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="text-slate-600">{rotulo}</span>
      <span className="flex items-center gap-1.5">
        <strong className={estourou ? (acimaEAviso ? 'text-amber-700' : 'text-red-700') : 'text-slate-800'}>{valor}</strong>
        <span className="text-slate-400">/</span>
        <input
          type="text"
          inputMode="decimal"
          defaultValue={limite === null ? '' : String(limite).replace('.', ',')}
          placeholder="limite"
          aria-label={ariaLabel}
          onBlur={(e) => {
            const t = e.target.value.trim().replace(',', '.');
            const n = Number(t);
            aoMudarLimite(t === '' || !Number.isFinite(n) ? null : n);
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className="w-14 rounded-md border border-gray-300 px-1.5 py-0.5 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
        />
        {sufixo && <span className="text-slate-500">{sufixo}</span>}
      </span>
    </div>
  );
}

/**
 * Um limite da zona com o que o desenho tem hoje ao lado.
 *
 * Vermelho só quando estourou de verdade. Sem valor desenhado (`atual` nulo) não
 * se pinta nada — dizer que passou de um limite sem ter medido é a mesma mentira
 * que o `Indicador` de T.O. evita quando ninguém informou o máximo.
 */
function LimiteConferido({
  rotulo,
  limite,
  atual,
  atualTexto,
  maximo,
}: {
  rotulo: string;
  limite: string;
  /** O número, só para comparar. */
  atual: number | null;
  /** Como ele aparece — formatado pelo chamador, que sabe se é metro ou nível. */
  atualTexto: string;
  maximo: number;
}) {
  const estourou = atual !== null && atual > maximo;
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="text-slate-600">{rotulo}</span>
      <span className="flex items-center gap-1.5">
        <strong className={estourou ? 'text-red-700' : 'text-slate-800'}>
          {atual === null ? '—' : atualTexto}
        </strong>
        <span className="text-slate-400">/</span>
        <span className="text-slate-600">{limite}</span>
      </span>
    </div>
  );
}

interface Props {
  /**
   * Dentro do drawer de tarefa (01/10/2026): sem a faixa cinza, a borda e o px-4 de seção do
   * painel de propriedades, e sem o cabeçalho "Terreno" (o drawer já tem o título) — o padding
   * vem do drawer, igual aos outros painéis.
   */
  emDrawer?: boolean;
  /** O lote medido. `null` quando não há divisa de terreno desenhada. */
  terreno: Terreno | null;
  /** SUB-REGIÕES DO TERRENO (P2.19): o quadro por material e a taxa de permeabilidade desenhada. */
  subRegioes?: QuadroDeSubRegioes | null;
  taxaPermeabilidadeMinPct?: number | null;
  /** A divisa sozinha na seleção, ou `null`. */
  divisaSelecionada: Boundary | null;
  onComprimento: (mm: number) => void;
  onPapel: (papel: BoundaryPapel | null) => void;
  /** Faixa restrita selecionada (E3.1): tipo e faixa. */
  onRestricao?: (campos: { tipo?: TipoDeRestricaoDoLote; faixaMm?: number }) => void;
  /** 09/12/2026: o limite solto (DIVISA) selecionado passa para a camada Lote/Terreno. */
  onPassarParaTerreno?: () => void;
  /** Afastamento progressivo aplicado na altura desenhada (mm), quando supera os recuos fixos. */
  afastamentoProgressivoMm?: number | null;
  /** Conferência do lote contra o vocabulário (testada e área mínimas). */
  avisosDoLote?: AvisoDoLote[];
  /** Recuos em MILÍMETRO, por papel. */
  recuos: Recuos;
  onRecuo: (papel: BoundaryPapel, mm: number) => void;
  envelope: Envelope | null;
  aproveitamento: Aproveitamento | null;
  /** ENVELOPE 3D (E3.3): o prisma por pavimento — área, cabe?, gabarito. */
  envelopeVertical?: EnvelopeVertical | null;
  /** Limites da zona, digitados. `null` = não informado, e aí não se compara. */
  taxaOcupacaoMax: number | null;
  coeficienteMax: number | null;
  /** CA básico (sem outorga). Opcional: sem ele a linha não aparece. */
  coeficienteBasico?: number | null;
  /** CA mínimo (subutilização). Opcional: sem `onCoeficienteMin` a linha não aparece. */
  coeficienteMin?: number | null;
  onCoeficienteMin?: (v: number | null) => void;
  onTaxaOcupacaoMax: (v: number | null) => void;
  onCoeficienteMax: (v: number | null) => void;
  onCoeficienteBasico?: (v: number | null) => void;
  /**
   * Empreendimentos onde a área pode ser gravada.
   *
   * ⚠️ Lista, e não um id inferido. `blueprint_studies` não tem FK para
   * empreendimento — o caminho existe (`study.project_id` ↔
   * `empreendimentos.project_id`), mas é indireto e pode apontar para vários.
   * Gravar área de terreno no empreendimento errado é o tipo de erro que ninguém
   * descobre até a hora do memorial de incorporação.
   */
  empreendimentos: { id: string; nome: string; areaAtualM2: number | null }[];
  /**
   * O empreendimento escolhido. Vive no EDITOR, não aqui.
   *
   * Subiu quando a zona urbanística passou a precisar do mesmo empreendimento do
   * write-back de área: dois seletores da mesma coisa na mesma caixa seriam duas
   * respostas possíveis para uma pergunta só.
   */
  empreendimentoId: string;
  onEmpreendimento: (id: string) => void;
  onGravarArea: (empreendimentoId: string) => void;
  /**
   * A ficha do empreendimento lado a lado com o desenho (21/10/2026). Presente, ela substitui o
   * antigo "Gravar área" e aparece também SEM lote — para ver o que a ficha diz antes de desenhar.
   */
  ficha?: FichaNoPainel | null;
  onLevarAFicha?: () => void;
  /** Abre "Criar o lote digitando" já preenchido pela ficha (22/10/2026). */
  onCriarLotePelaFicha?: () => void;
  gravando?: boolean;
  /** Falha da última gravação. Aparece onde a ação foi pedida, não no topo. */
  erro?: string | null;
  /** Abre o quadro de divisas — papéis, medidas da escritura e confrontantes. */
  onAbrirQuadro: () => void;
  /** Sem lote: abre "Criar o lote digitando" (03/10/2026). */
  onDigitarLote?: () => void;
  /** Sem lote: abre o mapa para desenhar a área (11/10/2026 — curvas sem ferramenta externa). */
  onDesenharNoMapa?: () => void;
  /** Quantos lados do lote ainda não têm papel. */
  ladosSemPapel: number;
  /** Quantos lados divergem da medida da escritura além da tolerância. */
  ladosDivergentes: number;
  /**
   * Onde o lote fica no mundo. `null` = não informado, e aí o IFC não afirma
   * coordenada nenhuma.
   */
  georreferencia: Georreferencia | null;
  onGeorreferencia: (g: Georreferencia | null) => void;
  /**
   * L3 (14/12/2026): o ponto de origem do projeto — o ponto do arquivo que é o zero do desenho e a cota desse zero.
   * Ausente = o painel não mostra (telas que não editam o lote).
   */
  origemDoProjeto?: OrigemDoProjeto | null;
  onOrigemDoProjeto?: (o: OrigemDoProjeto | null) => void;
  /**
   * O painel de zona urbanística, montado pelo editor.
   *
   * Slot em vez de props: o seletor de zona precisa de zonas, carregamento,
   * deriva e proveniência — sete props que esta caixa só repassaria. É o mesmo
   * padrão de `tabsSlot` do guia de UI (§19.3).
   */
  zonaSlot?: React.ReactNode;
  /**
   * A seção de curvas de nível, montada pelo editor (`PainelTopografia`).
   * Slot pelo mesmo motivo do `zonaSlot`: o hook de topografia tem vinte props
   * que esta caixa só repassaria.
   */
  topografiaSlot?: React.ReactNode;
  /** Limites da zona que o desenho ainda não confronta sozinho. */
  gabaritoAlturaMaxM: number | null;
  gabaritoPavimentos: number | null;
  taxaPermeabilidadeMin: number | null;
  /** O que o modelo tem hoje, para confrontar com o gabarito. */
  pavimentosDesenhados: number;
  alturaDesenhadaM: number | null;
}

export default function PainelTerreno({
  emDrawer = false,
  terreno,
  subRegioes = null,
  taxaPermeabilidadeMinPct = null,
  divisaSelecionada,
  onComprimento,
  onPapel,
  onRestricao,
  onPassarParaTerreno,
  afastamentoProgressivoMm = null,
  avisosDoLote = [],
  recuos,
  onRecuo,
  envelope,
  aproveitamento,
  envelopeVertical = null,
  taxaOcupacaoMax,
  coeficienteMax,
  coeficienteBasico = null,
  coeficienteMin = null,
  onCoeficienteMin,
  onTaxaOcupacaoMax,
  onCoeficienteMax,
  onCoeficienteBasico,
  empreendimentos,
  empreendimentoId,
  onEmpreendimento,
  onGravarArea,
  ficha = null,
  onLevarAFicha,
  onCriarLotePelaFicha,
  gravando = false,
  erro = null,
  onAbrirQuadro,
  onDigitarLote,
  onDesenharNoMapa,
  ladosSemPapel,
  ladosDivergentes,
  zonaSlot,
  topografiaSlot,
  gabaritoAlturaMaxM,
  gabaritoPavimentos,
  taxaPermeabilidadeMin,
  pavimentosDesenhados,
  alturaDesenhadaM,
  georreferencia,
  onGeorreferencia,
  origemDoProjeto = null,
  onOrigemDoProjeto,
}: Props) {
  const raizDoPainel = emDrawer ? 'space-y-3' : 'border-b border-slate-200 bg-slate-50 px-4 py-3';
  const empSelecionado = empreendimentos.find((e) => e.id === empreendimentoId) ?? null;
  /**
   * ⚠️ Sem lote e sem divisa selecionada o painel não tinha o que dizer — e
   * levava junto o SLOT DE TOPOGRAFIA, que é onde mora a importação do
   * levantamento (P2.65). Justamente quem não tem lote precisa dela: *"o
   * levantamento topográfico já vem com o contorno do lote"*. Então o slot
   * vale por si, com o cabeçalho para não aparecer solto no meio da gaveta.
   */
  if (!terreno && !divisaSelecionada) {
    // A ZONA também vale sem lote (03/10/2026): escolher a lei — e com ela os recuos e o gabarito que o lote vai
    // receber — não depende de já haver divisa desenhada. Este retorno antecipado a deixava de fora.
    if (!topografiaSlot && !zonaSlot && !onDigitarLote && !onDesenharNoMapa && !ficha) return null;
    return (
      <div className={raizDoPainel}>
        {!emDrawer && (
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <LandPlot className="h-3.5 w-3.5" />
            Terreno
          </h3>
        )}
        {/* 03/10/2026: *"hoje o terreno ou lote é criado apenas desenhando. implementar também
            digitando"* — quem tem a escritura na mão começa por aqui. */}
        {(onDigitarLote || onDesenharNoMapa) && (
          <div className="space-y-1.5" data-testid="sem-lote-digitar">
            <p className="text-xs text-slate-500">
              Ainda não há contorno de lote. Desenhe com a ferramenta Terreno, digite as medidas da escritura
              {onDesenharNoMapa ? ', ou marque a área no mapa — o lote já nasce no lugar, pronto para as curvas de nível' : ''}.
            </p>
            {/* 11/10/2026: *"Se for possivel gerar tudo sem uso de ferramenta externa seria
                perfeito"* — o mapa substitui o Google Earth para dizer onde o terreno está. */}
            <div className="grid grid-cols-2 gap-1.5">
              {onDesenharNoMapa && (
                <button
                  type="button"
                  onClick={onDesenharNoMapa}
                  className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <MapPinned className="h-3.5 w-3.5 shrink-0" />
                  Desenhar no mapa
                </button>
              )}
              {onDigitarLote && (
                <button
                  type="button"
                  onClick={onDigitarLote}
                  className={`flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 transition-colors hover:bg-slate-50 ${onDesenharNoMapa ? '' : 'col-span-2'}`}
                >
                  <Keyboard className="h-3.5 w-3.5 shrink-0" />
                  Criar o lote digitando
                </button>
              )}
            </div>
          </div>
        )}
        {ficha && <FichaDoTerrenoNaPlanta ficha={ficha} onLevar={() => onLevarAFicha?.()} onCriarLote={onCriarLotePelaFicha} gravando={gravando} erro={erro} />}
        <Georreferenciar valor={georreferencia} onMudar={onGeorreferencia} />
        {onOrigemDoProjeto && <PontoDeOrigemDoProjeto valor={origemDoProjeto} onMudar={onOrigemDoProjeto} />}
        {zonaSlot}
        {topografiaSlot}
      </div>
    );
  }

  const comprimentoMm = divisaSelecionada
    ? Math.round(
        Math.hypot(
          divisaSelecionada.b.x - divisaSelecionada.a.x,
          divisaSelecionada.b.y - divisaSelecionada.a.y,
        ),
      )
    : 0;

  return (
    <div className={raizDoPainel}>
      {!emDrawer && (
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <LandPlot className="h-3.5 w-3.5" />
          Terreno
        </h3>
      )}

      {terreno ? (
        <>
          <p className="mt-1 text-xs text-slate-600">
            {/* A área do LOTE, não a do ambiente derivado: ambiente desconta o
                que foi construído dentro e daria a área do quintal. */}
            <strong className="text-slate-800">
              {areaEmM2(terreno).toFixed(2).replace('.', ',')} m²
            </strong>{' '}
            · perímetro {(terreno.perimetroMm / 1000).toFixed(2).replace('.', ',')} m ·{' '}
            {terreno.anel.length} lado{terreno.anel.length === 1 ? '' : 's'}
          </p>

          {!terreno.fechado && (
            // Erro de fechamento é informação de levantamento, não erro de
            // software: os lados medidos em campo nunca voltam exatamente ao
            // ponto de partida. Esconder é esconder erro de medida — a área
            // sairia de um polígono que o sistema fechou sozinho.
            <p className="mt-2 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>Contorno aberto</strong> — erro de fechamento de{' '}
                {terreno.erroFechamentoMm} mm. A área acima veio de fechar o contorno em
                linha reta; enquanto ele não fechar, ela é uma estimativa.
              </span>
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-xs text-slate-500">
          Nenhuma divisa de terreno desenhada. Use a ferramenta <strong>Terreno</strong> na
          barra.
        </p>
      )}

      {/* A zona vem ANTES dos recuos: é de onde eles saem. Fora do `terreno &&`
          porque escolher a lei não depende de já haver lote desenhado. */}
      {zonaSlot}

      {/* VOCABULÁRIO (E3.1): o que o lote e a altura desenhada dizem contra a lei. */}
      {(avisosDoLote.length > 0 || afastamentoProgressivoMm != null) && (
        <ul className="mt-2 space-y-1 text-xs" data-testid="conferencia-do-lote">
          {avisosDoLote.map((a) => (
            <li key={a.campo} className={`flex items-start gap-1.5 rounded-md border px-2 py-1 ${a.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
              <span>{a.texto}</span>
            </li>
          ))}
          {afastamentoProgressivoMm != null && (
            <li className="flex items-start gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-blue-800">
              <span>
                Afastamento progressivo em vigor: laterais e fundos a{' '}
                <strong>{(afastamentoProgressivoMm / 1000).toFixed(2).replace('.', ',')} m</strong> pela altura desenhada — o envelope já o usa.
              </span>
            </li>
          )}
        </ul>
      )}

      {terreno && (
        <div className="mt-3 border-t border-slate-200 pt-3">
          {/* O quadro é onde os papéis são definidos de uma vez, a partir da
              frente. O select de papel lá embaixo continua existindo para o
              ajuste de um lado só, com a divisa já selecionada no desenho. */}
          {/* Uma linha só: a coluna do painel tem 320px, e o texto de apoio ao
              lado do rótulo quebrava o botão em duas linhas. O que ele abre já
              está dito no subtítulo do próprio quadro. */}
          <button
            type="button"
            onClick={onAbrirQuadro}
            className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Table2 className="h-3.5 w-3.5 shrink-0" />
            Quadro de divisas
          </button>

          {ladosSemPapel > 0 && (
            <p className="mt-1.5 text-xs text-amber-700">
              {ladosSemPapel} lado{ladosSemPapel === 1 ? '' : 's'} sem papel — recuo não se aplica a{' '}
              {ladosSemPapel === 1 ? 'ele' : 'eles'}.
            </p>
          )}
          {ladosDivergentes > 0 && (
            <p className="mt-1.5 text-xs text-amber-700">
              {ladosDivergentes} lado{ladosDivergentes === 1 ? '' : 's'} diverge
              {ladosDivergentes === 1 ? '' : 'm'} da escritura.
            </p>
          )}
        </div>
      )}

      {terreno && (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <p className="text-xs font-medium text-slate-700">Recuos</p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1.5">
            {PAPEIS_DE_DIVISA.map((papel) => (
              <label
                key={papel}
                className="flex items-center justify-between gap-1.5 text-xs text-slate-600"
              >
                {ROTULO_DO_PAPEL[papel]}
                <span className="flex items-center gap-1">
                  <input
                    type="text"
                    inputMode="decimal"
                    defaultValue={(recuos[papel] / 1000).toFixed(2).replace('.', ',')}
                    aria-label={`Recuo de ${ROTULO_DO_PAPEL[papel].toLowerCase()} em metros`}
                    onBlur={(e) => {
                      const m = lerNaoNegativo(e.target.value);
                      if (m !== null) onRecuo(papel, Math.round(m * 1000));
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    className="w-14 rounded-md border border-gray-300 px-1.5 py-0.5 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                  />
                  m
                </span>
              </label>
            ))}
          </div>

          {/* Divisa sem papel não recua — recuo inventado é pior que recuo
              faltando, porque parece conferido. */}
          <p className="mt-1.5 text-xs text-slate-500">
            Só recua a divisa que tem papel. Selecione um lado e escolha o dele abaixo.
          </p>

          {subRegioes && subRegioes.linhas.length > 0 && (
            <div className="mt-2 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700" data-testid="quadro-de-subregioes">
              <p className="font-semibold text-slate-600">Sub-regiões do terreno</p>
              <ul className="mt-1 space-y-0.5">
                {subRegioes.porMaterial.map((x) => (
                  <li key={x.material} className="flex justify-between gap-2">
                    <span>{x.rotulo}{x.permeavel ? ' · permeável' : ''}{x.quantidade > 1 ? ` (${x.quantidade})` : ''}</span>
                    <span className="tabular-nums">{x.areaM2.toFixed(2).replace('.', ',')} m²</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-slate-500">
                Permeável {subRegioes.areaPermeavelM2.toFixed(2).replace('.', ',')} m² · impermeável {subRegioes.areaImpermeavelM2.toFixed(2).replace('.', ',')} m²
                {subRegioes.taxaPermeabilidadePct != null ? ` · taxa de permeabilidade desenhada ${subRegioes.taxaPermeabilidadePct.toFixed(1).replace('.', ',')} %` : ''}
                {subRegioes.taxaPermeabilidadePct != null && taxaPermeabilidadeMinPct != null ? (
                  subRegioes.taxaPermeabilidadePct >= taxaPermeabilidadeMinPct ? (
                    <span className="text-emerald-700" data-testid="permeabilidade-ok"> — atende a zona ({taxaPermeabilidadeMinPct} %)</span>
                  ) : (
                    <span className="text-red-700" data-testid="permeabilidade-falta"> — abaixo da zona ({taxaPermeabilidadeMinPct} %)</span>
                  )
                ) : null}
              </p>
            </div>
          )}

          {envelope &&
            (envelope.valido ? (
              (envelope.areaMm2 < terreno.areaMm2 || (envelope.areaRestritaMm2 ?? 0) > 0) && (
                <p className="mt-2 text-xs text-slate-600">
                  Área construtível{' '}
                  <strong className="text-slate-800">
                    {(envelope.areaMm2 / 1_000_000).toFixed(2).replace('.', ',')} m²
                  </strong>{' '}
                  depois dos recuos
                  {envelope.areaRestritaMm2 ? ` e das faixas restritas (${(envelope.areaRestritaMm2 / 1_000_000).toFixed(2).replace('.', ',')} m² restritos)` : ''}.
                  {envelope.restricoesNaoRecortadas ? ` ${envelope.restricoesNaoRecortadas} faixa(s) no meio do lote dividem o envelope em ${envelope.pecas?.length ?? 1} peça(s) — a edificação tem de caber numa só.` : ''}
                </p>
              )
            ) : (
              <p className="mt-2 flex items-start gap-1.5 rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong>Os recuos não cabem neste lote</strong> — os lados se cruzam e não
                  sobra área construtível.
                </span>
              </p>
            ))}
        </div>
      )}

      {ficha && <FichaDoTerrenoNaPlanta ficha={ficha} onLevar={() => onLevarAFicha?.()} onCriarLote={onCriarLotePelaFicha} gravando={gravando} erro={erro} />}

      {/* Sem `ficha` = planta sem vínculo e sem empreendimento escolhido na zona: sobra o bloco
          antigo, que diz para escolher o empreendimento acima. */}
      {!ficha && terreno && terreno.fechado && empreendimentos.length > 0 && (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <p className="text-xs font-medium text-slate-700">Gravar no empreendimento</p>

          {/* Só com o contorno FECHADO. Área de contorno aberto veio de fechar em
              reta, é estimativa — e estimativa não pode virar o número oficial
              do terreno na ficha do empreendimento. */}
          {/* Sem seletor próprio: o empreendimento é o mesmo escolhido lá em
              cima, na zona urbanística. Perguntar de novo aqui abriria a porta
              para gravar a área num empreendimento e ler a lei de outro. */}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {/* `truncate` só no NOME — nome de empreendimento estoura a coluna,
                a dica não pode ser cortada no meio. */}
            <p
              className={`min-w-0 flex-1 text-xs ${
                empSelecionado ? 'truncate text-slate-600' : 'text-slate-500'
              }`}
            >
              {empSelecionado ? empSelecionado.nome : 'Escolha o empreendimento acima.'}
            </p>

            <button
              type="button"
              disabled={!empreendimentoId || gravando}
              onClick={() => empreendimentoId && onGravarArea(empreendimentoId)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {gravando ? 'Gravando…' : 'Gravar área'}
            </button>
          </div>

          {erro && (
            <p className="mt-1.5 rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-800">
              Não deu para gravar: {erro}
            </p>
          )}

          {empSelecionado && (
            <p className="mt-1.5 text-xs text-slate-500">
              {empSelecionado.areaAtualM2 === null || empSelecionado.areaAtualM2 === undefined
                ? 'Sem área de terreno registrada hoje.'
                : `Hoje: ${empSelecionado.areaAtualM2.toFixed(2).replace('.', ',')} m² — será substituída.`}
            </p>
          )}
        </div>
      )}

      {aproveitamento && (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <p className="text-xs font-medium text-slate-700">Aproveitamento</p>

          <div className="mt-1.5 space-y-1.5">
            <Indicador
              rotulo="Taxa de ocupação"
              valor={pct(aproveitamento.taxaOcupacao)}
              limite={taxaOcupacaoMax}
              atual={aproveitamento.taxaOcupacao * 100}
              sufixo="%"
              aoMudarLimite={onTaxaOcupacaoMax}
              ariaLabel="Taxa de ocupação máxima da zona, em porcentagem"
            />
            <Indicador
              rotulo="Coeficiente"
              valor={aproveitamento.coeficienteAproveitamento.toFixed(2).replace('.', ',')}
              limite={coeficienteMax}
              atual={aproveitamento.coeficienteAproveitamento}
              sufixo=""
              aoMudarLimite={onCoeficienteMax}
              ariaLabel="Coeficiente de aproveitamento máximo da zona"
            />
            {onCoeficienteBasico && (
              <Indicador
                rotulo="Coeficiente básico (sem outorga)"
                valor={aproveitamento.coeficienteAproveitamento.toFixed(2).replace('.', ',')}
                limite={coeficienteBasico}
                atual={aproveitamento.coeficienteAproveitamento}
                sufixo=""
                aoMudarLimite={onCoeficienteBasico}
                ariaLabel="Coeficiente de aproveitamento básico da zona (sem outorga onerosa)"
                acimaEAviso
              />
            )}
            {onCoeficienteMin && (
              <Indicador
                rotulo="Coeficiente mínimo (subutilização)"
                valor={aproveitamento.coeficienteAproveitamento.toFixed(2).replace('.', ',')}
                limite={coeficienteMin}
                atual={aproveitamento.coeficienteAproveitamento}
                sufixo=""
                aoMudarLimite={onCoeficienteMin}
                ariaLabel="Coeficiente de aproveitamento mínimo da zona (subutilização)"
                acimaEAviso
                minimo
              />
            )}
          </div>

          {/* ⚠️ Desde a M1 do estudo de massa o aproveitamento soma TODOS os pavimentos desenhados e os blocos de
              massa (`aproveitamentoDoEstudo`). O texto antigo ("um nível: o coeficiente ainda não soma pavimentos")
              ficou para trás e passou a ser falso — corrigido nas pendências de 03/10/2026. */}
          <p className="mt-1.5 text-xs text-slate-500">
            Todos os pavimentos desenhados e os blocos de massa: a ocupação pela projeção, o coeficiente pela área computável.
            {coeficienteBasico != null && aproveitamento.coeficienteAproveitamento > coeficienteBasico + 0.005 ? ' Acima do básico, a área depende de outorga onerosa.' : ''}
            {coeficienteMin != null && aproveitamento.coeficienteAproveitamento < coeficienteMin - 0.005 ? ' Abaixo do mínimo, o lote é subutilizado (sujeito a parcelamento compulsório e IPTU progressivo, conforme a lei).' : ''}
          </p>
        </div>
      )}

      {/* ── ENVELOPE 3D (E3.3): por pavimento, o que a lei deixa e o que foi
          desenhado. O afastamento progressivo estreita os andares de cima; o
          gabarito corta os de cima de tudo. O 3D mostra os prismas. */}
      {terreno && envelopeVertical && envelopeVertical.prismas.length > 0 && (
        <div className="mt-3 border-t border-slate-200 pt-3" data-testid="envelope-por-pavimento">
          <p className="text-xs font-medium text-slate-700">
            Envelope por pavimento
            <span className="ml-1 font-normal text-slate-500">
              · máx. {envelopeVertical.areaMaxM2.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m² e {envelopeVertical.volumeMaxM3.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m³ dentro do gabarito
            </span>
          </p>
          <table className="mt-1.5 w-full text-[11px]">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-0.5 font-medium">Pavimento</th>
                <th className="py-0.5 text-right font-medium">Envelope</th>
                <th className="py-0.5 text-right font-medium">Desenhado</th>
                <th className="py-0.5 text-right font-medium">Cabe?</th>
              </tr>
            </thead>
            <tbody>
              {envelopeVertical.prismas.map((p) => (
                <tr key={p.levelId} className="border-t border-slate-100">
                  <td className="py-0.5 text-slate-700">
                    {p.nome}
                    {p.afastamentoMm != null && <span className="text-slate-400"> · afast. {(p.afastamentoMm / 1000).toFixed(2).replace('.', ',')} m</span>}
                  </td>
                  <td className="py-0.5 text-right tabular-nums text-slate-700">{p.anel.length >= 3 ? `${(p.areaMm2 / 1_000_000).toFixed(2).replace('.', ',')} m²` : 'não cabe'}</td>
                  <td className="py-0.5 text-right tabular-nums text-slate-700">{p.areaConstruidaMm2 > 0 ? `${(p.areaConstruidaMm2 / 1_000_000).toFixed(2).replace('.', ',')} m²` : '—'}</td>
                  <td className={`py-0.5 text-right font-medium ${p.acimaDoGabarito ? 'text-red-700' : p.cabe ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {p.acimaDoGabarito ? 'acima do gabarito' : p.areaConstruidaMm2 === 0 ? 'vazio' : p.cabe ? 'cabe' : p.areaForaMm2 != null ? `${(p.areaForaMm2 / 1_000_000).toFixed(2).replace('.', ',')} m² fora` : 'fora'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {envelopeVertical.prismas.some((p) => p.motivoDoGabarito) && (
            <p className="mt-1 text-[11px] text-red-700">{envelopeVertical.prismas.filter((p) => p.motivoDoGabarito).map((p) => `${p.nome}: ${p.motivoDoGabarito}`).join(' · ')}</p>
          )}
        </div>
      )}

      {/* ── Gabarito e permeabilidade ────────────────────────────────────────
          Só aparecem quando a zona disse alguma coisa sobre eles. Linha vazia de
          limite não informado seria ruído — o painel já é estreito. */}
      {(gabaritoPavimentos !== null ||
        gabaritoAlturaMaxM !== null ||
        taxaPermeabilidadeMin !== null) && (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <p className="text-xs font-medium text-slate-700">Limites da zona</p>

          <div className="mt-1.5 space-y-1">
            {gabaritoPavimentos !== null && (
              <LimiteConferido
                rotulo="Gabarito (pavimentos)"
                limite={`${gabaritoPavimentos}`}
                atual={pavimentosDesenhados}
                atualTexto={`${pavimentosDesenhados} ${pavimentosDesenhados === 1 ? 'nível' : 'níveis'}`}
                maximo={gabaritoPavimentos}
              />
            )}

            {gabaritoAlturaMaxM !== null && (
              <LimiteConferido
                rotulo="Gabarito (altura)"
                limite={`${gabaritoAlturaMaxM.toFixed(2).replace('.', ',')} m`}
                atual={alturaDesenhadaM}
                atualTexto={
                  alturaDesenhadaM === null
                    ? '—'
                    : `${alturaDesenhadaM.toFixed(2).replace('.', ',')} m`
                }
                maximo={gabaritoAlturaMaxM}
              />
            )}

            {taxaPermeabilidadeMin !== null && (
              // ⚠️ SEM confronto, e isso é dito na tela. O modelo não tem
              // entidade de área permeável (piso drenante, jardim); comparar
              // exigiria inventar o dado, e um número inventado que parece
              // conferido é pior que número nenhum.
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">Permeabilidade mínima</span>
                <span className="text-slate-800">
                  {taxaPermeabilidadeMin.toFixed(1).replace('.', ',')}%
                  <span className="ml-1 text-slate-400">(referência)</span>
                </span>
              </div>
            )}
          </div>

          {taxaPermeabilidadeMin !== null && (
            <p className="mt-1.5 text-xs text-slate-500">
              O desenho não modela área permeável, então este limite não é conferido aqui.
            </p>
          )}
        </div>
      )}

      <Georreferenciar valor={georreferencia} onMudar={onGeorreferencia} />
      {onOrigemDoProjeto && <PontoDeOrigemDoProjeto valor={origemDoProjeto} onMudar={onOrigemDoProjeto} />}

      {topografiaSlot}

      {divisaSelecionada && (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <p className="text-xs font-medium text-slate-700">
            {divisaSelecionada.kind === 'TERRENO' ? 'Divisa do lote' : divisaSelecionada.kind === 'RESTRICAO' ? 'Faixa restrita' : 'Limite solto'}{' '}
            selecionado
          </p>
          {divisaSelecionada.kind === 'DIVISA' && onPassarParaTerreno && (
            <button
              type="button"
              onClick={onPassarParaTerreno}
              title="O limite (e os outros limites soltos selecionados) vira divisa do terreno do estudo — camada Lote/Terreno. Ctrl+Z desfaz."
              className="mt-2 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
            >
              Passar para Lote/Terreno
            </button>
          )}

          {/* FAIXA RESTRITA (E3.1): tipo e largura da faixa. A faixa fica para
              dentro do lote e é subtraída do envelope quando a linha corre pela
              divisa. Trocar o tipo sem mexer na faixa leva a faixa padrão dele. */}
          {divisaSelecionada.kind === 'RESTRICAO' && divisaSelecionada.restricao && onRestricao && (
            <div className="mt-2 flex flex-wrap items-center gap-3" data-testid="restricao-do-lote">
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                Tipo
                <select
                  value={divisaSelecionada.restricao.tipo}
                  onChange={(e) => onRestricao({ tipo: e.target.value as TipoDeRestricaoDoLote })}
                  aria-label="Tipo da faixa restrita"
                  className="rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                >
                  {TIPOS_DE_RESTRICAO_DO_LOTE.map((t) => (
                    <option key={t} value={t}>{ROTULO_DA_RESTRICAO_DO_LOTE[t]}</option>
                  ))}
                </select>
              </label>
              <label className="flex text-xs font-semibold text-slate-500 items-center gap-1.5">
                Faixa
                <CampoEmMetros
                  valorMm={divisaSelecionada.restricao.faixaMm}
                  chave={`${divisaSelecionada.id}-faixa-${divisaSelecionada.restricao.faixaMm}`}
                  ariaLabel="Largura da faixa restrita em metros"
                  aoAplicar={(mm) => mm !== null && mm > 0 && onRestricao({ faixaMm: mm })}
                />
                m
              </label>
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-3">
            <label className="flex text-xs font-semibold text-slate-500 items-center gap-1.5">
              Comprimento
              <CampoEmMetros
                valorMm={comprimentoMm}
                // Remonta o input quando o valor muda POR FORA (trocou a seleção,
                // ou o arraste no canvas mudou a medida). Sem isso, o campo não
                // controlado ficaria exibindo o número velho.
                chave={`${divisaSelecionada.id}-${comprimentoMm}`}
                ariaLabel="Comprimento da divisa em metros"
                aoAplicar={(mm) => mm !== null && onComprimento(mm)}
              />
              m
            </label>

            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              Papel
              <select
                value={divisaSelecionada.papel ?? ''}
                onChange={(e) => onPapel((e.target.value || null) as BoundaryPapel | null)}
                aria-label="Papel da divisa no lote"
                title="Qual recuo se aplica a esta divisa. Frente, fundos e laterais são medidas diferentes, e qual é qual não dá para inferir do desenho — a frente é a que dá para a rua."
                className="rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
              >
                {PAPEIS.map((p) => (
                  <option key={p.valor} value={p.valor}>
                    {p.rotulo}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <p className="mt-2 text-xs text-slate-500">
            Mudar o comprimento arrasta junto a divisa vizinha que compartilha o vértice —
            senão o canto abre e o lote deixa de fechar.
          </p>
        </div>
      )}
    </div>
  );
}

/** Um campo numérico opcional — vazio significa "não informado", nunca zero. */
function CampoNumero({
  rotulo,
  valor,
  onMudar,
  sufixo,
  passo = 'any',
  placeholder,
}: {
  rotulo: string;
  valor: number | null | undefined;
  onMudar: (v: number | null) => void;
  sufixo?: string;
  passo?: string;
  placeholder?: string;
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
      <span className="shrink-0">{rotulo}</span>
      <span className="flex items-center gap-1">
        <input
          type="number"
          step={passo}
          value={valor ?? ''}
          placeholder={placeholder}
          aria-label={rotulo}
          onChange={(e) => {
            const t = e.target.value.trim();
            // Vazio é AUSENTE, e não zero. Zero de latitude é o golfo da Guiné.
            onMudar(t === '' ? null : Number(t));
          }}
          className="w-28 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
        />
        {sufixo && <span className="w-6 text-slate-400">{sufixo}</span>}
      </span>
    </label>
  );
}

/**
 * O PONTO DE ORIGEM DO PROJETO (L3, 14/12/2026) — *"um ponto de origem ou um ponto que o usuário escolher para que uma
 * importação caia na mesma coordenada que a outra"*. O ponto do arquivo (m) que é o zero do desenho: as importações
 * com a Posição "Ponto de origem do projeto" caem por ele. A primeira importação (ou o levantamento que lança o lote)
 * o grava sozinha; aqui se confere, digita, troca ou limpa — cada mudança é um comando (Ctrl+Z desfaz).
 *
 * O sistema sai do campo: com o nome do sistema (o CRS do topógrafo), UTM; vazio, coordenada local do CAD. Assim não
 * existe UTM sem sistema, que o desenho recusa.
 */
function PontoDeOrigemDoProjeto({ valor, onMudar }: { valor: OrigemDoProjeto | null; onMudar: (o: OrigemDoProjeto | null) => void }) {
  const noArquivo = valor?.noArquivo ?? null;
  /**
   * X e Y andam juntos: o desenho só recebe o ponto com os dois. Enquanto falta um, o que já foi digitado fica aqui
   * (senão o campo voltaria vazio e não haveria como digitar X e depois Y). Ctrl+Z ou outra mudança de fora descarta.
   */
  const [parcial, setParcial] = useState<{ xM: number | null; yM: number | null; crs: string } | null>(null);
  const [vistoDeFora, setVistoDeFora] = useState(noArquivo);
  if (vistoDeFora !== noArquivo) {
    setVistoDeFora(noArquivo);
    setParcial(null);
  }
  const atual = parcial ?? { xM: noArquivo?.xM ?? null, yM: noArquivo?.yM ?? null, crs: noArquivo?.crs ?? '' };
  const mudarPonto = (campo: { xM?: number | null; yM?: number | null; crs?: string }) => {
    const xM = campo.xM !== undefined ? campo.xM : atual.xM;
    const yM = campo.yM !== undefined ? campo.yM : atual.yM;
    const crs = (campo.crs !== undefined ? campo.crs : atual.crs).trim();
    if ((xM === null) !== (yM === null)) {
      setParcial({ xM, yM, crs });
      return;
    }
    setParcial(null);
    const ponto = xM === null || yM === null ? null : { xM, yM, sistema: crs ? ('UTM' as const) : ('LOCAL' as const), ...(crs ? { crs } : {}) };
    if (!ponto && !noArquivo) return;
    onMudar({ ...(valor ?? {}), noArquivo: ponto, definidaPor: 'Digitado em Dados do lote' });
  };
  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="ponto-de-origem-do-projeto">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-700">Ponto de origem do projeto</p>
        {valor && (
          <button type="button" onClick={() => onMudar(null)} className="text-[11px] text-slate-500 transition-colors hover:text-slate-700">
            Limpar
          </button>
        )}
      </div>
      <div className="mt-1.5 space-y-1">
        <CampoNumero rotulo="X no arquivo (E)" valor={atual.xM} onMudar={(v) => mudarPonto({ xM: v })} sufixo="m" />
        <CampoNumero rotulo="Y no arquivo (N)" valor={atual.yM} onMudar={(v) => mudarPonto({ yM: v })} sufixo="m" />
        <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
          <span className="shrink-0">Sistema</span>
          <input
            type="text"
            key={atual.crs}
            defaultValue={atual.crs}
            placeholder="local do CAD"
            aria-label="Sistema de coordenadas da origem"
            title="Vazio: coordenada local do CAD. Para UTM, o sistema do topógrafo (por exemplo, SIRGAS 2000 / UTM 23S)."
            onBlur={(e) => {
              if (e.target.value.trim() !== atual.crs) mudarPonto({ crs: e.target.value });
            }}
            className="w-40 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-slate-800 enabled:hover:border-gray-400"
          />
        </label>
        <CampoNumero rotulo="Cota do zero" valor={valor?.cotaM} onMudar={(v) => onMudar({ ...(valor ?? {}), cotaM: v })} sufixo="m" />
      </div>
      <p className="mt-1.5 text-xs text-slate-500">
        {parcial
          ? `Falta o ${parcial.xM === null ? 'X' : 'Y'}: o ponto só vale com os dois.`
          : noArquivo
          ? `O ponto (${noArquivo.xM.toLocaleString('pt-BR', { maximumFractionDigits: 3 })}; ${noArquivo.yM.toLocaleString('pt-BR', { maximumFractionDigits: 3 })}) m do arquivo é o zero do desenho — importar com a Posição "Ponto de origem do projeto" põe outro arquivo do mesmo sistema em cima.`
          : 'Ainda sem ponto: a primeira importação (DXF/DWG, IFC, SketchUp ou o levantamento que lança o lote) o define.'}
        {valor?.cotaM != null && ' A cota do zero vale no lugar da "Cota do terreno" de Onde fica.'}
        {valor?.definidaPor && ` Definido por: ${valor.definidaPor}.`}
      </p>
    </div>
  );
}

/**
 * Onde o lote fica no mundo.
 *
 * ⚠️ DUAS COISAS SEPARADAS na tela, pela mesma razão que estão separadas no
 * modelo: latitude/longitude qualquer pessoa tira do mapa, e a coordenada
 * PROJETADA vem de um topógrafo. Calcular uma a partir da outra dependeria do
 * fuso, e errar o fuso põe o modelo a centenas de quilômetros do lugar com a
 * forma perfeita. A tela diz isso em vez de oferecer um botão de converter.
 */
function Georreferenciar({
  valor,
  onMudar,
}: {
  valor: Georreferencia | null;
  onMudar: (g: Georreferencia | null) => void;
}) {
  const mudar = (campo: Partial<Georreferencia>) => {
    const base: Georreferencia = valor ?? { latitude: 0, longitude: 0 };
    onMudar({ ...base, ...campo });
  };

  /**
   * A0 — o aviso que evita o erro caro: o fuso escolhido não contém a longitude
   * informada. Converter assim não dá erro nenhum; o desenho sai deslocado por
   * centenas de quilômetros com a forma perfeita.
   */
  const avisoDoCrs = useMemo(() => {
    const codigo = valor?.projetada?.crs;
    if (!codigo || !valor) return null;
    const crs = crsPorCodigo(codigo);
    if (!crs) return 'Sistema fora do catálogo: as grandezas derivadas (convergência, fator de escala) não são calculadas para ele.';
    if (crs.herdado) {
      return `${crs.nome} é um sistema HERDADO. Serve para ler o que está na escritura antiga, mas o cadastro atual usa SIRGAS 2000 — converta antes de emitir peça técnica.`;
    }
    return conferirFuso(crs, valor.longitude);
  }, [valor?.projetada?.crs, valor?.longitude, valor]);

  /**
   * A0 — o que o memorial precisa e ninguém calcula à mão: a convergência (o
   * ângulo entre o norte da quadrícula e o verdadeiro) e o fator de escala, que
   * é quanto a área medida em UTM difere da área real do terreno.
   */
  const derivadosDoCrs = useMemo(() => {
    if (!valor) return null;
    const crs = valor.projetada?.crs ? crsPorCodigo(valor.projetada.crs) : null;
    if (!crs || crs.zona == null) return null;
    if (!Number.isFinite(valor.latitude) || !Number.isFinite(valor.longitude)) return null;
    if (valor.latitude === 0 && valor.longitude === 0) return null;
    const ponto = { lat: valor.latitude, lon: valor.longitude };
    const conv = convergenciaMeridiana(ponto, crs.zona);
    const k = fatorDeEscala(ponto, crs.zona);
    const desvio = desvioDaAreaEmUtm(k);
    return {
      convergencia: gmsTexto(conv, 0),
      fator: k.toFixed(6).replace('.', ','),
      desvioDaArea: `${desvio > 0 ? '+' : ''}${desvio.toFixed(3).replace('.', ',')}% (${desvio < 0 ? 'menor' : 'maior'} que a real)`,
    };
  }, [valor]);

  return (
    <div className="mt-3 border-t border-slate-200 pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-700">Onde fica</p>
        {valor && (
          <button
            type="button"
            onClick={() => onMudar(null)}
            className="text-[11px] text-slate-500 transition-colors hover:text-slate-700"
          >
            Limpar
          </button>
        )}
      </div>

      <div className="mt-1.5 space-y-1">
        <CampoNumero
          rotulo="Latitude"
          valor={valor?.latitude}
          onMudar={(v) => (v === null ? onMudar(null) : mudar({ latitude: v }))}
          sufixo="°"
          placeholder="-22,6136"
        />
        <CampoNumero
          rotulo="Longitude"
          valor={valor?.longitude}
          onMudar={(v) => (v === null ? onMudar(null) : mudar({ longitude: v }))}
          sufixo="°"
          placeholder="-46,0578"
        />
        <CampoNumero
          rotulo="Cota do terreno"
          valor={valor?.elevacaoM}
          onMudar={(v) => mudar({ elevacaoM: v })}
          sufixo="m"
        />
        <CampoNumero
          rotulo="Giro do norte"
          valor={valor?.rotacaoNorteDeg}
          onMudar={(v) => mudar({ rotacaoNorteDeg: v })}
          sufixo="°"
        />
      </div>

      <p className="mt-1.5 text-xs text-slate-500">
        Graus decimais, negativos ao sul e a oeste. O giro é quanto o desenho está virado
        em relação ao norte — sem ele, dois modelos se sobrepõem no lugar certo apontando
        para lados diferentes, e insolação e sombra saem erradas.
      </p>

      {valor && (
        <div className="mt-2 border-t border-slate-100 pt-2">
          <p className="text-xs font-medium text-slate-700">Coordenada do topógrafo</p>
          <div className="mt-1.5 space-y-1">
            <CampoNumero
              rotulo="Leste (E)"
              valor={valor.projetada?.lesteM}
              onMudar={(v) =>
                mudar({
                  projetada:
                    v === null
                      ? null
                      : {
                          lesteM: v,
                          norteM: valor.projetada?.norteM ?? 0,
                          crs: valor.projetada?.crs ?? '',
                        },
                })
              }
              sufixo="m"
            />
            <CampoNumero
              rotulo="Norte (N)"
              valor={valor.projetada?.norteM}
              onMudar={(v) =>
                mudar({
                  projetada:
                    v === null
                      ? null
                      : {
                          lesteM: valor.projetada?.lesteM ?? 0,
                          norteM: v,
                          crs: valor.projetada?.crs ?? '',
                        },
                })
              }
              sufixo="m"
            />
            <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
              <span className="shrink-0">Sistema (CRS)</span>
              <select
                value={valor.projetada?.crs ?? ''}
                aria-label="Sistema de projeção (CRS)"
                onChange={(e) =>
                  mudar({
                    projetada: {
                      lesteM: valor.projetada?.lesteM ?? 0,
                      norteM: valor.projetada?.norteM ?? 0,
                      crs: e.target.value,
                    },
                  })
                }
                className="w-44 rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
              >
                <option value="">Escolha o sistema…</option>
                <optgroup label="SIRGAS 2000 (legal no Brasil)">
                  {CATALOGO_DE_CRS.filter((c) => c.datum === 'SIRGAS2000' && c.zona != null).map((c) => (
                    <option key={c.codigo} value={c.codigo}>
                      {c.nome} — {c.codigo}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Herdados (só como origem)">
                  {CATALOGO_DE_CRS.filter((c) => c.herdado && c.zona != null).map((c) => (
                    <option key={c.codigo} value={c.codigo}>
                      {c.nome} — {c.codigo}
                    </option>
                  ))}
                </optgroup>
                {/* O que já estava gravado e não está no catálogo continua sendo
                    oferecido: tirar a opção apagaria o dado ao salvar. */}
                {valor.projetada?.crs && !crsPorCodigo(valor.projetada.crs) && (
                  <option value={valor.projetada.crs}>{valor.projetada.crs} (fora do catálogo)</option>
                )}
              </select>
            </label>
          </div>
          {avisoDoCrs && (
            <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800" role="status">
              {avisoDoCrs}
            </p>
          )}
          {derivadosDoCrs && (
            <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-slate-600">
              <dt>Convergência meridiana</dt>
              <dd className="text-right font-medium text-slate-800">{derivadosDoCrs.convergencia}</dd>
              <dt>Fator de escala</dt>
              <dd className="text-right font-medium text-slate-800">{derivadosDoCrs.fator}</dd>
              <dt>Área medida em UTM</dt>
              <dd className="text-right font-medium text-slate-800">{derivadosDoCrs.desvioDaArea}</dd>
            </dl>
          )}
          <p className="mt-1.5 text-xs text-slate-500">
            Só preencha se um topógrafo mediu. O sistema é obrigatório junto do número —
            coordenada sem CRS é um valor que ninguém sabe de onde é. Ela NÃO é calculada a
            partir da latitude: isso dependeria do fuso, e o fuso errado põe o modelo a
            centenas de quilômetros daqui, com a forma perfeita.
          </p>
        </div>
      )}
    </div>
  );
}
