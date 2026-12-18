/**
 * RF-125 — exportação com escala, legenda, versão e aviso de finalidade.
 *
 * ─── A ESCALA É O REQUISITO, NÃO UM ENFEITE ─────────────────────────────────
 *
 * 1:100 quer dizer que 1 metro real mede 10 mm no papel. Alguém vai imprimir
 * esta folha e medir com escalímetro. Se o desenho for encolhido para caber e a
 * legenda continuar dizendo 1:100, o papel MENTE — e o erro só aparece na obra.
 *
 * Por isso a escala é ENTRADA, nunca resultado. Quando o desenho não cabe, a
 * função não ajusta em silêncio: recusa e informa qual escala caberia. Ajustar
 * para caber é justamente o que transforma um desenho técnico em ilustração.
 *
 * ─── DESENHAR UMA VEZ SÓ ────────────────────────────────────────────────────
 *
 * O desenho é escrito contra a interface `Desenhista`, em MILÍMETROS DE PAPEL.
 * Três implementações: canvas (PNG), jsPDF (PDF) e uma que só grava as chamadas
 * — é ela que torna a exportação testável sem comparar pixel, que é o tipo de
 * teste que ninguém mantém.
 *
 * Este NÃO é o renderizador da tela, de propósito. Tela e papel têm exigências
 * diferentes: a tela tem grade, seleção e cor de destaque; o papel tem traço
 * preto, espessura em milímetros e carimbo. Reaproveitar um no outro obrigaria
 * os dois a carregar condicional do outro.
 */

import { rotuloDaRevisao, sufixoDaRevisao, type RevisaoExportada } from './blueprintRevisao';
import { desenharListaDeMateriaisIncendio } from './blueprintListaDeMateriaisIncendio';
import { desenharDetalhesDeIncendio, detalhesDoModelo, isometricoDeIncendio } from './blueprintDetalhesIncendio';
import { calculoDoEstudo, desenharFolhaDePressoes } from './blueprintPlanilhaDePressoes';
import { desenharIncendio, desenharLegendaDeIncendio } from './blueprintPranchaIncendio';
import { desenharClimatizacao, desenharLegendaDeClimatizacao } from './blueprintPranchaClimatizacao';
import { desenharDetalhesDeClimatizacao, detalhesDeClimatizacao, isometricoDeClimatizacao } from './blueprintDetalhesClimatizacao';
import { desenharListaDeMateriaisClimatizacao, materiaisDeClimatizacao } from './blueprintMateriaisClimatizacao';
import { HIPOTESES_CLIMATIZACAO_PADRAO } from './blueprintClimatizacao';
import { classificarEdificacao, exigenciasDaEdificacao } from './blueprintIncendioClassificacao';
import { COR_DA_DISCIPLINA } from './blueprintRede';
import { colunasDoModelo, desenharEsquemaVertical, nomesDasColunas } from './blueprintEsquemaVertical';
import { desenharIsometrico, desenharIsometricos, isometricosDoModelo } from './blueprintIsometricoPrancha';
import { FICHA_DO_PONTO_HIDRAULICO } from './blueprintHidraulica';
import { desenharHidrossanitaria, desenharLegendaHidro, type RedeDaPrancha } from './blueprintPranchaHidro';
import type { Anotacao, BlueprintModel, Componente, Point, Wall } from './blueprintKernel';
import { anotacoesNaOrdem, linhasDaRegiao } from './blueprintAnotacoes';
import { contornoDaNuvem, cotaAngularDesenhada, cotaLinearDesenhada, dataDaRevisaoBr, linhasDaHachura, pontaDaSeta, posicaoDaEtiquetaDaNuvem, revisoesDasAnotacoes, revisoesDoModelo, COR_PADRAO_DA_ANOTACAO, type RevisaoDaPrancha } from './blueprintAnotacoes';
import { acabamentosDoAmbiente, areaUtilDoAmbiente, paredesDaArea, contornoEmPlanta, ehConjunto, extensaoDeCanto, isFreeWallEnd, wallLength } from './blueprintKernel';
import { linhasDoPadrao } from './blueprintPadroes';
import { simboloDaElevacao, simboloDasFolhas } from './blueprintFolhas';
import { aparenciaDaCamada, pinturaDaFaceDaParede, pinturasDasPartes, type PinturaNaVista } from './blueprintAparenciaDaParte';
import { hachuraEmPlanta, pinturaEmPlanta } from './blueprintPartesDoComponente';
import { desenhaPorPecas, pegadasDoGuardaCorpo, tracosSimplesDoGuardaCorpo } from './blueprintGuardaCorpoPecas';
import { cantosDoSolido, paredesDoGuardaCorpo, pinturasDoGuardaCorpo, solidosDaVista } from './blueprintGuardaCorpoNaVista';
import type { Material } from './blueprintMateriais';
import { DENOMINADOR_MAXIMO_DO_DETALHE, PENA_MM, textoDaPecaNaPlanta, type Pena } from './blueprintSimbolosMobiliario';
import { copa, COR_SOMBRA_OPACA, COR_VEGETACAO, pisosHumanizados, simboloNoMundo, sombraDaParede, tramaDoPiso, vegetacaoSimbolica } from './blueprintHumanizada';
import type { ProjecaoElevacao } from './blueprintElevation';
import { envelopesParaExportacao, type ZonaParaExportacao } from './blueprintZonaUrbanistica';
import { bolhasDosEixos, crescerFaixa, faixaVazia, type FaixaDasCotas } from './blueprintEixosAutomaticos';
import type { ProjecaoCorte, TerrenoParaCorte } from './blueprintCorte';
import { nomeDoBlocoAVista, rotulosDosPavimentos, textosDaUnidade, type ExibirNaMassa, type PisosDaMassa } from './blueprintMassaNaVista';
import { medidasDoCorte } from './blueprintCorteMedidas';
import {
  AFASTAMENTO_COTA,
  AVISO_COTA_POR_FACE,
  anelDoLoteFechado,
  cadeiasDoContorno,
  detalhesDoLote,
  cadeiasPorLado,
  chamadasDoLado,
  LINHA_DE_CHAMADA,
  larguraEstimadaDoTexto,
  ondeFicaORotulo,
  alcanceAlemDoLado,
  deslocamentoDaCadeiaDoLote,
  pontoDaCota,
  type LadoDoContorno,
  type SegmentoDeCota,
} from './blueprintCotas';

// ─────────────────────────────────────────────────────────────────────────────
// Papel e escala
// ─────────────────────────────────────────────────────────────────────────────

export interface Papel {
  id: string;
  larguraMm: number;
  alturaMm: number;
}

/** Série A, em retrato. Paisagem sai trocando os lados em `orientar`. */
export const PAPEIS: Papel[] = [
  { id: 'A4', larguraMm: 210, alturaMm: 297 },
  { id: 'A3', larguraMm: 297, alturaMm: 420 },
  { id: 'A2', larguraMm: 420, alturaMm: 594 },
  { id: 'A1', larguraMm: 594, alturaMm: 841 },
  { id: 'A0', larguraMm: 841, alturaMm: 1189 },
];

/**
 * Denominadores usuais em arquitetura.
 *
 * As quatro primeiras são de DETALHE e ampliação, não de planta baixa. Elas
 * faltavam, e o comentário que as excluía ("planta não se imprime 1:1") julgava
 * só o caso da planta inteira — mas o que se exporta nem sempre é a planta
 * inteira. Um trecho publicado sozinho não cabia em escala nenhuma da lista:
 * 1:20 já era a maior, e mesmo nela o desenho saía com 3% da folha. Quem
 * exportava recebia uma folha quase branca e nenhuma saída.
 *
 * Ampliar a lista foi preferido a permitir escala livre: escala tem de ser um
 * número que se lê no escalímetro. 1:37,4 preenche a folha e não se mede.
 */
export const ESCALAS = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 200, 250, 500];

/** A partir daqui é planta; abaixo é detalhe ou ampliação. Só para rotular. */
export const MENOR_ESCALA_DE_PLANTA = 20;

export function orientar(papel: Papel, paisagem: boolean): Papel {
  return paisagem
    ? { ...papel, larguraMm: papel.alturaMm, alturaMm: papel.larguraMm }
    : papel;
}

export const MARGEM_MM = 12;
/** Faixa inferior do carimbo: legenda, versão, escala e aviso. */
export const CARIMBO_MM = 26;
/** Faixa reservada para a cadeia de cotas, em milímetro de PAPEL. */
export const FAIXA_COTA_MM = 14;

export interface Enquadramento {
  cabe: boolean;
  /** Não há geometria publicada — a folha sairia só com o carimbo. */
  vazio: boolean;
  /**
   * Fração da área útil que o desenho ocupa, na dimensão mais apertada. `1` é
   * um desenho que preenche a folha; `0,02` é um risco no meio do branco.
   */
  ocupacao: number;
  /** Tamanho que o desenho ocupa no papel, já na escala pedida. */
  desenhoLarguraMm: number;
  desenhoAlturaMm: number;
  /** Área útil, descontadas margens e carimbo. */
  utilLarguraMm: number;
  utilAlturaMm: number;
  /** Canto superior esquerdo da área de desenho, em mm de papel. */
  offsetXMm: number;
  offsetYMm: number;
  /** Menor denominador da lista que caberia. `null` se nenhum couber. */
  escalaSugerida: number | null;
}

/** Caixa envolvente do modelo, em mm reais. */
/** A caixa do DESENHO, sem os eixos (10/10/2026): o que a bolha do eixo não pode cobrir. */
export function caixaDoDesenho(model: BlueprintModel) {
  return boundingBox(model, false);
}

/** Os cantos em planta de tudo o que o guarda-corpo desenha (peças ou caixas simples, com a largura) — para enquadrar. */
export function cantosDosGuardaCorpos(model: BlueprintModel): Point[] {
  return (model.guardaCorpos ?? []).flatMap((g) => solidosDaVista(g, paredesDoGuardaCorpo(model, g)).flatMap(cantosDoSolido));
}

export function boundingBox(model: BlueprintModel, comEixos = true): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} | null {
  const pontos: Point[] = [
    ...model.walls.flatMap((w) => [w.a, w.b]),
    ...model.boundaries.flatMap((b) => [b.a, b.b]),
    // EIXOS (07/10/2026): eles passam além do desenho e a bolha vai à ponta — fora da caixa, a bolha sairia cortada.
    ...(comEixos ? (model.eixos ?? []).flatMap((e) => [e.a, e.b]) : []),
    // LOTEAMENTO (B4). ⚠️ Sem estas quatro famílias, um loteamento — que não tem
    // parede nenhuma — dá caixa nula, e a prancha sai declarada VAZIA com o
    // desenho inteiro dentro do modelo. O enquadramento tem de ver tudo que
    // aparece no papel.
    ...(model.quadras ?? []).flatMap((q) => q.pontos),
    ...(model.lotes ?? []).flatMap((l) => l.pontos),
    ...(model.vias ?? []).flatMap((v) => v.eixo),
    ...(model.areasPublicas ?? []).flatMap((a) => a.pontos),
    // GUARDA-CORPO (entrega 2, revisão final): o do terraço passa das paredes — fora da caixa, sairia do quadro.
    ...cantosDosGuardaCorpos(model),
  ];
  if (pontos.length === 0) return null;

  return {
    minX: Math.min(...pontos.map((p) => p.x)),
    minY: Math.min(...pontos.map((p) => p.y)),
    maxX: Math.max(...pontos.map((p) => p.x)),
    maxY: Math.max(...pontos.map((p) => p.y)),
  };
}

/**
 * Decide se o desenho cabe na escala pedida — e NÃO ajusta se não couber.
 *
 * A folga de meia espessura de parede em cada lado existe porque a caixa
 * envolvente é medida sobre os EIXOS: a parede desenhada avança meia espessura
 * para fora dela, e sem essa folga o traço externo sairia cortado na borda.
 */
