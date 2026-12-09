import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  DoorOpen,
  FileCheck2,
  FileUp,
  Loader2,
  Ruler,
  ScanSearch,
  SquareDashedMousePointer,
  Wand2,
  X,
} from 'lucide-react';
import {
  gerarParedes,
  gerarParedesComEsquadro,
  gerarPortas,
  histogramaEspessura,
  mmPorPt,
  ptParaModelo,
  type ArcoBezier,
  type ParaPixel,
  type ParedeAlvo,
  type ParedeGerada,
  type PortaGerada,
  type SegmentoVetor,
} from '../../utils/blueprintVetor';
import type { Underlay } from '../../utils/blueprintUnderlay';
import type { Point } from '../../utils/blueprintKernel';
import { contornoPeloClique } from '../../utils/blueprintLoteDeLinhas';
import ContornosDoLoteImportado from './ContornosDoLoteImportado';
import { usePreviaDasParedes, type ParedeProposta } from './usePreviaDasParedes';
import PerguntaDoEsquadro, { grausDoEsquadro, MOTIVO_SEM_ESCOLHA_DO_ESQUADRO, type EscolhaDoEsquadro } from './PerguntaDoEsquadro';
import { LIMITE_DO_ESQUADRO_GRAUS } from '../../utils/blueprintEsquadrejar';

/** F15: o que a tela mostra do rastreio pela IA (a prévia em si é desenhada no canvas, tracejada). */
export interface ResumoDoRastreio {
  propostas: number;
  paredes: number;
  aberturas: number;
  ambientes: string[];
  descartes: { motivo: string; n: number }[];
  observacao: string;
  cortado: boolean;
  modelo: string | null;
}

/**
 * Gerar paredes a partir do vetor do PDF.
 *
 * ─── AS TRÊS COISAS QUE ESTA TELA PRECISA EXPLICAR ──────────────────────────
 *
 * 1. **Por que o PDF de novo.** A importação da planta de fundo rasteriza e
 *    sobe o PNG; o PDF não fica guardado. Sem dizer isso, pedir o arquivo outra
 *    vez parece defeito.
 * 2. **Por que precisa da aferição.** A escala do desenho sai da aferição do
 *    fundo, e é ela que faz a parede gerada cair EM CIMA da planta. Sem fundo
 *    aferido não há para onde converter.
 * 3. **Qual espessura é parede.** Numa prancha os traços misturam parede, cota,
 *    hachura e letra. O Spike C mediu que a espessura separa — e que escolher
 *    automaticamente erra. Quem escolhe é o usuário, num clique.
 *
 * ─── POR QUE NÃO HÁ PRÉVIA COLORIDA ─────────────────────────────────────────
 *
 * A prévia é o próprio resultado: gerar é UM passo de desfazer, então errar a
 * espessura custa um Ctrl+Z. Uma camada de prévia no canvas exigiria um
 * caminho de desenho novo para dar a mesma informação que o número já dá antes
 * de aplicar. Fica para depois, se o uso mostrar que o número não basta.
 */
