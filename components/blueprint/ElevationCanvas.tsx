/**
 * Renderer 2D das ELEVAÇÕES — read-only, derivado do kernel.
 *
 * Canvas 2D (decisão DP-03, igual à planta baixa). Não edita nada: sem alças,
 * sem ferramentas, sem snap. Desenha pelo painter's algorithm — paredes opacas
 * da mais funda para a mais próxima, contorno externo do nível por cima,
 * recortes de abertura por último. Sem remoção de linha oculta na v1.
 *
 * A geometria vem inteira de `projetarElevacao` (`utils/blueprintElevation.ts`):
 * este arquivo só transforma mundo→tela e pinta.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as EventoDePonteiro } from 'react';
import type { BlueprintModel, Corte } from '../../utils/blueprintKernel';
import {
  type DirecaoElevacao,
  type ProjecaoElevacao,
  projetarElevacao,
} from '../../utils/blueprintElevation';
import { simboloDaElevacao } from '../../utils/blueprintFolhas';
import { pinturaDaFaceDaParede, pinturasDasPartes, type PinturaDaParte } from '../../utils/blueprintAparenciaDaParte';
import { pintarPartesNaTela } from '../../utils/blueprintPinturaNaTela';
import { pinturasDoGuardaCorpo, type PinturaDoGuardaCorpo } from '../../utils/blueprintGuardaCorpoNaVista';
import type { Material } from '../../utils/blueprintMateriais';
import { type ProjecaoCorte, type TerrenoParaCorte, projetarCorte } from '../../utils/blueprintCorte';
import { comMassa, nomeDoBlocoAVista, rotulosDosPavimentos, textosDaUnidade, type BlocoNaVista, type ExibirNaMassa, type PisosDaMassa } from '../../utils/blueprintMassaNaVista';
import { COR_DO_USO_DO_BLOCO } from '../../utils/blueprintMassa';
import { DESTAQUE_DO_USO, tomClaro } from '../../utils/blueprintConcepcao';
import type { UsoDoBloco } from '../../utils/blueprintKernel/model';
import { encaixarNaVista, escalaGrafica, marcasDaRegua, medicaoNaVista, medidasDoCorte, type PontoDaVista } from '../../utils/blueprintCorteMedidas';
import { useCanvasVista, type BBoxMundo } from '../../hooks/useCanvasVista';
import { useRodaNaoPassiva } from '../../hooks/useRodaNaoPassiva';
import { useToqueNoDesenho } from '../../hooks/useToqueNoDesenho';
import { COR_DA_DISCIPLINA } from '../../utils/blueprintRede';
import { FICHA_DO_PONTO_HIDRAULICO } from '../../utils/blueprintHidraulica';


/**
 * As duas projeções que este renderer desenha.
 *
 * O corte é a elevação MAIS a lista do que o plano atravessa: os campos comuns
 * têm o mesmo nome e o mesmo significado, e é por isso que um renderer só serve
 * aos dois. Um segundo canvas divergiria do primeiro na primeira correção de
 * ordem de pintura.
 */
type Projecao = ProjecaoElevacao | ProjecaoCorte;

const ehCorte = (p: Projecao): p is ProjecaoCorte => 'cortados' in p;

interface Props {
  model: BlueprintModel;
  direcao: DirecaoElevacao;
  /**
   * Quando presente, o desenho é o CORTE desta linha, e `direcao` é ignorada.
   */
  corte?: Corte | null;
  /** Níveis a projetar. Omitido = todos. */
  levelIds?: string[];
  mostrarCotasAltura?: boolean;
  mostrarRotulosEsquadria?: boolean;
  /** OFF (padrão) = só silhueta + aberturas de fachada. */
  mostrarParedesInternas?: boolean;
  /** ON (padrão) = a estrutura de concreto aparece na fachada. */
  mostrarEstrutura?: boolean;
  /**
   * Frente 3a, aparência (10/12/2026): a biblioteca de materiais (org dona do estudo), por código. As partes da
   * esquadria saem na cor e na hachura do material (fachada) e o perfil cortado também (corte). Ausente = como sempre.
   */
  materiaisPorCodigo?: ReadonlyMap<string, Material>;
  /** Só no corte com terreno (13/10/2026): cotas de nível, corte/aterro, talude e muro. */
  mostrarCotasDoTerreno?: boolean;
  /** Só no corte com terreno (13/10/2026): a cadeia de comprimentos abaixo do desenho. */
  mostrarComprimentos?: boolean;
  /**
   * Régua vertical à esquerda + linhas de nível + escala gráfica (13/10/2026). No corte
   * com terreno, em cota absoluta; na elevação, relativa ao zero do desenho.
   */
  mostrarRegua?: boolean;
  /**
   * MEDIR NA VISTA (13/10/2026): clique em dois pontos → horizontal, vertical, inclinada e
   * a inclinação (e as cotas, no corte com terreno). Arrastar continua movendo a vista.
   */
  medindo?: boolean;
  /** Esc sem medida em curso: quem ligou o modo o desliga. */
  onSairDoMedir?: () => void;
  /** Muda de valor → reenquadra. O botão "Enquadrar" da barra bumpa isto. */
  enquadrarToken?: number;
  /**
   * O terreno natural, só no CORTE: amostrador de cota + cota do zero do
   * desenho. `terrenoChave` (hash da versão de topografia) é a dependência dos
   * memos — o objeto muda de identidade a cada render do editor.
   */
  terreno?: TerrenoParaCorte | null;
  terrenoChave?: string;
  /**
   * A IDENTIFICAÇÃO DA MASSA (09/11/2026, *"nos corte habilite exibir/ocultar identificação dos blocos, unidades,
   * posição etc"*): por bloco, cada pavimento (1 = o de baixo) com o nome, a elevação do cadastro e as unidades na
   * planta (a mesma arrumação da planta baixa e do 3D). Ausente = só o que o modelo diz (nomes e "Nº pav").
   */
  pisosDaMassa?: PisosDaMassa | null;
  /** O que escrever na massa — cada um com o seu liga/desliga no Exibir das vistas. Ausente = tudo. */
  exibirNaMassa?: ExibirNaMassa;
  className?: string;
}

const COR_PAREDE = '#e2e8f0';
const COR_TERRENO_NATURAL = '#92400e';
const COR_TERRA = 'rgba(146, 64, 14, 0.08)';
const COR_PLATO = '#1d4ed8';
const COR_PAREDE_BORDA = '#94a3b8';
const COR_CONTORNO = '#0f172a';
const COR_SOLO = '#64748b';
const COR_ABERTURA_BORDA = '#475569';
const COR_COTA = '#2563eb';
const COR_TEXTO = '#334155';
/** Concreto — mais cheio que a alvenaria, a mesma hierarquia da planta baixa. */
const COR_ESTRUTURA = 'rgba(30, 41, 59, 0.55)';
const COR_ESTRUTURA_BORDA = '#1e293b';
/** Fundação — enterrada, então tom terroso e traço oculto. */
const COR_FUNDACAO = 'rgba(120, 53, 15, 0.20)';
const COR_FUNDACAO_BORDA = '#78350f';
/** Telhado — telha cerâmica, e a única família que se desenha como POLÍGONO. */
const COR_TELHADO = 'rgba(154, 52, 18, 0.28)';
/** O que o plano de CORTE atravessa — cheio e escuro, como manda a prancha. */
const COR_CORTE_PAREDE = '#94a3b8';
const COR_CORTE_ESTRUTURA = '#475569';
const COR_CORTE_TELHADO = '#9a3412';
const COR_TELHADO_BORDA = '#9a3412';
/** Escada e rampa: o cinza da pedra, entre a parede e o concreto. */
const COR_ESCADA = 'rgba(100, 116, 139, 0.35)';
const COR_ESCADA_BORDA = '#475569';
const COR_CORTE_ESCADA = '#64748b';
/** Medidas do terreno: corte em vermelho e aterro em azul — a convenção da planta de terraplenagem. */
const COR_MEDIDA_CORTE = '#dc2626';
const COR_MEDIDA_ATERRO = '#2563eb';
const COR_MEDIDA_TALUDE = '#475569';