export function enquadrar(
  model: BlueprintModel,
  denominador: number,
  papel: Papel,
  comCotas = false,
  recorte?: { minX: number; minY: number; maxX: number; maxY: number },
): Enquadramento {
  // A faixa de cota é fixa em MILÍMETRO DE PAPEL, não em escala: texto de cota
  // tem o mesmo tamanho em 1:50 e em 1:200. Por isso ela ENCOLHE a área útil,
  // em vez de crescer junto com o desenho.
  const faixa = comCotas ? FAIXA_COTA_MM : 0;

  const utilLarguraMm = papel.larguraMm - 2 * MARGEM_MM - faixa;
  const utilAlturaMm = papel.alturaMm - 2 * MARGEM_MM - CARIMBO_MM - faixa;

  const bb = recorte ?? boundingBox(model);
  // No recorte a folga já está no retângulo pedido.
  const folgaMm = recorte ? 0 : Math.max(0, ...model.walls.map((w) => w.thicknessMm)) / 2;

  const larguraRealMm = bb ? bb.maxX - bb.minX + 2 * folgaMm : 0;
  const alturaRealMm = bb ? bb.maxY - bb.minY + 2 * folgaMm : 0;

  const desenhoLarguraMm = larguraRealMm / denominador;
  const desenhoAlturaMm = alturaRealMm / denominador;

  const cabe = desenhoLarguraMm <= utilLarguraMm && desenhoAlturaMm <= utilAlturaMm;

  // A lista está em ordem crescente de denominador, então a PRIMEIRA que cabe é
  // a que produz o MAIOR desenho possível. Serve para as duas direções: sugerir
  // quando não cabe, e sugerir quando sobra folha demais.
  const escalaSugerida =
    ESCALAS.find(
      (d) => larguraRealMm / d <= utilLarguraMm && alturaRealMm / d <= utilAlturaMm,
    ) ?? null;

  return {
    cabe,
    // Sem geometria publicada não há desenho nenhum, e "ocupa 0% da folha"
    // mandaria a pessoa mexer na escala para resolver um problema que não é de
    // escala. São dois avisos diferentes.
    vazio: bb === null,
    // Quanto da área útil o desenho usa, na dimensão mais apertada das duas.
    //
    // Existe porque o painel só sabia reclamar numa direção. Desenho grande
    // demais recebia aviso e sugestão; desenho pequeno demais saía numa folha
    // quase branca, calado — e quem exporta não tem como adivinhar que bastava
    // trocar 1:100 por 1:20.
    ocupacao:
      utilLarguraMm > 0 && utilAlturaMm > 0
        ? Math.max(desenhoLarguraMm / utilLarguraMm, desenhoAlturaMm / utilAlturaMm)
        : 0,
    desenhoLarguraMm,
    desenhoAlturaMm,
    utilLarguraMm,
    utilAlturaMm,
    // Centralizado na área útil. Centralizar não altera a escala — mexe só em
    // onde o desenho começa.
    // A cadeia vertical fica à ESQUERDA e a horizontal ABAIXO, então o desenho
    // desloca para a direita e a faixa de baixo sai do espaço já descontado.
    offsetXMm: MARGEM_MM + faixa + Math.max(0, (utilLarguraMm - desenhoLarguraMm) / 2),
    offsetYMm: MARGEM_MM + Math.max(0, (utilAlturaMm - desenhoAlturaMm) / 2),
    escalaSugerida,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Desenhista
// ─────────────────────────────────────────────────────────────────────────────

export interface EstiloTraco {
  espessuraMm: number;
  cor: string;
}

/** Tudo em MILÍMETROS DE PAPEL. Quem converte de mm real é o chamador. */
export interface Desenhista {
  linha(x1: number, y1: number, x2: number, y2: number, estilo: EstiloTraco): void;
  poligono(pontos: { x: number; y: number }[], preenchimento: string): void;
  /**
   * `opcoes` (F5, 11/10/2026 — a cota linear): `anguloGraus` gira o texto no sentido
   * anti-horário do desenho (o número da cota vertical sobe junto da linha);
   * `centralizar` alinha pelo centro (o número fica no meio do trecho). Ausentes,
   * o texto sai como sempre saiu.
   */
  texto(x: number, y: number, texto: string, alturaMm: number, cor?: string, opcoes?: { anguloGraus?: number; centralizar?: boolean }): void;
  retangulo(x: number, y: number, w: number, h: number, estilo: EstiloTraco): void;
  /** RECORTE (E8.3): tudo desenhado entre os dois fica dentro do retângulo (mm de papel). Opcional: quem não implementa desenha sem recortar. */
  recortar?(x: number, y: number, w: number, h: number): void;
  /**
   * LARGURA DO TEXTO (10/10/2026), mm de papel, na mesma fonte de `texto()`. Opcional: sem ela, quem desenha estima
   * pela Helvetica (`larguraEstimadaDoTexto`).
   */
  larguraDoTexto?(texto: string, alturaMm: number): number;
  /**
   * CÍRCULO (07/10/2026, a bolha do eixo): contorno no `estilo`, miolo em `preenchimento`. Opcional: sem ele, quem
   * desenha usa um polígono de 24 lados (`circuloOuPoligono`).
   */
  circulo?(cx: number, cy: number, raio: number, estilo: EstiloTraco, preenchimento: string): void;
  fimDoRecorte?(): void;
}

/** Registra as chamadas em vez de pintar. É como a exportação vira testável. */
export class DesenhistaDeProva implements Desenhista {
  readonly chamadas: {
    tipo: 'linha' | 'poligono' | 'texto' | 'retangulo' | 'recortar' | 'fimDoRecorte' | 'circulo';
    args: unknown[];
  }[] = [];

  recortar(x: number, y: number, w: number, h: number): void {
    this.chamadas.push({ tipo: 'recortar', args: [x, y, w, h] });
  }
  fimDoRecorte(): void {
    this.chamadas.push({ tipo: 'fimDoRecorte', args: [] });
  }
  circulo(cx: number, cy: number, raio: number, estilo: EstiloTraco, preenchimento: string): void {
    this.chamadas.push({ tipo: 'circulo', args: [cx, cy, raio, estilo, preenchimento] });
  }

  linha(x1: number, y1: number, x2: number, y2: number, estilo: EstiloTraco): void {
    this.chamadas.push({ tipo: 'linha', args: [x1, y1, x2, y2, estilo] });
  }
  poligono(pontos: { x: number; y: number }[], preenchimento: string): void {
    this.chamadas.push({ tipo: 'poligono', args: [pontos, preenchimento] });
  }
  texto(x: number, y: number, texto: string, alturaMm: number, cor?: string, opcoes?: { anguloGraus?: number; centralizar?: boolean }): void {
    this.chamadas.push({ tipo: 'texto', args: opcoes ? [x, y, texto, alturaMm, cor, opcoes] : [x, y, texto, alturaMm, cor] });
  }
  retangulo(x: number, y: number, w: number, h: number, estilo: EstiloTraco): void {
    this.chamadas.push({ tipo: 'retangulo', args: [x, y, w, h, estilo] });
  }

  textos(): string[] {
    return this.chamadas.filter((c) => c.tipo === 'texto').map((c) => String(c.args[2]));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Desenho
// ─────────────────────────────────────────────────────────────────────────────

/** O aviso da planta HUMANIZADA (E8.4): é material de venda, não documento técnico. */
export const AVISO_HUMANIZADA = 'PLANTA HUMANIZADA — ilustrativa. Mobiliário, acabamentos e vegetação são sugestão; medidas aproximadas. Não vale para execução nem para aprovação legal.';

export interface OpcoesExportacao {
  /**
   * Pavimentos da planta (18/12/2026): UM (o escolhido) ou TODOS — no DXF/DWG lado a lado (`gerarDxfDosPavimentos`),
   * no PDF uma folha por pavimento, no PNG um arquivo por pavimento (`plantasDosPavimentos`). Ausente = TODOS. Nenhum
   * modo põe um pavimento por cima do outro.
   */
  pavimentos?: import('./blueprintPranchas').PavimentosExportados;
  /**
   * Frente 3a, aparência (10/12/2026): a biblioteca de materiais (da org dona do estudo), por código — a fachada e o
   * corte pintam as partes da esquadria pelo material. Ausente = o desenho de sempre.
   */
  materiaisPorCodigo?: ReadonlyMap<string, Material>;
  /**
   * A ZONA (10/10/2026): para refazer o envelope recuado (`envelopesParaExportacao`) — desenhado na prancha e
   * repartindo as cotas do lote. Ausente = sem recuo (nada muda).
   */
  zona?: ZonaParaExportacao | null;
  /**
   * EIXOS DA MALHA (07/10/2026) — a linha traço-ponto com a bolha e o nome, como na tela. Segue o "Eixos" de Vista ›
   * Exibir; ausente = desenha (o padrão da tela). A planta humanizada nunca leva.
   */
  eixos?: boolean;
  /**
   * PRANCHAS (E8.3): recorte do modelo em mm (a AMPLIAÇÃO) — a planta desenha
   * só este retângulo, a escala maior, e recorta o que passar da borda.
   */
  recorte?: { minX: number; minY: number; maxX: number; maxY: number };
  /**
   * PLANTA HUMANIZADA (E8.4): pisos com cor e trama do material, sombra das
   * paredes, paredes cheias, mobiliário colorido por família e vegetação
   * simbólica. É a planta de VENDA: quem a pede também tira as cotas e troca o
   * aviso (`AVISO_HUMANIZADA`).
   */
  humanizada?: boolean;
  /**
   * MOBILIÁRIO NA PLANTA TÉCNICA (F9, 11/10/2026): os componentes com o contorno e o símbolo do tipo
   * (`simboloNoMundo` — o mesmo da tela), com as penas de prancha (F16; o detalhe fino só de 1:50 para cima). Ausente/false = a técnica sem móveis, como
   * sempre; a humanizada já os leva coloridos.
   */
  mobiliario?: boolean;
  /** PRANCHAS (E8.3): carimbo da organização e a numeração da folha no conjunto. */
  carimboDaOrg?: { empresa: string; responsavel: string; registro: string; cliente: string; endereco: string; camposExtras: { rotulo: string; valor: string }[] };
  prancha?: { numero: string; total: number; titulo: string };
  /**
   * ANOTAÇÕES (E8.1) do modelo, para as folhas que não recebem o modelo
   * (elevação e corte). A planta lê do próprio modelo.
   */
  anotacoes?: Anotacao[];
  /**
   * O TERRENO NO CORTE (13/10/2026): o amostrador de cota, o zero e o platô — o mesmo
   * que a tela passa ao `ElevationCanvas`. Com ele a prancha do corte sai com o perfil
   * do terreno, a linha do platô e as medidas; ausente, o corte sai como sempre saiu.
   */
  terrenoDoCorte?: TerrenoParaCorte | null;
  /**
   * A IDENTIFICAÇÃO DA MASSA NA PRANCHA (09/11/2026, *"implementar unidades e pavimentos também"*): os pavimentos das
   * torres (com as unidades) e o que escrever — os mesmos liga/desliga de Vista › Exibir. Ausentes = só os blocos e
   * os nomes deles.
   */
  pisosDaMassa?: PisosDaMassa | null;
  exibirNaMassa?: ExibirNaMassa;
  /** As cotas do terreno no corte (níveis, corte/aterro, talude, muro). Ausente = sim, havendo terreno. */
  cotasDoTerrenoNoCorte?: boolean;
  /** A cadeia de comprimentos abaixo do corte. Ausente = sim, havendo terreno. */
  comprimentosNoCorte?: boolean;
  denominador: number;
  papel: Papel;
  /** Nome da planta, para o carimbo. */
  titulo: string;
  /** `null` = o desenho atual, não publicado (`blueprintRevisao`). */
  revisao: RevisaoExportada;
  hash: string;
  /**
   * Id do estudo. O IFC o usa para dar GUID estável a projeto/terreno/edifício
   * entre revisões e para a procedência em `Pset_OpuraPlanta`. As demais
   * saídas o ignoram.
   */
  studyId?: string;
  /**
   * Carimbo de aprovação da revisão, quando ela tem um.
   *
   * Só o IFC o usa hoje. Ausente = o arquivo NÃO fala de aprovação: emitir
   * "não aprovado" afirmaria que alguém olhou e recusou.
   */
  aprovacao?: { status: string; aprovadoPor: string | null; aprovadoEm: string | null };
  /** Aviso de finalidade. O PRD o exige; o padrão está em `AVISO_PADRAO`. */
  aviso?: string;
  /** Cadeias de cota externas. O enquadramento precisa saber ANTES: elas
   *  consomem uma faixa fixa de papel. */
  cotas?: boolean;
  /**
   * COTAS GERAIS (planta do Espelho do comprador, 11/12/2026): com `cotas`, só a parcial e a total de cada lado — sem a
   * cadeia das aberturas, a das internas e as do lote. É a "humanizada com as medidas" de material de venda.
   */
  cotasGerais?: boolean;
  /**
   * SEM CARIMBO (planta do Espelho do comprador, 11/12/2026): a imagem é o desenho, não uma folha — o aviso de imagem
   * ilustrativa fica na tela que a mostra. Ausente = o carimbo de sempre.
   */
  semCarimbo?: boolean;
  data?: Date;
  /**
   * Custo por `uid` — só o IFC usa, e só quando quem exporta pede.
   *
   * ⚠️ Ausente é o PADRÃO, e é o padrão certo: um IFC sai da empresa, e embutir
   * custo nele é embutir preço de venda num anexo de e-mail. Ver `custoPorUid`
   * em `blueprintIfc.ts`.
   */
  custoPorUid?: ReadonlyMap<string, number>;
  /** E7.1: o esquema do IFC — `IFC4` (padrão) ou `IFC4X3` (quadro como `IfcDistributionBoard`). Ver `OpcoesIfc.esquema`. */
  esquemaIfc?: 'IFC4' | 'IFC4X3';
  /**
   * Hipóteses da ARMADURA esquemática do estudo (16/09/2026). Só a planilha
   * de quantitativos as usa (aba "Armadura"). Ausente = as hipóteses padrão —
   * o kg sai igual, com fck 25, CAA II e as taxas de referência de fábrica.
   */
  armadura?: import('./blueprintArmadura').HipotesesDeArmadura;
  /**
   * PRANCHA ELÉTRICA (F8, 13/09/2026): desenha os símbolos elétricos por cima
   * da planta e, na página seguinte, legenda + quadro de cargas. Ausente =
   * planta arquitetônica, como sempre foi.
   */
  eletrica?: boolean;
  /**
   * Preferências da planta elétrica (23/10/2026): QUAIS textos a prancha escreve — o padrão da
   * empresa ou do estudo (`prancha` de `usePreferenciasEletricas`). Ausente = tudo, como sempre.
   */
  exibicaoEletrica?: ExibicaoEletrica;
  /**
   * E5.1: com `eletrica`, só a planta de ILUMINAÇÃO ou só a de TOMADAS E FORÇA.
   * Ausente = a planta elétrica unificada, como sempre foi.
   */
  recorteEletrico?: RecorteEletrico | null;
  /**
   * PRANCHA HIDROSSANITÁRIA (E2.1, 28/09/2026): desenha a rede de ÁGUA (fria e
   * quente) ou a de ESGOTO por cima da planta. Ausente = planta arquitetônica.
   */
  hidrossanitaria?: RedeDaPrancha;
  /** E2.1: as redes hidrossanitárias que vão como camadas no DXF (a aba Versões marca pelas pranchas). */
  redesNoDxf?: RedeDaPrancha[];
  /**
   * PRANCHA DE INCÊNDIO (E8.1, 01/10/2026): a família de incêndio por cima da
   * planta (hidrantes, sprinklers, preventivo — ou todas, na prancha avulsa).
   */
  incendio?: import('./blueprintPranchaIncendio').RecorteDeIncendio;
  /** E8.1: a numeração de incêndio do desenho INTEIRO (o pavimento recortado numeraria de novo). */
  numerosDeIncendio?: ReadonlyMap<string, { numero: string }>;
  /** E8.1: a camada de incêndio no DXF (PLANTA-INCENDIO*). */
  incendioNoDxf?: boolean;
  /**
   * PRANCHA DE CLIMATIZAÇÃO (E8.1 da climatização, 07/10/2026): linha
   * frigorígena, dreno e dutos por cima da planta, com símbolo, número e tag.
   */
  climatizacao?: boolean;
  /** A numeração de climatização do desenho INTEIRO (EV-1 não renumera por pavimento). */
  numerosDeClimatizacao?: ReadonlyMap<string, { numero: string }>;
  /** As camadas de climatização no DXF (PLANTA-CLIMA*). */
  climatizacaoNoDxf?: boolean;
  /**
   * E9.3: as premissas de climatização do ESTUDO — a lista de materiais tira
   * delas o gás (a faixa da linha), os suportes, a sobra do cabo e a perda da
   * chapa. Ausentes = as premissas padrão, e a folha diz.
   */
  hipotesesDeClimatizacao?: import('./blueprintClimatizacao').HipotesesClimatizacao;
  /** E8.2: os trechos do caminho crítico, destacados na planta de incêndio. */
  caminhoCriticoDeIncendio?: readonly string[];
  /**
   * E8.1: as premissas de incêndio do ESTUDO — a folha de legenda monta com
   * elas a classificação e o quadro-resumo das medidas (E0). Ausentes = o
   * quadro diz que a classificação não foi informada.
   */
  hipotesesDeIncendio?: import('./blueprintIncendioClassificacao').HipotesesIncendio;
  /**
   * E2.3: o nome de cada coluna (AF-1, TQ-1 · CV-1) calculado no desenho
   * INTEIRO — a planta de um pavimento recebe o modelo recortado, e numerar
   * nele daria "AF-1" a colunas diferentes em pranchas diferentes.
   */
  nomesDasColunas?: ReadonlyMap<string, string>;
  /**
   * E2.4: o CORTE sai com as instalações — as que o plano atravessa na cor da
   * disciplina (e não no cinza da parede) e as de trás como linha (esgoto
   * tracejado), igual à tela. Ausente = o corte arquitetônico de sempre.
   */
  instalacoesNoCorte?: boolean;
  /** Hipóteses do pré-dimensionamento, para o quadro de cargas da prancha. */
  hipotesesEletricas?: HipotesesEletricas;
  /** E4.5: força um diagrama POR QUADRO mesmo com hierarquia (o padrão com hierarquia é a árvore). */
  unifilarPorQuadro?: boolean;
  /**
   * As definições de parâmetro COM FÓRMULA da organização (E1.5). Com elas, o
   * IFC e a planilha levam também os valores calculados — a ficha completa da
   * peça, não só o que foi digitado. Ausente = só os gravados.
   */
  definicoesDeParametro?: readonly { chave: string; formula: string; familia: import('./blueprintKernel').FamiliaComParametros | null }[];
}

/**
 * RF-125 exige "aviso de finalidade". Não é formalidade jurídica: uma planta
 * gerada por estudo não passou por projetista responsável, e sair da tela sem
 * dizer isso é o caminho mais curto para virar documento de obra.
 */
export const AVISO_PADRAO =
  'ESTUDO PRELIMINAR — sem responsável técnico. Não substitui projeto executivo ' +
  'nem vale para aprovação legal ou execução.';

import { LARGURA_DA_LEGENDA_MM, alturaDaLegendaEletrica, desenharEletrica, desenharLegendaEletrica, desenharQuadroDeCargas } from './blueprintPranchaEletrica';
import { desenharListaDeMateriaisEletrica } from './blueprintListaDeMateriaisEletrica';
import { desenharUnifilar, desenharUnifilarEmArvore, layoutDaArvore, medidasDoUnifilar, montarUnifilar, rodapeDoUnifilar, temHierarquia } from './blueprintUnifilar';
import { desenharEsquemaVerticalEletrico } from './blueprintEsquemaVerticalEletrico';
import type { RecorteEletrico } from './blueprintRecorteEletrico';
import type { ExibicaoEletrica } from './preferencias/resolver';
import type { HipotesesEletricas } from './blueprintEletricaDimensionamento';

const COR_TRACO = '#000000';
const COR_AMBIENTE = '#f2f2f2';
/** F6: o traço da hachura de material (piso e camadas de parede) — o mesmo cinza da tela. */
const COR_HACHURA_DE_MATERIAL = '#64748b';
const ESPESSURA_FINA_MM = 0.13;
const ESPESSURA_TEXTO_MM = 2.2;
/** Abaixo disto nenhuma impressora resolve o traço. */
const MIOLO_MINIMO_MM = 0.1;

/**
 * Desenha o modelo no papel, na escala pedida.
 *
 * A parede sai VAZADA (duas passadas: silhueta preta e miolo branco mais fino),
 * que é a convenção de planta baixa e a mesma escolha do renderizador de tela.
 * O miolo avança uma espessura de traço A MENOS que a silhueta — sem isso ele
 * come a borda externa do vizinho no canto, defeito que já apareceu em uso.
 */
export function desenharPlanta(
  d: Desenhista,
  model: BlueprintModel,
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
): void {
  const bb = opcoes.recorte ?? boundingBox(model);
  const folgaMm = opcoes.recorte ? 0 : Math.max(0, ...model.walls.map((w) => w.thicknessMm)) / 2;
  // AMPLIAÇÃO (E8.3): o que passar do retângulo é recortado no papel.
  if (opcoes.recorte && bb) {
    d.recortar?.(enq.offsetXMm, enq.offsetYMm, (bb.maxX - bb.minX) / opcoes.denominador, (bb.maxY - bb.minY) / opcoes.denominador);
  }

  /** mm real → mm de papel. É AQUI que a escala acontece, num lugar só. */
  const px = (x: number) => enq.offsetXMm + (x - (bb?.minX ?? 0) + folgaMm) / opcoes.denominador;
  // Y do papel cresce para baixo; o do modelo, para cima.
  const py = (y: number) =>
    enq.offsetYMm + (enq.desenhoAlturaMm - (y - (bb?.minY ?? 0) + folgaMm) / opcoes.denominador);

  // ── Ambientes, primeiro: fundo de tudo ────────────────────────────────────
  // HUMANIZADA (E8.4): a cor do piso e a trama (já recortada pelo ambiente, em mm).
  const pisos = opcoes.humanizada ? pisosHumanizados(model) : undefined;
  for (const s of model.spaces) {
    const piso = pisos?.get(s.id);
    d.poligono(
      s.ring.map((p) => ({ x: px(p.x), y: py(p.y) })),
      piso?.cor ?? COR_AMBIENTE,
    );
    if (piso && piso.moduloMm > 0) {
      for (const seg of tramaDoPiso(s, piso)) d.linha(px(seg.a.x), py(seg.a.y), px(seg.b.x), py(seg.b.y), { espessuraMm: 0.1, cor: piso.corDoTraco });
    }
    // F6: a hachura de MATERIAL do piso na planta técnica — a da camada do topo, como na tela.
    if (!opcoes.humanizada) {
      const camadasDoPiso = acabamentosDoAmbiente(model, s)?.piso;
      const h = camadasDoPiso?.[camadasDoPiso.length - 1]?.hachura;
      if (h) for (const seg of linhasDoPadrao(h, s.ring, s.holes)) d.linha(px(seg.a.x), py(seg.a.y), px(seg.b.x), py(seg.b.y), { espessuraMm: 0.06, cor: COR_HACHURA_DE_MATERIAL });
    }
  }

  // F7: regiões hachuradas no plano de FUNDO — sobre o piso, sob paredes e móveis.
  desenharRegioesDeFundo(d, (model.anotacoes ?? []).filter((a) => a.vista.tipo === 'PLANTA'), px, py);

  // HUMANIZADA: a sombra das paredes, sob as paredes e sobre os pisos. Opaca, porque o papel não compõe alfa.
  if (opcoes.humanizada) {
    for (const w of model.walls) {
      const anel = sombraDaParede(model.walls, w);
      if (anel.length === 4) d.poligono(anel.map((p) => ({ x: px(p.x), y: py(p.y) })), COR_SOMBRA_OPACA);
    }
  }

  // ── Paredes, vazadas ──────────────────────────────────────────────────────
  //
  // O DETALHE QUE FAZ O CANTO FUNCIONAR: estender a pincelada além do eixo na
  // ponta que encontra outra parede.
  //
  // Com corte reto terminando no eixo, o traço de cada parede cobre uma faixa
  // centrada no próprio eixo — e no canto externo sobra um vazio que nenhuma
  // das duas cobre. É o degrau que apareceu na primeira exportação.
  //
  // QUANTO estender depende do ÂNGULO do canto, e a conta vive no kernel
  // (`extensaoDeCanto`). Aqui havia uma cópia dela — meia espessura sempre —
  // igual à que estava no canvas: certa em 90°, errada em qualquer outro
  // ângulo. Regra de geometria copiada é regra que diverge, e esta divergia
  // dos dois lados ao mesmo tempo.
  const tracos = model.walls.map((w) => {
    const ax = px(w.a.x);
    const ay = py(w.a.y);
    const bx = px(w.b.x);
    const by = py(w.b.y);
    const comp = Math.hypot(bx - ax, by - ay);
    const ux = comp > 0 ? (bx - ax) / comp : 0;
    const uy = comp > 0 ? (by - ay) / comp : 0;
    const cheia = w.thicknessMm / opcoes.denominador;
    // Em MILÍMETRO DE MODELO no kernel, em milímetro de PAPEL aqui — mesma
    // divisão pelo denominador da escala que a espessura já sofre.
    const extA = extensaoDeCanto(model.walls, w, 'a') / opcoes.denominador;
    const extB = extensaoDeCanto(model.walls, w, 'b') / opcoes.denominador;

    return { cheia, ax, ay, bx, by, ux, uy, comp, extA, extB };
  });

  // Passada 1 — silhueta, já estendida.
  for (const t of tracos) {
    d.linha(
      t.ax - t.ux * t.extA,
      t.ay - t.uy * t.extA,
      t.bx + t.ux * t.extB,
      t.by + t.uy * t.extB,
      { espessuraMm: t.cheia, cor: COR_TRACO },
    );
  }

  // Passada 2 — escavar o miolo. Na HUMANIZADA a parede sai CHEIA (não se escava).
  for (const t of opcoes.humanizada ? [] : tracos) {
    const miolo = t.cheia - 2 * ESPESSURA_FINA_MM;
    // Abaixo do mínimo imprimível a passada branca não vira nada no papel — ou
    // pior, vira artefato. Parede fina demais para a escala sai SÓLIDA, que é a
    // convenção quando o corte é pequeno demais para mostrar espessura.
    if (miolo < MIOLO_MINIMO_MM) continue;

    // O MIOLO AVANÇA UMA ESPESSURA DE TRAÇO A MENOS QUE A SILHUETA.
    //
    // É daqui que vinha o canto aberto, e a silhueta estava certa o tempo todo.
    // Estendendo o branco tanto quanto o preto, a escavação de uma parede
    // alcança a borda EXTERNA da outra e apaga a linha dela — o canto fica com
    // um pedaço de contorno faltando.
    //
    // A mesma conta serve para a ponta LIVRE, onde `ext` é 0: o resultado fica
    // negativo, o branco RECUA e sobra borda fechando a extremidade.
    const recA = t.extA - ESPESSURA_FINA_MM;
    const recB = t.extB - ESPESSURA_FINA_MM;
    if (t.comp + recA + recB <= 0) continue;

    d.linha(
      t.ax - t.ux * recA,
      t.ay - t.uy * recA,
      t.bx + t.ux * recB,
      t.by + t.uy * recB,
      { espessuraMm: miolo, cor: '#ffffff' },
    );
  }

  // ── Camadas com HACHURA DE MATERIAL (F6, kernel 0.96.0) ───────────────────
  //
  // Por cima do miolo branco (antes dele, o branco apagaria). Só nas paredes que
  // DECLARARAM padrão em alguma camada — parede sem hachura sai como sempre saiu.
  // As juntas entre camadas vêm junto: hachura sem a junta não diz onde a camada
  // acaba. A composição vai da face ESQUERDA para a DIREITA do sentido a → b,
  // como no canvas; a geometria do padrão é a MESMA da tela (`linhasDoPadrao`).
  if (!opcoes.humanizada) {
    for (const w of model.walls) {
      // A hachura da camada pela aparência (13/12/2026): a própria, senão a do material da biblioteca.
      const hachuras = w.camadas?.map((c) => aparenciaDaCamada(c, opcoes.materiaisPorCodigo).hachura);
      if (!w.camadas || !hachuras?.some(Boolean)) continue;
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      if (L === 0) continue;
      const ux = (w.b.x - w.a.x) / L;
      const uy = (w.b.y - w.a.y) / L;
      const nx = -uy;
      const ny = ux;
      const angulo = Math.atan2(uy, ux);
      const em = (p: Point, o: number) => ({ x: p.x + nx * o, y: p.y + ny * o }) as Point;
      let o1 = w.thicknessMm / 2;
      w.camadas.forEach((c, i) => {
        const o2 = o1 - c.espessuraMm;
        if (i > 0) d.linha(px(em(w.a, o1).x), py(em(w.a, o1).y), px(em(w.b, o1).x), py(em(w.b, o1).y), { espessuraMm: 0.08, cor: COR_TRACO });
        const h = hachuras[i];
        if (h) {
          const faixa = [em(w.a, o1), em(w.b, o1), em(w.b, o2), em(w.a, o2)];
          for (const seg of linhasDoPadrao(h, faixa, [], angulo)) {
            d.linha(px(seg.a.x), py(seg.a.y), px(seg.b.x), py(seg.b.y), { espessuraMm: 0.06, cor: COR_HACHURA_DE_MATERIAL });
          }
        }
        o1 = o2;
      });
    }
  }

  // ── Aberturas (E8.4): o vão aberto, os batentes e o símbolo — porta com folha e arco, janela no eixo, correr recolhida ──
  desenharAberturas(d, model, px, py, opcoes.denominador);

  // ── Guarda-corpos (entrega 2, 10/12/2026): as peças pela aparência do material, ou o traço simples ──
  desenharGuardaCorpos(d, model, px, py, opcoes.materiaisPorCodigo);

  // ── Estrutura: contorno da peça, por cima da alvenaria ────────────────────
  //
  // Só o CONTORNO, sem preencher. No papel a parede já é um traço grosso, e um
  // pilar preenchido de preto dentro dela viraria uma mancha em que não se
  // distingue mais o que é vedação do que é concreto. O rótulo ao lado é que
  // carrega a informação.
  //
  // A peça de fundação sai FINA, porque está abaixo do plano de corte — é a
  // aproximação possível do tracejado que o `Desenhista` não oferece.
  for (const s of model.structures ?? []) {
    const anel = contornoEmPlanta(s).map((p) => ({ x: px(p.x), y: py(p.y) }));
    if (anel.length === 0) continue;
    const espessura = s.baseMm < 0 ? ESPESSURA_FINA_MM : ESPESSURA_FINA_MM * 2;
    for (let i = 0; i < anel.length; i++) {
      const a = anel[i];
      const b = anel[(i + 1) % anel.length];
      d.linha(a.x, a.y, b.x, b.y, { espessuraMm: espessura, cor: COR_TRACO });
    }
    if (s.rotulo) {
      const cx = anel.reduce((t, p) => t + p.x, 0) / anel.length;
      const cy = anel.reduce((t, p) => t + p.y, 0) / anel.length;
      d.texto(cx, cy, s.rotulo, ESPESSURA_TEXTO_MM * 0.8);
    }
  }

  // ── Limites sem material ──────────────────────────────────────────────────
  // O SEPARADOR de ambiente (DIVISA, F3) sai TRACEJADO: é a convenção de linha
  // de ambiente, e contínuo ele se confundiria com parede fina no papel. Os
  // demais limites seguem o traço fino contínuo de antes.
  for (const b of model.boundaries) {
    const estilo = { espessuraMm: ESPESSURA_FINA_MM, cor: '#888888' };
    if (b.kind === 'DIVISA') segmentoTracejado(d, { x: px(b.a.x), y: py(b.a.y) }, { x: px(b.b.x), y: py(b.b.y) }, estilo);
    else d.linha(px(b.a.x), py(b.a.y), px(b.b.x), py(b.b.y), estilo);
  }

  // ── ENVELOPE RECUADO (10/10/2026): o tracejado laranja da tela, na planta de arquitetura (não na humanizada nem
  // nas pranchas de instalação) — é ele que reparte as cotas do lote pelo recuo.
  const envelopes = envelopesParaExportacao(model, opcoes.zona);
  if (!opcoes.humanizada && !opcoes.eletrica && !opcoes.hidrossanitaria && !opcoes.incendio && !opcoes.climatizacao) {
    for (const pecas of envelopes.values()) for (const peca of pecas) tracejado(d, peca.map((p) => ({ x: px(p.x), y: py(p.y) })), { espessuraMm: 0.15, cor: COR_ENVELOPE_PRANCHA });
  }

  // ── HUMANIZADA (E8.4): mobiliário por família e vegetação simbólica ──────
  if (opcoes.humanizada) {
    for (const c of model.componentes ?? []) {
      // O CONJUNTO é agrupamento: os filhos desenham por si (pintar a caixa dele cobriria a sala).
      if (ehConjunto(c.tipoId)) continue;
      const { contorno, linhas, cores } = simboloNoMundo(c, { detalhe: opcoes.denominador <= DENOMINADOR_MAXIMO_DO_DETALHE });
      // 3c, entrega 2: com material na parte que se vê de cima, o fundo é a cor dele (já sobre o branco do papel).
      const pintura = pinturaEmPlanta(c, opcoes.materiaisPorCodigo);
      d.poligono(contorno.map((p) => ({ x: px(p.x), y: py(p.y) })), pintura?.fundoNoPapel ?? cores.fundo);
      desenharHachuraDaPeca(d, hachuraEmPlanta(pintura, contorno, (c.rotacaoGraus * Math.PI) / 180), px, py);
      for (const l of linhas) linhaDoMobiliario(d, l.pts.map((p) => ({ x: px(p.x), y: py(p.y) })), l.pena, l.tracejado, cores.traco);
      textoDoOutro(d, c, px, py);
    }
    // Uma vegetação por pavimento: a planta exportada pode ter mais de um (a prancha por pavimento recorta antes).
    for (const nivel of model.levels) {
      for (const v of vegetacaoSimbolica(model, nivel.id)) {
        const anel = copa(v).map((p) => ({ x: px(p.x), y: py(p.y) }));
        d.poligono(anel, v.tipo === 'ARVORE' ? COR_VEGETACAO.copa : COR_VEGETACAO.arbusto);
        const fechado = [...anel, anel[0]];
        for (let i = 0; i + 1 < fechado.length; i++) d.linha(fechado[i].x, fechado[i].y, fechado[i + 1].x, fechado[i + 1].y, { espessuraMm: 0.15, cor: COR_VEGETACAO.traco });
        if (v.tipo === 'ARVORE') {
          for (let i = 0; i < 8; i++) {
            const g = (i / 8) * Math.PI * 2 + 0.3;
            d.linha(px(v.at.x + v.raioMm * 0.35 * Math.cos(g)), py(v.at.y + v.raioMm * 0.35 * Math.sin(g)), px(v.at.x + v.raioMm * 0.95 * Math.cos(g)), py(v.at.y + v.raioMm * 0.95 * Math.sin(g)), { espessuraMm: 0.12, cor: COR_VEGETACAO.traco });
          }
        }
      }
    }
  }

  // ── MOBILIÁRIO NA PLANTA TÉCNICA (F9): só com a opção, e nunca por cima da humanizada ─────────
  if (opcoes.mobiliario && !opcoes.humanizada) {
    // F16: o símbolo com as PENAS de prancha (contorno 0,25 · detalhe 0,13 · textura 0,09 mm), quase preto, e o
    // detalhe fino só de 1:50 para cima — em 1:100 a versão limpa. O contorno é o do símbolo, não o da caixa.
    const detalhe = opcoes.denominador <= DENOMINADOR_MAXIMO_DO_DETALHE;
    for (const c of model.componentes ?? []) {
      // O CONJUNTO é agrupamento: os filhos desenham por si.
      if (ehConjunto(c.tipoId)) continue;
      const simbolo = simboloNoMundo(c, { detalhe });
      // 3c, entrega 2: a peça com material ganha a cor e a hachura dele embaixo dos traços; sem material, só os traços.
      const pintura = pinturaEmPlanta(c, opcoes.materiaisPorCodigo);
      if (pintura?.fundoNoPapel) d.poligono(simbolo.contorno.map((p) => ({ x: px(p.x), y: py(p.y) })), pintura.fundoNoPapel);
      desenharHachuraDaPeca(d, hachuraEmPlanta(pintura, simbolo.contorno, (c.rotacaoGraus * Math.PI) / 180), px, py);
      for (const l of simbolo.linhas) linhaDoMobiliario(d, l.pts.map((p) => ({ x: px(p.x), y: py(p.y) })), l.pena, l.tracejado, COR_DO_MOBILIARIO);
      textoDoOutro(d, c, px, py);
    }
  }

  // ── Nome e área do ambiente ───────────────────────────────────────────────
  for (const s of model.spaces) {
    const cx = s.ring.reduce((soma, p) => soma + p.x, 0) / s.ring.length;
    const cy = s.ring.reduce((soma, p) => soma + p.y, 0) / s.ring.length;
    // ÁREA ÚTIL (05/12/2026) — a mesma da tela; a de eixo segue no canônico e nos Quantitativos.
    const area = (areaUtilDoAmbiente(s, paredesDaArea(model)) / 1_000_000).toFixed(2).replace('.', ',');

    if (s.name) d.texto(px(cx), py(cy), s.name, ESPESSURA_TEXTO_MM);
    d.texto(px(cx), py(cy) + ESPESSURA_TEXTO_MM, `${area} m²`, ESPESSURA_TEXTO_MM * 0.8);
  }

  // A camada elétrica vem DEPOIS da arquitetura e ANTES das cotas: símbolo
  // por cima da parede, cota por cima de tudo — a ordem da prancha.
  if (opcoes.eletrica) desenharEletrica(d, model, { px, py }, 1, { ...(opcoes.recorteEletrico ? { recorte: opcoes.recorteEletrico } : {}), ...(opcoes.exibicaoEletrica ? { exibicao: opcoes.exibicaoEletrica } : {}) });
  // E5.2: a LEGENDA DESENHADA na folha da planta elétrica — na faixa livre à
  // direita do desenho; senão embaixo; senão uma nota remete à folha do quadro
  // de cargas (que sempre a traz). Nunca por cima do desenho.
  if (opcoes.eletrica && !opcoes.recorte) {
    const recorte = opcoes.recorteEletrico ?? null;
    const h = alturaDaLegendaEletrica(model, recorte);
    if (h > 0) {
      const livreDireita = Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
      const livreAbaixo = Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2) - (opcoes.cotas ? FAIXA_COTA_MM : 0);
      const topoUtil = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2);
      if (livreDireita >= LARGURA_DA_LEGENDA_MM + 6 && enq.utilAlturaMm >= h + 4) {
        desenharLegendaEletrica(d, model, enq.offsetXMm + enq.desenhoLarguraMm + livreDireita - LARGURA_DA_LEGENDA_MM - 2, topoUtil + 2, LARGURA_DA_LEGENDA_MM, recorte);
      } else if (livreAbaixo >= h + 4) {
        desenharLegendaEletrica(d, model, enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2) + 2, topoUtil + enq.utilAlturaMm - h - 2, LARGURA_DA_LEGENDA_MM, recorte);
      } else {
        d.texto(enq.offsetXMm, topoUtil + enq.utilAlturaMm - 1.5, 'Legenda: ver a folha do quadro de cargas.', 2.0, '#555555');
      }
    }
  }
  if (opcoes.hidrossanitaria) desenharHidrossanitaria(d, model, { px, py }, opcoes.hidrossanitaria, opcoes.denominador, null, opcoes.nomesDasColunas ?? nomesDasColunas(model));
  if (opcoes.incendio) desenharIncendio(d, model, { px, py }, opcoes.incendio, opcoes.denominador, null, opcoes.numerosDeIncendio, new Set(opcoes.caminhoCriticoDeIncendio ?? []));
  if (opcoes.climatizacao) desenharClimatizacao(d, model, { px, py }, opcoes.denominador, null, opcoes.numerosDeClimatizacao);

  // As cotas ANTES dos eixos (08/10/2026): os eixos põem a bolha por fora da faixa que as cotas ocuparam.
  const faixaDasCotas = opcoes.cotas ? desenharCotas(d, model, opcoes, enq, px, py) : null;
  // A BOLHA FORA DO DESENHO INTEIRO (10/10/2026, pendência 8): a faixa que ela evita é cotas ∪ desenho (a caixa do
  // modelo sem os eixos) — nenhum nome de ambiente ou rótulo fica sob ela.
  const caixa = caixaDoDesenho(model);
  const faixaParaEixos = faixaVazia();
  if (faixaDasCotas) crescerFaixa(faixaParaEixos, { x: faixaDasCotas.minX, y: faixaDasCotas.minY }, { x: faixaDasCotas.maxX, y: faixaDasCotas.maxY });
  if (caixa) crescerFaixa(faixaParaEixos, { x: px(caixa.minX), y: py(caixa.minY) }, { x: px(caixa.maxX), y: py(caixa.maxY) });
  if (opcoes.eixos !== false && !opcoes.humanizada) desenharEixosDaMalha(d, model, px, py, Number.isFinite(faixaParaEixos.minX) ? faixaParaEixos : null);

  // ANOTAÇÕES (E8.1) da planta, por cima de tudo — a última camada, como na tela.
  desenharAnotacoes(d, (model.anotacoes ?? []).filter((a) => a.vista.tipo === 'PLANTA'), opcoes.denominador, px, py);
  const revisoesDaPlanta = revisoesDoModelo(model);

  if (opcoes.recorte && bb) {
    d.fimDoRecorte?.();
    // A moldura da ampliação: o leitor vê onde o recorte termina.
    d.retangulo(enq.offsetXMm, enq.offsetYMm, (bb.maxX - bb.minX) / opcoes.denominador, (bb.maxY - bb.minY) / opcoes.denominador, { espessuraMm: 0.35, cor: COR_TRACO });
  }

  if (!opcoes.semCarimbo) desenharCarimbo(d, opcoes, enq, revisoesDaPlanta);
}

/**
 * ABERTURAS na planta (20/09/2026, E8.4 — a planta humanizada exigiu, e a
 * técnica ganhou junto: até aqui o PDF saía com a parede fechada onde há
 * porta). A mesma geometria do canvas: vão aberto (polígono branco sobre a
 * parede), batentes, e o símbolo — porta: folha a 90° + arco de giro em 12
 * segmentos (o `Desenhista` não tem arco); janela: linha no eixo; correr:
 * folha recolhida; vão livre: só os batentes.
 */
/**
 * Os guarda-corpos na planta do papel (entrega 2, 10/12/2026). Com peças, cada pegada (`pegadasDoGuardaCorpo`, a
 * mesma da tela): a cor declarada do material, a hachura e o contorno fino; sem lista, o traço simples
 * (`tracosSimplesDoGuardaCorpo`). Antes o PDF não desenhava o guarda-corpo.
 */
export function desenharGuardaCorpos(
  d: Desenhista,
  model: BlueprintModel,
  px: (x: number) => number,
  py: (y: number) => number,
  porCodigo?: ReadonlyMap<string, Material>,
): void {
  const fina = { espessuraMm: ESPESSURA_FINA_MM, cor: COR_TRACO };
  const tracar = (pontos: Point[], fechado: boolean) => {
    const n = fechado ? pontos.length : pontos.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pontos[i];
      const b = pontos[(i + 1) % pontos.length];
      d.linha(px(a.x), py(a.y), px(b.x), py(b.y), fina);
    }
  };
  for (const g of model.guardaCorpos ?? []) {
    const paredes = model.walls.filter((w) => w.levelId === g.levelId);
    if (!desenhaPorPecas(g)) {
      for (const t of tracosSimplesDoGuardaCorpo(g, paredes)) tracar(t.pontos, t.fechado);
      continue;
    }
    for (const p of pegadasDoGuardaCorpo(g, paredes, porCodigo)) {
      if (p.preenchimento) d.poligono(p.contorno.map((q) => ({ x: px(q.x), y: py(q.y) })), p.preenchimento);
      for (const s of p.linhas) d.linha(px(s.a.x), py(s.a.y), px(s.b.x), py(s.b.y), { espessuraMm: 0.06, cor: COR_HACHURA_DE_MATERIAL });
      tracar(p.contorno, true);
    }
  }
}