export default function PainelGerarParedes({
  underlay,
  temFundo,
  semAfericao,
  pranchaId,
  limitesDaVista,
  regiao,
  regiaoArmada,
  onArmarRegiao,
  onLimparRegiao,
  onExtrair,
  onVetorGuardado,
  onRegravar,
  onGerar,
  paredesDoNivel,
  onGerarPortas,
  ocupado,
  rastreio = null,
  rastreando = false,
  erroDoRastreio = null,
  onRastrear,
  onAplicarRastreio,
  onDescartarRastreio,
  onArmarClique,
  cliqueArmado = false,
  pontoClicado = null,
  onLancarLote,
  onTracarTerreno,
  jaTemTerreno = false,
  onPreviaDoLote,
  onPreviaDasParedes,
}: {
  underlay: Underlay | null;
  temFundo: boolean;
  /**
   * A escala não foi estabelecida por nenhuma via — nem declarada, nem aferida.
   *
   * Vem do hook, e não de `underlay.mmPorPixel === 1` como antes: a sentinela
   * é detalhe de armazenamento, e quem sabe se a prancha foi aferida é quem
   * guarda a linha.
   */
  semAfericao: boolean;
  /** Identidade da prancha ativa: trocar de prancha recomeça a busca. */
  pranchaId: string | null;
  /** O enquadramento da tela, em milímetro do modelo. É o padrão da região. */
  limitesDaVista: { x0: number; y0: number; x1: number; y1: number } | null;
  /**
   * A janela marcada à mão. Tem PRECEDÊNCIA sobre o enquadramento.
   *
   * Existe porque uma prancha traz ~23 desenhos: isolar um pelo zoom obriga a
   * enquadrar só ele, num zoom que não é o de leitura. Marcada, a região
   * sobrevive ao zoom — e é isso que permite escolher a espessura por
   * tentativa e erro sem o conjunto mudar por baixo a cada ajuste de vista.
   */
  regiao: { x0: number; y0: number; x1: number; y1: number } | null;
  /** O próximo arraste no desenho marca a região. */
  regiaoArmada: boolean;
  onArmarRegiao: () => void;
  onLimparRegiao: () => void;
  onExtrair: (arquivo: File, pagina: number) => Promise<{
    segmentos: SegmentoVetor[];
    arcos: ArcoBezier[];
    paraPixel: ParaPixel;
    larguraPt: number;
    alturaPt: number;
    totalPaginas: number;
  }>;
  /** Regrava o vetor guardado — para a prancha não pedir o PDF de novo. */
  onRegravar: (
    segmentos: SegmentoVetor[],
    larguraPt: number,
    alturaPt: number,
    paraPixel: ParaPixel,
    arcos: ArcoBezier[],
  ) => void;
  /** O vetor guardado na importação. `null` = não tem, e é caso normal. */
  onVetorGuardado: () => Promise<{
    segmentos: SegmentoVetor[];
    arcos: ArcoBezier[];
    temArcos: boolean;
    paraPixel: ParaPixel;
  } | null>;
  onGerar: (paredes: ParedeGerada[]) => void;
  /**
   * As paredes que já existem no nível — é nelas que a porta é hospedada.
   *
   * Vem de fora porque a porta não nasce sozinha: `AddOpening` exige uma
   * parede, e um arco sem parede sob a dobradiça é descartado em vez de
   * inventar a parede que falta.
   */
  paredesDoNivel: ParedeAlvo[];
  onGerarPortas: (portas: PortaGerada[]) => void;
  ocupado: boolean;
  /**
   * F15 — RASTREAR COM IA (planta escaneada, foto, PDF sem vetor): o recorte do fundo vai ao Claude (visão), e
   * cada parede proposta é CONFERIDA no próprio fundo antes de aparecer. A prévia fica tracejada no desenho;
   * nada é gravado até "Aplicar". Ausente = a seção não aparece.
   */
  rastreio?: ResumoDoRastreio | null;
  rastreando?: boolean;
  erroDoRastreio?: string | null;
  onRastrear?: () => void;
  onAplicarRastreio?: () => void;
  onDescartarRastreio?: () => void;
  /**
   * O LOTE PELO TRAÇO (09/12/2026): "Clicar no contorno do lote" arma o clique no canvas; o ponto volta em
   * `pontoClicado` (mm do modelo, `seq` novo a cada clique) e o traço vetorial ligado ao mais perto vira o contorno.
   * Sem vetor (imagem), `onTracarTerreno` arma a ferramenta Terreno. Ausentes = a seção não aparece.
   */
  onArmarClique?: () => void;
  cliqueArmado?: boolean;
  pontoClicado?: { seq: number; p: Point } | null;
  onLancarLote?: (aneis: Point[][], escolha: { terreno: number | null; criarLotes: boolean }) => void;
  onTracarTerreno?: () => void;
  jaTemTerreno?: boolean;
  onPreviaDoLote?: (aneis: Point[][] | null) => void;
  /** A PRÉVIA DA IMPORTAÇÃO (09/12/2026): as paredes que o Gerar traria (já em coordenada do modelo). */
  onPreviaDasParedes?: (paredes: ParedeProposta[] | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  /** O LOTE PELO TRAÇO: os contornos clicados (na ordem do clique), o que não fecha, a escolha e o aviso. */
  const [aneisDoLote, setAneisDoLote] = useState<Point[][]>([]);
  const [abertosDoLote, setAbertosDoLote] = useState<Point[][]>([]);
  const [terrenoDoLote, setTerrenoDoLote] = useState<number | null>(0);
  const [criarLotes, setCriarLotes] = useState(false);
  const [avisoDoLote, setAvisoDoLote] = useState<string | null>(null);
  const [pagina, setPagina] = useState(1);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [extraido, setExtraido] = useState<{
    segmentos: SegmentoVetor[];
    arcos: ArcoBezier[];
    /** O formato guardado sabe de arcos? Ver `temArcos` no service. */
    temArcos: boolean;
    paraPixel: ParaPixel;
    nome: string;
    guardado: boolean;
  } | null>(null);
  const [espessuraPt, setEspessuraPt] = useState<number | null>(null);
  /** ESQUADREJAR (09/12/2026): a pessoa decide a cada prancha — nada vem marcado. */
  const [escolhaDoEsquadro, setEscolhaDoEsquadro] = useState<EscolhaDoEsquadro>(null);
  const [limiteDoEsquadro, setLimiteDoEsquadro] = useState(LIMITE_DO_ESQUADRO_GRAUS);
  const grausDoEsquadroEscolhido = grausDoEsquadro(escolhaDoEsquadro, limiteDoEsquadro);
  const [buscandoGuardado, setBuscandoGuardado] = useState(false);

  // Procura o vetor guardado ao abrir o painel e a cada troca de prancha.
  //
  // ⚠️ `cancelado` não é zelo decorativo: o arquivo tem centenas de kilobytes,
  // e trocar de prancha durante a busca faria a resposta da prancha ANTERIOR
  // chegar depois e sobrescrever a atual — o usuário veria os traços da folha
  // errada, sem nenhum aviso de que trocou.
  useEffect(() => {
    let cancelado = false;
    setExtraido(null);
    setEspessuraPt(null);
    setEscolhaDoEsquadro(null);
    setErro(null);
    setAneisDoLote([]);
    setAbertosDoLote([]);
    setAvisoDoLote(null);
    if (!pranchaId) return;

    setBuscandoGuardado(true);
    void onVetorGuardado()
      .then((v) => {
        if (cancelado || !v) return;
        setExtraido({
          segmentos: v.segmentos,
          arcos: v.arcos,
          temArcos: v.temArcos,
          paraPixel: v.paraPixel,
          nome: 'guardado na importação',
          guardado: true,
        });
      })
      .finally(() => {
        if (!cancelado) setBuscandoGuardado(false);
      });

    return () => {
      cancelado = true;
    };
  }, [pranchaId, onVetorGuardado]);

  // A aferição diz quantos milímetros reais vale um ponto de papel. É também a
  // resposta a "que escala é esta planta?" — 35,3 mm/pt é 1:100.
  const escala = underlay ? mmPorPt(underlay) : null;

  // O CLIQUE NO CONTORNO: os traços vão ao modelo pela mesma conta das paredes (`ptParaModelo`), e o ligado ao mais
  // perto do clique (até 50 cm) fecha o anel. Pelo `seq`: o mesmo clique não entra duas vezes.
  const seqDoClique = pontoClicado?.seq ?? 0;
  useEffect(() => {
    if (!pontoClicado || !extraido || !underlay) return;
    const segs = extraido.segmentos.map((sg) => ({ a: ptParaModelo(underlay, sg.a, extraido.paraPixel), b: ptParaModelo(underlay, sg.b, extraido.paraPixel) }));
    const r = contornoPeloClique(segs, pontoClicado.p, 500);
    if (r.anel) {
      const anel = r.anel.map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) }));
      const chave = JSON.stringify(anel);
      setAneisDoLote((atual) => (atual.some((a) => JSON.stringify(a) === chave) ? atual : [...atual, anel]));
      setAvisoDoLote(null);
    } else if (r.aberto) {
      setAbertosDoLote([r.aberto]);
      setAvisoDoLote(null);
    } else {
      setAvisoDoLote('Nenhum traço perto do clique — aproxime o zoom e clique em cima da linha do lote.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só o clique novo (seq) dispara.
  }, [seqDoClique]);
  const chaveDaPrevia = JSON.stringify(aneisDoLote);
  useEffect(() => {
    if (!onPreviaDoLote) return;
    const aneis = JSON.parse(chaveDaPrevia) as Point[][];
    onPreviaDoLote(aneis.length > 0 ? aneis : null);
  }, [chaveDaPrevia, onPreviaDoLote]);
  useEffect(() => () => onPreviaDoLote?.(null), [onPreviaDoLote]);
  const terrenoValido = terrenoDoLote !== null && terrenoDoLote < aneisDoLote.length ? terrenoDoLote : null;
  const loteQueEntra = (terrenoValido !== null ? 1 : 0) + (criarLotes ? aneisDoLote.length - (terrenoValido !== null ? 1 : 0) : 0);

  const grupos = useMemo(
    () => (extraido ? histogramaEspessura(extraido.segmentos).slice(0, 8) : []),
    [extraido],
  );

  /**
   * A região que vale: a janela marcada, se houver; senão o enquadramento.
   *
   * A precedência é da janela porque ela é AFIRMADA — o enquadramento muda a
   * cada rolagem de zoom, sem intenção. Deixar o enquadramento vencer faria a
   * região marcada sumir no primeiro ajuste de vista.
   */
  const regiaoEfetiva = regiao ?? limitesDaVista;

  const gerado = useMemo(() => {
    // SEM ESCALA NÃO SE GERA NADA — e isto é recusa, não aviso.
    //
    // Com `mmPorPixel = 1` (a sentinela de "não aferida"), o pareamento usa
    // uma faixa de espessura 17× errada e devolve pares que não são parede.
    // Medido num caso real: 13 paredes de 2,5 m no total, com espessuras de
    // 5, 6, 8, 9, 10 e 11 cm espalhadas — resultado que PARECE plausível e não
    // é. Avisar não bastou; a tela avisava e gerava assim mesmo.
    if (semAfericao) return null;
    if (!extraido || !underlay || espessuraPt === null) return null;
    const doGrupo = extraido.segmentos.filter(
      (s) => Math.abs(s.larguraPt - espessuraPt) < 0.01,
    );
    return gerarParedesComEsquadro(doGrupo, underlay, extraido.paraPixel, regiaoEfetiva, { esquadrejarGraus: grausDoEsquadroEscolhido });
  }, [semAfericao, extraido, underlay, espessuraPt, regiaoEfetiva, grausDoEsquadroEscolhido]);
  const paredes = useMemo(() => gerado?.paredes ?? [], [gerado]);
  const faltaEscolherEsquadro = paredes.length > 0 && escolhaDoEsquadro === null;
  usePreviaDasParedes(paredes, onPreviaDasParedes);

  /**
   * Quantos TOPOS de parede o corte de esbeltez removeu.
   *
   * Mostrado, e não escondido: é um descarte automático de metade dos
   * candidatos, e um descarte silencioso desse tamanho é o tipo de coisa que
   * ninguém questiona porque ninguém vê. Com o número na tela dá para
   * desconfiar dele.
   */
  const topos = useMemo(() => {
    if (semAfericao || !extraido || !underlay || espessuraPt === null) return 0;
    const doGrupo = extraido.segmentos.filter(
      (s) => Math.abs(s.larguraPt - espessuraPt) < 0.01,
    );
    const tudo = gerarParedes(doGrupo, underlay, extraido.paraPixel, regiaoEfetiva, {
      esbeltezMinima: 0,
    });
    return tudo.length - paredes.length;
  }, [semAfericao, extraido, underlay, espessuraPt, regiaoEfetiva, paredes.length]);

  /**
   * As portas que os arcos revelam, já casadas com as paredes do nível.
   *
   * Depende das paredes EXISTENTES, e não das que o painel acabou de calcular:
   * a porta é hospedada numa parede do modelo (`AddOpening` exige `wallId`), e
   * parede que ainda não foi aplicada não tem id. É por isso que a ordem na
   * tela é parede primeiro, porta depois — e a tela diz isso.
   */
  const portas = useMemo(() => {
    if (semAfericao || !extraido || !underlay) return [];
    if (!extraido.temArcos) return [];
    return gerarPortas(
      extraido.arcos,
      paredesDoNivel,
      underlay,
      extraido.paraPixel,
      regiaoEfetiva,
    );
  }, [semAfericao, extraido, underlay, paredesDoNivel, regiaoEfetiva]);

  /** Por que "Rastrear com IA" está desligado — botão desligado sempre diz o motivo. */
  const motivoSemRastreio = semAfericao
    ? 'Estabeleça a escala da prancha primeiro — a IA não mede: o tamanho sai da aferição.'
    : rastreando
      ? 'Rastreando…'
      : ocupado
        ? 'Aguarde a planta de fundo terminar de carregar.'
        : null;

  const porEspessura = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of paredes) m.set(p.espessuraMm, (m.get(p.espessuraMm) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [paredes]);

  async function escolher(arquivo: File) {
    setLendo(true);
    setErro(null);
    setEspessuraPt(null);
    setEscolhaDoEsquadro(null);
    try {
      const r = await onExtrair(arquivo, pagina);
      setExtraido({
        segmentos: r.segmentos,
        arcos: r.arcos,
        // Extração ao vivo sempre tem arcos: é o caminho novo.
        temArcos: true,
        paraPixel: r.paraPixel,
        nome: arquivo.name,
        guardado: false,
      });
      // Regrava para a próxima visita: prancha com vetor em formato antigo
      // pediria o PDF para sempre, a cada vez que o painel abrisse.
      if (r.segmentos.length > 0) {
        onRegravar(r.segmentos, r.larguraPt, r.alturaPt, r.paraPixel, r.arcos);
      }
      if (r.segmentos.length === 0) {
        setErro(
          'Este PDF não tem traço vetorial nesta página — provavelmente é um ' +
            'escaneamento. Use "Rastrear com IA", abaixo, que lê a imagem do fundo.',
        );
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setLendo(false);
    }
  }

  if (!temFundo || !underlay) {
    return (
      <div className="p-4">
        <p className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Importe a planta de fundo e afira a escala primeiro. A escala do desenho sai
            da aferição — é ela que faz a parede gerada cair em cima da planta.
          </span>
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        aria-label="PDF do projeto"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void escolher(f);
          e.target.value = '';
        }}
      />

      {semAfericao && (
        <p className="mb-3 flex items-start gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-800">
          <Ruler className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>A escala desta prancha não foi estabelecida.</strong> Gerar agora
            devolveria paredes de tamanho errado, com espessuras espalhadas que parecem
            plausíveis. Declare a escala (campo <strong>1:___</strong> na barra) ou afira
            sobre a cota mais longa da planta.
          </span>
        </p>
      )}

      {buscandoGuardado ? (
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Procurando o vetor guardado desta prancha…
        </p>
      ) : extraido?.guardado ? (
        <p className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
          <FileCheck2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            O traço vetorial desta prancha foi guardado na importação —{' '}
            <strong>{extraido.segmentos.length.toLocaleString('pt-BR')} traços</strong>. Não
            precisa apontar o PDF.
          </span>
        </p>
      ) : (
        <p className="text-[11px] leading-relaxed text-slate-600">
          As paredes saem do <strong>traço vetorial</strong> do PDF do projeto. Esta prancha
          não tem o vetor guardado — ou entrou como imagem, ou foi importada antes desta
          versão. Aponte o PDF para gerar.
        </p>
      )}

      {!buscandoGuardado && (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={lendo || ocupado}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {lendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
            {extraido ? 'Usar outro PDF' : 'Escolher o PDF do projeto'}
          </button>

          <label className="flex items-center gap-1 text-[11px] text-slate-600">
            Página
            <input
              type="number"
              min={1}
              value={pagina}
              onChange={(e) => setPagina(Math.max(1, Number(e.target.value)))}
              aria-label="Página do PDF"
              className="w-14 rounded-md border border-gray-300 px-1 py-1 text-xs bg-white enabled:hover:border-gray-400"
            />
          </label>
        </div>
      )}

      {escala !== null && (
        <p className="mt-2 text-[11px] text-slate-500">
          Escala do desenho, pela aferição: <strong>{escala.toFixed(1).replace('.', ',')} mm</strong> por
          ponto de papel {escala > 1 && <>· cerca de 1:{Math.round(escala / (25.4 / 72))}</>}
        </p>
      )}

      {erro && (
        <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
          {erro}
        </p>
      )}

      {extraido && grupos.length > 0 && (
        <>
          <h3 className="mt-4 text-xs font-semibold text-slate-700">Qual traço é parede?</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            Num projeto o mesmo desenho traz parede, cota, hachura e letra, separadas
            pela espessura do traço. A parede costuma ser o grupo de traço mais grosso e
            de comprimento médio na casa do metro.
          </p>

          <ul className="mt-2 space-y-1">
            {grupos.map((g) => {
              const escolhido = espessuraPt !== null && Math.abs(g.larguraPt - espessuraPt) < 0.001;
              const medioMm = escala !== null ? g.comprimentoMedioPt * escala : null;
              return (
                <li key={g.larguraPt}>
                  <button
                    type="button"
                    onClick={() => setEspessuraPt(g.larguraPt)}
                    aria-pressed={escolhido}
                    className={`flex w-full items-baseline justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs ${
                      escolhido
                        ? 'border-blue-500 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="font-medium">
                      {g.larguraPt.toFixed(2).replace('.', ',')} pt
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {g.n} traços
                      {medioMm !== null && <> · média {(medioMm / 1000).toFixed(2).replace('.', ',')} m</>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {(onRastrear || (extraido && grupos.length > 0)) && (
        <>
          <h3 className="mt-4 text-xs font-semibold text-slate-700">De que parte da prancha?</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            Uma prancha traz vários desenhos. Marque uma janela em volta da planta que
            interessa — ela vale mesmo depois de mexer no zoom.
          </p>

          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={onArmarRegiao}
              disabled={ocupado}
              aria-pressed={regiaoArmada}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium disabled:opacity-40 ${
                regiaoArmada
                  ? 'border-violet-500 bg-violet-50 text-violet-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SquareDashedMousePointer className="h-3.5 w-3.5" />
              {regiaoArmada ? 'Arraste no desenho…' : regiao ? 'Marcar outra região' : 'Marcar região'}
            </button>

            {regiao && (
              <button
                type="button"
                onClick={onLimparRegiao}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3 w-3" />
                Limpar
              </button>
            )}
          </div>

          <p className="mt-1.5 text-[11px] text-slate-500">
            {regiao ? (
              <>
                Região marcada:{' '}
                <strong>
                  {((regiao.x1 - regiao.x0) / 1000).toFixed(2).replace('.', ',')} ×{' '}
                  {((regiao.y1 - regiao.y0) / 1000).toFixed(2).replace('.', ',')} m
                </strong>
              </>
            ) : (
              'Sem região marcada — vale o que estiver enquadrado na tela.'
            )}
          </p>
        </>
      )}

      {espessuraPt !== null && (
        <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] text-slate-600">
            {regiao ? (
              <>
                Na <strong>região marcada</strong>
              </>
            ) : (
              <>
                Na <strong>área visível da tela</strong>
              </>
            )}
            : {paredes.length} parede{paredes.length === 1 ? '' : 's'}
          </p>
          {porEspessura.length > 0 && (
            <p className="mt-1 text-[11px] text-slate-500">
              Espessuras: {porEspessura.map(([mm, n]) => `${mm / 10} cm ×${n}`).join(' · ')}
            </p>
          )}
          {topos > 0 && (
            <p className="mt-1 text-[11px] text-slate-500">
              {topos} topo{topos === 1 ? '' : 's'} de parede descartado
              {topos === 1 ? '' : 's'} — a face curta que fecha a ponta da parede casa
              com a vizinha e viraria uma parede atravessada.
            </p>
          )}
          {!regiao && (
            <p className="mt-1 text-[11px] text-slate-400">
              Dê zoom no desenho que interessa — ou marque uma região acima, que não se
              desfaz ao mexer no zoom.
            </p>
          )}

          {paredes.length > 0 && (
            <PerguntaDoEsquadro
              escolha={escolhaDoEsquadro}
              onEscolha={setEscolhaDoEsquadro}
              limiteGraus={limiteDoEsquadro}
              onLimiteGraus={setLimiteDoEsquadro}
              resultado={gerado?.esquadro ?? null}
            />
          )}

          <button
            type="button"
            onClick={() => onGerar(paredes)}
            disabled={paredes.length === 0 || ocupado || faltaEscolherEsquadro}
            title={faltaEscolherEsquadro ? MOTIVO_SEM_ESCOLHA_DO_ESQUADRO : paredes.length === 0 ? 'Nenhuma parede no traço escolhido' : ocupado ? 'Aguarde a planta de fundo terminar de carregar.' : undefined}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
          >
            <Wand2 className="h-3.5 w-3.5" />
            Gerar {paredes.length} parede{paredes.length === 1 ? '' : 's'}
          </button>
          <p className="mt-2 text-[11px] text-slate-400">
            Sai como um passo só de desfazer: se a espessura estiver errada, um Ctrl+Z
            remove tudo.
          </p>
        </div>
      )}

      {extraido && !semAfericao && (
        <div className="mt-4 border-t border-slate-200 pt-3">
          <h3 className="text-xs font-semibold text-slate-700">Portas</h3>

          {!extraido.temArcos ? (
            <p className="mt-1 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                O vetor guardado desta prancha é de uma versão que <strong>não guardava
                os arcos</strong> — então não dá para saber se há portas. Aponte o PDF
                acima uma vez e a prancha volta a abrir completa.
              </span>
            </p>
          ) : (
            <>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                A porta é reconhecida pelo <strong>arco de giro</strong>: o centro do
                arco é a dobradiça e o raio é a largura do vão. Cada porta entra numa
                parede que já exista — então gere as paredes primeiro.
              </p>

              {paredesDoNivel.length === 0 ? (
                <p className="mt-2 text-[11px] text-slate-500">
                  Nenhuma parede neste nível ainda. Gere as paredes acima e as portas
                  aparecem aqui.
                </p>
              ) : (
                <>
                  <p className="mt-2 text-[11px] text-slate-600">
                    {regiao ? 'Na região marcada' : 'Na área visível da tela'}:{' '}
                    <strong>
                      {portas.length} porta{portas.length === 1 ? '' : 's'}
                    </strong>
                  </p>
                  <button
                    type="button"
                    onClick={() => onGerarPortas(portas)}
                    disabled={portas.length === 0 || ocupado}
                    className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                  >
                    <DoorOpen className="h-3.5 w-3.5" />
                    Gerar {portas.length} porta{portas.length === 1 ? '' : 's'}
                  </button>
                  <p className="mt-2 text-[11px] text-slate-400">
                    Só sai porta cuja dobradiça caia sobre uma parede. Arco solto é
                    descartado — inventar a parede que falta daria um resultado
                    plausível e errado.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      )}
      {onRastrear && (
        <div className="mt-4 border-t border-slate-200 pt-3">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <ScanSearch className="h-3.5 w-3.5" />
            Rastrear com IA — planta escaneada ou foto
          </h3>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            A IA (Claude, visão) lê a imagem do fundo na região marcada e propõe paredes, portas, janelas e nomes.
            Cada parede proposta é <strong>conferida no próprio fundo</strong>: o eixo vai para o traço que está
            embaixo e a espessura é medida nele — parede sem traço sob ela é descartada. A escala vem da aferição,
            não da IA. Nada é gravado antes de você aplicar.
          </p>

          {!rastreio && (
            <>
              <button
                type="button"
                onClick={onRastrear}
                disabled={motivoSemRastreio !== null}
                title={motivoSemRastreio ?? undefined}
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-violet-300 bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-40"
              >
                {rastreando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanSearch className="h-3.5 w-3.5" />}
                {rastreando ? 'Rastreando — pode levar até um minuto…' : regiao ? 'Rastrear a região marcada' : 'Rastrear a área visível'}
              </button>
              {motivoSemRastreio && !rastreando && <p className="mt-1 text-[11px] text-amber-700">{motivoSemRastreio}</p>}
            </>
          )}

          {erroDoRastreio && (
            <p role="alert" className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
              {erroDoRastreio}
            </p>
          )}

          {rastreio && (
            <div className="mt-2 rounded-md border border-violet-200 bg-violet-50/50 p-3">
              <p className="text-[11px] text-slate-700">
                A IA propôs <strong>{rastreio.propostas}</strong> parede{rastreio.propostas === 1 ? '' : 's'}:{' '}
                <strong className="text-emerald-700">{rastreio.paredes} aceita{rastreio.paredes === 1 ? '' : 's'}</strong>
                {' · '}
                <strong className="text-red-700">
                  {rastreio.propostas - rastreio.paredes} descartada{rastreio.propostas - rastreio.paredes === 1 ? '' : 's'}
                </strong>
                . {rastreio.aberturas} abertura{rastreio.aberturas === 1 ? '' : 's'} e {rastreio.ambientes.length} nome
                {rastreio.ambientes.length === 1 ? '' : 's'}.
              </p>
              {rastreio.descartes.length > 0 && (
                <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-500">
                  {rastreio.descartes.map((d) => (
                    <li key={d.motivo}>
                      {d.n} × {d.motivo}
                    </li>
                  ))}
                </ul>
              )}
              {rastreio.ambientes.length > 0 && (
                <p className="mt-1.5 text-[11px] text-slate-500">Ambientes: {rastreio.ambientes.join(' · ')}</p>
              )}
              {rastreio.observacao && <p className="mt-1.5 text-[11px] italic text-slate-500">IA: {rastreio.observacao}</p>}
              {rastreio.cortado && (
                <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-700">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />A resposta passou do tamanho máximo e pode estar incompleta — marque uma região menor.
                </p>
              )}
              <p className="mt-1.5 text-[11px] text-slate-400">A prévia está tracejada no desenho, sobre o fundo.</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={onAplicarRastreio}
                  disabled={rastreio.paredes === 0 && rastreio.ambientes.length === 0}
                  title={rastreio.paredes === 0 && rastreio.ambientes.length === 0 ? 'Nada foi aceito — não há o que aplicar.' : undefined}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Aplicar {rastreio.paredes} parede{rastreio.paredes === 1 ? '' : 's'}
                </button>
                <button
                  type="button"
                  onClick={onDescartarRastreio}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                  Descartar
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Paredes, aberturas e nomes entram num passo só de desfazer.
                {rastreio.modelo ? ` Modelo: ${rastreio.modelo}.` : ''}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── LOTE PELO TRAÇO (09/12/2026) ───────────────────────────────── */}
      {onLancarLote && !semAfericao && !buscandoGuardado && (
        <div className="mt-5 border-t border-slate-200 pt-4" data-testid="lote-pelo-traco">
          <h3 className="text-xs font-semibold text-slate-700">Lote / terreno</h3>
          {extraido ? (
            <>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                Clique na linha do contorno do lote, no desenho: o traço ligado a ela vira o contorno. Clique em outros
                contornos para lançá-los como lotes.
              </p>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onArmarClique}
                  disabled={!onArmarClique}
                  aria-pressed={cliqueArmado}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 aria-pressed:border-blue-500 aria-pressed:text-blue-700"
                >
                  <SquareDashedMousePointer className="h-3.5 w-3.5" />
                  {cliqueArmado ? 'Clique na linha do lote no desenho…' : 'Clicar no contorno do lote'}
                </button>
                {aneisDoLote.length + abertosDoLote.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAneisDoLote([]);
                      setAbertosDoLote([]);
                      setTerrenoDoLote(0);
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                    Limpar
                  </button>
                )}
              </div>
              {avisoDoLote && <p className="mt-1 text-[11px] text-amber-700">{avisoDoLote}</p>}
              {aneisDoLote.length + abertosDoLote.length > 0 && (
                <>
                  <ContornosDoLoteImportado
                    aneis={aneisDoLote}
                    abertos={abertosDoLote}
                    terreno={terrenoValido}
                    onTerreno={setTerrenoDoLote}
                    criarLotes={criarLotes}
                    onCriarLotes={setCriarLotes}
                    jaTemTerreno={jaTemTerreno}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onLancarLote(aneisDoLote, { terreno: terrenoValido, criarLotes });
                      setAneisDoLote([]);
                      setAbertosDoLote([]);
                      setTerrenoDoLote(0);
                    }}
                    disabled={loteQueEntra === 0 || ocupado}
                    title={loteQueEntra === 0 ? (aneisDoLote.length === 0 ? 'O traço clicado não fecha: clique num contorno fechado' : 'Escolha o terreno ou marque criar os lotes') : undefined}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Lançar o lote
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                Sem o traço vetorial (prancha em imagem, ou o PDF ainda não apontado acima) não há linha para clicar.
                Trace o lote com a ferramenta Terreno por cima do fundo aferido: os cliques nos vértices fecham o contorno.
              </p>
              <button
                type="button"
                onClick={onTracarTerreno}
                disabled={!onTracarTerreno}
                className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Traçar com a ferramenta Terreno
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