const ROTULO_ABERTURA: Record<string, string> = {
  door: 'Porta',
  window: 'Janela',
  passage: 'Vão',
  sliding: 'Correr',
};

/**
 * A caixa do que está SENDO DESENHADO — não a do que a projeção conhece.
 *
 * `projetarElevacao` é pura e completa: o `bbox` dela desce até a ponta da
 * estaca, a 9 m abaixo do piso. Está certo, e é o que a exportação usa. Mas com
 * o toggle "Estrutura" DESLIGADO essa caixa passa a enquadrar o que ninguém vê:
 * a edificação encolhe para o alto da tela, sobra um vazio de 9 m embaixo, e a
 * cota de altura anuncia 12,02 m medindo até uma peça apagada.
 *
 * Foi visto na tela em 31/08/2026, ao desligar o toggle. Quem decide o
 * enquadramento é quem sabe o que pintou — a separação de sempre: a função pura
 * deriva tudo, o renderer escolhe o que mostrar.
 */
export function bboxVisivel(proj: ProjecaoElevacao | ProjecaoCorte, comEstrutura: boolean) {
  // No CORTE a caixa já vem certa da projeção — ela mede só a metade que
  // sobrou, e o toggle de estrutura não muda o enquadramento porque a face
  // cortada continua desenhada.
  if ('cortados' in proj) return proj.bbox;
  const pecas = proj.estruturas.filter((e) => !e.degenerada);
  if (comEstrutura && pecas.length > 0) return proj.bbox;

  const solidas = proj.paredes.filter((p) => !p.degenerada);
  // O telhado é SEMPRE desenhado (não tem toggle), então entra sempre na caixa
  // do visível — é ele o ponto mais alto e o mais largo da fachada, e uma caixa
  // só de paredes o cortaria no topo e nos beirais.
  const aguas = (proj.telhados ?? []).filter((a) => !a.degenerada);
  // O guarda-corpo também é sempre desenhado: o do terraço passa da silhueta das paredes (entrega 2, 10/12/2026).
  const guardaCorpos = (proj.guardaCorpos ?? []).flatMap((g) => g.retangulos);
  const visiveis = [...solidas, ...aguas, ...guardaCorpos];
  if (visiveis.length === 0) return proj.bbox;

  return {
    uMin: Math.min(...visiveis.map((p) => p.uMin)),
    uMax: Math.max(...visiveis.map((p) => p.uMax)),
    vMin: proj.linhaDoSolo.v,
    vMax: Math.max(...visiveis.map((p) => p.vMax)),
  };
}

function bboxDaProjecao(proj: ProjecaoElevacao | ProjecaoCorte, comEstrutura: boolean, massa: readonly BlocoNaVista[] = []): BBoxMundo {
  let { uMin, uMax, vMin, vMax } = bboxVisivel(proj, comEstrutura);
  // A MASSA (29/10/2026): com peças, a caixa cresce para caber os blocos; só com blocos, a caixa é a deles.
  if (massa.length > 0) {
    const semPecas =
      proj.paredes.every((p) => p.degenerada) && proj.estruturas.every((e) => e.degenerada) && !('cortados' in proj && proj.cortados.length > 0);
    const mu = [Math.min(...massa.map((b) => b.uMin)), Math.max(...massa.map((b) => b.uMax))];
    const mv = [Math.min(proj.linhaDoSolo.v, ...massa.map((b) => b.vMin)), Math.max(...massa.map((b) => b.vMax))];
    if (semPecas) [uMin, uMax, vMin, vMax] = [mu[0], mu[1], mv[0], mv[1]];
    else [uMin, uMax, vMin, vMax] = [Math.min(uMin, mu[0]), Math.max(uMax, mu[1]), Math.min(vMin, mv[0]), Math.max(vMax, mv[1])];
  }
  // Uma folga de 10% para a edificação não colar nas bordas.
  const folgaU = Math.max(500, (uMax - uMin) * 0.1);
  const folgaV = Math.max(500, (vMax - vMin) * 0.1);
  return {
    minX: uMin - folgaU,
    maxX: uMax + folgaU,
    minY: vMin - folgaV,
    maxY: vMax + folgaV,
  };
}

const metros = (mm: number) => `${(mm / 1000).toFixed(2)} m`;