export function desenharAberturas(d: Desenhista, model: BlueprintModel, px: (x: number) => number, py: (y: number) => number, denominador: number): void {
  const espessura = ESPESSURA_FINA_MM;
  for (const o of model.openings) {
    const w = model.walls.find((x) => x.id === o.wallId);
    if (!w) continue;
    const comp = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    if (comp === 0) continue;
    const ux = (w.b.x - w.a.x) / comp;
    const uy = (w.b.y - w.a.y) / comp;
    const nx = -uy;
    const ny = ux;
    const meia = w.thicknessMm / 2;
    const ini = { x: w.a.x + ux * o.offsetMm, y: w.a.y + uy * o.offsetMm };
    const fim = { x: w.a.x + ux * (o.offsetMm + o.widthMm), y: w.a.y + uy * (o.offsetMm + o.widthMm) };
    const P = (p: { x: number; y: number }) => ({ x: px(p.x), y: py(p.y) });
    const c1 = { x: ini.x + nx * meia, y: ini.y + ny * meia };
    const c2 = { x: ini.x - nx * meia, y: ini.y - ny * meia };
    const c3 = { x: fim.x - nx * meia, y: fim.y - ny * meia };
    const c4 = { x: fim.x + nx * meia, y: fim.y + ny * meia };
    // 1. o vão: branco sobre a parede (também sobre a parede CHEIA da humanizada).
    d.poligono([P(c1), P(c2), P(c3), P(c4)], '#ffffff');
    // 2. batentes.
    const linha = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      const A = P(a);
      const B = P(b);
      d.linha(A.x, A.y, B.x, B.y, { espessuraMm: espessura, cor: COR_TRACO });
    };
    linha(c1, c2);
    linha(c3, c4);
    // Abaixo de 2 mm de papel o símbolo vira borrão.
    if (o.widthMm / denominador < 2) continue;
    // 3. símbolo.
    if (o.kind === 'passage') continue;
    // ESQUADRIA CONFIGURÁVEL (F8, 0.98.0): as folhas declaradas — a geometria do canvas.
    if (o.configuracao) {
      for (const sg of simboloDasFolhas(o, w)) {
        const A = P(sg.a);
        const B = P(sg.b);
        const estilo = { espessuraMm: espessura, cor: COR_TRACO };
        if (!sg.tracejado) {
          d.linha(A.x, A.y, B.x, B.y, estilo);
          continue;
        }
        // Tracejado à mão (o Desenhista não tem): 1,5 mm de traço e 1 mm de espaço no papel.
        const L = Math.hypot(B.x - A.x, B.y - A.y);
        for (let s = 0; s < L; s += 2.5) {
          const e = Math.min(s + 1.5, L);
          d.linha(A.x + ((B.x - A.x) * s) / L, A.y + ((B.y - A.y) * s) / L, A.x + ((B.x - A.x) * e) / L, A.y + ((B.y - A.y) * e) / L, estilo);
        }
      }
      continue;
    }
    if (o.kind === 'window') {
      linha(ini, fim);
      continue;
    }
    if (o.kind === 'sliding') {
      const borda = o.hingeAtStart ? ini : fim;
      const recuo = o.hingeAtStart ? -1 : 1;
      const desloc = o.embutida ? 0 : (o.swingReversed ? -1 : 1) * (meia + 45);
      linha({ x: borda.x + nx * desloc, y: borda.y + ny * desloc }, { x: borda.x + recuo * ux * o.widthMm + nx * desloc, y: borda.y + recuo * uy * o.widthMm + ny * desloc });
      continue;
    }
    // Porta: pivô na dobradiça, folha para dentro, arco da posição fechada à aberta.
    const lado = o.swingReversed ? -1 : 1;
    const piv = o.hingeAtStart ? { x: ini.x + nx * meia * lado, y: ini.y + ny * meia * lado } : { x: fim.x + nx * meia * lado, y: fim.y + ny * meia * lado };
    const eixo = { x: o.hingeAtStart ? ux : -ux, y: o.hingeAtStart ? uy : -uy };
    const folha = { x: nx * lado, y: ny * lado };
    const r = o.widthMm;
    linha(piv, { x: piv.x + folha.x * r, y: piv.y + folha.y * r });
    const N = 12;
    let anterior = { x: piv.x + eixo.x * r, y: piv.y + eixo.y * r };
    for (let i = 1; i <= N; i++) {
      const t = (i / N) * (Math.PI / 2);
      const p = { x: piv.x + (eixo.x * Math.cos(t) + folha.x * Math.sin(t)) * r, y: piv.y + (eixo.y * Math.cos(t) + folha.y * Math.sin(t)) * r };
      linha(anterior, p);
      anterior = p;
    }
  }
}

/**
 * ÍNDICE DE PRANCHAS (E8.3): a primeira folha do conjunto — número, título e
 * escala de cada prancha, com o carimbo. Cabe 40 linhas por coluna; passa
 * disso, abre a segunda coluna.
 */
export function desenharIndice(
  d: Desenhista,
  pranchas: readonly { numero: string; titulo: string; denominador: number }[],
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
): void {
  const x0 = MARGEM_MM + 4;
  let y = MARGEM_MM + 10;
  d.texto(x0, y, `${opcoes.titulo} — índice de pranchas`, 5);
  y += 8;
  d.texto(x0, y, `${pranchas.length} prancha(s) · ${rotuloDaRevisao(opcoes.revisao)} · hash ${opcoes.hash.slice(0, 12)}`, 2.6, '#555555');
  y += 8;
  const linhaMm = 6;
  const porColuna = Math.max(10, Math.floor((enq.utilAlturaMm - 30) / linhaMm));
  const larguraColuna = Math.min(140, enq.utilLarguraMm / Math.max(1, Math.ceil(pranchas.length / porColuna)));
  pranchas.forEach((p, i) => {
    const col = Math.floor(i / porColuna);
    const lin = i % porColuna;
    const x = x0 + col * larguraColuna;
    const yy = y + lin * linhaMm;
    if (lin === 0) {
      d.texto(x, yy - 1.5, 'Nº', 2.4, '#555555');
      d.texto(x + 16, yy - 1.5, 'Prancha', 2.4, '#555555');
      d.texto(x + larguraColuna - 22, yy - 1.5, 'Escala', 2.4, '#555555');
      d.linha(x, yy, x + larguraColuna - 6, yy, { espessuraMm: 0.2, cor: COR_TRACO });
    }
    d.texto(x, yy + 4.2, p.numero, 3);
    d.texto(x + 16, yy + 4.2, p.titulo, 3);
    d.texto(x + larguraColuna - 22, yy + 4.2, p.denominador > 0 ? `1:${p.denominador}` : '—', 3);
  });
  desenharCarimbo(d, opcoes, enq);
}

/**
 * TABELAS (E8.3): quadro de áreas (ambiente, pavimento, área de piso, perímetro
 * interno) com total e quadro de esquadrias (nome, tipo, L × A em CENTIMETRO, quantidade).
 * Os números são os do quantitativo publicado — os mesmos da aba Quantitativos.
 */
/** Metro do quantitativo -> texto em centimetro, como a tela (P2.46). */
function cmDeM(m: number): string {
  const mm = Math.round(m * 1000);
  return (mm / 10).toFixed(mm % 10 === 0 ? 0 : 1).replace('.', ',');
}

export function desenharTabelas(
  d: Desenhista,
  quant: { ambientes: { nome?: string; spaceId: string; areaPisoM2: number; perimetroEixoM: number }[]; totais: { areaPisoM2: number; porEsquadria: { nome: string; tipo: string; larguraM: number; alturaM: number; quantidade: number }[] } },
  pavimentoDe: (spaceId: string) => string,
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
): void {
  const fmt = (n: number) => n.toFixed(2).replace('.', ',');
  const x0 = MARGEM_MM + 4;
  let y = MARGEM_MM + 10;
  const linhaMm = 5.2;
  d.texto(x0, y, 'Quadro de áreas', 4.2);
  y += 6;
  const cab = (cols: [string, number][], yy: number) => {
    let x = x0;
    for (const [rotulo, w] of cols) {
      d.texto(x, yy, rotulo, 2.4, '#555555');
      x += w;
    }
    d.linha(x0, yy + 1.2, x, yy + 1.2, { espessuraMm: 0.2, cor: COR_TRACO });
  };
  const larg: [string, number][] = [['Ambiente', 60], ['Pavimento', 34], ['Área de piso (m²)', 32], ['Perímetro (m)', 28]];
  cab(larg, y);
  y += linhaMm;
  const maxLinhas = Math.floor((enq.utilAlturaMm - 40) / linhaMm);
  const ambientes = quant.ambientes.slice(0, maxLinhas);
  for (const a of ambientes) {
    d.texto(x0, y, a.nome ?? 'Ambiente', 2.8);
    d.texto(x0 + 60, y, pavimentoDe(a.spaceId), 2.8);
    d.texto(x0 + 94, y, fmt(a.areaPisoM2), 2.8);
    d.texto(x0 + 126, y, fmt(a.perimetroEixoM), 2.8);
    y += linhaMm;
  }
  d.linha(x0, y - 3.6, x0 + 154, y - 3.6, { espessuraMm: 0.2, cor: COR_TRACO });
  d.texto(x0, y, `Total de piso: ${fmt(quant.totais.areaPisoM2)} m²${quant.ambientes.length > ambientes.length ? ` · ${quant.ambientes.length - ambientes.length} ambiente(s) omitido(s) por falta de espaço` : ''}`, 3);
  // Quadro de esquadrias, à direita quando cabe; abaixo quando não.
  const aDireita = enq.utilLarguraMm >= 320;
  let x1 = aDireita ? x0 + 170 : x0;
  let y1 = aDireita ? MARGEM_MM + 10 : y + 12;
  d.texto(x1, y1, 'Quadro de esquadrias', 4.2);
  y1 += 6;
  const cols2: [string, number][] = [['Nome', 30], ['Tipo', 36], ['L × A (cm)', 34], ['Qtd.', 16]];
  let x = x1;
  for (const [rotulo, w] of cols2) {
    d.texto(x, y1, rotulo, 2.4, '#555555');
    x += w;
  }
  d.linha(x1, y1 + 1.2, x, y1 + 1.2, { espessuraMm: 0.2, cor: COR_TRACO });
  y1 += linhaMm;
  const ROTULO_TIPO: Record<string, string> = { door: 'Porta', window: 'Janela', sliding: 'Porta de correr' };
  for (const e of quant.totais.porEsquadria) {
    d.texto(x1, y1, e.nome, 2.8);
    d.texto(x1 + 30, y1, ROTULO_TIPO[e.tipo] ?? e.tipo, 2.8);
    d.texto(x1 + 66, y1, `${cmDeM(e.larguraM)} × ${cmDeM(e.alturaM)}`, 2.8);
    d.texto(x1 + 100, y1, String(e.quantidade), 2.8);
    y1 += linhaMm;
  }
  if (quant.totais.porEsquadria.length === 0) d.texto(x1, y1, 'Sem esquadrias no desenho.', 2.8, '#555555');
  x1 = 0;
  desenharCarimbo(d, opcoes, enq);
}

/**
 * As anotações de UMA vista, em mm de papel. `px`/`py` são a transformação da
 * vista (planta: x/y do modelo; corte/elevação: u/v). A geometria é a de
 * `blueprintAnotacoes.ts` — a mesma da tela e do DXF. A altura do texto vem do
 * modelo dividida pela escala, nunca abaixo de 1,5 mm (legível).
 */
/**
 * F7 — as REGIÕES HACHURADAS NO PLANO DE FUNDO: chamada logo depois do piso, abaixo das paredes e
 * dos móveis (o tapete que não cobre o sofá). Fundo opaco, padrão e contorno — a mesma geometria
 * da tela (`linhasDaRegiao`).
 */
export function desenharRegioesDeFundo(
  d: Desenhista,
  anotacoes: readonly Anotacao[],
  px: (x: number) => number,
  py: (y: number) => number,
): void {
  for (const a of anotacoesNaOrdem(anotacoes, 'FUNDO')) {
    if (a.pontos.length < 3) continue;
    const estilo: EstiloTraco = { espessuraMm: 0.25, cor: a.cor || COR_PADRAO_DA_ANOTACAO };
    const anel = a.pontos.map((p) => ({ x: px(p.x), y: py(p.y) }));
    if (a.fundo) d.poligono(anel, a.fundo);
    for (const [p, q] of linhasDaRegiao(a)) d.linha(px(p.x), py(p.y), px(q.x), py(q.y), { espessuraMm: 0.1, cor: estilo.cor });
    for (let i = 0; i < anel.length; i++) d.linha(anel[i].x, anel[i].y, anel[(i + 1) % anel.length].x, anel[(i + 1) % anel.length].y, estilo);
  }
}

export function desenharAnotacoes(
  d: Desenhista,
  anotacoes: readonly Anotacao[],
  denominador: number,
  px: (x: number) => number,
  py: (y: number) => number,
): void {
  // F7: só as da FRENTE aqui, na ordem — as do FUNDO saem em `desenharRegioesDeFundo`, logo depois do piso.
  for (const a of anotacoesNaOrdem(anotacoes, 'FRENTE')) {
    const cor = a.cor || COR_PADRAO_DA_ANOTACAO;
    const alturaPapel = Math.max(1.5, a.alturaMm / denominador);
    const estilo: EstiloTraco = { espessuraMm: 0.25, cor };
    const P = (p: Point) => ({ x: px(p.x), y: py(p.y) });
    const linha = (p: Point, q: Point) => {
      const tp = P(p);
      const tq = P(q);
      d.linha(tp.x, tp.y, tq.x, tq.y, estilo);
    };
    switch (a.tipo) {
      case 'TEXTO': {
        const t = P(a.pontos[0]);
        (a.texto ?? '').split('\n').forEach((l, i) => d.texto(t.x, t.y + i * alturaPapel * 1.25, l, alturaPapel, cor));
        break;
      }
      case 'LEADER': {
        for (let i = 1; i < a.pontos.length; i++) linha(a.pontos[i - 1], a.pontos[i]);
        const [w1, w2] = pontaDaSeta(a.pontos[1], a.pontos[0], a.alturaMm);
        d.poligono([P(a.pontos[0]), P(w1), P(w2)], cor);
        const fim = P(a.pontos[a.pontos.length - 1]);
        (a.texto ?? '').split('\n').forEach((l, i) => d.texto(fim.x + 1, fim.y - 0.5 + i * alturaPapel * 1.25, l, alturaPapel, cor));
        break;
      }
      case 'LINHA':
        for (let i = 1; i < a.pontos.length; i++) linha(a.pontos[i - 1], a.pontos[i]);
        break;
      case 'HACHURA': {
        // F7: o FUNDO OPACO primeiro (o padrão e o contorno vão por cima).
        if (a.fundo) d.poligono(a.pontos.map(P), a.fundo);
        for (let i = 0; i < a.pontos.length; i++) linha(a.pontos[i], a.pontos[(i + 1) % a.pontos.length]);
        if (a.hachura === 'SOLIDA' && !a.material) d.poligono(a.pontos.map(P), cor);
        else for (const [p, q] of linhasDaRegiao(a)) linha(p, q);
        if (a.texto) {
          const cx = a.pontos.reduce((s, p) => s + p.x, 0) / a.pontos.length;
          const cy = a.pontos.reduce((s, p) => s + p.y, 0) / a.pontos.length;
          d.texto(px(cx), py(cy), a.texto, alturaPapel, cor);
        }
        break;
      }
      case 'COTA_ANGULAR': {
        linha(a.pontos[0], a.pontos[1]);
        linha(a.pontos[0], a.pontos[2]);
        const c = cotaAngularDesenhada(a);
        if (c) {
          for (let i = 1; i < c.arco.length; i++) linha(c.arco[i - 1], c.arco[i]);
          const r = P(c.posicaoDoRotulo);
          d.texto(r.x, r.y, c.rotulo, alturaPapel, cor);
        }
        break;
      }
      // F5: COTA LINEAR — a mesma geometria da tela e do DXF; o número centrado no
      // trecho e girado com a linha (a cota vertical sobe junto dela).
      case 'COTA_LINEAR': {
        const c = cotaLinearDesenhada(a);
        if (c) {
          for (const [p, q] of c.segmentos) linha(p, q);
          for (const t of c.textos) {
            const r = P(t.p);
            d.texto(r.x, r.y, t.texto, alturaPapel, cor, { anguloGraus: Math.round((t.anguloRad * 180) / Math.PI), centralizar: true });
          }
        }
        break;
      }
      // NUVEM DE REVISÃO (P2.15): o mesmo contorno recortado da tela, e o triângulo com o número.
      case 'NUVEM': {
        const nuvem = contornoDaNuvem(a.pontos, a.alturaMm);
        for (let i = 0; i < nuvem.length; i++) linha(nuvem[i], nuvem[(i + 1) % nuvem.length]);
        const e = P(posicaoDaEtiquetaDaNuvem(a.pontos, a.alturaMm));
        const lado = Math.max(3, alturaPapel * 1.4);
        d.linha(e.x, e.y - lado * 0.6, e.x - lado / 2, e.y + lado * 0.45, estilo);
        d.linha(e.x - lado / 2, e.y + lado * 0.45, e.x + lado / 2, e.y + lado * 0.45, estilo);
        d.linha(e.x + lado / 2, e.y + lado * 0.45, e.x, e.y - lado * 0.6, estilo);
        d.texto(e.x - alturaPapel * 0.3, e.y + lado * 0.3, String(a.revisao?.numero ?? ''), alturaPapel * 0.9, cor);
        if (a.texto) d.texto(e.x + lado * 0.7, e.y + lado * 0.3, a.texto, alturaPapel, cor);
        break;
      }
      default:
        break;
    }
  }
}

/**
 * A FOLHA do quadro de cargas (F8): legenda, tabela por quadro, alimentador e
 * hipóteses — mesmo papel e mesmo carimbo da planta.
 */