export default function ElevationCanvas({
  model,
  direcao,
  corte = null,
  levelIds,
  mostrarCotasAltura = false,
  mostrarRotulosEsquadria = false,
  mostrarParedesInternas = false,
  mostrarEstrutura = true,
  mostrarCotasDoTerreno = false,
  mostrarComprimentos = false,
  mostrarRegua = false,
  medindo = false,
  onSairDoMedir,
  enquadrarToken = 0,
  terreno = null,
  terrenoChave = '',
  pisosDaMassa = null,
  exibirNaMassa,
  materiaisPorCodigo,
  className,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** A camada da MEDIDA: por cima, redesenhada a cada movimento sem repintar o corte inteiro. */
  const canvasDaMedidaRef = useRef<HTMLCanvasElement>(null);
  const [medA, setMedA] = useState<PontoDaVista | null>(null);
  const [medB, setMedB] = useState<PontoDaVista | null>(null);
  const [mira, setMira] = useState<ReturnType<typeof encaixarNaVista> | null>(null);
  const apertoRef = useRef<{ x: number; y: number } | null>(null);
  const [tamanho, setTamanho] = useState({ w: 0, h: 0 });

  const chaveNiveis = levelIds ? levelIds.join(',') : 'todos';
  const projecao = useMemo<Projecao>(
    () =>
      // Com a massa (29/10/2026): a MESMA projeção que a prancha e o DXF recebem.
      corte
        ? comMassa(model, projetarCorte(model, { corte, levelIds, terreno }), corte.a, levelIds, pisosDaMassa)
        : comMassa(model, projetarElevacao(model, { direcao, levelIds }), null, levelIds, pisosDaMassa),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, direcao, chaveNiveis, corte?.id, corte?.olharPara, corte?.a.x, corte?.a.y, corte?.b.x, corte?.b.y, terrenoChave, !!terreno, pisosDaMassa],
  );

  // OS BLOCOS DE MASSA (29/10/2026): "coloquei um corte na planta porém a mensagem que recebo é nada para mostrar".
  // No corte, cortados e atrás; na fachada, todos em vista — ver `utils/blueprintMassaNaVista`.
  const massa = useMemo(() => projecao.massa ?? [], [projecao]);
  // Frente 3a, aparência: o QUE pintar em cada esquadria (com a hachura já recortada) sai UMA vez por projeção e
  // biblioteca — não a cada movimento ou zoom, que só redesenham.
  const pinturasDasEsquadrias = useMemo(() => {
    const m = new Map<object, PinturaDaParte[]>();
    for (const o of projecao.aberturas) if (o.partes?.length) m.set(o, pinturasDasPartes(o.partes, o.materiais, materiaisPorCodigo, 'FACHADA'));
    if (ehCorte(projecao)) {
      for (const c of projecao.cortados) for (const v of c.vaos) if (v.perfil?.length) m.set(v, pinturasDasPartes(v.perfil, v.materiais, materiaisPorCodigo, 'CORTE'));
    }
    return m;
  }, [projecao, materiaisPorCodigo]);
  // Guarda-corpo por peças (entrega 2): as pinturas de cada sólido, pela mesma conta do PDF.
  const pinturasDosGuardaCorpos = useMemo<PinturaDoGuardaCorpo[]>(
    () => (projecao.guardaCorpos ?? []).flatMap((g) => pinturasDoGuardaCorpo(g, materiaisPorCodigo, ehCorte(projecao) ? 'CORTE' : 'FACHADA')),
    [projecao, materiaisPorCodigo],
  );
  const verNomesDosBlocos = exibirNaMassa?.blocos ?? true;
  const verUnidades = exibirNaMassa?.unidades ?? true;
  const verPosicao = exibirNaMassa?.posicao ?? true;
  const verPavimentos = exibirNaMassa?.pavimentos ?? true;
  /** As unidades de cada pavimento: as que o corte atravessa, ou as que a fachada mostra (09/11/2026). */
  // A projeção já traz as unidades (`comMassa` com os pavimentos) — a mesma conta da prancha e do DXF.
  const unidadesDaMassa = useMemo(() => (verUnidades ? (projecao.unidadesDaMassa ?? []) : []), [verUnidades, projecao]);

  // As medidas do terreno (níveis, corte/aterro, comprimentos) — puras, só no corte.
  const medidas = useMemo(() => (ehCorte(projecao) ? medidasDoCorte(projecao) : null), [projecao]);

  // Onde o clique de medir encaixa: cantos de parede, vão e estrutura; o que o plano corta;
  // as pontas do perfil e de cada trecho do platô/talude; as marcas de nível. E SOBRE as
  // linhas do terreno, do platô e do piso.
  const encaixes = useMemo(() => {
    const vertices: PontoDaVista[] = [];
    const cantos = (r: { uMin: number; uMax: number; vMin: number; vMax: number }) =>
      vertices.push({ u: r.uMin, v: r.vMin }, { u: r.uMax, v: r.vMin }, { u: r.uMin, v: r.vMax }, { u: r.uMax, v: r.vMax });
    for (const p of projecao.paredes) if (!p.degenerada) cantos(p);
    for (const b of massa) cantos(b);
    for (const o of projecao.aberturas) cantos(o);
    for (const e of projecao.estruturas) if (!e.degenerada) cantos(e);
    const linhas: PontoDaVista[][] = [];
    if (ehCorte(projecao)) {
      for (const c of projecao.cortados) vertices.push(...c.pontos);
      for (const pedaco of projecao.perfilDoTerreno ?? []) if (pedaco.length > 0) vertices.push(pedaco[0], pedaco[pedaco.length - 1]);
      for (const pedaco of projecao.platoNoCorte ?? [])
        pedaco.forEach((q, i) => {
          if (i === 0 || i === pedaco.length - 1 || pedaco[i - 1].trecho !== q.trecho || pedaco[i + 1].trecho !== q.trecho) vertices.push(q);
        });
      linhas.push(...(projecao.perfilDoTerreno ?? []), ...(projecao.platoNoCorte ?? []));
    }
    for (const n of medidas?.niveis ?? []) vertices.push(n);
    const { uMin, uMax } = projecao.bbox;
    linhas.push([{ u: uMin - 1e6, v: projecao.linhaDoSolo.v }, { u: uMax + 1e6, v: projecao.linhaDoSolo.v }]);
    return { vertices, linhas };
  }, [projecao, medidas, massa]);

  // Sair do modo limpa a medida; trocar de vista também (a medida era daquele desenho).
  useEffect(() => {
    setMedA(null);
    setMedB(null);
    setMira(null);
  }, [medindo, projecao]);

  // Esc: limpa a medida em curso; sem medida, sai do modo.
  useEffect(() => {
    if (!medindo) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (medA) {
        setMedA(null);
        setMedB(null);
      } else onSairDoMedir?.();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [medindo, medA, onSairDoMedir]);

  const { vista, setVista, escalaMin, escalaMax, paraTela, paraMundo, enquadrar, registrarTamanho, aoRolar, aoApontarBaixo, aoApontarMover, aoApontarCima } =
    useCanvasVista({ margemPx: 56 });

  // A roda dá zoom sem rolar a página — listener nativo, `passive: false`.
  useRodaNaoPassiva(canvasRef, aoRolar);

  // ── Tamanho ───────────────────────────────────────────────────────────────
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const medir = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setTamanho({ w, h });
      registrarTamanho(w, h);
    };
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    medir();
    return () => ro.disconnect();
  }, [registrarTamanho]);

  // ── Enquadramento: no primeiro tamanho válido, ao trocar de direção/níveis,
  //    e quando o botão "Enquadrar" bumpa o token. ──────────────────────────
  useEffect(() => {
    if (tamanho.w > 0 && tamanho.h > 0) {
      enquadrar(bboxDaProjecao(projecao, mostrarEstrutura, massa), tamanho);
    }
    // `mostrarEstrutura` NA LISTA: ligar e desligar o toggle muda a altura do
    // que está desenhado em 9 m. Sem reenquadrar, a fachada fica minúscula num
    // canto até alguém apertar "Enquadrar".
    //
    // ⚠️ E O CORTE INTEIRO NA LISTA, pela mesma razão — foi o defeito de
    // 06/09/2026. Inverter o lado ESPELHA a projeção: o desenho vai para o outro
    // lado do eixo e some do quadro, sem nada avisar. O usuário relatou "tenho
    // que sair da vista e voltar para o corte aparecer" — sair e voltar remonta
    // o componente, e o primeiro tamanho válido reenquadra.
    //
    // São os MESMOS campos de que a projeção depende, e não `projecao` inteira:
    // assim mover uma parede não puxa a câmera de quem está olhando a fachada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    direcao,
    chaveNiveis,
    tamanho.w,
    tamanho.h,
    enquadrarToken,
    mostrarEstrutura,
    corte?.id,
    corte?.olharPara,
    corte?.a.x,
    corte?.a.y,
    corte?.b.x,
    corte?.b.y,
    // O terreno muda a caixa (um morro sobe 5 m acima do telhado): ligar a
    // camada ou trocar de versão reenquadra, pela mesma razão do corte acima.
    terrenoChave,
    !!terreno,
    // A massa entra na caixa: o bloco que aparece (ou some) reenquadra.
    massa.length,
  ]);

  // ── Desenho ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || tamanho.w === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = tamanho.w * dpr;
    canvas.height = tamanho.h * dpr;
    canvas.style.width = `${tamanho.w}px`;
    canvas.style.height = `${tamanho.h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, tamanho.w, tamanho.h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, tamanho.w, tamanho.h);

    // 0. RÉGUA (13/10/2026): as marcas da faixa VISÍVEL. As linhas de nível vão por baixo
    //    de tudo — fundo de papel milimetrado, não desenho; a régua em si vai por cima, no fim.
    const cotaZeroDaRegua = ehCorte(projecao) ? projecao.cotaZeroM : undefined;
    const regua = mostrarRegua
      ? marcasDaRegua(paraMundo(0, tamanho.h).y, paraMundo(0, 0).y, vista.escala, cotaZeroDaRegua)
      : null;
    if (regua) {
      for (const m of regua.marcas) {
        const y = Math.round(paraTela({ x: 0, y: m.v }).y) + 0.5;
        ctx.strokeStyle = m.principal ? '#e2e8f0' : '#f1f5f9';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(tamanho.w, y);
        ctx.stroke();
      }
    }

    const retangulo = (uMin: number, uMax: number, vMin: number, vMax: number) => {
      const p1 = paraTela({ x: uMin, y: vMax });
      const p2 = paraTela({ x: uMax, y: vMin });
      return { x: p1.x, y: p1.y, w: p2.x - p1.x, h: p2.y - p1.y };
    };

    // 1. Linha do solo — atravessa a tela toda na cota v.
    const solo = paraTela({ x: 0, y: projecao.linhaDoSolo.v });
    ctx.strokeStyle = COR_SOLO;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, solo.y);
    ctx.lineTo(tamanho.w, solo.y);
    ctx.stroke();

    // 1b. Terreno NATURAL — só no corte, só com topografia. Pintado ANTES dos
    //     itens: a hachura de terra é fundo, e por cima dela a fundação continua
    //     visível. A linha do solo (o piso) fica: são duas coisas diferentes, e
    //     a distância entre elas é justamente o que o corte mostra.
    if (ehCorte(projecao) && projecao.perfilDoTerreno && projecao.perfilDoTerreno.length > 0) {
      for (const pedaco of projecao.perfilDoTerreno) {
        if (pedaco.length < 2) continue;
        const pts = pedaco.map((p) => paraTela({ x: p.u, y: p.v }));
        // Terra: do perfil até o fundo da tela.
        ctx.fillStyle = COR_TERRA;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, tamanho.h);
        for (const t of pts) ctx.lineTo(t.x, t.y);
        ctx.lineTo(pts[pts.length - 1].x, tamanho.h);
        ctx.closePath();
        ctx.fill();
        // O perfil.
        ctx.strokeStyle = COR_TERRENO_NATURAL;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const t of pts.slice(1)) ctx.lineTo(t.x, t.y);
        ctx.stroke();
      }
    }

    // 1c. O PLATÔ de terraplenagem — a linha do projeto contra a do terreno.
    //     Tracejada e mais grossa: é intenção, não medida. Onde fica acima do
    //     perfil é aterro; abaixo, corte — e é isso que o corte deve mostrar.
    if (ehCorte(projecao) && projecao.platoNoCorte && projecao.platoNoCorte.length > 0) {
      ctx.save();
      ctx.strokeStyle = COR_PLATO;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 4]);
      for (const pedaco of projecao.platoNoCorte) {
        if (pedaco.length < 2) continue;
        const pts = pedaco.map((p) => paraTela({ x: p.u, y: p.v }));
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const t of pts.slice(1)) ctx.lineTo(t.x, t.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 1d. A MASSA (29/10/2026): cada bloco um retângulo com as linhas dos pavimentos, de trás para a frente. O que o
    //     plano ATRAVESSA sai cheio na cor do uso e com o traço grosso (é o corte); o que está atrás, claro e fino (é
    //     vista); o subsolo, tracejado. O nome no alto, por dentro — em cima, o da garagem cairia na base da torre.
    for (const b of massa) {
      const p1 = paraTela({ x: b.uMin, y: b.vMax });
      const p2 = paraTela({ x: b.uMax, y: b.vMin });
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const w = Math.abs(p2.x - p1.x);
      const h = Math.abs(p2.y - p1.y);
      const destaque = DESTAQUE_DO_USO[b.uso as UsoDoBloco] ?? '#334155';
      ctx.save();
      ctx.fillStyle = b.cortado ? tomClaro(destaque, 0.55) : (COR_DO_USO_DO_BLOCO[b.uso as UsoDoBloco] ?? '#e2e8f0');
      ctx.globalAlpha = b.cortado ? 1 : 0.5;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = b.cortado ? destaque : '#64748b';
      ctx.lineWidth = 1;
      for (const v of b.pisos) {
        const yy = Math.round(paraTela({ x: 0, y: v }).y) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, yy);
        ctx.lineTo(x + w, yy);
        ctx.stroke();
      }
      ctx.strokeStyle = b.cortado ? '#0f172a' : '#334155';
      ctx.lineWidth = b.cortado ? 2.2 : 1.2;
      if (b.enterrado) ctx.setLineDash([6, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
      if (verNomesDosBlocos && w > 60 && h > 18 && nomeDoBlocoAVista(massa, b)) {
        ctx.fillStyle = '#0f172a';
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(b.nome, x + w / 2, y + 4, w - 8);
      }
      ctx.restore();
    }

    // 1e. AS UNIDADES (09/11/2026): a divisa de cada trecho de unidade no pavimento (tracejada) e o número — com a
    //     Posição do cadastro ao lado quando ligada e quando cabe; se não cabe, só o número; nem isso, nada.
    for (const u of unidadesDaMassa) {
      const p1 = paraTela({ x: u.uMin, y: u.vMax });
      const p2 = paraTela({ x: u.uMax, y: u.vMin });
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const w = Math.abs(p2.x - p1.x);
      const h = Math.abs(p2.y - p1.y);
      ctx.save();
      ctx.strokeStyle = u.cortada ? '#1e293b' : '#64748b';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, y);
      ctx.lineTo(Math.round(x) + 0.5, y + h);
      ctx.moveTo(Math.round(x + w) + 0.5, y);
      ctx.lineTo(Math.round(x + w) + 0.5, y + h);
      ctx.stroke();
      ctx.setLineDash([]);
      if (h > 13) {
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0f172a';
        const texto = textosDaUnidade(u, verPosicao).find((t) => ctx.measureText(t).width + 6 <= w);
        if (texto) ctx.fillText(texto, x + w / 2, y + h / 2 + (verNomesDosBlocos ? 4 : 0));
      }
      ctx.restore();
    }

    // 1f. OS PAVIMENTOS (09/11/2026): "nome +elevação" de cada pavimento ao lado do bloco — por fora, à esquerda do
    //     bloco que encosta na borda esquerda do conjunto e à direita do que encosta na direita; o do meio, por dentro.
    if (verPavimentos && massa.length > 0) {
      ctx.save();
      ctx.font = '500 11px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#334155';
      for (const r of rotulosDosPavimentos(massa)) {
        const t = paraTela({ x: r.u, y: r.v });
        if (r.lado === 'INICIO') {
          ctx.textAlign = 'right';
          ctx.fillText(r.texto, t.x - 6, t.y);
        } else if (r.lado === 'FIM') {
          ctx.textAlign = 'left';
          ctx.fillText(r.texto, t.x + 6, t.y);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText(r.texto, t.x + 4, t.y);
        }
      }
      ctx.restore();
    }

    // 2. TUDO NUMA PASSADA SÓ, DO FUNDO PARA A FRENTE.
    //
    // ─── O QUE ISTO CONSERTA ────────────────────────────────────────────────
    //
    // Antes eram três passes independentes: todas as paredes, depois todas as
    // estruturas, depois todas as aberturas. Como cada passe reordenava a
    // profundidade do zero, o que era desenhado depois cobria o que estava na
    // frente — o oposto do que a vista mostra. Três defeitos vinham daí:
    //
    //  1. O VÃO DA PAREDE DO FUNDO furava a parede da frente. Uma janela dos
    //     fundos aparecia como um buraco branco no meio da fachada da frente,
    //     numa parede que não tem janela nenhuma.
    //  2. A PORTA DE PAREDE INTERNA continuava desenhada com "Paredes internas"
    //     DESLIGADO. A parede sumia; o vão dela ficava flutuando na fachada.
    //  3. A viga ATRÁS de uma parede aparecia por cima dela.
    //
    // Não é remoção de linha oculta de verdade — ninguém recorta aresta contra
    // superfície aqui. É o algoritmo do pintor feito direito: como tudo é
    // opaco, ordenar uma vez só e pintar em ordem dá o mesmo resultado visível,
    // por uma fração do custo. O que continua fora é o caso que exige recorte:
    // peça que atravessa parcialmente outra.
    //
    // A ABERTURA VAI COLADA NA PAREDE QUE A HOSPEDA, e não como item próprio:
    // ela é um furo naquela parede, não um objeto no espaço. Solta na ordenação,
    // um empate de profundidade poderia pô-la antes da própria parede — e o
    // furo sumiria sob o preenchimento dela.
    type ItemDaVista = { profundidade: number; pintar: () => void };
    const itens: ItemDaVista[] = [];

    for (const p of projecao.paredes) {
      if (p.degenerada) continue;
      if (!mostrarParedesInternas && !p.ehContorno) continue;
      const vaos = projecao.aberturas.filter((o) => o.wallId === p.wallId);
      itens.push({
        profundidade: p.profundidade,
        pintar: () => {
          const r = retangulo(p.uMin, p.uMax, p.vMin, p.vMax);
          ctx.fillStyle = COR_PAREDE;
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.strokeStyle = COR_PAREDE_BORDA;
          ctx.lineWidth = 1;
          ctx.strokeRect(r.x, r.y, r.w, r.h);
          // Modelos de parede: o padrão de superfície da camada da face (a mesma conta do PDF), sob os vãos.
          const face = pinturaDaFaceDaParede(p, materiaisPorCodigo);
          if (face) pintarPartesNaTela(ctx, [face], retangulo, paraTela);

          for (const o of vaos) {
            const rv = retangulo(o.uMin, o.uMax, o.vMin, o.vMax);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(rv.x, rv.y, rv.w, rv.h);
            ctx.strokeStyle = COR_ABERTURA_BORDA;
            ctx.lineWidth = 1.25;
            ctx.strokeRect(rv.x, rv.y, rv.w, rv.h);
            // Frente 3a: as partes pelo material (a mesma conta do PDF), sob o símbolo das folhas.
            pintarPartesNaTela(ctx, pinturasDasEsquadrias.get(o) ?? [], retangulo, paraTela);
            // F8: as folhas e a bandeira por dentro do vão (a mesma conta do PDF e do DXF).
            for (const s of simboloDaElevacao(o)) {
              const p = paraTela({ x: s.a.u, y: s.a.v });
              const q = paraTela({ x: s.b.u, y: s.b.v });
              ctx.save();
              ctx.lineWidth = 1;
              if (s.tracejado) ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(q.x, q.y);
              ctx.stroke();
              ctx.restore();
            }

            if (mostrarRotulosEsquadria && Math.abs(rv.w) > 28 && Math.abs(rv.h) > 16) {
              ctx.fillStyle = COR_TEXTO;
              ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(ROTULO_ABERTURA[o.kind] ?? o.kind, rv.x + rv.w / 2, rv.y + rv.h / 2);
            }
          }
        },
      });
    }

    if (mostrarEstrutura) {
      for (const e of projecao.estruturas) {
        if (e.degenerada) continue;
        itens.push({
          profundidade: e.profundidade,
          pintar: () => {
            const r = retangulo(e.uMin, e.uMax, e.vMin, e.vMax);
            ctx.fillStyle = e.enterrada ? COR_FUNDACAO : COR_ESTRUTURA;
            ctx.fillRect(r.x, r.y, r.w, r.h);
            ctx.strokeStyle = e.enterrada ? COR_FUNDACAO_BORDA : COR_ESTRUTURA_BORDA;
            ctx.lineWidth = 1.25;
            // Abaixo do piso = oculto, e oculto se desenha tracejado. É a mesma
            // convenção que a planta baixa usa para a fundação.
            ctx.setLineDash(e.enterrada ? [6, 4] : []);
            ctx.strokeRect(r.x, r.y, r.w, r.h);
            ctx.setLineDash([]);

            if (e.rotulo && Math.abs(r.w) > 24 && Math.abs(r.h) > 14) {
              ctx.fillStyle = '#ffffff';
              ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(e.rotulo, r.x + r.w / 2, r.y + r.h / 2);
            }
          },
        });
      }
    }

    // TELHADO: o único item que é POLÍGONO. `retangulo()` não serve — a água é
    // inclinada, e o retângulo envolvente desenharia um bloco onde a fachada
    // mostra a rampa. Os vértices vêm na ordem da água, então o caminho fecha
    // sozinho. Sem toggle: cobertura não é "detalhe" que se esconde.
    for (const a of projecao.telhados ?? []) {
      if (a.degenerada) continue;
      itens.push({
        profundidade: a.profundidade,
        pintar: () => {
          ctx.beginPath();
          a.pontos.forEach((p, i) => {
            const t = paraTela({ x: p.u, y: p.v });
            if (i === 0) ctx.moveTo(t.x, t.y);
            else ctx.lineTo(t.x, t.y);
          });
          ctx.closePath();
          ctx.fillStyle = COR_TELHADO;
          ctx.fill();
          ctx.strokeStyle = COR_TELHADO_BORDA;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        },
      });
    }

    // ESCADA E RAMPA: uma silhueta por fatia, pintadas na ordem de subida. É
    // essa sobreposição que desenha o serrote na vista lateral sem que ninguém
    // o tenha traçado — ver `EscadaElevacao`.
    for (const e of projecao.escadas ?? []) {
      if (e.degenerada) continue;
      itens.push({
        profundidade: e.profundidade,
        pintar: () => {
          for (const fatia of e.fatias) {
            if (fatia.length < 3) continue;
            ctx.beginPath();
            fatia.forEach((p, i) => {
              const t = paraTela({ x: p.u, y: p.v });
              if (i === 0) ctx.moveTo(t.x, t.y);
              else ctx.lineTo(t.x, t.y);
            });
            ctx.closePath();
            ctx.fillStyle = COR_ESCADA;
            ctx.fill();
            ctx.strokeStyle = COR_ESCADA_BORDA;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        },
      });
    }

    // GUARDA-CORPO (entrega 2): cada sólido na fila com a própria profundidade — à frente da parede, cobre a parede.
    // A seção (cortado) vai por cima de tudo, logo depois das faces cortadas.
    for (const p of pinturasDosGuardaCorpos) {
      if (p.cortado) continue;
      itens.push({ profundidade: p.profundidade, pintar: () => pintarPartesNaTela(ctx, [p], retangulo, paraTela) });
    }

    // Fundo primeiro. `profundidade` é `dot(centro, direçãoDeVisão)`, então
    // MAIOR = mais longe de quem olha.
    itens.sort((a, b) => b.profundidade - a.profundidade);
    for (const i of itens) i.pintar();

    // ── O QUE O PLANO CORTA — por cima de TUDO, sem entrar na ordenação ─────
    //
    // A face cortada está, por definição, à frente de tudo o que a vista mostra:
    // ela É o plano, e o que sobrou está atrás dele. Entrar na fila de
    // profundidade seria pedir a um empate que decidisse o que já está decidido.
    //
    // O TRAÇO É GROSSO, e isso não é enfeite: numa prancha é a espessura da
    // linha que distingue o que foi cortado do que é vista, e sem ela o corte
    // se lê como uma elevação com paredes a mais.
    if (ehCorte(projecao)) {
      for (const c of projecao.cortados) {
        const tela = c.pontos.map((p) => paraTela({ x: p.u, y: p.v }));
        ctx.beginPath();
        tela.forEach((t, i) => (i === 0 ? ctx.moveTo(t.x, t.y) : ctx.lineTo(t.x, t.y)));
        ctx.closePath();
        ctx.fillStyle =
          c.familia === 'TELHADO'
            ? COR_CORTE_TELHADO
            : c.familia === 'ESTRUTURA'
              ? COR_CORTE_ESTRUTURA
              : c.familia === 'ESCADA'
                ? COR_CORTE_ESCADA
                // A instalação cortada sai na COR DA DISCIPLINA — é o único
                // jeito de distinguir quatro redes na mesma seção.
                : c.familia === 'REDE'
                  ? (COR_DA_DISCIPLINA[c.disciplina as keyof typeof COR_DA_DISCIPLINA] ?? '#64748b')
                  : COR_CORTE_PAREDE;
        ctx.fill();
        ctx.strokeStyle = COR_CONTORNO;
        ctx.lineWidth = 2;
        ctx.setLineDash(c.enterrada ? [6, 4] : []);
        ctx.stroke();
        ctx.setLineDash([]);

        // O vão do que foi cortado: branco por cima, com moldura fina. É o que
        // faz a porta atravessada aparecer — e é por isso que se escolhe onde
        // passar a linha de corte.
        for (const v of c.vaos) {
          const p1 = paraTela({ x: v.uMin, y: v.vMax });
          const p2 = paraTela({ x: v.uMax, y: v.vMin });
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
          ctx.strokeStyle = COR_ABERTURA_BORDA;
          ctx.lineWidth = 1.25;
          ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
          // Frente 3a: o PERFIL CORTADO da esquadria (a mesma conta do PDF).
          pintarPartesNaTela(ctx, pinturasDasEsquadrias.get(v) ?? [], retangulo, paraTela);
        }
      }
      pintarPartesNaTela(ctx, pinturasDosGuardaCorpos.filter((p) => p.cortado), retangulo, paraTela);
    }

    // 2b. INSTALAÇÃO ATRÁS DO PLANO — linha fina na cor da disciplina.
    //
    // ⚠️ Linha, e não corpo: na vista o cano está quase sempre DENTRO da parede,
    // e um retângulo cheio o faria parecer aplicado por fora. Nem elevação nem
    // corte fazem linha oculta, então desenhar volume aqui afirmaria uma
    // profundidade que o desenho não sabe.
    for (const r of projecao.redes ?? []) {
      if (r.degenerada) continue;
      const p1 = paraTela({ x: r.a.u, y: r.a.v });
      const p2 = paraTela({ x: r.b.u, y: r.b.v });
      ctx.strokeStyle = COR_DA_DISCIPLINA[r.disciplina as keyof typeof COR_DA_DISCIPLINA] ?? '#64748b';
      ctx.lineWidth = 1.5;
      // Esgoto tracejado, a mesma convenção da planta.
      ctx.setLineDash(r.disciplina === 'ESGOTO' ? [6, 3] : []);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 2c. F8 (10/10/2026): EQUIPAMENTOS e TERMINAIS DE AR da climatização no plano ou atrás
    // dele — a caixa vista no plano (contorno, não corpo: a mesma razão das instalações) e a sigla.
    if (ehCorte(projecao)) {
      for (const p of projecao.pecasDeClimatizacao ?? []) {
        if (!p.larguraMm || !p.alturaMm) continue;
        const cor = COR_DA_DISCIPLINA[p.disciplina as keyof typeof COR_DA_DISCIPLINA] ?? '#64748b';
        const r = retangulo(p.u - p.larguraMm / 2, p.u + p.larguraMm / 2, p.v - p.alturaMm / 2, p.v + p.alturaMm / 2);
        ctx.strokeStyle = cor;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([]);
        ctx.strokeRect(r.x, r.y, r.w, r.h);
        ctx.fillStyle = cor;
        ctx.font = '10px sans-serif';
        ctx.fillText(FICHA_DO_PONTO_HIDRAULICO[p.tipo].sigla, r.x + r.w + 3, r.y + 10);
      }
    }

    // 3. Contorno externo do nível — traço forte, POR CIMA de tudo.
    //
    // Continua sendo passe próprio, e isso é deliberado: ele existe para esconder
    // as costuras de junção em T/L entre paredes da MESMA profundidade, onde não
    // há ordem que resolva. Pagar por isso uma linha de contorno que aparece
    // sobre uma parede da frente é mais barato do que a fachada sair costurada.
    ctx.strokeStyle = COR_CONTORNO;
    ctx.lineWidth = 2;
    for (const p of projecao.paredes) {
      if (p.degenerada || !p.ehContorno) continue;
      const r = retangulo(p.uMin, p.uMax, p.vMin, p.vMax);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }

    // 5. Cotas de altura — uma cadeia vertical à esquerda da edificação.
    if (mostrarCotasAltura && projecao.paredes.some((p) => !p.degenerada)) {
      // A MESMA caixa que enquadrou. A cota mede o que se vê — anunciar 12,02 m
      // com a fundação escondida seria cotar uma peça apagada.
      const bb = bboxVisivel(projecao, mostrarEstrutura);
      const xCota = paraTela({ x: bb.uMin, y: 0 }).x - 18;
      const yBase = paraTela({ x: 0, y: bb.vMin }).y;
      const yTopo = paraTela({ x: 0, y: bb.vMax }).y;
      ctx.strokeStyle = COR_COTA;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(xCota, yBase);
      ctx.lineTo(xCota, yTopo);
      ctx.moveTo(xCota - 4, yBase);
      ctx.lineTo(xCota + 4, yBase);
      ctx.moveTo(xCota - 4, yTopo);
      ctx.lineTo(xCota + 4, yTopo);
      ctx.stroke();

      ctx.save();
      ctx.translate(xCota - 6, (yBase + yTopo) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = COR_COTA;
      ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(metros(bb.vMax - bb.vMin), 0, 0);
      ctx.restore();
    }

    // 6. MEDIDAS DO TERRENO (13/10/2026) — a conta é `medidasDoCorte`; aqui só se pinta.
    //
    // Rótulo com halo branco (lê sobre a terra e sobre as linhas) e SEM sobreposição: o
    // que cairia sobre um rótulo já posto é pulado — a ordem de pintura é a de importância
    // (corte/aterro, talude, níveis, comprimentos).
    if (medidas && (mostrarCotasDoTerreno || mostrarComprimentos)) {
      const ocupados: { x: number; y: number; w: number; h: number }[] = [];
      const rotulo = (
        texto: string,
        x: number,
        y: number,
        cor: string,
        alinhar: CanvasTextAlign = 'center',
        base: CanvasTextBaseline = 'bottom',
        peso = '',
      ): boolean => {
        ctx.font = `${peso}11px ui-sans-serif, system-ui, sans-serif`;
        const w = ctx.measureText(texto).width;
        const h = 13;
        const x0 = alinhar === 'center' ? x - w / 2 : alinhar === 'right' || alinhar === 'end' ? x - w : x;
        const y0 = base === 'bottom' || base === 'alphabetic' ? y - h : base === 'middle' ? y - h / 2 : y;
        const caixa = { x: x0 - 2, y: y0 - 1, w: w + 4, h: h + 2 };
        if (ocupados.some((o) => caixa.x < o.x + o.w && o.x < caixa.x + caixa.w && caixa.y < o.y + o.h && o.y < caixa.y + caixa.h)) return false;
        ocupados.push(caixa);
        ctx.save();
        ctx.textAlign = alinhar;
        ctx.textBaseline = base;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.strokeText(texto, x, y);
        ctx.fillStyle = cor;
        ctx.fillText(texto, x, y);
        ctx.restore();
        return true;
      };
      const traco = (pts: [number, number][], cor: string, largura = 1) => {
        ctx.save();
        ctx.strokeStyle = cor;
        ctx.lineWidth = largura;
        ctx.setLineDash([]);
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.stroke();
        ctx.restore();
      };

      if (mostrarCotasDoTerreno) {
        // 2 · Cotas verticais: o maior corte, o maior aterro, a altura de cada talude e muro.
        for (const c of medidas.verticais) {
          const de = paraTela({ x: c.u, y: c.vDe });
          const ate = paraTela({ x: c.u, y: c.vAte });
          if (Math.abs(de.y - ate.y) < 8) continue;
          const cor = c.tipo === 'CORTE' ? COR_MEDIDA_CORTE : c.tipo === 'ATERRO' ? COR_MEDIDA_ATERRO : c.tipo === 'MURO' ? COR_FUNDACAO_BORDA : COR_MEDIDA_TALUDE;
          traco([[de.x, de.y], [ate.x, ate.y]], cor, c.tipo === 'CORTE' || c.tipo === 'ATERRO' ? 1.5 : 1);
          traco([[de.x - 4, de.y], [de.x + 4, de.y]], cor);
          traco([[ate.x - 4, ate.y], [ate.x + 4, ate.y]], cor);
          const meio = (de.y + ate.y) / 2;
          // À direita da linha; se não couber, à esquerda.
          if (!rotulo(c.rotulo, de.x + 6, meio, cor, 'left', 'middle', c.tipo === 'CORTE' || c.tipo === 'ATERRO' ? '600 ' : '')) rotulo(c.rotulo, de.x - 6, meio, cor, 'right', 'middle');
        }
        // 1 · Níveis: o triângulo com a ponta na linha e a cota em cima.
        for (const n of medidas.niveis) {
          const t = paraTela({ x: n.u, y: n.v });
          const cor = n.tipo === 'TERRENO' ? COR_TERRENO_NATURAL : n.tipo === 'PLATO' ? COR_PLATO : COR_SOLO;
          if (!rotulo(n.rotulo, t.x, t.y - 11, cor)) continue;
          ctx.save();
          ctx.fillStyle = cor;
          ctx.beginPath();
          ctx.moveTo(t.x, t.y);
          ctx.lineTo(t.x - 5, t.y - 8);
          ctx.lineTo(t.x + 5, t.y - 8);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // 3 · Comprimentos: duas linhas de cota abaixo do ponto mais baixo desenhado —
      //     os trechos do projeto (talude, platô) e, embaixo, o perfil inteiro. Presas à
      //     tela: com o desenho no pé do quadro, sobem até caber.
      if (mostrarComprimentos && medidas.vMinimo !== null && medidas.horizontais.length > 0) {
        const yBaixo = paraTela({ x: 0, y: medidas.vMinimo }).y;
        const y0 = Math.min(yBaixo + 30, tamanho.h - 44);
        for (const c of medidas.horizontais) {
          const y = y0 + c.linha * 26;
          const a = paraTela({ x: c.uDe, y: 0 }).x;
          const b = paraTela({ x: c.uAte, y: 0 }).x;
          if (Math.abs(b - a) < 6) continue;
          const cor = c.tipo === 'PLATO' ? COR_PLATO : c.tipo === 'TALUDE' ? COR_MEDIDA_TALUDE : COR_TERRENO_NATURAL;
          traco([[a, y], [b, y]], cor);
          traco([[a, y - 5], [a, y + 5]], cor);
          traco([[b, y - 5], [b, y + 5]], cor);
          // O texto só se couber entre os dois traços — senão a cota fica só desenhada.
          ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
          if (ctx.measureText(c.rotulo).width + 6 <= Math.abs(b - a)) rotulo(c.rotulo, (a + b) / 2, y - 3, cor);
        }
      }
    }

    // 7. A RÉGUA por cima, colada à esquerda, e a ESCALA GRÁFICA no canto inferior direito.
    if (regua) {
      const largura = 52;
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillRect(0, 0, largura, tamanho.h);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(largura - 0.5, 0);
      ctx.lineTo(largura - 0.5, tamanho.h);
      ctx.stroke();
      ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const m of regua.marcas) {
        const y = Math.round(paraTela({ x: 0, y: m.v }).y) + 0.5;
        if (y < 6 || y > tamanho.h - 6) continue;
        ctx.strokeStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(largura - (m.principal ? 10 : 5), y);
        ctx.lineTo(largura, y);
        ctx.stroke();
        ctx.fillStyle = m.principal ? '#0f172a' : '#64748b';
        ctx.fillText(m.rotulo, largura - 13, y);
      }
      // O que a régua mede — cota absoluta ou altura relativa.
      ctx.fillStyle = '#475569';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(cotaZeroDaRegua !== undefined ? 'cota (m)' : 'altura (m)', 4, 4);

      const e = escalaGrafica(vista.escala);
      const x1 = tamanho.w - 24;
      const x0 = x1 - e.px;
      const y = tamanho.h - 18;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x0, y, e.px / 2, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x0 + e.px / 2, y, e.px / 2, 5);
      ctx.strokeStyle = '#0f172a';
      ctx.strokeRect(x0 + 0.5, y + 0.5, e.px - 1, 5);
      ctx.fillStyle = '#0f172a';
      ctx.textBaseline = 'bottom';
      ctx.textAlign = 'center';
      ctx.fillText('0', x0, y - 2);
      ctx.fillText(e.rotulo, x1, y - 2);
      ctx.restore();
    }
  }, [
    projecao,
    pinturasDasEsquadrias,
    pinturasDosGuardaCorpos,
    materiaisPorCodigo,
    massa,
    unidadesDaMassa,
    verNomesDosBlocos,
    verPosicao,
    verPavimentos,
    vista,
    tamanho,
    paraTela,
    mostrarParedesInternas,
    mostrarRotulosEsquadria,
    mostrarCotasAltura,
    mostrarEstrutura,
    medidas,
    mostrarCotasDoTerreno,
    mostrarComprimentos,
    mostrarRegua,
    paraMundo,
  ]);

  // ── A camada da medida ────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasDaMedidaRef.current;
    if (!canvas || tamanho.w === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = tamanho.w * dpr;
    canvas.height = tamanho.h * dpr;
    canvas.style.width = `${tamanho.w}px`;
    canvas.style.height = `${tamanho.h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, tamanho.w, tamanho.h);
    if (!medindo) return;
    const COR = '#7c3aed';
    const texto = (t: string, x: number, y: number, alinhar: CanvasTextAlign, base: CanvasTextBaseline, peso = '') => {
      ctx.save();
      ctx.font = `${peso}12px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = alinhar;
      ctx.textBaseline = base;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeText(t, x, y);
      ctx.fillStyle = COR;
      ctx.fillText(t, x, y);
      ctx.restore();
    };
    const ponto = (p: PontoDaVista) => {
      const t = paraTela({ x: p.u, y: p.v });
      ctx.fillStyle = COR;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      return t;
    };
    // O encaixe sob o mouse: quadrado no vértice, losango sobre a linha.
    if (mira && mira.tipo !== 'LIVRE') {
      const t = paraTela({ x: mira.ponto.u, y: mira.ponto.v });
      ctx.strokeStyle = COR;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (mira.tipo === 'VERTICE') ctx.rect(t.x - 5, t.y - 5, 10, 10);
      else {
        ctx.moveTo(t.x, t.y - 6);
        ctx.lineTo(t.x + 6, t.y);
        ctx.lineTo(t.x, t.y + 6);
        ctx.lineTo(t.x - 6, t.y);
        ctx.closePath();
      }
      ctx.stroke();
    }
    if (!medA) return;
    const b = medB ?? mira?.ponto;
    const ta = ponto(medA);
    if (!b) return;
    const tb = ponto(b);
    const cotaZero = ehCorte(projecao) ? projecao.cotaZeroM : undefined;
    const m = medicaoNaVista(medA, b, cotaZero);
    // Os catetos tracejados (o triângulo da medida) e a inclinada cheia.
    ctx.save();
    ctx.strokeStyle = COR;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(ta.x, ta.y);
    ctx.lineTo(tb.x, ta.y);
    ctx.lineTo(tb.x, tb.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ta.x, ta.y);
    ctx.lineTo(tb.x, tb.y);
    ctx.stroke();
    ctx.restore();
    if (m.horizontalMm > 0 && m.verticalMm > 0) {
      texto(m.rotuloHorizontal, (ta.x + tb.x) / 2, ta.y + (tb.y < ta.y ? 4 : -4), 'center', tb.y < ta.y ? 'top' : 'bottom');
      texto(m.rotuloVertical, tb.x + (tb.x >= ta.x ? 6 : -6), (ta.y + tb.y) / 2, tb.x >= ta.x ? 'left' : 'right', 'middle');
    }
    // A inclinada, do lado de fora do triângulo.
    const mx = (ta.x + tb.x) / 2;
    const my = (ta.y + tb.y) / 2;
    texto(m.rotuloDistancia, mx + (tb.x >= ta.x ? -8 : 8), my + (tb.y < ta.y ? -8 : 8), tb.x >= ta.x ? 'right' : 'left', tb.y < ta.y ? 'bottom' : 'top', '600 ');
    if (m.rotuloCotaA) texto(m.rotuloCotaA, ta.x, ta.y - 8, 'center', 'bottom');
    if (m.rotuloCotaB) texto(m.rotuloCotaB, tb.x, tb.y - 8, 'center', 'bottom');
  }, [medindo, medA, medB, mira, vista, tamanho, paraTela, projecao]);

  const pontoDoEvento = (e: EventoDePonteiro<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = paraMundo(e.clientX - r.left, e.clientY - r.top);
    return encaixarNaVista({ u: w.x, v: w.y }, encaixes.vertices, encaixes.linhas, 10 / vista.escala);
  };

  // "Vazio" tem de contar a estrutura também: uma planta de fôrmas — só pilares
  // e vigas, sem parede nenhuma — mostrava o aviso "desenhe paredes" com o
  // esqueleto inteiro desenhado atrás dele.
  //
  // E o TERRENO também (10/09/2026): um estudo só com o lote e a topografia
  // gerada — o caso de quem estuda a implantação antes de desenhar a casa —
  // mostrava "desenhe paredes" por cima do perfil do terreno já desenhado. Foi
  // visto dirigindo a produção, não no harness, que tinha casa.
  const temPerfilDoTerreno =
    ehCorte(projecao) && (projecao.perfilDoTerreno ?? []).some((pedaco) => pedaco.length >= 2);
  // E a MASSA (29/10/2026): o estudo de massa é só blocos, e o corte deles dizia "desenhe paredes".
  const vazio =
    projecao.paredes.every((p) => p.degenerada) &&
    projecao.estruturas.every((e) => e.degenerada) &&
    !temPerfilDoTerreno &&
    massa.length === 0;

  // O DEDO (tablet, 11/12/2026): um dedo é o mouse (arrastar move a vista, tocar
  // mede); dois dedos são pinça/mover. Ver `useToqueNoDesenho`.
  const toque = useToqueNoDesenho<HTMLCanvasElement>({
    vista,
    setVista,
    escalaMin,
    escalaMax,
    aoApertar: (e) => {
      apertoRef.current = { x: e.clientX, y: e.clientY };
      aoApontarBaixo(e);
    },
    aoMover: (e) => {
      aoApontarMover(e);
      if (medindo) setMira(pontoDoEvento(e));
    },
    aoSoltar: (e) => {
      aoApontarCima(e);
      const a = apertoRef.current;
      apertoRef.current = null;
      // Medir é CLIQUE (o ponteiro quase não andou); arrastar continua sendo mover a vista.
      if (!medindo || e.button !== 0 || !a || Math.hypot(e.clientX - a.x, e.clientY - a.y) >= 4) return;
      const p = pontoDoEvento(e).ponto;
      if (!medA || medB) {
        setMedA(p);
        setMedB(null);
      } else setMedB(p);
    },
  });

  return (
    <div ref={containerRef} className={`relative h-full w-full bg-white ${className ?? ''}`}>
      <canvas
        ref={canvasRef}
        className={`block h-full w-full touch-none ${medindo ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
        onPointerDown={toque.onPointerDown}
        onPointerMove={toque.onPointerMove}
        onPointerUp={toque.onPointerUp}
        onPointerCancel={toque.onPointerCancel}
        onPointerLeave={(e) => {
          // O dedo sai da tela DEPOIS de soltar: o gesto já terminou (e soltar a
          // captura de um ponteiro que não existe mais lança `NotFoundError`).
          if (e.pointerType !== 'touch') aoApontarCima(e);
          setMira(null);
        }}
      />
      <canvas ref={canvasDaMedidaRef} className="pointer-events-none absolute inset-0" aria-hidden />
      {medindo && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-slate-200 bg-white/90 px-3 py-1.5 text-xs text-slate-600 shadow-sm">
          {medA && !medB ? 'Clique o segundo ponto' : 'Clique dois pontos para medir'} — encaixa em cantos, no platô e no terreno · arraste move a vista · Esc {medA ? 'limpa' : 'sai'}
        </div>
      )}
      {vazio && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-500">
            Nada para mostrar nesta vista — desenhe paredes na planta baixa.
          </p>
        </div>
      )}
    </div>
  );
}