export function desenharFolhaDoQuadroDeCargas(
  d: Desenhista,
  model: BlueprintModel,
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
): void {
  desenharQuadroDeCargas(d, model, opcoes, enq, opcoes.hipotesesEletricas);
  desenharCarimbo(d, opcoes, enq);
}

/**
 * A FOLHA DO ESQUEMA VERTICAL (E2.3, 28/09/2026): colunas de água, tubos de
 * queda e ventilação com os pavimentos, e a legenda das colunas.
 */
export function desenharFolhaDoEsquemaVertical(
  d: Desenhista,
  model: BlueprintModel,
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
  redes: RedeDaPrancha[],
): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const topo = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2);
  d.texto(x0, topo + 6, 'ESQUEMA VERTICAL HIDROSSANITÁRIO', 3.2);
  desenharEsquemaVertical(d, model, redes, x0, topo + 12, enq.utilLarguraMm, enq.utilAlturaMm - 14);
  desenharCarimbo(d, opcoes, enq);
}

/**
 * A FOLHA DA LISTA DE MATERIAIS ELÉTRICOS (E5.2, 29/09/2026): o quantitativo
 * elétrico — totais, por quadro e por pavimento — no papel, com o carimbo.
 */
export function desenharFolhaDaListaDeMateriaisEletrica(
  d: Desenhista,
  model: BlueprintModel,
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const topo = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2);
  d.texto(x0, topo + 6, 'LISTA DE MATERIAIS — ELÉTRICA', 3.2);
  desenharListaDeMateriaisEletrica(d, model, x0, topo + 12, enq.utilLarguraMm, enq.utilAlturaMm - 14);
  desenharCarimbo(d, opcoes, enq);
}

/**
 * A FOLHA DA LISTA DE MATERIAIS DE INCÊNDIO (E9.1, 01/10/2026): tubos, conexões
 * e peças por especificação, no total e por pavimento, com o carimbo.
 */
export function desenharFolhaDaListaDeMateriaisIncendio(d: Desenhista, model: BlueprintModel, opcoes: OpcoesExportacao, enq: Enquadramento): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const topo = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2);
  d.texto(x0, topo + 6, 'LISTA DE MATERIAIS — INCÊNDIO', 3.2);
  desenharListaDeMateriaisIncendio(d, model, x0, topo + 12, enq.utilLarguraMm, enq.utilAlturaMm - 14);
  desenharCarimbo(d, opcoes, enq);
}

/**
 * A FOLHA DO ESQUEMA VERTICAL ELÉTRICO (E4.5, 29/09/2026): pavimentos ×
 * quadros × alimentadores × prumadas de eletroduto, e a legenda dos quadros.
 */
export function desenharFolhaDoEsquemaVerticalEletrico(
  d: Desenhista,
  model: BlueprintModel,
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const topo = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2);
  d.texto(x0, topo + 6, 'ESQUEMA VERTICAL ELÉTRICO', 3.2);
  desenharEsquemaVerticalEletrico(d, model, opcoes.hipotesesEletricas, x0, topo + 12, enq.utilLarguraMm, enq.utilAlturaMm - 14);
  desenharCarimbo(d, opcoes, enq);
}

/**
 * A FOLHA DE LEGENDA E DETALHES HIDROSSANITÁRIOS (E2.1, 28/09/2026): a legenda
 * do desenho inteiro — condutos por rede × material × DN, conexões, pontos e
 * peças que EXISTEM — e, abaixo dela (E2.2), os isométricos por ambiente molhado.
 */
export function desenharFolhaDeDetalhesHidro(
  d: Desenhista,
  model: BlueprintModel,
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const y0 = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2) + 6;
  d.texto(x0, y0, 'LEGENDA E DETALHES HIDROSSANITÁRIOS', 3.2);
  const alturaDaLegenda = desenharLegendaHidro(d, model, x0, y0 + 9, enq.utilLarguraMm);
  // E2.2: os isométricos por ambiente molhado, no resto da folha.
  const isos = isometricosDoModelo(model);
  if (isos.length > 0) {
    const yIso = y0 + 9 + alturaDaLegenda + 8;
    d.texto(x0, yIso, 'ISOMÉTRICOS', 3.0);
    const topo = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2);
    const livre = topo + enq.utilAlturaMm - (yIso + 4);
    const { deFora } = desenharIsometricos(d, isos, x0, yIso + 4, enq.utilLarguraMm, livre);
    if (deFora > 0) d.texto(x0 + 40, yIso, `+${deFora} isométrico(s) não couberam nesta folha — use um papel maior.`, 2.0, '#b91c1c');
  }
  desenharCarimbo(d, opcoes, enq);
}

/**
 * A FOLHA DE LEGENDA DE INCÊNDIO (E8.1, 01/10/2026): o quadro-resumo das
 * medidas de segurança (classificação + exigências da E0, das premissas do
 * estudo) e a legenda dos símbolos com a quantidade.
 */
export function desenharFolhaDeIncendio(d: Desenhista, model: BlueprintModel, opcoes: OpcoesExportacao, enq: Enquadramento): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const y0 = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2) + 6;
  d.texto(x0, y0, 'SEGURANÇA CONTRA INCÊNDIO — QUADRO-RESUMO E LEGENDA', 3.2);
  const quadro = opcoes.hipotesesDeIncendio
    ? (() => {
        const classificacao = classificarEdificacao(model, opcoes.hipotesesDeIncendio!.classificacao);
        return { classificacao, exigencias: exigenciasDaEdificacao(classificacao) };
      })()
    : null;
  desenharLegendaDeIncendio(d, model, x0, y0 + 9, enq.utilLarguraMm, quadro);
  desenharCarimbo(d, opcoes, enq);
}

/**
 * E8.3: a FOLHA DE DETALHES DE INCÊNDIO — o isométrico da rede inteira, o
 * esquema vertical das colunas de incêndio (CI-n) e, embaixo, os detalhes
 * típicos do que o desenho tem (abrigo, VGA, casa de bombas).
 */
export function desenharFolhaDeDetalhesDeIncendio(d: Desenhista, model: BlueprintModel, opcoes: OpcoesExportacao, enq: Enquadramento): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const topo = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2);
  const w = enq.utilLarguraMm;
  d.texto(x0, topo + 6, 'INCÊNDIO — ISOMÉTRICO, ESQUEMA VERTICAL E DETALHES', 3.2);
  const temDetalhe = detalhesDoModelo(model).length > 0;
  const alturaUtil = enq.utilAlturaMm - 12;
  const alturaDosDetalhes = temDetalhe ? Math.min(78, alturaUtil * 0.42) : 0;
  const alturaDeCima = alturaUtil - alturaDosDetalhes - (temDetalhe ? 4 : 0);
  const iso = isometricoDeIncendio(model);
  const temColuna = colunasDoModelo(model).some((c) => c.disciplina === 'INCENDIO');
  const larguraDoIso = temColuna ? w * 0.55 : w;
  if (iso) desenharIsometrico(d, iso, x0, topo + 10, larguraDoIso - 3, alturaDeCima);
  else d.texto(x0, topo + 14, 'Sem tubulação de incêndio no desenho.', 2.2, '#555555');
  if (temColuna) desenharEsquemaVertical(d, model, ['INCENDIO'], x0 + larguraDoIso + 2, topo + 10, w - larguraDoIso - 2, alturaDeCima);
  if (temDetalhe) desenharDetalhesDeIncendio(d, model, opcoes.hipotesesDeIncendio?.hidraulica, x0, topo + 10 + alturaDeCima + 4, w, alturaDosDetalhes);
  desenharCarimbo(d, opcoes, enq);
}

/**
 * A FOLHA DE LEGENDA DE CLIMATIZAÇÃO (E8.1 da climatização, 07/10/2026): o
 * quadro-resumo (equipamentos e capacidade declarada por pavimento), as linhas
 * das três redes e os símbolos que existem no desenho, com a quantidade.
 */
export function desenharFolhaDeClimatizacao(d: Desenhista, model: BlueprintModel, opcoes: OpcoesExportacao, enq: Enquadramento): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const y0 = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2) + 6;
  d.texto(x0, y0, 'CLIMATIZAÇÃO — QUADRO-RESUMO E LEGENDA', 3.2);
  desenharLegendaDeClimatizacao(d, model, x0, y0 + 9, enq.utilLarguraMm);
  desenharCarimbo(d, opcoes, enq);
}

/**
 * E8.2 da climatização: a FOLHA DE DETALHES — o isométrico da rede inteira
 * (linha, dreno e dutos, todos os pavimentos) e, embaixo, os detalhes típicos
 * do que o desenho tem (evaporadora, condensadora, dreno com sifão, difusor).
 */
export function desenharFolhaDeDetalhesDeClimatizacao(d: Desenhista, model: BlueprintModel, opcoes: OpcoesExportacao, enq: Enquadramento): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const topo = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2);
  const w = enq.utilLarguraMm;
  d.texto(x0, topo + 6, 'CLIMATIZAÇÃO — ISOMÉTRICO E DETALHES TÍPICOS', 3.2);
  const temDetalhe = detalhesDeClimatizacao(model).length > 0;
  const alturaUtil = enq.utilAlturaMm - 12;
  const alturaDosDetalhes = temDetalhe ? Math.min(78, alturaUtil * 0.42) : 0;
  const alturaDeCima = alturaUtil - alturaDosDetalhes - (temDetalhe ? 4 : 0);
  const iso = isometricoDeClimatizacao(model);
  if (iso) desenharIsometrico(d, iso, x0, topo + 10, w - 3, alturaDeCima);
  else d.texto(x0, topo + 14, 'Sem linha frigorígena, dreno ou duto no desenho.', 2.2, '#555555');
  if (temDetalhe) desenharDetalhesDeClimatizacao(d, model, x0, topo + 10 + alturaDeCima + 4, w, alturaDosDetalhes);
  desenharCarimbo(d, opcoes, enq);
}

/** E9.3 da climatização: a folha da LISTA DE MATERIAIS — total, por sistema e por pavimento. */
export function desenharFolhaDaListaDeMateriaisClimatizacao(d: Desenhista, model: BlueprintModel, opcoes: OpcoesExportacao, enq: Enquadramento): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const topo = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2);
  d.texto(x0, topo + 6, 'LISTA DE MATERIAIS — CLIMATIZAÇÃO', 3.2);
  if (!opcoes.hipotesesDeClimatizacao) d.texto(x0, topo + 10, 'Premissas padrão (o estudo não as enviou): suportes, cabo, gás e chapa pelos valores típicos.', 1.8, '#555555');
  desenharListaDeMateriaisClimatizacao(d, materiaisDeClimatizacao(model, opcoes.hipotesesDeClimatizacao ?? HIPOTESES_CLIMATIZACAO_PADRAO), x0, topo + 14, enq.utilLarguraMm, enq.utilAlturaMm - 18);
  desenharCarimbo(d, opcoes, enq);
}

/** E8.2: a folha da PLANILHA DE PRESSÕES — tabela dos trechos e das peças e a curva da bomba. */
export function desenharFolhaDePressoesDeIncendio(d: Desenhista, model: BlueprintModel, opcoes: OpcoesExportacao, enq: Enquadramento): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  const y0 = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2) + 6;
  if (!opcoes.hipotesesDeIncendio) {
    d.texto(x0, y0, 'PLANILHA DE PRESSÕES — INCÊNDIO', 3.2);
    d.texto(x0, y0 + 8, 'Premissas de incêndio do estudo não informadas — o cálculo precisa delas.', 2.2, '#b91c1c');
  } else {
    const { calculo, bomba } = calculoDoEstudo(model, opcoes.hipotesesDeIncendio);
    desenharFolhaDePressoes(d, model, calculo, bomba, x0, y0, enq.utilLarguraMm, enq.utilAlturaMm - 12);
  }
  desenharCarimbo(d, opcoes, enq);
}

/**
 * A FOLHA do diagrama unifilar (15/09/2026): um quadro por bloco, empilhados;
 * um quadro mais largo que a folha é ENCOLHIDO para caber (o barramento é um
 * só, não quebra linha). O rodapé lista só os símbolos que aparecem.
 */
export function desenharFolhaDoUnifilar(
  d: Desenhista,
  model: BlueprintModel,
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
): void {
  const x0 = enq.offsetXMm - Math.max(0, (enq.utilLarguraMm - enq.desenhoLarguraMm) / 2);
  let y = enq.offsetYMm - Math.max(0, (enq.utilAlturaMm - enq.desenhoAlturaMm) / 2) + 6;
  d.texto(x0, y, 'DIAGRAMA UNIFILAR', 3.2);
  y += 7;
  const diagramas = montarUnifilar(model, opcoes.hipotesesEletricas);
  if (diagramas.length === 0) d.texto(x0, y, 'Sem quadro de distribuição neste desenho.', 2.2, '#555555');
  if (!opcoes.unifilarPorQuadro && temHierarquia(diagramas)) {
    // E4.5: com hierarquia, a ÁRVORE (entradas em cima, filhos embaixo, ligados) — encolhida para caber na largura.
    const lay = layoutDaArvore(diagramas);
    const k = Math.min(1, enq.utilLarguraMm / Math.max(1, lay.larguraMm));
    const m = desenharUnifilarEmArvore(d, diagramas, x0, y, k);
    y += m.alturaMm + 8;
  } else {
    for (const dg of diagramas) {
      const { larguraMm, alturaMm } = medidasDoUnifilar(dg);
      const k = Math.min(1, enq.utilLarguraMm / larguraMm);
      desenharUnifilar(d, dg, x0, y, k);
      y += alturaMm * k + 8;
    }
  }
  y += 2;
  for (const l of rodapeDoUnifilar(diagramas)) {
    d.texto(x0, y, l, 1.9, '#555555');
    y += 3.6;
  }
  desenharCarimbo(d, opcoes, enq);
}

// ─────────────────────────────────────────────────────────────────────────────
// Elevações — a MESMA interface `Desenhista`, o mesmo carimbo, papel próprio
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Enquadra UMA elevação. A caixa vem de `projecao.bbox`, já em (u, v) mm reais —
 * a projeção é função pura do kernel (`utils/blueprintElevation.ts`), então o
 * enquadramento aqui não recalcula geometria nenhuma.
 */
export function enquadrarElevacao(
  projecao: ProjecaoElevacao | ProjecaoCorte,
  denominador: number,
  papel: Papel,
): Enquadramento {
  const utilLarguraMm = papel.larguraMm - 2 * MARGEM_MM;
  const utilAlturaMm = papel.alturaMm - 2 * MARGEM_MM - CARIMBO_MM;

  // VAZIO significa "nao ha o que desenhar", e num corte isso inclui o que o
  // plano atravessa: um corte por um pavimento so de pilares nao tem parede
  // atras nenhuma, e recusar a prancha por isso seria recusar o desenho certo.
  // O TERRENO também é desenho (13/10/2026): o corte de um estudo só com lote e platô
  // era recusado como "vazio" — a mesma correção que a tela recebeu em 10/09/2026.
  const comTerreno = temPerfilDoTerreno(projecao);
  // A MASSA também (29/10/2026): o estudo só de blocos era recusado como "vazio".
  const vazio =
    projecao.paredes.every((p) => p.degenerada) &&
    (!('cortados' in projecao) || projecao.cortados.length === 0) &&
    !comTerreno &&
    (projecao.massa ?? []).length === 0;
  const larguraRealMm = projecao.bbox.uMax - projecao.bbox.uMin;
  const alturaRealMm = projecao.bbox.vMax - projecao.bbox.vMin;
  // Com terreno, a faixa da cadeia de comprimentos fica reservada ABAIXO do desenho.
  const faixa = comTerreno ? FAIXA_DOS_COMPRIMENTOS_MM : 0;

  const desenhoLarguraMm = larguraRealMm / denominador;
  const desenhoAlturaMm = alturaRealMm / denominador;
  const cabe =
    !vazio && desenhoLarguraMm <= utilLarguraMm && desenhoAlturaMm + faixa <= utilAlturaMm;

  const escalaSugerida =
    ESCALAS.find(
      (d) => larguraRealMm / d <= utilLarguraMm && alturaRealMm / d + faixa <= utilAlturaMm,
    ) ?? null;

  return {
    cabe,
    vazio,
    ocupacao:
      utilLarguraMm > 0 && utilAlturaMm > 0
        ? Math.max(desenhoLarguraMm / utilLarguraMm, (desenhoAlturaMm + faixa) / utilAlturaMm)
        : 0,
    desenhoLarguraMm,
    desenhoAlturaMm,
    utilLarguraMm,
    utilAlturaMm,
    offsetXMm: MARGEM_MM + Math.max(0, (utilLarguraMm - desenhoLarguraMm) / 2),
    offsetYMm: MARGEM_MM + Math.max(0, (utilAlturaMm - desenhoAlturaMm - faixa) / 2),
    escalaSugerida,
  };
}

/**
 * Frente 3a, aparência: as partes da esquadria (fachada ou corte) — preenchimento, hachura do material e contorno
 * fino, nessa ordem. O QUE pintar vem de `pinturasDasPartes` (a mesma conta da tela).
 */
/** A hachura do material da peça em planta (3c, entrega 2): o traço fino da hachura de material. */
function desenharHachuraDaPeca(d: Desenhista, linhas: ReturnType<typeof hachuraEmPlanta>, px: (x: number) => number, py: (y: number) => number): void {
  for (const s of linhas) d.linha(px(s.a.x), py(s.a.y), px(s.b.x), py(s.b.y), { espessuraMm: 0.06, cor: COR_HACHURA_DE_MATERIAL });
}

function pintarPartesDaEsquadria(
  d: Desenhista,
  pinturas: readonly PinturaNaVista[],
  caixa: (uMin: number, uMax: number, vMin: number, vMax: number) => { x: number; y: number; w: number; h: number },
  px: (u: number) => number,
  py: (v: number) => number,
): void {
  for (const p of pinturas) {
    const c = caixa(p.uMin, p.uMax, p.vMin, p.vMax);
    if (p.preenchimento) d.retangulo(c.x, c.y, c.w, c.h, { espessuraMm: 0, cor: p.preenchimento });
    for (const s of p.linhas) d.linha(px(s.a.x), py(s.a.y), px(s.b.x), py(s.b.y), { espessuraMm: 0.06, cor: COR_HACHURA_DE_MATERIAL });
    if (p.contorno) d.retangulo(c.x, c.y, c.w, c.h, { espessuraMm: ESPESSURA_FINA_MM, cor: COR_TRACO });
  }
}

const COR_ELEV_PAREDE = '#e8e8e8';
/** Concreto: mais escuro que a alvenaria, a hierarquia de sempre. */
const COR_ELEV_ESTRUTURA = '#b8b8b8';
/** Fundação: mais clara que o concreto aparente, porque está enterrada. */
const COR_ELEV_FUNDACAO = '#d8d0c4';
/** Telhado: tom de telha, o único item que sai como polígono (é inclinado). */
const COR_ELEV_TELHADO = '#d9b8a3';
/** Bloco de massa (29/10/2026): em vista, claro; cortado pelo plano, o cinza do concreto cortado. */
const COR_ELEV_MASSA = '#f1f1f1';
const COR_ELEV_MASSA_CORTADA = '#c8c8c8';

/**
 * Desenha uma elevação no papel: linha do solo e tudo o mais numa passada só,
 * do fundo para a frente (painter's algorithm, a MESMA ordenação do renderer de
 * tela).
 *
 * Não é remoção de linha oculta de verdade — ninguém recorta aresta contra
 * superfície. É o algoritmo do pintor feito direito: como tudo aqui é opaco,
 * ordenar uma vez e pintar em ordem dá o mesmo resultado visível. O que fica de
 * fora é o caso que exige recorte — peça que atravessa PARCIALMENTE outra.
 */
export function desenharElevacao(
  d: Desenhista,
  projecao: ProjecaoElevacao | ProjecaoCorte,
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
): void {
  const bb = projecao.bbox;
  const px = (u: number) => enq.offsetXMm + (u - bb.uMin) / opcoes.denominador;
  // v (cota) cresce para cima; o papel, para baixo.
  const py = (v: number) =>
    enq.offsetYMm + (enq.desenhoAlturaMm - (v - bb.vMin) / opcoes.denominador);

  // Linha do solo.
  d.linha(px(bb.uMin), py(projecao.linhaDoSolo.v), px(bb.uMax), py(projecao.linhaDoSolo.v), {
    espessuraMm: 0.3,
    cor: COR_TRACO,
  });

  // O TERRENO e o PLATÔ (13/10/2026) — fundo, antes dos itens, como na tela.
  if (temPerfilDoTerreno(projecao)) desenharTerrenoDoCorte(d, projecao, px, py, py(bb.vMin));

  // UMA PASSADA SÓ, DO FUNDO PARA A FRENTE — a mesma ordenação da tela, e pela
  // mesma razão. Três passes independentes (paredes, estruturas, vãos) faziam
  // cada um reordenar a profundidade do zero, então o que era pintado depois
  // cobria o que estava na frente: o vão da parede do FUNDO furava a parede da
  // frente, e a viga de trás aparecia por cima dela. O papel repetia o defeito
  // da tela.
  //
  // A ABERTURA VAI COLADA NA PAREDE QUE A HOSPEDA, e não como item próprio: ela
  // é um furo NAQUELA parede, não um objeto solto no espaço. Solta na ordenação,
  // um empate de profundidade poderia pô-la antes da própria parede — e o furo
  // sumiria sob o preenchimento dela.
  const itens: { profundidade: number; pintar: () => void }[] = [];
  const caixa = (uMin: number, uMax: number, vMin: number, vMax: number) => ({
    x: px(uMin),
    y: py(vMax),
    w: (uMax - uMin) / opcoes.denominador,
    h: (vMax - vMin) / opcoes.denominador,
  });
  const preencher = (c: { x: number; y: number; w: number; h: number }, cor: string) =>
    d.poligono(
      [
        { x: c.x, y: c.y },
        { x: c.x + c.w, y: c.y },
        { x: c.x + c.w, y: c.y + c.h },
        { x: c.x, y: c.y + c.h },
      ],
      cor,
    );

  // A MASSA (29/10/2026), por baixo das peças: cada bloco um retângulo com as linhas dos pavimentos e o nome. O que o
  // plano corta sai mais escuro e com o traço grosso; o subsolo, tracejado (à mão, 1,5/1 mm, como o símbolo do vão).
  const tracejar = (x0: number, y0: number, x1: number, y1: number, estilo: EstiloTraco) => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    for (let k = 0; k < L; k += 2.5) {
      const e = Math.min(k + 1.5, L);
      d.linha(x0 + ((x1 - x0) * k) / L, y0 + ((y1 - y0) * k) / L, x0 + ((x1 - x0) * e) / L, y0 + ((y1 - y0) * e) / L, estilo);
    }
  };
  for (const b of projecao.massa ?? []) {
    const c = caixa(b.uMin, b.uMax, b.vMin, b.vMax);
    preencher(c, b.cortado ? COR_ELEV_MASSA_CORTADA : COR_ELEV_MASSA);
    for (const v of b.pisos) d.linha(c.x, py(v), c.x + c.w, py(v), { espessuraMm: ESPESSURA_FINA_MM, cor: COR_TRACO });
    const contorno = { espessuraMm: b.cortado ? 0.5 : 0.25, cor: COR_TRACO };
    if (b.enterrado) {
      tracejar(c.x, c.y, c.x + c.w, c.y, contorno);
      tracejar(c.x + c.w, c.y, c.x + c.w, c.y + c.h, contorno);
      tracejar(c.x + c.w, c.y + c.h, c.x, c.y + c.h, contorno);
      tracejar(c.x, c.y + c.h, c.x, c.y, contorno);
    } else d.retangulo(c.x, c.y, c.w, c.h, contorno);
    if ((opcoes.exibirNaMassa?.blocos ?? true) && c.w > 12 && c.h > 5 && nomeDoBlocoAVista(projecao.massa ?? [], b)) d.texto(c.x + c.w / 2, c.y + 3.2, b.nome, 2.2, COR_TRACO, { centralizar: true });
  }
  // A largura do texto: a do desenhista, quando ele sabe medir; senão, a estimativa de 0,6 × altura por letra.
  const larguraDe = (t: string, altura: number) => (d.larguraDoTexto ? d.larguraDoTexto(t, altura) : t.length * altura * 0.6);
  // AS UNIDADES (09/11/2026): a divisa tracejada de cada trecho e o número (com a Posição, se ligada e se couber).
  if (opcoes.exibirNaMassa?.unidades ?? true) {
    for (const u of projecao.unidadesDaMassa ?? []) {
      const c = caixa(u.uMin, u.uMax, u.vMin, u.vMax);
      const fina = { espessuraMm: ESPESSURA_FINA_MM, cor: COR_TRACO };
      tracejar(c.x, c.y, c.x, c.y + c.h, fina);
      tracejar(c.x + c.w, c.y, c.x + c.w, c.y + c.h, fina);
      const altura = Math.min(1.8, c.h * 0.4);
      const texto = textosDaUnidade(u, opcoes.exibirNaMassa?.posicao ?? true).find((t) => larguraDe(t, altura) + 1 <= c.w);
      if (texto && altura >= 1) d.texto(c.x + c.w / 2, c.y + c.h / 2 + altura / 2, texto, altura, COR_TRACO, { centralizar: true });
    }
  }
  // OS PAVIMENTOS (09/11/2026): "nome +elevação" ao lado do bloco — por fora no começo e no fim do conjunto.
  if ((opcoes.exibirNaMassa?.pavimentos ?? true) && (projecao.massa ?? []).length > 0) {
    for (const r of rotulosDosPavimentos(projecao.massa ?? [])) {
      const altura = 1.8;
      const x = px(r.u);
      const y = py(r.v) + altura / 2;
      const largura = larguraDe(r.texto, altura);
      d.texto(r.lado === 'INICIO' ? x - 1.5 - largura : r.lado === 'FIM' ? x + 1.5 : x + 1, y, r.texto, altura, '#333333');
    }
  }

  for (const p of projecao.paredes) {
    if (p.degenerada) continue;
    const vaos = projecao.aberturas.filter((a) => a.wallId === p.wallId);
    itens.push({
      profundidade: p.profundidade,
      pintar: () => {
        const c = caixa(p.uMin, p.uMax, p.vMin, p.vMax);
        preencher(c, COR_ELEV_PAREDE);
        d.retangulo(c.x, c.y, c.w, c.h, {
          espessuraMm: p.ehContorno ? 0.35 : ESPESSURA_FINA_MM,
          cor: COR_TRACO,
        });
        // Modelos de parede: o padrão de superfície da camada da face (a mesma conta da tela), sob os vãos.
        const face = pinturaDaFaceDaParede(p, opcoes.materiaisPorCodigo);
        if (face) pintarPartesDaEsquadria(d, [face], caixa, px, py);
        for (const a of vaos) {
          const v = caixa(a.uMin, a.uMax, a.vMin, a.vMax);
          d.retangulo(v.x, v.y, v.w, v.h, { espessuraMm: 0, cor: '#ffffff' });
          d.retangulo(v.x, v.y, v.w, v.h, { espessuraMm: ESPESSURA_FINA_MM, cor: COR_TRACO });
          // Frente 3a: as partes pelo material, sobre o branco e sob o símbolo das folhas.
          pintarPartesDaEsquadria(d, pinturasDasPartes(a.partes ?? [], a.materiais, opcoes.materiaisPorCodigo, 'FACHADA'), caixa, px, py);
          // F8: as folhas e a bandeira (a mesma conta da tela e do DXF); tracejado à mão, 1,5/1 mm.
          for (const s of simboloDaElevacao(a)) {
            const x0 = px(s.a.u), y0 = py(s.a.v), x1 = px(s.b.u), y1 = py(s.b.v);
            const estilo = { espessuraMm: ESPESSURA_FINA_MM, cor: COR_TRACO };
            if (!s.tracejado) {
              d.linha(x0, y0, x1, y1, estilo);
              continue;
            }
            const L = Math.hypot(x1 - x0, y1 - y0);
            for (let k = 0; k < L; k += 2.5) {
              const e = Math.min(k + 1.5, L);
              d.linha(x0 + ((x1 - x0) * k) / L, y0 + ((y1 - y0) * k) / L, x0 + ((x1 - x0) * e) / L, y0 + ((y1 - y0) * e) / L, estilo);
            }
          }
        }
      },
    });
  }

  for (const e of projecao.estruturas) {
    if (e.degenerada) continue;
    itens.push({
      profundidade: e.profundidade,
      pintar: () => {
        const c = caixa(e.uMin, e.uMax, e.vMin, e.vMax);
        preencher(c, e.enterrada ? COR_ELEV_FUNDACAO : COR_ELEV_ESTRUTURA);
        d.retangulo(c.x, c.y, c.w, c.h, { espessuraMm: ESPESSURA_FINA_MM, cor: COR_TRACO });
      },
    });
  }

  // TELHADO: polígono, não caixa — a água é inclinada e a caixa envolvente
  // desenharia um bloco onde a fachada mostra a rampa. Mesma decisão do
  // `ElevationCanvas`.
  for (const a of projecao.telhados ?? []) {
    if (a.degenerada) continue;
    itens.push({
      profundidade: a.profundidade,
      pintar: () => {
        const pts = a.pontos.map((p) => ({ x: px(p.u), y: py(p.v) }));
        d.poligono(pts, COR_ELEV_TELHADO);
        for (let i = 0; i < pts.length; i++) {
          const q = pts[(i + 1) % pts.length];
          d.linha(pts[i].x, pts[i].y, q.x, q.y, { espessuraMm: 0.35, cor: COR_TRACO });
        }
      },
    });
  }

  // ESCADA E RAMPA: uma silhueta por fatia, na ordem de subida — a mesma
  // decisão do `ElevationCanvas`, e pela mesma razão (ver `EscadaElevacao`).
  for (const e of projecao.escadas ?? []) {
    if (e.degenerada) continue;
    itens.push({
      profundidade: e.profundidade,
      pintar: () => {
        for (const fatia of e.fatias) {
          if (fatia.length < 3) continue;
          const pts = fatia.map((p) => ({ x: px(p.u), y: py(p.v) }));
          d.poligono(pts, COR_ELEV_ESCADA);
          for (let i = 0; i < pts.length; i++) {
            const q = pts[(i + 1) % pts.length];
            d.linha(pts[i].x, pts[i].y, q.x, q.y, { espessuraMm: ESPESSURA_FINA_MM, cor: COR_TRACO });
          }
        }
      },
    });
  }

  // GUARDA-CORPO (entrega 2): cada sólido na fila com a própria profundidade; a seção (cortado) vai por cima de tudo.
  const pinturasDoGuardaCorpoNaVista = (projecao.guardaCorpos ?? []).flatMap((g) =>
    pinturasDoGuardaCorpo(g, opcoes.materiaisPorCodigo, 'cortados' in projecao ? 'CORTE' : 'FACHADA'),
  );
  for (const p of pinturasDoGuardaCorpoNaVista) {
    if (p.cortado) continue;
    itens.push({ profundidade: p.profundidade, pintar: () => pintarPartesDaEsquadria(d, [p], caixa, px, py) });
  }

  // Fundo primeiro: `profundidade` é `dot(centro, direçãoDeVisão)`, então MAIOR
  // = mais longe de quem olha.
  itens.sort((a, b) => b.profundidade - a.profundidade);
  for (const i of itens) i.pintar();

  // E2.4: as instalações ATRÁS do plano de corte — linha na cor da disciplina, esgoto
  // tracejado, a convenção da tela (`ElevationCanvas`). Linha, e não corpo: o cano
  // está quase sempre dentro da parede.
  if (opcoes.instalacoesNoCorte && 'corteId' in projecao) {
    for (const r of projecao.redes ?? []) {
      if (r.degenerada) continue;
      const a = { x: px(r.a.u), y: py(r.a.v) };
      const b = { x: px(r.b.u), y: py(r.b.v) };
      const cor = COR_DA_DISCIPLINA[r.disciplina as keyof typeof COR_DA_DISCIPLINA] ?? '#64748b';
      if (r.disciplina !== 'ESGOTO') {
        d.linha(a.x, a.y, b.x, b.y, { espessuraMm: 0.35, cor });
        continue;
      }
      const n = Math.hypot(b.x - a.x, b.y - a.y);
      for (let s = 0; s < n; s += 2.4) {
        const f = Math.min(s + 1.6, n);
        d.linha(a.x + ((b.x - a.x) * s) / n, a.y + ((b.y - a.y) * s) / n, a.x + ((b.x - a.x) * f) / n, a.y + ((b.y - a.y) * f) / n, { espessuraMm: 0.35, cor });
      }
    }
    // E8.3: as peças de incêndio atrás do plano — o abrigo (e a bomba) nas medidas, o resto
    // como marca; a sigla ao lado. O tubo sozinho não diz onde está o hidrante.
    const cor = COR_DA_DISCIPLINA.INCENDIO;
    for (const p of projecao.pecasDeIncendio ?? []) {
      const c = { x: px(p.u), y: py(p.v) };
      const ficha = FICHA_DO_PONTO_HIDRAULICO[p.tipo];
      const lw = p.larguraMm ? Math.abs(px(p.u + p.larguraMm / 2) - px(p.u - p.larguraMm / 2)) : 0;
      const lh = p.alturaMm ? Math.abs(py(p.v + p.alturaMm / 2) - py(p.v - p.alturaMm / 2)) : 0;
      if (lw >= 1.5 && lh >= 1.5) d.retangulo(c.x - lw / 2, c.y - lh / 2, lw, lh, { espessuraMm: 0.3, cor });
      else {
        const r = 0.7;
        const pts = Array.from({ length: 12 }, (_, i) => ({ x: c.x + r * Math.cos((i / 12) * Math.PI * 2), y: c.y + r * Math.sin((i / 12) * Math.PI * 2) }));
        d.poligono(pts, cor);
      }
      d.texto(c.x + Math.max(lw / 2, 0.7) + 0.6, c.y - 0.6, ficha.sigla, 1.6, cor);
    }
    // F8 (10/10/2026): os equipamentos e terminais de ar da climatização — a caixa nas medidas
    // vista no plano, com a sigla; sem medida, a marca.
    for (const p of projecao.pecasDeClimatizacao ?? []) {
      const corP = COR_DA_DISCIPLINA[p.disciplina as keyof typeof COR_DA_DISCIPLINA] ?? '#64748b';
      const c = { x: px(p.u), y: py(p.v) };
      const ficha = FICHA_DO_PONTO_HIDRAULICO[p.tipo];
      const lw = p.larguraMm ? Math.abs(px(p.u + p.larguraMm / 2) - px(p.u - p.larguraMm / 2)) : 0;
      const lh = p.alturaMm ? Math.abs(py(p.v + p.alturaMm / 2) - py(p.v - p.alturaMm / 2)) : 0;
      if (lw >= 1.5 && lh >= 1.5) d.retangulo(c.x - lw / 2, c.y - lh / 2, lw, lh, { espessuraMm: 0.3, cor: corP });
      else {
        const r = 0.7;
        d.poligono(Array.from({ length: 12 }, (_, i) => ({ x: c.x + r * Math.cos((i / 12) * Math.PI * 2), y: c.y + r * Math.sin((i / 12) * Math.PI * 2) })), corP);
      }
      d.texto(c.x + Math.max(lw / 2, 0.7) + 0.6, c.y - 0.6, ficha.sigla, 1.6, corP);
    }
  }

  // ── O QUE O PLANO CORTA — por cima de tudo, fora da ordenacao ──────────────
  //
  // A mesma regra da tela, e pela mesma razao: a face cortada E o plano, e tudo
  // o que a vista mostra esta atras dele. Poe-la na fila de profundidade seria
  // pedir a um empate que decidisse o que ja esta decidido.
  //
  // O TRACO E GROSSO porque numa prancha a espessura da linha e o que separa o
  // que foi cortado do que e vista. Sem ela o corte se le como uma elevacao com
  // paredes a mais, e o desenho perde exatamente a informacao que o justifica.
  if ('cortados' in projecao) {
    for (const c of projecao.cortados) {
      const pts = c.pontos.map((q) => ({ x: px(q.u), y: py(q.v) }));
      d.poligono(
        pts,
        opcoes.instalacoesNoCorte && c.familia === 'REDE'
          ? (COR_DA_DISCIPLINA[c.disciplina as keyof typeof COR_DA_DISCIPLINA] ?? COR_CORTE_PAREDE)
          : c.familia === 'TELHADO'
          ? COR_CORTE_TELHADO
          : c.familia === 'ESTRUTURA'
            ? COR_CORTE_ESTRUTURA
            : c.familia === 'ESCADA'
              ? COR_CORTE_ESCADA
              : COR_CORTE_PAREDE,
      );
      for (let i = 0; i < pts.length; i++) {
        const q = pts[(i + 1) % pts.length];
        d.linha(pts[i].x, pts[i].y, q.x, q.y, { espessuraMm: 0.5, cor: COR_TRACO });
      }
      // O vao do que foi cortado: branco por cima, com moldura fina. E o que faz
      // a porta atravessada aparecer — e e por isso que se escolhe onde passar a
      // linha de corte.
      for (const v of c.vaos) {
        const cx = caixa(v.uMin, v.uMax, v.vMin, v.vMax);
        d.retangulo(cx.x, cx.y, cx.w, cx.h, { espessuraMm: 0, cor: '#ffffff' });
        d.retangulo(cx.x, cx.y, cx.w, cx.h, { espessuraMm: ESPESSURA_FINA_MM, cor: COR_TRACO });
        // Frente 3a: o PERFIL CORTADO da esquadria por cima do vão — material ou neutro de corte.
        pintarPartesDaEsquadria(d, pinturasDasPartes(v.perfil ?? [], v.materiais, opcoes.materiaisPorCodigo, 'CORTE'), caixa, px, py);
      }
    }
    // Guarda-corpo (entrega 2): a SEÇÃO por cima de tudo, depois das faces cortadas — a mesma regra da tela.
    pintarPartesDaEsquadria(d, pinturasDoGuardaCorpoNaVista.filter((p) => p.cortado), caixa, px, py);
  }

  // ANOTAÇÕES (E8.1) desta vista: as do corte (por id) ou da elevação (por direção).
  const daVista = (opcoes.anotacoes ?? []).filter((a) =>
    'corteId' in projecao ? a.vista.tipo === 'CORTE' && a.vista.corteId === projecao.corteId : a.vista.tipo === 'ELEVACAO' && a.vista.direcao === projecao.direcao,
  );
  desenharAnotacoes(d, daVista, opcoes.denominador, px, py);

  // AS MEDIDAS DO TERRENO (13/10/2026) — por cima de tudo, a mesma conta da tela.
  if (temPerfilDoTerreno(projecao)) desenharMedidasDoCorte(d, projecao, opcoes, px, py, py(bb.vMin));

  desenharCarimbo(d, opcoes, enq, revisoesDasAnotacoes(daVista));
}

// ─────────────────────────────────────────────────────────────────────────────
// O terreno e as medidas do CORTE na prancha (13/10/2026)
// ─────────────────────────────────────────────────────────────────────────────

/** Abaixo do corte com terreno: duas linhas de cota (trechos do projeto e o perfil). */
export const FAIXA_DOS_COMPRIMENTOS_MM = 10;
const COR_TERRENO_PRANCHA = '#92400e';
const COR_TERRA_PRANCHA = '#f5efe8';
const COR_PLATO_PRANCHA = '#1d4ed8';
const COR_MEDIDA_CORTE_PRANCHA = '#dc2626';
const COR_MEDIDA_ATERRO_PRANCHA = '#2563eb';
const COR_MEDIDA_TALUDE_PRANCHA = '#475569';
const COR_MEDIDA_MURO_PRANCHA = '#78350f';
const COR_PISO_PRANCHA = '#475569';
const TEXTO_MEDIDA_MM = 1.8;

export function temPerfilDoTerreno(p: ProjecaoElevacao | ProjecaoCorte): p is ProjecaoCorte {
  return 'cortados' in p && (p.perfilDoTerreno ?? []).some((pedaco) => pedaco.length >= 2);
}

/** Polilinha tracejada com a FASE contínua (os pontos do platô estão a 250 mm — menos que um traço a 1:200). */
function polilinhaTracejada(d: Desenhista, pts: { x: number; y: number }[], estilo: EstiloTraco, cheio = 1.6, periodo = 2.6): void {
  let s = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const comp = Math.hypot(b.x - a.x, b.y - a.y);
    if (comp < 1e-9) continue;
    let t = 0;
    while (t < comp) {
      const fase = (s + t) % periodo;
      const passo = Math.min(comp - t, fase < cheio ? cheio - fase : periodo - fase);
      if (fase < cheio) d.linha(a.x + ((b.x - a.x) * t) / comp, a.y + ((b.y - a.y) * t) / comp, a.x + ((b.x - a.x) * (t + passo)) / comp, a.y + ((b.y - a.y) * (t + passo)) / comp, estilo);
      t += passo;
    }
    s += comp;
  }
}

/** O perfil do terreno com a terra embaixo e a linha do platô tracejada — o fundo do corte. */
function desenharTerrenoDoCorte(d: Desenhista, proj: ProjecaoCorte, px: (u: number) => number, py: (v: number) => number, yFundo: number): void {
  for (const pedaco of proj.perfilDoTerreno ?? []) {
    if (pedaco.length < 2) continue;
    const pts = pedaco.map((q) => ({ x: px(q.u), y: py(q.v) }));
    d.poligono([...pts, { x: pts[pts.length - 1].x, y: yFundo }, { x: pts[0].x, y: yFundo }], COR_TERRA_PRANCHA);
    for (let i = 0; i + 1 < pts.length; i++) d.linha(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, { espessuraMm: 0.25, cor: COR_TERRENO_PRANCHA });
  }
  for (const pedaco of proj.platoNoCorte ?? []) {
    if (pedaco.length < 2) continue;
    polilinhaTracejada(d, pedaco.map((q) => ({ x: px(q.u), y: py(q.v) })), { espessuraMm: 0.35, cor: COR_PLATO_PRANCHA });
  }
}

/**
 * As medidas do terreno no papel — `medidasDoCorte`, a MESMA conta da tela: níveis
 * (triângulo + cota), o maior corte e o maior aterro, a altura de cada talude e muro, e
 * a cadeia de comprimentos na faixa reservada abaixo do desenho. Rótulo que cairia
 * sobre outro é pulado, na ordem de importância.
 */
function desenharMedidasDoCorte(
  d: Desenhista,
  proj: ProjecaoCorte,
  opcoes: OpcoesExportacao,
  px: (u: number) => number,
  py: (v: number) => number,
  yFundo: number,
): void {
  const comCotas = opcoes.cotasDoTerrenoNoCorte !== false;
  const comComprimentos = opcoes.comprimentosNoCorte !== false;
  if (!comCotas && !comComprimentos) return;
  const m = medidasDoCorte(proj);
  const A = TEXTO_MEDIDA_MM;
  const ocupados: { x: number; y: number; w: number; h: number }[] = [];
  // `y` é a linha de base; `alinhar` diz onde `x` cai no texto.
  const rotulo = (t: string, x: number, y: number, cor: string, alinhar: 'esq' | 'centro' | 'dir'): boolean => {
    const w = larguraDoTextoNoPapel(d, t, A);
    const x0 = alinhar === 'esq' ? x : alinhar === 'centro' ? x - w / 2 : x - w;
    const caixa = { x: x0 - 0.3, y: y - A - 0.2, w: w + 0.6, h: A + 0.6 };
    if (ocupados.some((o) => caixa.x < o.x + o.w && o.x < caixa.x + caixa.w && caixa.y < o.y + o.h && o.y < caixa.y + caixa.h)) return false;
    ocupados.push(caixa);
    d.texto(x0, y, t, A, cor);
    return true;
  };
  const fina = (cor: string) => ({ espessuraMm: ESPESSURA_FINA_MM, cor });

  if (comCotas) {
    for (const c of m.verticais) {
      const x = px(c.u);
      const y1 = py(c.vDe);
      const y2 = py(c.vAte);
      if (Math.abs(y1 - y2) < 1.5) continue;
      const cor = c.tipo === 'CORTE' ? COR_MEDIDA_CORTE_PRANCHA : c.tipo === 'ATERRO' ? COR_MEDIDA_ATERRO_PRANCHA : c.tipo === 'MURO' ? COR_MEDIDA_MURO_PRANCHA : COR_MEDIDA_TALUDE_PRANCHA;
      const estilo = { espessuraMm: c.tipo === 'CORTE' || c.tipo === 'ATERRO' ? 0.25 : ESPESSURA_FINA_MM, cor };
      d.linha(x, y1, x, y2, estilo);
      d.linha(x - 0.8, y1, x + 0.8, y1, estilo);
      d.linha(x - 0.8, y2, x + 0.8, y2, estilo);
      const meio = (y1 + y2) / 2 + A / 2;
      if (!rotulo(c.rotulo, x + 1, meio, cor, 'esq')) rotulo(c.rotulo, x - 1, meio, cor, 'dir');
    }
    for (const n of m.niveis) {
      const x = px(n.u);
      const y = py(n.v);
      const cor = n.tipo === 'TERRENO' ? COR_TERRENO_PRANCHA : n.tipo === 'PLATO' ? COR_PLATO_PRANCHA : COR_PISO_PRANCHA;
      if (!rotulo(n.rotulo, x, y - 1.8, cor, 'centro')) continue;
      d.poligono([{ x, y }, { x: x - 0.9, y: y - 1.4 }, { x: x + 0.9, y: y - 1.4 }], cor);
    }
  }

  if (comComprimentos) {
    for (const c of m.horizontais) {
      const y = yFundo + 4 + c.linha * 4;
      const a = px(c.uDe);
      const b = px(c.uAte);
      if (Math.abs(b - a) < 1) continue;
      const cor = c.tipo === 'PLATO' ? COR_PLATO_PRANCHA : c.tipo === 'TALUDE' ? COR_MEDIDA_TALUDE_PRANCHA : COR_TERRENO_PRANCHA;
      d.linha(a, y, b, y, fina(cor));
      d.linha(a, y - 1, a, y + 1, fina(cor));
      d.linha(b, y - 1, b, y + 1, fina(cor));
      // O número só se couber entre os dois traços — senão a cota fica só desenhada.
      if (larguraDoTextoNoPapel(d, c.rotulo, A) + 1 <= Math.abs(b - a)) rotulo(c.rotulo, (a + b) / 2, y - 0.5, cor, 'centro');
    }
  }
}

/** O que o plano de CORTE atravessa — cheio, como manda a prancha. */
const COR_CORTE_PAREDE = '#94a3b8';
const COR_CORTE_ESTRUTURA = '#475569';
const COR_CORTE_TELHADO = '#9a3412';
const COR_CORTE_ESCADA = '#64748b';
/** Escada e rampa em vista: o cinza da pedra, entre a parede e o concreto. */
const COR_ELEV_ESCADA = '#cbd5e1';

const COR_COTA = '#333333';
const TEXTO_COTA_MM = 2.0;
/** O laranja do envelope na tela. */
const COR_ENVELOPE_PRANCHA = '#f59e0b';

/** Um anel fechado tracejado (2 mm cheio, 1 mm vazio) — o `Desenhista` não tem tracejado. */
/** F16: o traço do mobiliário — quase preto (lê melhor impresso que o cinza de antes). */
const COR_DO_MOBILIARIO = '#1f2937';

/**
 * Uma polilinha do símbolo de mobiliário no papel, na pena dela; tracejada com a FASE contínua ao longo da
 * polilinha (1,2 cheio · 0,8 vazio mm) — a elipse tesselada tem lados menores que o traço, e recomeçar a fase em
 * cada lado a desenharia cheia.
 */
/** O nome do OUTRO (3c) no centro da caixa, centralizado — os outros tipos têm o desenho próprio. */
function textoDoOutro(d: Desenhista, c: Componente, px: (x: number) => number, py: (y: number) => number): void {
  const t = textoDaPecaNaPlanta(c);
  if (t) d.texto(px(c.at.x), py(c.at.y), t, ESPESSURA_TEXTO_MM * 0.8, COR_DO_MOBILIARIO, { centralizar: true });
}

export function linhaDoMobiliario(d: Desenhista, pts: { x: number; y: number }[], pena: Pena, tracejada: boolean, cor: string): void {
  const estilo = { espessuraMm: PENA_MM[pena], cor };
  if (!tracejada) {
    for (let i = 0; i + 1 < pts.length; i++) d.linha(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, estilo);
    return;
  }
  const CHEIO = 1.2;
  const PERIODO = 2;
  // A um fio de uma fronteira (fim do período, fim do traço cheio) o resto viraria ~1e-16 e `t + resto === t`: o laço
  // desenhava linhas de comprimento zero para sempre (planta humanizada a 1:75, 11/11/2026). Com a folga, quem está a
  // menos de EPS da fronteira já está do outro lado — o passo nunca é menor que EPS.
  const EPS = 1e-9;
  let s = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const comp = Math.hypot(b.x - a.x, b.y - a.y);
    if (comp < 1e-9) continue;
    let t = 0;
    while (t < comp) {
      const bruta = (s + t) % PERIODO;
      const fase = PERIODO - bruta < EPS ? 0 : bruta;
      const cheio = fase < CHEIO - EPS;
      const resto = cheio ? CHEIO - fase : PERIODO - fase;
      const fim = Math.min(comp, t + resto);
      if (cheio) d.linha(a.x + ((b.x - a.x) * t) / comp, a.y + ((b.y - a.y) * t) / comp, a.x + ((b.x - a.x) * fim) / comp, a.y + ((b.y - a.y) * fim) / comp, estilo);
      t = fim;
    }
    s += comp;
  }
}

function tracejado(d: Desenhista, anel: { x: number; y: number }[], estilo: EstiloTraco): void {
  for (let i = 0; i < anel.length; i++) segmentoTracejado(d, anel[i], anel[(i + 1) % anel.length], estilo);
}

/**
 * Um segmento ABERTO tracejado, no mesmo passo do anel (2 cheio, 1 vazio). Existe
 * à parte porque o separador de ambiente (F3) é linha aberta: passado como anel de
 * dois pontos, sairia ida e volta com fases diferentes — quase contínuo no papel.
 */
function segmentoTracejado(d: Desenhista, a: { x: number; y: number }, b: { x: number; y: number }, estilo: EstiloTraco): void {
  const comp = Math.hypot(b.x - a.x, b.y - a.y);
  if (comp < 1e-6) return;
  const ux = (b.x - a.x) / comp;
  const uy = (b.y - a.y) / comp;
  for (let t = 0; t < comp; t += 3) {
    const fim = Math.min(comp, t + 2);
    d.linha(a.x + ux * t, a.y + uy * t, a.x + ux * fim, a.y + uy * fim, estilo);
  }
}

/** A largura do texto pelo `Desenhista` quando ele sabe medir; senão a estimativa pela Helvetica. */
export function larguraDoTextoNoPapel(d: Desenhista, texto: string, alturaMm: number): number {
  return d.larguraDoTexto?.(texto, alturaMm) ?? larguraEstimadaDoTexto(texto, alturaMm);
}

/** Círculo pelo `Desenhista`: o nativo quando há; senão um polígono de 24 lados (miolo) e o contorno em segmentos. */
export function circuloOuPoligono(d: Desenhista, cx: number, cy: number, raio: number, estilo: EstiloTraco, preenchimento: string): void {
  if (d.circulo) {
    d.circulo(cx, cy, raio, estilo, preenchimento);
    return;
  }
  const n = 24;
  const pts = Array.from({ length: n }, (_, i) => ({ x: cx + raio * Math.cos((i / n) * Math.PI * 2), y: cy + raio * Math.sin((i / n) * Math.PI * 2) }));
  d.poligono(pts, preenchimento);
  for (let i = 0; i < n; i++) d.linha(pts[i].x, pts[i].y, pts[(i + 1) % n].x, pts[(i + 1) % n].y, estilo);
}

/** Eixo da malha na prancha: o cinza-azulado da tela, em mm de PAPEL. */
const COR_EIXO_PRANCHA = '#64748b';
export const BOLHA_DO_EIXO_MM = { raio: 3.5, texto: 2.5 } as const;
/** Traço-ponto (mm de papel): traço, vazio, ponto, vazio — a convenção de eixo; o `Desenhista` não tem tracejado. */
const TRACO_PONTO_MM: readonly [number, boolean][] = [
  [6, true],
  [1, false],
  [0.5, true],
  [1, false],
];

/**
 * EIXOS DA MALHA na prancha (07/10/2026) — *"veja que também tem eixos identificados com números e letras"*: a linha
 * traço-ponto e, nas duas pontas, a BOLHA com o nome (A, B… / 1, 2…), por fora da linha. Sem nome, só a linha.
 */
function desenharEixosDaMalha(
  d: Desenhista,
  model: BlueprintModel,
  px: (x: number) => number,
  py: (y: number) => number,
  /** A faixa que as cotas ocuparam (mm de papel): a bolha fica por fora dela (08/10/2026). */
  faixaDasCotas: FaixaDasCotas | null = null,
): void {
  const estilo = { espessuraMm: 0.13, cor: COR_EIXO_PRANCHA };
  const { raio, texto } = BOLHA_DO_EIXO_MM;
  // 1,5 mm de respiro além dos tiques e das chamadas.
  const faixa = faixaDasCotas && Number.isFinite(faixaDasCotas.minX)
    ? { minX: faixaDasCotas.minX - 1.5, minY: faixaDasCotas.minY - 1.5, maxX: faixaDasCotas.maxX + 1.5, maxY: faixaDasCotas.maxY + 1.5 }
    : null;
  const noPapel = (model.eixos ?? []).map((e) => ({ a: { x: px(e.a.x), y: py(e.a.y) }, b: { x: px(e.b.x), y: py(e.b.y) }, nome: e.nome }));
  // Por fora das cotas e ESCALONADAS (a que encostaria na vizinha vai para a fileira de fora).
  const todas = bolhasDosEixos(noPapel, raio, faixa);
  for (const [i, e] of (model.eixos ?? []).entries()) {
    const pa = noPapel[i].a;
    const pb = noPapel[i].b;
    if (Math.hypot(pb.x - pa.x, pb.y - pa.y) < 1e-6) continue;
    // Com nome, a linha vai até a borda da bolha — que fica além da faixa das cotas.
    const bolhas = todas[i];
    const a = bolhas ? bolhas.linhaA : pa;
    const b = bolhas ? bolhas.linhaB : pb;
    const comp = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / (comp || 1);
    const uy = (b.y - a.y) / (comp || 1);
    let t = 0;
    for (let k = 0; t < comp; k = (k + 1) % TRACO_PONTO_MM.length) {
      const [tam, cheio] = TRACO_PONTO_MM[k];
      const fim = Math.min(comp, t + tam);
      if (cheio) d.linha(a.x + ux * t, a.y + uy * t, a.x + ux * fim, a.y + uy * fim, estilo);
      t = fim;
    }
    if (!bolhas) continue;
    for (const c of [bolhas.centroA, bolhas.centroB]) {
      const cx = c.x;
      const cy = c.y;
      circuloOuPoligono(d, cx, cy, raio, { espessuraMm: 0.18, cor: COR_EIXO_PRANCHA }, '#ffffff');
      // O texto do `Desenhista` ancora à esquerda, na linha de base: centra-se à mão.
      d.texto(cx - larguraDoTextoNoPapel(d, e.nome, texto) / 2, cy + texto * 0.35, e.nome, texto, COR_EIXO_PRANCHA);
    }
  }
}

/**
 * Cadeias de cota externas, uma por direção, mais a cota total por fora.
 *
 * O TRAÇO DE COTA É FINO E CINZA de propósito: ele não pode competir com a
 * parede. Numa planta em que a cota tem o mesmo peso do corte, o olho perde a
 * geometria — e é a geometria que se lê primeiro.
 */
function desenharCotas(
  d: Desenhista,
  model: BlueprintModel,
  opcoes: OpcoesExportacao,
  enq: Enquadramento,
  px: (x: number) => number,
  py: (y: number) => number,
): FaixaDasCotas {
  const fino = { espessuraMm: 0.1, cor: COR_COTA };
  /** O que as cotas ocupam no papel — os eixos põem a bolha por fora (08/10/2026). */
  const faixa = faixaVazia();
  const envelopes = envelopesParaExportacao(model, opcoes.zona);

  // Distâncias em MILÍMETRO DE PAPEL: a cota tem o mesmo tamanho em qualquer
  // escala, senão em 1:200 ela vira um risco e em 1:25 domina a folha.
  const PASSO = 5;
  const FOLGA = 4;
  const TIQUE = 1.2;

  /**
   * As cadeias de UM lado (`[segmentos, nível]`, nível 0 = a mais perto do desenho) e as linhas de chamada delas, que
   * nascem na FACE do objeto (`faceMm`, mm reais a partir da linha do lado) — a regra de `LINHA_DE_CHAMADA`.
   */
  // Os pontos (mm de papel) do que as cotas já ocupam — a cadeia do LOTE começa além das da edificação (10/10/2026).
  const pontosDasCotas: { x: number; y: number }[] = [];
  const marcar = (...pts: { x: number; y: number }[]) => {
    crescerFaixa(faixa, ...pts);
    pontosDasCotas.push(...pts);
  };
  /** O lado do contorno no papel: origem, direção, normal PARA FORA (deduzida pelo mapeamento) e comprimento. */
  const ladoNoPapel = (lado: LadoDoContorno) => {
    const a = { x: px(lado.a.x), y: py(lado.a.y) };
    const b = { x: px(lado.b.x), y: py(lado.b.y) };
    const fora = pontoDaCota(lado, 0, 1000);
    const f = { x: px(fora.x) - a.x, y: py(fora.y) - a.y };
    const cf = Math.hypot(f.x, f.y) || 1;
    const comprimento = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { a, u: { x: (b.x - a.x) / comprimento, y: (b.y - a.y) / comprimento }, n: { x: f.x / cf, y: f.y / cf }, comprimento };
  };

  const desenharLado = (lado: LadoDoContorno, faceMm: number, cadeias: [SegmentoDeCota[], number][], extra = 0) => {
    // A DIREÇÃO PARA FORA, deduzida no espaço do PAPEL.
    //
    // O papel pode inverter o Y em relação ao modelo, então a normal do kernel
    // não serve direto aqui. Deduzi-la mapeando dois pontos — um no eixo do
    // lado, outro já afastado — funciona qualquer que seja a convenção do
    // enquadramento, e não duplica a regra de "que lado é fora".
    const base = pontoDaCota(lado, 0, 0);
    const fora = pontoDaCota(lado, 0, 1000);
    const bx = px(base.x);
    const by = py(base.y);
    const fx = px(fora.x) - bx;
    const fy = py(fora.y) - by;
    const norma = Math.hypot(fx, fy) || 1;
    const nx = fx / norma;
    const ny = fy / norma;

    const desenhar = (
      segmentos: { de: number; ate: number; rotulo: string; vao?: boolean }[],
      nivel: number,
    ) => {
      const afasta = FOLGA + PASSO * nivel + extra;
      for (const [indice, seg] of segmentos.entries()) {
        const pa = pontoDaCota(lado, seg.de, 0);
        const pb = pontoDaCota(lado, seg.ate, 0);
        const x1 = px(pa.x) + nx * afasta;
        const y1 = py(pa.y) + ny * afasta;
        const x2 = px(pb.x) + nx * afasta;
        const y2 = py(pb.y) + ny * afasta;

        d.linha(x1, y1, x2, y2, fino);
        marcar({ x: x1, y: y1 }, { x: x2, y: y2 });

        // Tique a 45° — a marca de fim de cota do desenho de arquitetura.
        for (const [tx, ty] of [[x1, y1], [x2, y2]]) {
          d.linha(tx - TIQUE / 2, ty + TIQUE / 2, tx + TIQUE / 2, ty - TIQUE / 2, fino);
        }

        // Texto centrado e deitado: o `Desenhista` não gira texto, e número
        // deitado continua legível. Fica ao LADO da linha, deslocado pela
        // normal, para não montar em cima dela.
        //
        // NÃO CABE NO TRECHO (08/10/2026): vai para fora — antes do início no 1º trecho, depois do fim no último, do
        // outro lado da linha no meio. A largura do texto é estimada (0,55 da altura por caractere, o mesmo fator do
        // centramento acima): o `Desenhista` não mede texto.
        const largura = larguraDoTextoNoPapel(d, seg.rotulo, TEXTO_COTA_MM);
        const comp = Math.hypot(x2 - x1, y2 - y1);
        let mx = (x1 + x2) / 2 + nx * 2;
        let my = (y1 + y2) / 2 + ny * 2;
        const onde = ondeFicaORotulo(indice, segmentos.length, comp, largura, 1);
        if (onde !== 'MEIO') {
          const ux = (x2 - x1) / (comp || 1);
          const uy = (y2 - y1) / (comp || 1);
          const recuo = largura / 2 + 1.5;
          if (onde === 'ANTES') {
            mx = x1 - ux * recuo + nx * 2;
            my = y1 - uy * recuo + ny * 2;
          } else if (onde === 'DEPOIS') {
            mx = x2 + ux * recuo + nx * 2;
            my = y2 + uy * recuo + ny * 2;
          } else {
            mx = (x1 + x2) / 2 - nx * 2.5;
            my = (y1 + y2) / 2 - ny * 2.5;
          }
        }
        // O número no papel fica 2 mm PARA FORA da linha: a caixa dele também é do que as cotas ocupam.
        marcar(
          { x: mx - largura / 2, y: my - TEXTO_COTA_MM },
          { x: mx + largura / 2, y: my + TEXTO_COTA_MM / 2 },
          { x: mx - largura / 2, y: my + TEXTO_COTA_MM / 2 },
          { x: mx + largura / 2, y: my - TEXTO_COTA_MM },
        );
        d.texto(mx - largura / 2, my, seg.rotulo, TEXTO_COTA_MM, COR_COTA);
      }
    };

    for (const [segmentos, nivel] of cadeias) desenhar(segmentos, nivel);

    // LINHAS DE CHAMADA (07/10/2026): uma por quebra, da FACE do objeto + folga até um pouco além da linha de cota
    // mais externa que quebra ali — *"o início e fim das cotas encostam aonde inicia e termina a medida"*. Antes
    // nasciam no EIXO (dentro da parede) e paravam rente à linha mais externa, só nas quebras do total e da parcial.
    const mmDePapelPorMmReal = norma / 1000;
    const inicio = faceMm * mmDePapelPorMmReal + LINHA_DE_CHAMADA.folgaPapelMm;
    for (const ch of chamadasDoLado(cadeias.map(([segmentos, nivel]) => ({ segmentos, nivel })))) {
      const fim = FOLGA + PASSO * ch.nivel + extra + LINHA_DE_CHAMADA.ultrapassaPapelMm;
      if (fim <= inicio) continue;
      const p = pontoDaCota(lado, ch.t, 0);
      const qx = px(p.x);
      const qy = py(p.y);
      d.linha(qx + nx * inicio, qy + ny * inicio, qx + nx * fim, qy + ny * fim, { espessuraMm: 0.08, cor: '#999999' });
      marcar({ x: qx + nx * fim, y: qy + ny * fim });
    }
  };

  for (const nivel of model.levels) {
    pontosDasCotas.length = 0;
    const dasParedes = cadeiasPorLado(model, nivel);
    // C12 (10/10/2026): mm de papel por mm do modelo — a cadeia vai além das peças de fora (150 mm de respiro).
    const papelPorMm = Math.abs(px(1000) - px(0)) / 1000;
    for (const c of dasParedes) {
      const alemDasPecas = c.pecasForaMm > 0 ? Math.max(0, (c.pecasForaMm + 150) * papelPorMm - FOLGA) : 0;
      desenharLado(
        c.lado,
        c.faceExternaMm,
        opcoes.cotasGerais
          ? [
              [c.parcial, 0],
              [[c.total], 1],
            ]
          : [
              [c.aberturas, AFASTAMENTO_COTA.aberturas - 1],
              [c.internas, AFASTAMENTO_COTA.internas - 1],
              [c.parcial, AFASTAMENTO_COTA.parcial - 1],
              [[c.total], AFASTAMENTO_COTA.total - 1],
            ],
        alemDasPecas,
      );
    }
    // Só as gerais: a cadeia do lote fica de fora (a planta de venda é da unidade, não do terreno).
    if (opcoes.cotasGerais) continue;
    // AS COTAS DO LOTE (07/10/2026), por fora da divisa — a mesma conta da tela (`cadeiasDoContorno`). Sem os blocos
    // de massa, que a prancha não desenha: o lado do lote reparte só pelo contorno das paredes.
    // + as faixas de restrição e as divisas internas (08/10/2026). O envelope recuado não: os recuos são da zona, não do
    // modelo, e a prancha não o desenha.
    // Desde 10/10/2026 o envelope recuado também (pendência 1), refeito da zona (`envelopesParaExportacao`).
    const limites = model.boundaries.filter((b) => b.levelId === nivel.id);
    // ALÉM DAS COTAS DA EDIFICAÇÃO (10/10/2026): a cadeia do lote começa além do que as das paredes já ocupam
    // (`alcanceAlemDoLado`), com 1,5 mm de respiro.
    const ocupado = [...pontosDasCotas];
    for (const c of cadeiasDoContorno(anelDoLoteFechado(limites), [], dasParedes, detalhesDoLote(limites, envelopes.get(nivel.id) ?? []))) {
      const extra = deslocamentoDaCadeiaDoLote(alcanceAlemDoLado(ocupado, ladoNoPapel(c.lado)), 1.5, FOLGA);
      desenharLado(c.lado, 0, c.parcial.length > 0 ? [[c.parcial, 0], [[c.total], 1]] : [[[c.total], 0]], extra);
    }
  }
  return faixa;
}


/** Legenda, escala, versão e aviso — a faixa inferior da folha. */
/**
 * O carimbo, exposto para as folhas do LOTEAMENTO (B4).
 *
 * Elas desenham o próprio conteúdo (planta do lote, planta geral, tabelas), mas
 * a moldura tem de ser a mesma das outras folhas do conjunto — carimbo diferente
 * por tipo de folha é como um conjunto de pranchas deixa de parecer um conjunto.
 */
export function desenharCarimboDaFolha(d: Desenhista, o: OpcoesExportacao, enq: Enquadramento): void {
  desenharCarimbo(d, o, enq);
}

function desenharCarimbo(d: Desenhista, o: OpcoesExportacao, enq: Enquadramento, revisoes: RevisaoDaPrancha[] = []): void {
  const topo = MARGEM_MM + enq.utilAlturaMm;
  const largura = enq.utilLarguraMm;
  // NUVENS DE REVISÃO (P2.15): a tabela de revisões — as 4 mais recentes, à
  // esquerda do número da prancha (ou da escala gráfica), do mais novo para o
  // mais velho. É o que liga o "Δ3" da nuvem à data e à descrição.
  if (revisoes.length > 0) {
    const xTab = MARGEM_MM + largura - (o.prancha ? 104 : 48) - 78;
    d.linha(xTab - 3, topo, xTab - 3, topo + CARIMBO_MM, { espessuraMm: 0.25, cor: COR_TRACO });
    d.texto(xTab, topo + 4, 'Rev.  Data        Descrição', 2.0, '#555555');
    [...revisoes].reverse().slice(0, 4).forEach((r, i) => {
      const desc = r.descricoes.join('; ') || `${r.nuvens} nuvem(ns)`;
      d.texto(xTab, topo + 8 + i * 4.2, `Δ${r.numero}   ${dataDaRevisaoBr(r.data)}   ${desc.length > 34 ? desc.slice(0, 33) + '…' : desc}`, 2.0);
    });
  }

  d.retangulo(MARGEM_MM, topo, largura, CARIMBO_MM, {
    espessuraMm: 0.25,
    cor: COR_TRACO,
  });

  const data = (o.data ?? new Date()).toLocaleDateString('pt-BR');

  // CARIMBO DA ORGANIZAÇÃO (E8.3): bloco à esquerda com empresa, responsável,
  // cliente e endereço; o número da prancha, grande, à direita. O título, a
  // escala, o hash e o aviso continuam no lugar de sempre, deslocados.
  const deslocamento = o.carimboDaOrg ? 70 : 0;
  if (o.carimboDaOrg) {
    const c = o.carimboDaOrg;
    const x = MARGEM_MM + 3;
    d.linha(MARGEM_MM + 68, topo, MARGEM_MM + 68, topo + CARIMBO_MM, { espessuraMm: 0.25, cor: COR_TRACO });
    if (c.empresa) d.texto(x, topo + 5, c.empresa, 3.2);
    if (c.responsavel || c.registro) d.texto(x, topo + 9.5, [c.responsavel, c.registro].filter(Boolean).join(' · '), 2.3);
    if (c.cliente) d.texto(x, topo + 13.5, `Cliente: ${c.cliente}`, 2.3);
    if (c.endereco) d.texto(x, topo + 17.5, c.endereco, 2.1, '#555555');
    c.camposExtras.slice(0, 2).forEach((campo, i) => d.texto(x, topo + 21.5 + i * 3.2, `${campo.rotulo}: ${campo.valor}`, 2.0, '#555555'));
  }
  if (o.prancha) {
    const xNum = MARGEM_MM + largura - 100;
    d.linha(xNum - 4, topo, xNum - 4, topo + CARIMBO_MM, { espessuraMm: 0.25, cor: COR_TRACO });
    d.texto(xNum, topo + 6, 'Prancha', 2.2, '#555555');
    d.texto(xNum, topo + 15, o.prancha.numero, 8);
    d.texto(xNum, topo + 20, `de ${o.prancha.total}`, 2.6, '#555555');
  }

  d.texto(MARGEM_MM + 3 + deslocamento, topo + 6, o.prancha ? `${o.titulo} — ${o.prancha.titulo}` : o.titulo, 3.2);
  d.texto(
    MARGEM_MM + 3 + deslocamento,
    topo + 11,
    `${o.denominador > 0 ? `Escala 1:${o.denominador}` : 'Sem escala'}  ·  ${o.papel.id}  ·  ${rotuloDaRevisao(o.revisao).replace(/^./, (c) => c.toUpperCase())}  ·  ${data}`,
    2.4,
  );
  // O hash é o que liga o papel à versão publicada. Sem ele, duas impressões
  // parecidas são indistinguíveis, e é sempre a errada que vai para a obra.
  d.texto(MARGEM_MM + 3 + deslocamento, topo + 15.5, `Hash ${o.hash.slice(0, 16)}`, 2.0, '#555555');
  d.texto(MARGEM_MM + 3 + deslocamento, topo + 20, o.aviso ?? AVISO_PADRAO, 2.2, '#000000');
  // COTA SEM DIZER DE ONDE É MEDIDA ENGANA. Quem mede a face vai achar meia
  // espessura a menos de cada lado, e vai achar que o desenho está errado.
  if (o.cotas) d.texto(MARGEM_MM + 3 + deslocamento, topo + 23.5, AVISO_COTA_POR_FACE, 1.9, '#555555');

  if (o.denominador > 0) desenharEscalaGrafica(d, o, MARGEM_MM + largura - 45, topo + 20);
}

/**
 * Escala GRÁFICA, além da numérica.
 *
 * Não é redundância: fotocópia e "ajustar à página" na impressora mudam o
 * tamanho do papel e a escala numérica passa a mentir. A barra encolhe junto com
 * o desenho e continua verdadeira — por isso desenho técnico traz as duas.
 */
function desenharEscalaGrafica(
  d: Desenhista,
  o: OpcoesExportacao,
  x: number,
  y: number,
): void {
  // Um metro real, na escala, em mm de papel.
  const metroMm = 1000 / o.denominador;
  const metros = metroMm >= 8 ? 4 : 10;
  const passo = metroMm >= 8 ? 1 : 5;

  for (let i = 0; i < metros; i += passo) {
    d.retangulo(x + i * metroMm, y, passo * metroMm, 1.5, {
      espessuraMm: 0.2,
      cor: i % (passo * 2) === 0 ? '#000000' : '#ffffff',
    });
  }
  d.texto(x, y + 4.5, `0`, 1.8);
  d.texto(x + metros * metroMm - 4, y + 4.5, `${metros} m`, 1.8);
}

// ─────────────────────────────────────────────────────────────────────────────
// Manifesto
// ─────────────────────────────────────────────────────────────────────────────

export interface ManifestoExportacao {
  planta: string;
  /** `null` = o desenho atual, não publicado (`blueprintRevisao`). */
  revisao: RevisaoExportada;
  hash: string;
  kernel: string;
  escala: string;
  papel: string;
  exportadoEm: string;
  aviso: string;
  ambientes: number;
  paredes: number;
  aberturas: number;
}

/**
 * Manifesto que acompanha a exportação.
 *
 * O PDF é para humano; o manifesto é para conferência. Ele responde "de qual
 * versão saiu esta folha?" sem depender de alguém ter lido o carimbo — e é o que
 * permite reencontrar o snapshot no banco a partir de um arquivo solto.
 */
export function manifesto(
  model: BlueprintModel,
  o: OpcoesExportacao,
  kernelVersion: string,
): ManifestoExportacao {
  return {
    planta: o.titulo,
    revisao: o.revisao,
    hash: o.hash,
    kernel: kernelVersion,
    escala: `1:${o.denominador}`,
    papel: `${o.papel.id} ${o.papel.larguraMm}×${o.papel.alturaMm} mm`,
    exportadoEm: (o.data ?? new Date()).toISOString(),
    aviso: o.aviso ?? AVISO_PADRAO,
    ambientes: model.spaces.length,
    paredes: model.walls.length,
    aberturas: model.openings.length,
  };
}

/** Nome de arquivo previsível: ordena por planta e versão em qualquer pasta. */
export function nomeArquivo(o: OpcoesExportacao, extensao: string): string {
  const limpo = o.titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();

  return `${limpo || 'planta'}-${sufixoDaRevisao(o.revisao)}-1_${o.denominador}.${extensao}`;
}

/** Metros lineares de parede — usado na conferência rápida do carimbo. */
export function totalParedesM(model: BlueprintModel): number {
  return model.walls.reduce((s, w) => s + wallLength(w), 0) / 1000;
}
