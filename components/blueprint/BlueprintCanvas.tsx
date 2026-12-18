import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  type TrechoDeRodape,
  type TrechoDeRevestimento,
  FICHA_DO_MATERIAL_DE_SUB_REGIAO,
  FICHA_DA_AREA_PUBLICA,
  polygonArea,
  type SubRegiao,
  type MaterialDeSubRegiao,
  circuitosDoTrecho,
  travarOrtogonal,
  isFreeWallEnd,
  paredeQueContinuaNaPonta,
  extensaoDeCanto,
  cantosDaParede,
  eixoDaParede,
  poligonoPeloLado,
  retanguloPorCantos,
  cantoEntreEixos,
  interiorPoint,
  pointInPolygon,
  type AlinhamentoParede,
  type BlueprintModel,
  type Boundary,
  type BoundaryKind,
  type FuncaoCamada,
  type Opening,
  type Point,
  type Structural,
  type StructuralKind,
  type Wall,
  point,
  pontasDeslocadas,
  reservaDeAberturas,
  wallLength,
  faceInternaMm,
  FORMA_ESTRUTURAL,
  contornoEmPlanta,
  planoDaAgua,
  contornoDaEscada,
  contornoDaVaga,
  DIMENSAO_DA_VAGA,
  contornoDoComponente,
  CATALOGO_DE_COMPONENTES,
  FOCAL_PADRAO_MM,
  type Componente,
  type TipoDeComponente,
  type GuardaCorpo,
  type TipoDeGuardaCorpo,
  type Muro,
  trechosDoMuro,
  vaosDosPortoes,
  type Anotacao,
  type TipoDeAnotacao,
  PONTOS_MINIMOS_DA_ANOTACAO,
  type Nucleo,
  type Vaga,
  type TipoDeVaga,
  degrausDaEscada,
  type Agua,
  type Terminal,
  type Corte,
  type Eixo,
  type Escada,
  pontosDeConexaoEstrutural,
  nomeDoTipoEstrutural,
  deslocamentoDasPontasPresas,
  discretizarArco,
  anguloEmTorno,
  acabamentosDoAmbiente,
} from '../../utils/blueprintKernel';
import { TIPOS_DE_INFRAESTRUTURA_ELETRICA } from '../../utils/blueprintKernel';
import { idsDeTodasAsPecas, idsNoLaco as idsNoLacoDasPecas, type PecasDoLaco } from '../../utils/blueprintLacoDeSelecao';
import { anotacoesNaOrdem, cantosDoRetangulo, contornoDaNuvem, cotaAngularDesenhada, cotaLinearDesenhada, distanciaAAnotacao, linhasDaHachura, linhasDaRegiao, pontaDaSeta, posicaoDaEtiquetaDaNuvem, tracejadoMm } from '../../utils/blueprintAnotacoes';
import { ambienteNoPonto } from '../../utils/blueprintAmbienteNoPonto';
import { linhasDoPadrao, linhasDoVazio } from '../../utils/blueprintPadroes';
import { aparenciaDaCamada } from '../../utils/blueprintAparenciaDaParte';
import { simboloDasFolhas } from '../../utils/blueprintFolhas';
import { continuacaoEmLinha, rotuloDaSugestaoDeVao } from '../../utils/blueprintVaosEntrePontas';
import { MIME_DO_COMPONENTE, pontoDoSoltar, tipoDoArraste } from '../../utils/blueprintBiblioteca';
import { coneDaCamera } from '../../utils/blueprintCamera';
import {
  encaixarConexao,
  pontosDeConexaoDaParede,
  type ConexaoEncaixada,
} from '../../utils/blueprintConexao';
import {
  DIMENSAO_POR_TIPO,
  medir,
  pontosMinimos,
  type FormaMedida,
  type TipoMedida,
} from '../../utils/blueprintMedicoes';
import {
  afimDoLadrilho,
  estiloDaGrade,
  FONTE_DO_MAPA,
  ladrilhoAcima,
  ladrilhosDaArea,
  NIVEIS_DE_RECUO,
  urlDoLadrilho,
  zoomDoLadrilho,
  type FonteDoMapa,
} from '../../utils/blueprintMapaDeFundo';
import type { Georreferencia } from '../../utils/blueprintKernel';
import type { TrechoDaOutraTorre } from '../../utils/blueprintParteDaOutraTorre';
import { ancoraDoRotulo } from '../../utils/blueprintAncoraDoRotulo';
import {
  modeloParaPixel,
  pixelParaModelo,
  type PontoPx,
  type Underlay,
} from '../../utils/blueprintUnderlay';
import { desenharFundo, type FundoVetorial } from '../../utils/dxfParaFundo';
import { anelDoTerreno, ROTULO_CURTO_DO_PAPEL } from '../../utils/blueprintTerreno';
import { faixaDaVia, calcadasDaVia, centroide, areaEmM2 } from '../../utils/blueprintLoteamento';
import { COR_DO_USO_DO_BLOCO, rotuloDoBloco } from '../../utils/blueprintMassa';

/** Identidade estável para o padrão do prop (um `new Set()` no parâmetro redesenharia a cada render). */
const SEM_BLOCOS_COM_PROBLEMA: ReadonlySet<string> = new Set();
import { COR_DA_FASE } from '../../utils/blueprintFases';
import { linhasDoMobiliario, PENA_PX, PX_MINIMO_DO_DETALHE, textoDaPecaNaPlanta } from '../../utils/blueprintSimbolosMobiliario';
import { COR_DA_FAMILIA, COR_PAREDE_HUMANIZADA, COR_SOMBRA, COR_VEGETACAO, sombraDaParede, tramaDoPiso, type EstiloDoPiso, type Planta } from '../../utils/blueprintHumanizada';
import { anelValido, limparAnel } from '../../utils/blueprintPlato3d';
import { formatarCotaM, type CurvaDeNivel, type GradeDeElevacao, type PontoCotado } from '../../utils/blueprintTopografia';
import {
  comprimentoDaCurvaM,
  curvaSob,
  FAIXAS_DE_DECLIVIDADE,
  type LadoDaTerraplenagem,
  type LinhaDeDrenagem,
} from '../../utils/blueprintTopografiaAnalises';
import { corDoAmbiente } from '../../utils/blueprintCoresAmbiente';
import type { BlueprintTool } from '../../hooks/useBlueprintEditor';
import {
  AFASTAMENTO_COTA,
  ambientesNaParede,
  cotasDeAmbiente,
  anelDoLoteFechado,
  cadeiasDoContorno,
  detalhesDoLote,
  chamadasDoLado,
  LINHA_DE_CHAMADA,
  ondeFicaORotulo,
  alcanceAlemDoLado,
  deslocamentoDaCadeiaDoLote,
  cadeiasPorLado,
  pontoDaCota,
  type LadoDoContorno,
  type SegmentoDeCota,
} from '../../utils/blueprintCotas';
import { condutoresDoEletroduto, numeroDoCircuito, tracosDoCondutor, type TipoDeCondutor } from '../../utils/blueprintCondutores';
import { composicaoDaRede, trechosNumerados } from '../../utils/blueprintFiacao';
import { diametrosAnotados } from '../../utils/blueprintDiametroDosEletrodutos';
import { pegadaDaPecaPrevista, type PecaPrevista } from '../../utils/blueprintPilaresAutomaticos';
import { bolhasDosEixos, crescerFaixa, faixaVazia, type BolhasDoEixo } from '../../utils/blueprintEixosAutomaticos';
import { idsDoGrupo } from '../../utils/blueprintGrupoDeFundacao';
import {
  PASSO_DA_CURVA_PX,
  arcoDoTrecho,
  desenhaEmArco,
  desenhoDosGrupos,
  entradasNoQuadro,
  geometriaDesenhada,
} from '../../utils/blueprintEletrodutoSobreposto';
import {
  COR_DA_DISCIPLINA,
  SIGLA_DO_PONTO_ELETRICO,
  alturaDaTomada,
  cantosDaPeca,
  embutidoNoPiso,
  encaixarEmPecaEletrica,
  apoioDaTomada,
  simboloDaTomada,
  trianguloDaTomada,
  segmentosDoEletroduto,
  sentidoDoEletroduto,
  eletrodutosQuePassamDePavimento,
  giroDaPeca,
  medidasDoQuadro,
  medidasDoTerminal,
  terminalEhRedondo,
  secoesDoInterruptor,
  UNIDADE_DE_POTENCIA,
  TOLERANCIA_ENCAIXE_MM,
  quadroSob as acertoQuadro,
  terminalSob as acertoTerminal,
  trechoSob as acertoTrecho,
  parDaLinhaEmPlanta,
} from '../../utils/blueprintRede';
import { TIPOS_DE_EQUIPAMENTO_ELETRICO } from '../../utils/blueprintRede';
import { MESMA_COTA_MM } from '../../utils/blueprintEncaminhamentoPorAmbiente';
import {
  COR_DO_CONTORNO_DA_PECA,
  LARGURA_MINIMA_DO_DETALHE_PX,
  anguloDeLeitura,
  faixaDoTubo2D,
  pegadaDaCaixa2D, pegadaDoReservatorio2D,
  rotuloDoTrecho2D,
  simbolosDasConexoes2D,
} from '../../utils/blueprintIsometrico';
import { marcasDeVerificacao, type MarcaDeVerificacao } from '../../utils/blueprintVerificacaoRede';
import type { PressoesDaRede } from '../../utils/blueprintPressaoDaRede';

/** Referência estável para o padrão (um `[]` literal no parâmetro refaria as marcas a cada render). */
const SEM_PRESSOES: readonly PressoesDaRede[] = [];
const SEM_MARCAS: readonly MarcaDeVerificacao[] = [];
import { useRodaNaoPassiva } from '../../hooks/useRodaNaoPassiva';
import { useToqueNoDesenho } from '../../hooks/useToqueNoDesenho';
import { SIGLA_DO_PONTO_HIDRAULICO } from '../../utils/blueprintHidraulica';
import { simboloDeIncendio, temSimboloDeIncendio, type PrimitivaDoSimbolo } from '../../utils/blueprintSimbolosIncendio';
import { numeracaoDeIncendio } from '../../utils/blueprintNumeracaoIncendio';
// Climatização E3.4 (04/10/2026): o símbolo e o número (EV-1, CD-1) das peças de climatização.
import { proporcaoDoSimbolo, simboloDeClimatizacao, temSimboloDeClimatizacao } from '../../utils/blueprintSimbolosClimatizacao';
import { numeracaoDeClimatizacao } from '../../utils/blueprintNumeracaoClimatizacao';
import {
  PRIORIDADE_DA_ANOTACAO,
  posicionarAnotacoes,
  type AnotacaoAPosicionar,
  type CaixaNaTela,
  type ObstaculoNaTela,
  type PontoNaTela,
  type SegmentoNaTela,
} from '../../utils/blueprintAnotacaoSemColisao';
import {
  ROTULO_DO_ENCAIXE,
  TIPOS_DE_ENCAIXE,
  encaixeGeometrico,
  cantosDaJuncao,
  type TipoDeEncaixe,
  type SegmentoParaEncaixe,
} from '../../utils/blueprintEncaixe';
import { ESPESSURA_DO_GUARDA_CORPO_MM } from '../../utils/blueprintGuardaCorpoEncosto';
import { pontosDesenhadosDoGuardaCorpo } from '../../utils/blueprintGuardaCorpoNaParede';
import { desenhaPorPecas, pegadasDoGuardaCorpo, tracosSimplesDoGuardaCorpo, type PegadaDaPeca } from '../../utils/blueprintGuardaCorpoPecas';
import { pintarPegadasNaTela } from '../../utils/blueprintPegadasNaTela';
import type { Material } from '../../utils/blueprintMateriais';
import { hachuraEmPlanta, pinturaEmPlanta } from '../../utils/blueprintPartesDoComponente';
import { deslocarContorno, tracadoDoContorno, type TrechoDoContorno } from '../../utils/blueprintUnidades';
import { EXIBICAO_ELETRICA_PADRAO, comDependenciasAplicadas, type ExibicaoEletrica } from '../../utils/preferencias/resolver';

/**
 * Canvas do editor de plantas (épico E3).
 *
 * Renderer: CANVAS 2D, por decisão DP-03. O Spike B mediu os três candidatos com
 * 20 mil objetos em Chrome real: SVG, Canvas 2D e WebGL entregam 60 fps, mas o
 * custo do SVG se concentra justamente na operação mais frequente do editor —
 * mudança por elemento (0,40 ms no Canvas 2D contra 1,10 ms no SVG) — e ele ainda
 * carrega um nó de DOM por parede. WebGL não resolve problema que exista hoje.
 *
 * O que o canvas NÃO faz: alterar o modelo. Ele traduz gesto em intenção e chama
 * `onCommand`. Quem valida e transforma é o kernel (ADR-01).
 *
 * Acessibilidade: canvas é opaco para leitor de tela. A camada focável vive fora
 * daqui, em `BlueprintEditor` — é o "híbrido" que o Spike B recomendou. Aqui só
 * garantimos que o elemento é focável e que Esc/Delete funcionam por teclado.
 */

/**
 * Uma ponta de parede sem encontro, com o bastante para MOVÊ-LA.
 *
 * `wallId` + `end` é o par que `MoveVertex` pede; `oposta` dá a direção do eixo,
 * que é o que a junção de canto segue. O canvas não usa `oposta` para nada além
 * de repassá-la — o cálculo do canto é do kernel.
 */
export type PontaSoltaCanvas = {
  p: Point;
  wallId: string;
  end: 'a' | 'b';
  oposta: Point;
};

const COR_PAREDE = '#334155';
const COR_SELECIONADA = '#dc2626';
/**
 * O VÃO SE VÊ (15/12/2026, usuário na tela Ambientes: *"não mostra o vão selecionado"*): a abertura selecionada pinta
 * o MIOLO, não só os dois batentes — num vão de 1 m na planta inteira, dois risquinhos vermelhos não se viam. O
 * destaque (âmbar) marca as aberturas que a ferramenta ativa aceita (ex.: os vãos livres do "Excluir vão").
 */
export const COR_ABERTURA_SELECIONADA = { fundo: 'rgba(220, 38, 38, 0.3)', contorno: COR_SELECIONADA } as const;
export const COR_ABERTURA_EM_DESTAQUE = { fundo: 'rgba(245, 158, 11, 0.28)', contorno: '#d97706' } as const;

/**
 * Cor de preenchimento por função construtiva da camada.
 *
 * Tons DESSATURADOS de propósito: a faixa é preenchimento dentro de um sólido
 * que já tem contorno próprio, e cor saturada aqui competiria com o vermelho da
 * seleção e com o magenta do concreto — dois sinais que precisam ganhar do
 * desenho, não empatar com ele.
 *
 * A vedação é a mais escura porque é o miolo estrutural da parede: numa planta,
 * o que está "cheio" lê mais pesado que o acabamento.
 */
// A paleta por função mora em `COR_DA_FUNCAO_DE_CAMADA` (`blueprintAparenciaDaParte`) — a mesma do 3D e do PDF.
/** F6: o traço da hachura de material (camada de parede e piso) — mais escuro que as faixas, fino. */
const COR_HACHURA_DA_CAMADA = '#64748b';

/**
 * Espessura mínima, em pixel de tela, para pintar as faixas das camadas.
 *
 * Abaixo disso as três faixas de uma parede de 19 cm somam menos de 12 px e
 * viram um borrão cinza que não informa nada e ainda esconde o contorno — o
 * mesmo raciocínio do `miolo < 1` na passada de escavação.
 */
const LIMIAR_CAMADAS_PX = 12;
const COR_PREVIA = '#2563eb';
/** INCÊNDIO (E5.2): o preenchimento da área de operação dos sprinklers (o traço é laranja-escuro). */
const COR_DA_AREA_DE_OPERACAO = '#fdba74';

/** Uma peça PROPOSTA por um lançamento automático (pilar, viga, laje) — só desenho, sem clique. */
export type PecaPrevistaNoCanvas = PecaPrevista;

/** O que a barra pode pedir à vista da planta (ver a prop `navegacao`). */
export type AcaoDeNavegacao = 'ENQUADRAR' | 'ZOOM_MAIS' | 'ZOOM_MENOS' | 'ESCALA_1_100' | 'CENTRALIZAR';
/** Identidade estável para o padrão: `[]` literal a cada render redesenharia o canvas sem parar. */
const SEM_PECAS_PREVISTAS: readonly PecaPrevistaNoCanvas[] = [];
const SEM_OCULTOS: ReadonlySet<string> = new Set();
const SEM_TRECHOS_DA_OUTRA_TORRE: readonly TrechoDaOutraTorre[] = [];
/**
 * O alfa da camada em MEIO-TOM (04/10/2026). Multiplica o que o desenho já usa
 * (a laje a 0,35 atenuada sai a 0,35 × 0,25) — ver `meioTom` no efeito de desenho.
 */
const ALFA_ATENUADO = 0.25;

/**
 * O fator-base do meio-tom, por contexto. `instalarMeioTom` faz o
 * `globalAlpha` DESTE contexto multiplicar pelo fator: o desenho que já
 * escreve `ctx.globalAlpha = 0.35` (laje) ou `= 1` (de volta) continua igual e
 * sai atenuado quando a peça está numa camada em meio-tom. Sem isso seria
 * preciso reescrever as ~40 atribuições de alfa espalhadas pelos laços.
 * Instalado uma vez por contexto (o canvas é o mesmo a cada desenho).
 */
interface FatorDoMeioTom {
  base: number;
}

/**
 * CONTORNO DAS UNIDADES (07/12/2026): cada trecho com halo branco cheio e, por cima, o tracejado violeta — o traço
 * que antes marcava só a parede geminada inteira, agora fechando a unidade e só no trecho (`contornoDasUnidades`).
 */
export function desenharContornoDasUnidades(
  ctx: CanvasRenderingContext2D,
  trechos: readonly TrechoDoContorno[],
  paraTela: (p: { x: number; y: number }) => { x: number; y: number },
): void {
  if (trechos.length === 0) return;
  ctx.save();
  // Na face de cada trecho (fachada e área comum pela face de fora), cantos emendados.
  for (const t of tracadoDoContorno(trechos)) {
    const a = paraTela(t.a);
    const b = paraTela(t.b);
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([8, 5]);
    ctx.strokeStyle = '#7c3aed';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}
/**
 * AMBIENTE PELA FACE DO GUARDA-CORPO (14/12/2026, print do Garden: *"o ambiente está sendo criado pelo eixo da varanda
 * e não pela face interna como todos os outros ambientes"*). O ambiente nasce nos EIXOS; a parede, pintada por cima,
 * cobre a meia espessura — o guarda-corpo é só traço e o preenchimento atravessava a faixa até o eixo. Recorta o
 * contexto FORA da faixa de cada guarda-corpo (a do PDF/DXF; sem espessura, a nominal — a mesma da área útil).
 *
 * Um `clip` por faixa: cada um intersecta o anterior, então a sobreposição de duas faixas no canto também sai (num
 * caminho só, o par-ímpar a devolveria). Faz o `save()` antes do primeiro recorte e devolve `true`; quem chama faz o
 * `restore()`. Sem guarda-corpo, NENHUMA chamada ao contexto: o desenho sem varanda fica idêntico, chamada a chamada
 * (o registro de `BlueprintCanvasAnotacoesEletricas` prende isso).
 */
export function recortarForaDosGuardaCorpos(
  ctx: CanvasRenderingContext2D,
  guardaCorpos: readonly GuardaCorpo[],
  paredes: Parameters<typeof tracosSimplesDoGuardaCorpo>[1],
  paraTela: (p: { x: number; y: number }) => { x: number; y: number },
  largura: number,
  altura: number,
): boolean {
  let salvou = false;
  for (const g of guardaCorpos) {
    if (g.tipo !== 'GUARDA_CORPO') continue;
    for (const t of tracosSimplesDoGuardaCorpo(g, paredes)) {
      if (!t.fechado || t.pontos.length < 3) continue;
      if (!salvou) ctx.save();
      salvou = true;
      ctx.beginPath();
      ctx.rect(0, 0, largura, altura);
      const q0 = paraTela(t.pontos[0]);
      ctx.moveTo(q0.x, q0.y);
      for (const p of t.pontos.slice(1)) {
        const q = paraTela(p);
        ctx.lineTo(q.x, q.y);
      }
      ctx.closePath();
      ctx.clip('evenodd');
    }
  }
  return salvou;
}
const MEIO_TOM_POR_CONTEXTO = new WeakMap<CanvasRenderingContext2D, FatorDoMeioTom>();
export function instalarMeioTom(ctx: CanvasRenderingContext2D): FatorDoMeioTom {
  const existente = MEIO_TOM_POR_CONTEXTO.get(ctx);
  if (existente) return existente;
  const fator: FatorDoMeioTom = { base: 1 };
  const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(ctx), 'globalAlpha');
  if (d?.get && d.set) {
    const ler = d.get;
    const gravar = d.set;
    Object.defineProperty(ctx, 'globalAlpha', {
      configurable: true,
      get(this: CanvasRenderingContext2D) {
        return (ler.call(this) as number) / fator.base;
      },
      set(this: CanvasRenderingContext2D, v: number) {
        gravar.call(this, v * fator.base);
      },
    });
  }
  MEIO_TOM_POR_CONTEXTO.set(ctx, fator);
  return fator;
}
/** Âmbar: vão em aberto e ponta solta. Mesma cor do aviso no painel. */
const COR_ALERTA = '#d97706';
const COR_AMBIENTE = 'rgba(37, 99, 235, 0.08)';
// As cores da grade moram em `estiloDaGrade` (blueprintMapaDeFundo.ts): sobre o mapa elas mudam.
/**
 * COTA: o NÚMERO é escuro, o TRAÇO é claro — a convenção de prancha, e a
 * correção do pedido de 28/08/2026 ("cotas está na cor cinza e dificulta a
 * leitura").
 *
 * O número saía no mesmo slate-500 do traço. Sobre a grade clara passava; sobre
 * planta de fundo escaneada — que é exatamente quando a cota importa, porque é
 * quando se está conferindo o desenho contra a cota do projetista — não passava.
 *
 * Continua distinto do slate-700 da parede e do azul/vermelho de prévia/seleção:
 * escurecer resolve o contraste sem custar a distinção que já existia.
 */
const COR_COTA_TEXTO = '#1e293b';
const COR_COTA_LINHA = '#64748b';
/**
 * Cota da FACE INTERNA — um degrau mais clara que a de eixo, e é hierarquia, não
 * decoração: as duas cotam a mesma parede, e sem distinção de peso o olho lê
 * dois números soltos sem saber qual é qual.
 */
const COR_COTA_TEXTO_INTERNA = '#475569';
const COR_COTA_LINHA_INTERNA = '#94a3b8';
/**
 * ALTO CONTRASTE — preto puro, traço mais escuro e fundo opaco no rótulo.
 *
 * Existe porque nem toda planta de fundo é um PDF limpo: sobre escaneamento
 * carregado, com hachura e carimbo por baixo, até o slate-800 se mistura. É
 * modo, não padrão — em desenho limpo o preto pesa mais que o necessário.
 */
const COR_COTA_TEXTO_FORTE = '#000000';
const COR_COTA_LINHA_FORTE = '#334155';
/**
 * DIVISA (não-TERRENO). Mesmo cinza que a cota de eixo tinha antes de escurecer.
 *
 * ⚠️ Constante PRÓPRIA de propósito: a divisa reusava `COR_COTA`, e sem separar
 * as duas o escurecimento da cota teria mudado a cor da divisa de carona — duas
 * coisas sem relação nenhuma amarradas por um `const` compartilhado.
 */
const COR_DIVISA = '#64748b';
/** Faixa restrita (E3.1): terracota — nem lote (verde) nem envelope (âmbar). */
const COR_RESTRICAO = '#b45309';
const COR_RESTRICAO_FUNDO = 'rgba(180, 83, 9, 0.10)';
const SEM_FAIXAS: { boundaryId: string; anel: Point[]; rotulo: string }[] = [];
/** Divisa do LOTE. Verde de topografia, distante do azul da prévia e do vermelho da seleção. */
const COR_TERRENO = '#15803d';
/** Preenchimento do lote — fraco, só para dizer "a área é esta". */
const COR_TERRENO_FUNDO = 'rgba(21, 128, 61, 0.06)';
/** Envelope construtivo — restrição, não construção. Hachura, nunca preenchimento. */
const COR_ENVELOPE = 'rgba(217, 119, 6, 0.45)';
/** Curva de nível: terra, distinta do verde do lote e do âmbar do envelope. */
const COR_CURVA_DE_NIVEL = '#b45309';
/** A curva sob o mouse (25/11/2026, o reel da Hektar): a mesma terra, mais escura e grossa. */
const COR_CURVA_SOB_O_MOUSE = '#78350f';
const COR_PONTO_COTADO = '#1d4ed8';
/** Corte (terreno acima do platô) em vermelho; aterro em azul — convenção de terraplenagem. */
const COR_CORTE_TERRA = '#ef4444';
const COR_ATERRO = '#3b82f6';
const COR_TALUDE_CORTE = 'rgba(239, 68, 68, 0.45)';
const COR_TALUDE_ATERRO = 'rgba(59, 130, 246, 0.45)';
/** A linha do perfil altimétrico: roxo, que nenhuma outra camada usa. */
const COR_PERFIL = '#7c3aed';
/** O platô desenhado em curso (25/11/2026): o azul do platô no 3D. */
const COR_PLATO = '#2563eb';
/** Drenagem: azul-água, com a que não atende ao caimento em vermelho; muro: grafite. */
const COR_DRENAGEM = '#0284c7';
const COR_DRENAGEM_FALHA = '#dc2626';
/** Eixo de projeto de via (C2): âmbar escuro, com as estacas marcadas. */
const COR_EIXO_DE_VIA = '#b45309';
const COR_MURO = '#1f2937';
/** Defaults ESTÁVEIS: um `[]` novo a cada render entraria nas deps do desenho. */
const SEM_CURVAS: CurvaDeNivel[] = [];
const SEM_PONTOS_COTADOS: PontoCotado[] = [];
/**
 * Região de geração — violeta, porque as outras quatro cores já têm dono:
 * azul é prévia de geometria, vermelho é seleção, âmbar é alerta (e o laço
 * "tudo que tocar"), verde é terreno. Uma região que reusasse qualquer uma
 * seria lida como a coisa errada no primeiro olhar.
 */
const COR_REGIAO = '#7c3aed';
/**
 * Rótulo do ambiente — ardósia escura, não azul.
 *
 * Azul já é prévia de geometria nesta tela. O nome do cômodo é CONTEÚDO, não
 * ferramenta em curso; usar a cor da prévia faria o olho procurar um gesto que
 * não está acontecendo.
 */
const COR_ROTULO_AMBIENTE = '#334155';

/**
 * ESTRUTURA — cinza-azulado escuro, mais forte que o da parede.
 *
 * Não reusa nenhuma das cinco cores com dono (azul=prévia, vermelho=seleção,
 * âmbar=alerta, verde=terreno, violeta=região). E é MAIS ESCURA que
 * `COR_PAREDE` de propósito: numa prancha, o concreto é o que está cortado no
 * plano e por isso aparece mais cheio que a alvenaria. Quem lê uma planta
 * espera essa hierarquia, e invertê-la faria o pilar sumir dentro da parede.
 */
const COR_ESTRUTURA = '#1e293b';
/** Preenchimento da peça cortada no plano — o "cheio" do concreto. */
const COR_ESTRUTURA_FUNDO = 'rgba(30, 41, 59, 0.55)';
/**
 * FUNDAÇÃO — o que está abaixo do piso. Tom terroso, e desenhado tracejado.
 *
 * Tracejado porque, em planta, o que está abaixo do plano de corte se representa
 * oculto. Sem essa distinção, um bloco de coroamento e um pilar ocupando o mesmo
 * lugar em planta ficariam indistinguíveis — e eles ocupam o mesmo lugar quase
 * sempre, que é o ponto de um bloco.
 */
const COR_FUNDACAO = '#78350f';
const COR_FUNDACAO_FUNDO = 'rgba(120, 53, 15, 0.20)';
/** Laje: só uma tinta, sem contorno cheio — ela cobre e não corta. */
const COR_LAJE_FUNDO = 'rgba(30, 41, 59, 0.10)';
/** Telhado — telha cerâmica. Só contorno, seta e rótulo: sem fundo (ver o desenho). */
const COR_TELHADO = '#9a3412';
/** Escada e rampa: cinza de pedra, entre a parede e o concreto. */
const COR_ESCADA = '#475569';
const COR_ESCADA_FUNDO = 'rgba(148, 163, 184, 0.18)';
/** Núcleo vertical (E2.4): violeta escuro — o mesmo tom da família "unidade/grupo", mais fechado. */
const COR_NUCLEO = '#5b21b6';
const COR_NUCLEO_FUNDO = 'rgba(139, 92, 246, 0.14)';
const SEM_NUCLEOS: Nucleo[] = [];
const SEM_SUB_REGIOES: SubRegiao[] = [];
const SEM_RODAPES: TrechoDeRodape[] = [];
/** Vaga (E2.5): azul-petróleo; sugerida tracejada. */
const COR_VAGA = '#0f766e';
const COR_VAGA_FUNDO = 'rgba(20, 184, 166, 0.10)';
const SEM_VAGAS: Vaga[] = [];
/** Componente (E7.1): grafite; sugerido tracejado. */
const COR_COMPONENTE = '#475569';
const COR_COMPONENTE_FUNDO = 'rgba(148, 163, 184, 0.14)';
const SEM_COMPONENTES: Componente[] = [];
const SEM_ANOTACOES: Anotacao[] = [];
/** A MARCA do corte em planta — azul de anotação, não de construção. */
const COR_CORTE = '#0284c7';
/** F12: a câmera — violeta, para não se confundir com o corte (azul) nem com a seleção. */
const COR_CAMERA = '#7c3aed';
/** Eixo da malha: cinza-azulado discreto — referência, não construção. */
const COR_EIXO = '#64748b';
/** Guarda-corpo (E7.3): linha dupla com balaústres; corrimão linha simples grossa. */
const COR_GUARDA_CORPO = '#0f766e';
/** MURO (0.104.0): a alvenaria em cinza-pedra, a grade em ardósia; o portão, o vão com a folha em arco. */
const COR_MURO_DE_DIVISA = '#57534e';
const COR_GRADE_DO_MURO = '#334155';
const COR_RODAPE = '#92400e';
/** TRECHO DE REVESTIMENTO DE PAREDE (13/12/2026): faixa translúcida ao longo da face, por baixo do rodapé. */
const COR_REVESTIMENTO = '#0f766e';
/** Anotação (E8.1): âmbar escuro — nem parede nem instalação. */
const COR_ANOTACAO = '#b45309';

/**
 * A marca da conexão automática que pegou no arraste.
 *
 * VERDE, e não o vermelho da seleção nem o azul da prévia: ela responde a uma
 * pergunta diferente das duas ("os dois pontos estão grudados AGORA"), e repetir
 * uma cor que já significa outra coisa faria a marca sumir dentro do contorno
 * vermelho da própria peça que está sendo arrastada. O verde do terreno é mais
 * escuro e mora na borda do lote, longe de um encontro de peças.
 */
const COR_CONEXAO = '#059669';

/**
 * Abaixo disto, em pixels de tela, a parede não ganha rótulo de comprimento.
 *
 * Uma parede cortada em vários trechos curtos (perto de aberturas, ou depois de
 * `SplitWall`) mostraria uma cota por fragmento — números pequenos demais para
 * ler, empilhados uns sobre os outros. Sem o limiar, "mostrar medidas" numa
 * planta com esses cortes vira mancha de texto, não informação.
 */
const MIN_PX_COTA_PAREDE = 24;

/**
 * Escada de passos de grade, em mm — série 1-2-5, que é a que o olho lê como
 * "redonda" em qualquer escala (1 cm, 2 cm, 5 cm, 10 cm, 20 cm…).
 */
const ESCADA_MM = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000];

/** Espaçamento mínimo em tela, em pixels, para uma linha de grade valer a pena. */
const MIN_PX_ENTRE_LINHAS = 9;

/**
 * LIMITES DO ZOOM, em pixels por milímetro — os mesmos para a roda, os botões
 * e o Enquadrar (uma vista que o zoom não reproduz seria um estado sem volta).
 *
 * O piso era 0,002 px/mm (2 px/m): numa tela de ~900 px, no máximo ~460 m.
 * Com terreno grande e o mapa de fundo (12/10/2026, *"zoom - fica bloqueado em
 * um limite?"*), travava antes de mostrar o lote inteiro com o entorno. 0,0002
 * px/mm (0,2 px/m) mostra ~4,5 km — o kernel aceita ±1 km da origem, então a
 * área inteira cabe com folga. A escada da grade vai a 50 m, que nesse piso
 * ainda dá 10 px entre linhas.
 */
const ESCALA_MINIMA = 0.0002;
const ESCALA_MAXIMA = 2;

/**
 * Passo adaptativo: o MENOR da escada cujo espaçamento em tela ainda é legível.
 *
 * Era daqui que vinha o bug de a grade sumir no zoom out. Com passo fixo de
 * 100 mm, afastar a vista fazia o espaçamento cair abaixo do limiar e o desenho
 * da grade era pulado inteiro — inclusive as linhas de metro. Escolhendo o passo
 * em função da escala, a grade nunca desaparece: ela muda de granularidade.
 */
function passoAdaptativo(escala: number): number {
  for (const passo of ESCADA_MM) {
    if (passo * escala >= MIN_PX_ENTRE_LINHAS) return passo;
  }
  return ESCADA_MM[ESCADA_MM.length - 1];
}

/** Rótulo curto do passo, para o usuário saber a que ele está encaixando. */
export function rotuloPasso(mm: number): string {
  return mm >= 1000 ? `${mm / 1000} m` : `${mm} mm`;
}
/** Raio de captura de extremidade, em PIXELS de tela — não em mm. */
const SNAP_PX = 12;
/** Distância máxima, em pixels, para o clique selecionar uma parede. */
const HIT_PX = 8;

/**
 * ZOOM NA SIMBOLOGIA E NOS TEXTOS (15/09/2026, pedido: *"ao aplicar zoom,
 * aplicar em simbologias e textos também"*). Rótulos, marcas de condutor e
 * setas eram fixos em px: ao aproximar, a planta crescia e eles ficavam do
 * mesmo tamanho — minúsculos ao lado da parede. Agora crescem com a escala a
 * partir do zoom de trabalho (`ESCALA_DE_ANOTACAO_PX_MM`), até 3×; abaixo dele
 * ficam no tamanho de sempre, para não encolher até sumir no zoom de conjunto.
 */
/** As unidades de um bloco na planta: as fatias do pavimento mostrado (ver `unidadesNaPlanta`). */
export interface UnidadesDoBlocoNaPlanta {
  blocoId: string;
  levelId: string;
  /** "2º pavimento — Pavimento 1": qual pavimento a planta mostra. */
  pavimento: string;
  fatias: { chave: string; nome: string; anel: Point[]; selecionada: boolean }[];
}

const ESCALA_DE_ANOTACAO_PX_MM = 0.08;
function fatorDeAnotacao(escalaPxPorMm: number): number {
  return Math.min(3, Math.max(1, escalaPxPorMm / ESCALA_DE_ANOTACAO_PX_MM));
}
/** A linha de chamada do texto que saiu de perto do símbolo: fina e cinza, para não competir com o traço. */
const COR_DA_CHAMADA = '#94a3b8';
/**
 * Abaixo disto (1 m = 2 cm de tela — o lote inteiro na tela) não há papel para centenas de textos: as
 * chamadas viravam uma estrela de linhas por cima do desenho e, sem elas, os textos se amontoavam
 * (visto no harness com a planta Garden, 22/10/2026). Decisão do usuário: nesse zoom os textos
 * ELÉTRICOS não se escrevem — voltam ao aproximar. Os símbolos continuam.
 */
const ESCALA_MINIMA_DA_CHAMADA_PX_MM = 0.02;
/**
 * O símbolo da tomada (triângulo NBR 5444) é desenhado 1,5× a peça/piso de
 * 10 px — pedido de 14/09/2026. Só desenho: acerto e encaixe usam a peça.
 */
const FATOR_DO_SIMBOLO_DE_TOMADA = 1.5;
/**
 * O ponto de LUZ (teto, parede, piso) é desenhado com o DOBRO do raio da peça
 * — pedido de 15/09/2026 (*"Aumentar 100% símbolo Luz no teto"*). Só desenho:
 * a peça, o acerto do clique e o encaixe continuam na medida real.
 */
const FATOR_DO_SIMBOLO_DE_LUZ = 2;
const ehLuz = (t: { disciplina: string; tipoEletrico?: string | null }) =>
  t.disciplina === 'ELETRICA' && !!t.tipoEletrico?.startsWith('ILUMINACAO');
/** Menor tamanho em que um símbolo de instalação ainda é visível na tela. */
const MIN_SIMBOLO_PX = 5;
/** Espessura da linha de contorno da parede, em pixels de tela. */
const LINHA_PAREDE_PX = 1.2;
/** Mesmo teto do kernel (MAX_COORD_MM). Ver o comentário em `capturar`. */
const LIMITE_MM = 1_000_000;
/**
 * Quanto o ponteiro pode andar, em pixels, e o gesto ainda contar como clique.
 *
 * Sem essa folga, todo clique no vazio abriria um laço de área zero — e um laço
 * de área zero não pega nada, mas também não limpa a seleção, que é o que o
 * clique no vazio sempre fez.
 */
const FOLGA_CLIQUE_PX = 3;

/** Folga entre a borda do desenho e o rótulo, em pixels de tela. */
const FOLGA_ROTULO_PX = 11;

interface PontoTela {
  x: number;
  y: number;
}

/**
 * Escreve um valor no desenho, com fundo claro atrás.
 *
 * O fundo não é enfeite: sobre a planta de fundo, número sem fundo se mistura às
 * linhas do escaneamento e deixa de ser legível justamente onde ele importa —
 * conferindo a cota do projetista contra a que se está traçando.
 *
 * `x`/`y` são o CENTRO do rótulo, não o canto do texto: só assim quem chama pode
 * posicionar a partir de uma conta geométrica (meio do traço, deslocado pela
 * normal) sem precisar adivinhar a largura do texto.
 */
/** O ponto na METADE do comprimento de uma polilinha — não o vértice do meio. */
function pontoMedioDaPolilinha(pontos: { x: number; y: number }[]): { x: number; y: number } {
  if (pontos.length === 0) return { x: 0, y: 0 };
  if (pontos.length === 1) return pontos[0];
  const trechos: number[] = [];
  let total = 0;
  for (let i = 0; i < pontos.length - 1; i += 1) {
    const d = Math.hypot(pontos[i + 1].x - pontos[i].x, pontos[i + 1].y - pontos[i].y);
    trechos.push(d);
    total += d;
  }
  let restante = total / 2;
  for (let i = 0; i < trechos.length; i += 1) {
    if (restante <= trechos[i] || i === trechos.length - 1) {
      const t = trechos[i] === 0 ? 0 : restante / trechos[i];
      return { x: pontos[i].x + (pontos[i + 1].x - pontos[i].x) * t, y: pontos[i].y + (pontos[i + 1].y - pontos[i].y) * t };
    }
    restante -= trechos[i];
  }
  return pontos[0];
}

function escreverRotulo(
  ctx: CanvasRenderingContext2D,
  texto: string,
  x: number,
  y: number,
  cor: string,
  tamanhoPx = 12,
  /**
   * Opacidade do fundo. Último parâmetro, e com default, para que os chamadores
   * que não têm opinião sobre contraste (nome de ambiente, medição, HUD) não
   * precisem passar nada.
   */
  fundoAlpha = 0.94,
): void {
  ctx.save();
  ctx.font = `600 ${tamanhoPx}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const largura = ctx.measureText(texto).width;
  const altura = tamanhoPx + 5;
  ctx.fillStyle = `rgba(255, 255, 255, ${fundoAlpha})`;
  ctx.fillRect(x - largura / 2 - 4, y - altura / 2, largura + 8, altura);
  ctx.fillStyle = cor;
  ctx.fillText(texto, x, y);
  ctx.restore();
}

/**
 * Rótulo de comprimento ao lado de um traço, FORA da faixa desenhada.
 *
 * O afastamento é PERPENDICULAR ao traço e proporcional à espessura em tela, não
 * um deslocamento fixo em diagonal. Com os 8 px fixos que havia aqui, o número
 * caía dentro da própria parede assim que a espessura desenhada passava de 16 px
 * — e sobre a planta de fundo, em zoom, é exatamente o que acontecia: a medida
 * ficava ilegível por cima do trecho que ela mede.
 *
 * O lado é escolhido por regra fixa (acima do traço; à direita, no traço
 * vertical) em vez de acompanhar o cursor: rótulo que troca de lado durante o
 * gesto pisca e desloca o olhar de quem está mirando o clique.
 */
/**
 * A normal do traço em TELA, normalizada para não depender do sentido em que a
 * parede foi desenhada — sempre "para cima", e para a direita quando horizontal.
 *
 * Extraída porque quem decide de que LADO cai a cota de face interna precisa da
 * mesma normal para comparar com o lado do ambiente. Recalculada à parte, as
 * duas divergiriam no dia em que uma das cópias mudasse.
 */
function normalDoTraco(a: PontoTela, b: PontoTela): { nx: number; ny: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const comp = Math.hypot(dx, dy) || 1;
  let nx = -dy / comp;
  let ny = dx / comp;
  if (ny > 0 || (Math.abs(ny) < 1e-6 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  return { nx, ny };
}

function rotuloDoTraco(
  ctx: CanvasRenderingContext2D,
  texto: string,
  a: PontoTela,
  b: PontoTela,
  espessuraPx: number,
  cor: string,
  /**
   * De que lado do traço o rótulo cai. `1` é o padrão histórico (o lado que a
   * normalização abaixo escolhe); `-1` joga para o lado oposto.
   *
   * Existe para a parede poder receber DUAS cotas — eixo de um lado, face
   * interna do outro. Sem o parâmetro as duas caem no mesmo ponto: a
   * normalização de `ny`/`nx` existe justamente para o rótulo não depender do
   * sentido em que a parede foi desenhada, e por isso ela também impede que um
   * sinal invertido na espessura mude o lado.
   */
  lado: 1 | -1 = 1,
  /** Repassado a `escreverRotulo` — ver o alto contraste da cota. */
  fundoAlpha?: number,
): void {
  const { nx, ny } = normalDoTraco(a, b);
  const afastamento = (Math.max(espessuraPx, 2) / 2 + FOLGA_ROTULO_PX) * lado;
  const px = (a.x + b.x) / 2 + nx * afastamento;
  const py = (a.y + b.y) / 2 + ny * afastamento;

  // O TEXTO ACOMPANHA A PAREDE.
  //
  // Sem girar, os dois números de uma parede VERTICAL saem deitados lado a lado
  // e se atropelam: no print do usuário a cota de eixo aparecia cortada, colada
  // na interna — "6,8 int. 6,70 m" numa fileira só. Girado, cada parede lê na
  // própria direção, que é a convenção de prancha e o que a cadeia de Cotas já
  // fazia.
  //
  // O ângulo é normalizado para o texto nunca sair de cabeça para baixo.
  let ang = Math.atan2(b.y - a.y, b.x - a.x);
  if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;

  // ⚠️ GIRA EM TORNO DO PONTO JÁ DESLOCADO, e o rótulo sai em (0,0).
  //
  // Deslocar DEPOIS de girar amarraria o lado ao ângulo: nas paredes em que a
  // normalização acima soma π, o "para cima" local inverte e o rótulo pularia
  // para o outro lado da parede — desfazendo exatamente a correção de qual lado
  // é o interior. Ancorando primeiro, a rotação só gira o texto no lugar.
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(ang);
  escreverRotulo(ctx, texto, 0, 0, cor, 12, fundoAlpha);
  ctx.restore();
}

/**
 * O `lado` do `rotuloDoTraco` que cai FORA do anel (04/10/2026): a medida de um lado do lote ou do bloco não pode
 * sair por cima do próprio lote/bloco. Testa um ponto a alguns px do meio do traço, do lado padrão; se ele cai
 * dentro do anel, o rótulo vai para o outro lado. Sem anel, o padrão.
 */
function ladoDeFora(a: PontoTela, b: PontoTela, anelTela: PontoTela[] | null): 1 | -1 {
  if (!anelTela || anelTela.length < 3) return 1;
  const { nx, ny } = normalDoTraco(a, b);
  const teste = { x: (a.x + b.x) / 2 + nx * 6, y: (a.y + b.y) / 2 + ny * 6 };
  return pointInPolygon(anelTela, teste) ? -1 : 1;
}

const metrosDoRotulo = (mm: number) => `${(Math.round(mm) / 1000).toFixed(2).replace('.', ',')} m`;

/**
 * Ponto do mundo em milímetro inteiro e dentro do alcance do kernel.
 *
 * `point()` recusa fração e coordenada fora de ±1.000.000 mm com exceção, e
 * estas contas rodam a cada movimento do ponteiro — sem limitar antes, afastar
 * a vista e mexer o mouse derrubaria a aba de dentro de um handler.
 */
function arredondar(p: { x: number; y: number }): Point {
  const limitar = (v: number) => Math.max(-LIMITE_MM, Math.min(LIMITE_MM, Math.round(v)));
  return point(limitar(p.x), limitar(p.y));
}

/** Distância de um ponto ao segmento `a`–`b`, em mm. */
function distanciaAoSegmento(a: Point, b: Point, p: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const comp2 = dx * dx + dy * dy;
  if (comp2 === 0) return Math.hypot(a.x - p.x, a.y - p.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / comp2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

/**
 * O anel que marca uma peça de instalação durante o traçado do trecho.
 *
 * Duas espessuras, duas leituras: ORIGEM é o traço cheio ("o trecho sai
 * daqui") e ALVO é tracejado ("é aqui que ele vai encostar se eu clicar"). A
 * mesma linguagem da prévia do resto do editor — azul é geometria que ainda não
 * existe.
 */
function desenharAnelDePeca(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  raioPx: number,
  origem: boolean,
): void {
  ctx.save();
  ctx.strokeStyle = COR_PREVIA;
  ctx.lineWidth = origem ? 2.5 : 1.5;
  ctx.setLineDash(origem ? [] : [4, 3]);
  ctx.beginPath();
  ctx.arc(x, y, raioPx + 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Cor da marca de encaixe — magenta, a convenção de CAD, e não usada em mais nada. */
const COR_ENCAIXE = '#c026d3';

/**
 * O tamanho da marca do ímã, em pixels de tela.
 *
 * ⚠️ Foi de 6 para 9 a pedido, depois do primeiro uso real: *"faça a sinalização
 * do snap em tamanho um pouco maior para ficar mais evidente ao usuário"*. Em 6
 * ela competia com o próprio traço da parede — a marca de um encaixe tem de ser
 * o elemento mais visível da tela no instante em que aparece, porque é ela que
 * responde "prendeu onde?" antes do clique, que é quando ainda dá para corrigir.
 *
 * Em PIXELS, e não em milímetros: ela é sinalização de interface, não desenho.
 * Em milímetros sumiria com o zoom afastado, que é onde mais se erra o alvo.
 */
const MARCA_PX = 9;

/**
 * A marca do ímã: a FORMA diz o tipo, o nome ao lado diz por extenso.
 *
 * As formas seguem a convenção de CAD, para quem já desenha não ter de aprender
 * outra: quadrado = extremidade, losango = canto, triângulo = meio, círculo =
 * centro, X = interseção, esquadro = perpendicular, reticências = extensão,
 * ampulheta = sobre a peça.
 */
function desenharMarcaDeEncaixe(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tipo: TipoDeEncaixe,
): void {
  const r = MARCA_PX;
  ctx.save();
  ctx.strokeStyle = COR_ENCAIXE;
  ctx.fillStyle = COR_ENCAIXE;
  ctx.lineWidth = 2.25;
  ctx.setLineDash([]);
  ctx.beginPath();
  switch (tipo) {
    case 'EXTREMIDADE':
      ctx.rect(x - r, y - r, r * 2, r * 2);
      ctx.stroke();
      break;
    case 'CANTO':
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'MEIO':
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.lineTo(x - r, y + r);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'CENTRO':
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'INTERSECAO':
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.moveTo(x + r, y - r);
      ctx.lineTo(x - r, y + r);
      ctx.stroke();
      break;
    case 'PERPENDICULAR':
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x - r, y + r);
      ctx.lineTo(x + r, y + r);
      // O recuo do esquadro acompanha o raio: fixo em 4 px, ele encostava na
      // borda quando a marca cresceu e o símbolo virava um quadrado.
      ctx.moveTo(x - r, y + r - r * 0.6);
      ctx.lineTo(x - r + r * 0.6, y + r - r * 0.6);
      ctx.lineTo(x - r + r * 0.6, y + r);
      ctx.stroke();
      break;
    case 'EXTENSAO':
      for (const dx of [-r, 0, r]) {
        ctx.moveTo(x + dx, y);
        ctx.arc(x + dx, y, 2, 0, Math.PI * 2);
      }
      ctx.fill();
      break;
    case 'SOBRE':
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x + r, y - r);
      ctx.lineTo(x - r, y + r);
      ctx.lineTo(x + r, y + r);
      ctx.closePath();
      ctx.stroke();
      break;
    default:
      ctx.restore();
      return;
  }
  // O nome, ABAIXO da marca.
  //
  // ⚠️ Ele ficava ACIMA, e ali colide com a cota do arraste — que é vermelha,
  // do mesmo tamanho e nasce na mesma linha. No harness saía
  // "2,71 m · Δx 1,7(Sobre,10": dois textos legíveis sozinhos e ilegíveis
  // juntos, exatamente no instante em que os dois importam.
  //
  // Fundo branco opaco: sobre uma parede preenchida o texto magenta some, e foi
  // assim que o número da medida já ficou ilegível uma vez aqui.
  const texto = ROTULO_DO_ENCAIXE[tipo];
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  const larg = ctx.measureText(texto).width;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(x + r + 3, y + r + 2, larg + 5, 17);
  ctx.fillStyle = COR_ENCAIXE;
  ctx.fillText(texto, x + r + 5, y + r + 14);
  ctx.restore();
}

/** Correção de uma ponta já criada, para o canto fechar mitrado. */
export interface AjustePonta {
  wallId: string;
  end: 'a' | 'b';
  to: Point;
}

interface Props {
  model: BlueprintModel;
  tool: BlueprintTool;
  levelId: string | null;
  /**
   * A seleção inteira, com ids HETEROGÊNEOS: parede, abertura ou medição.
   *
   * É uma lista, e não um id, porque o gesto que o módulo não tinha era
   * justamente "pegue este bloco e ande com ele". As operações de cardinalidade
   * 1 (alça de ponta, arrastar abertura) continuam existindo e são consultadas
   * por `unicoSelecionado`, logo abaixo.
   */
  selectedIds: string[];
  onSelecionar: (ids: string[]) => void;
  /**
   * DUPLO clique numa peça que faz parte de um GRUPO de fundação (bloco +
   * estacas, 16/09/2026): seleciona SÓ ela. O clique simples seleciona o grupo
   * (o editor expande em `onSelecionar`). Sem grupo, o duplo clique não faz
   * nada novo — a peça já estava selecionada pelo primeiro clique.
   */
  onSelecionarPeca?: (id: string) => void;
  /**
   * Desloca paredes e limites selecionados. Sem isto o arraste mostra a prévia e
   * não grava nada — o mesmo contrato de `onMoveVertex`.
   *
   * As duas famílias numa chamada só porque elas têm de andar no MESMO comando:
   * separadas, a vizinhança do modo Esticar não enxergaria a outra e o anel do
   * lote abriria em silêncio.
   */
  onMoverSelecao?: (
    wallIds: string[],
    boundaryIds: string[],
    structuralIds: string[],
    aguaIds: string[],
    delta: Point,
    /** Instalações — ver `TranslateEntities`. Só x e y; a cota não muda. */
    rede?: { trechoIds: string[]; terminalIds: string[]; quadroIds: string[] },
    /** Núcleos, vagas e componentes (P2.4) — rígidos, no mesmo comando. Blocos de massa (M1) idem. */
    pecas?: { nucleoIds: string[]; vagaIds: string[]; componenteIds: string[]; blocoIds?: string[]; cameraIds?: string[] },
  ) => void;
  /** Desloca as medições selecionadas. Camada separada, gravação separada. */
  onMoverMedicoes?: (ids: string[], delta: Point) => void;
  /**
   * Modo MANTER: as pontas presas ao bloco selecionado acompanham, pela
   * componente do deslocamento paralela ao eixo delas.
   *
   * Chega até aqui porque a PRÉVIA tem de aplicar a mesma regra do commit —
   * mostrar o bloco desprendendo e gravar as vizinhas coladas faria o desenho
   * "pular" ao soltar.
   */
  manterJuncoes?: boolean;
  /**
   * Ponta a acender no desenho, apontada de fora (o painel).
   *
   * "Início" e "Fim" são a ordem em que a parede foi desenhada, e o desenho não
   * mostra isso — sem acender a ponta, os botões do painel pedem adivinhação.
   */
  destaqueDePonta?: { wallId: string; end: 'a' | 'b' } | null;
  /**
   * Anel do envelope construtivo, já recuado. Vazio não desenha nada.
   *
   * Vem pronto de fora em vez de ser calculado aqui: os recuos são do painel, o
   * papel de cada divisa é do modelo, e a conta é do kernel. O canvas desenha.
   */
  envelope?: Point[];
  /** P2.11: as demais peças do envelope (servidão no meio), desenhadas como a primeira. */
  envelopePecas?: Point[][];
  /** Liga/desliga o desenho da hachura do envelope construtivo. */
  mostrarEnvelope?: boolean;
  /**
   * Confirma um trecho de parede, com o eixo JÁ resolvido pelo alinhamento.
   *
   * `ajustes` corrige a ponta de paredes já criadas — é o que mitra o canto no
   * traçado pela face (ver `eixoDaParede`). Deve entrar no MESMO passo de
   * histórico do trecho novo, senão um "desfazer" desfaz meio gesto.
   *
   * O retorno é o id da parede criada. Sem ele o trecho seguinte não tem como
   * corrigir o canto deste, e a junção fica com folga de meia espessura — por
   * isso quem não souber informar deve devolver `null` explicitamente.
   */
  onAddWall: (a: Point, b: Point, ajustes?: AjustePonta[]) => string | null | void;
  /** Onde o clique cai: no eixo da parede ou na face (canto). */
  alinhamento?: AlinhamentoParede;
  /** Quantos lados a ferramenta Polígono cria. */
  ladosPoligono?: number;
  /**
   * Fecha o polígono: recebe os eixos JÁ resolvidos, um por lado, na ordem do
   * contorno. Os cantos já vêm mitrados — quem chama só precisa gravar as N
   * paredes num lote só, para o polígono ser um passo de desfazer, e não N.
   */
  onAddPoligono?: (eixos: { a: Point; b: Point }[]) => void;
  /**
   * Inverte o lado do traçado. Chamado pela BARRA DE ESPAÇO, como no Revit.
   *
   * A tecla é tratada aqui, e não num ouvinte de `window`, por dois motivos: o
   * canvas é quem tem o foco enquanto se desenha, e espaço no `window` seria um
   * sequestro — é ele que aciona botão e abre select, e a barra de ferramentas
   * desta tela É a camada acessível por teclado.
   */
  onInverterLado?: () => void;
  /** Coloca abertura na parede indicada, com o offset ja medido a partir de `a`. */
  onAddOpening: (wallId: string, offsetMm: number) => void;
  onDelete: () => void;
  /**
   * Ctrl+C — guarda a seleção na área de transferência do editor.
   *
   * Os atalhos de copiar/colar são tratados AQUI, no `onKeyDown` do canvas, e
   * não num ouvinte de `window`, pela mesma razão do espaço: em `window` eles
   * sequestrariam o Ctrl+C de todo campo de texto dos painéis desta tela — o
   * nome do ambiente, a nota da versão, a busca. O canvas só recebe tecla
   * quando é ele que está com o foco.
   */
  onCopiar?: () => void;
  /**
   * Ctrl+V — cola no CURSOR, como em qualquer CAD.
   *
   * O destino é montado aqui porque só o canvas sabe onde o ponteiro está e o
   * que existe embaixo dele. O editor decide o resto: ele é quem tem a área de
   * transferência e, portanto, a largura da abertura que vai encaixar.
   *
   * `ponto` já vem encaixado na grade. `distanciaNoEixoMm` é medida a partir da
   * ponta `a` da parede sob o cursor — sem grampo, porque o grampo depende da
   * largura, que é assunto de quem colou.
   */
  onColar?: (destino: {
    ponto: Point;
    parede: { id: string; comprimentoMm: number; distanciaNoEixoMm: number } | null;
  }) => void;
  /** Largura da abertura em curso, para previa e para o comando. */
  larguraAberturaMm: number;
  espessuraMm: number;
  /** `null` = automático pelo zoom. Número = passo fixo em mm, escolhido pelo usuário. */
  passoGradeMm: number | null;
  /** Informa de volta qual passo está valendo, para a barra mostrar no modo automático. */
  onPassoEfetivo?: (mm: number) => void;
  /** Vãos que a lista do painel oferece para fechar — destacados aqui. */
  vaos?: { a: Point; b: Point; mm: number }[];
  /**
   * Vão aceso por foco vindo de FORA do desenho — o cursor sobre a linha da
   * lista de vãos. Índice na mesma ordem de `vaos`; `null` não acende nada.
   *
   * Separado de `selectedIds` pela mesma razão do `limiteEmDestaque`: destacar
   * não é selecionar, e passar por seleção faria o mouse sobre a lista trocar
   * o que os painéis mostram e o que Delete apagaria.
   */
  vaoEmDestaque?: number | null;
  /** As paredes, portas e janelas que "Aplicar a várias" vai mudar. Destaque, não seleção: o Delete não as apaga. */
  pecasDestacadas?: ReadonlySet<string> | null;
  /**
   * Pontas de parede sem encontro. São elas que impedem o ambiente de fechar.
   *
   * Carregam a parede dona e QUAL extremo são porque, com a ferramenta Juntar,
   * deixaram de ser só marcação: clicar numa delas escolhe um vértice para mover.
   * Um array só, e não um de pontos ao lado de um mapa de donos — dois arrays
   * paralelos derivam na primeira mudança.
   */
  pontasSoltas?: PontaSoltaCanvas[];
  /** PRESSÕES da água (E1.3) — as marcas de pressão no desenho. Calculadas por quem tem as hipóteses. */
  pressoesDaAgua?: readonly PressoesDaRede[];
  /** Incêndio E2.4: as marcas que só o CÁLCULO dá (velocidade, pressão máxima, hidrante que não atende). */
  marcasDoCalculo?: readonly MarcaDeVerificacao[];
  /**
   * A primeira ponta já escolhida na ferramenta Juntar. Sai preenchida e noutra
   * cor: é o "mudou de cor" que confirma o clique.
   */
  pontaEmJuncao?: PontaSoltaCanvas | null;
  /** Primeiro clique da junção. `null` desiste da escolha em curso. */
  onEscolherPontaJuncao?: (ponta: PontaSoltaCanvas | null) => void;
  /** Segundo clique: as duas pontas vão ao cruzamento dos próprios eixos. */
  onJuntarPontas?: (primeira: PontaSoltaCanvas, segunda: PontaSoltaCanvas) => void;
  /** Trava ortogonal ligada. Shift INVERTE o estado, como em todo CAD. */
  ortogonal?: boolean;
  /** Escreve o comprimento de CADA parede junto dela, como uma cota de planta. */
  mostrarMedidasParedes?: boolean;
  /**
   * COTAS DO LOTE E DA MASSA (04/10/2026): cadeias por FORA da divisa — cada lado repartido pela massa e o total
   * do lado (`cadeiasDoLote`); sem lote fechado, em volta de cada bloco. Separado de `mostrarMedidasParedes`: são as
   * cotas que o estudo de massa lê, e nascem LIGADAS; as das paredes enchem a planta e nascem desligadas.
   */
  mostrarMedidasLoteMassa?: boolean;
  /**
   * COTAS DAS SUB-REGIÕES (10/10/2026): as sub-regiões visíveis também repartem as cotas do lote (Exibir › "Cotas das
   * sub-regiões", desligado por padrão — o jardim da frente não precisa encher a cota do lote sem pedir).
   */
  cotasSubRegioes?: boolean;
  /**
   * EIXOS DA MALHA (07/10/2026): *"opção de exibir ou não eixos"*. Desligado, o eixo não é desenhado, não é
   * selecionável e não dá encaixe — continua no modelo. Padrão: ligado.
   */
  mostrarEixos?: boolean;
  /** A PRÉVIA da gaveta "Eixos automáticos": tracejada em `COR_PREVIA`, com a bolha e o nome. */
  eixosPrevistos?: readonly { a: Point; b: Point; nome: string }[];
  /**
   * Pinta as faixas das CAMADAS dentro da espessura da parede.
   *
   * Toggle, e não sempre ligado, porque a composição é informação de detalhe:
   * numa vista geral ela vira listra sobre listra e come a leitura do partido.
   * Abaixo de `LIMIAR_CAMADAS_PX` de espessura na tela nada é pintado, mesmo
   * ligado — ver o comentário na passada de desenho.
   */
  mostrarCamadasParedes?: boolean;
  /** Planta de fundo já carregada, com o posicionamento aferido. */
  /**
   * `vetor` (E10.4c): quando a prancha veio de DXF e o desenho guardado bate com
   * a imagem, as LINHAS são traçadas no lugar do PNG — nítidas em qualquer zoom.
   */
  fundo?: { imagem: HTMLImageElement; underlay: Underlay; opacidade: number; vetor?: FundoVetorial | null } | null;
  /** F9 (10/10/2026): o IFC de referência cortado na altura da planta — linhas de fundo, em mm do modelo. */
  referenciasEmPlanta?: readonly { a: { x: number; y: number }; b: { x: number; y: number } }[];
  /**
   * 12/10/2026: o MAPA DE FUNDO (camadas Mapa: ruas / Mapa: relevo do Terreno) —
   * ladrilhos ao vivo, postos pela georreferência. Ausente ou sem fontes = sem mapa.
   */
  mapaDeFundo?: { georreferencia: Georreferencia; fontes: readonly { fonte: FonteDoMapa; opacidade: number }[] } | null;
  /**
   * Identidade da prancha ATIVA. Quando ela muda, a vista se enquadra na
   * imagem — e só então.
   *
   * É um identificador, não um booleano de "enquadre agora", porque o que
   * distingue os casos é justamente a identidade:
   *
   * - importou, ou trocou de prancha no seletor → id novo → enquadra;
   * - **AFERIU a escala → MESMO id → NÃO enquadra.** Recalibrar pivota em `p1`
   *   de propósito, para que o traçado já feito não se mexa (ver
   *   `blueprintUnderlay.ts`); enquadrar na sequência jogaria a vista para
   *   outro lugar e desfaria esse cuidado na prática;
   * - redesenhou por qualquer outro motivo → mesmo id → não enquadra, senão a
   *   vista voltaria ao início a cada render e seria impossível trabalhar.
   */
  enquadrarPrancha?: string | null;
  /**
   * COMANDO DE NAVEGAÇÃO vindo da barra (17/09/2026): enquadrar o desenho,
   * zoom ±, escala 1:100. É um pedido com número de série (`seq`), e não um
   * booleano, para que dois cliques seguidos no mesmo botão sejam dois
   * pedidos — o mesmo desenho do `enquadrarToken` do `ElevationCanvas`.
   */
  navegacao?: {
    seq: number;
    acao: AcaoDeNavegacao;
    /**
     * Para `CENTRALIZAR`: o ponto que vai para o meio da tela, em mm do modelo.
     *
     * Existe para a REVISÃO GUIADA (P2.52) poder levar a vista até a ponta que
     * está sendo revista. Sem isto, "próxima ponta" mudaria a lista e deixaria o
     * usuário procurando no desenho qual delas piscou.
     */
    em?: { x: number; y: number };
    /** Escala mínima ao centralizar: aproxima quando a vista está longe demais. */
    escalaMinima?: number;
    /**
     * Para `ENQUADRAR` (12/11/2026): enquadra SÓ este retângulo (mm do modelo) em vez do pavimento inteiro — o "Ver no
     * editor" da casa automática leva a vista aos elementos de uma pendência. Ausente = o pavimento, como sempre.
     */
    caixa?: { minX: number; minY: number; maxX: number; maxY: number };
  } | null;
  /**
   * O retângulo VISÍVEL, em milímetro do modelo, a cada mudança de vista.
   *
   * Existe porque a região de trabalho é o enquadramento: uma prancha de
   * projeto traz ~23 desenhos (plantas, cortes, fachadas, tabelas), e uma
   * operação em massa que valesse para a folha inteira devolveria um amontoado
   * que ninguém consegue revisar. Dar zoom no desenho que interessa É a
   * seleção da região — sem ferramenta de recorte nova.
   */
  onVistaMudou?: (limites: { x0: number; y0: number; x1: number; y1: number }) => void;
  /**
   * Chamado UMA vez por montagem, logo depois do 1º desenho (o efeito de desenho é síncrono e roda antes). Alimenta o
   * `data-planta-estado` do editor — sinal para os roteiros de conferência (`utils/blueprintSinaisDePronto.ts`).
   */
  onPrimeiroDesenho?: () => void;
  /**
   * Quais tipos de ENCAIXE valem agora.
   *
   * ⚠️ Ausente = TODOS ligados, e não nenhum. Um `Set` vazio é uma resposta
   * legítima ("desliguei tudo") e não pode ser confundido com "quem me chamou
   * não sabe da existência disto" — as duas coisas produziriam desenhos
   * diferentes, e a segunda é a de todos os chamadores antigos.
   */
  encaixesAtivos?: ReadonlySet<string>;
  /**
   * Escreve o CIRCUITO ao lado de cada ponto elétrico, e marca o que não tem.
   *
   * ⚠️ Ausente = LIGADO. É informação de projeto, não decoração: numa prancha
   * elétrica cada ponto carrega o número do circuito, e foi a falta dela que
   * fez "a que circuito esta tomada pertence?" virar um clique por tomada.
   */
  mostrarCircuitos?: boolean;
  /**
   * QUAIS textos elétricos se escrevem (preferências da planta elétrica, 23/10/2026): cada item
   * corta só o seu texto. `mostrarCircuitos` continua a chave GERAL — desligada, nada elétrico se
   * escreve. Ausente = tudo ligado, o desenho de sempre. A pendência ("?", ponto sem circuito ou
   * sem tipo) nunca se esconde.
   */
  exibicaoEletrica?: ExibicaoEletrica;
  /**
   * Desenha as CADEIAS DE COTA por lado — total, parcial e por ambiente.
   *
   * Separado de `mostrarMedidasParedes` de propósito: a cadeia cota os LADOS da
   * edificação, e uma parede interna que não encosta no contorno não aparece
   * nela. Fundir os dois botões faria a parede do miolo perder a medida ao
   * ligar a cadeia — informação some sem nada dizendo.
   */
  mostrarCotas?: boolean;
  /**
   * A medida de cada AMBIENTE, desenhada DENTRO do próprio ambiente.
   *
   * É a que responde "quanto tem esta cozinha?" — cada lado do cômodo, de face
   * a face das paredes que o fecham.
   *
   * ⚠️ NÃO é o mesmo que o `livre` do botão Medidas. Aquele é o vão da PAREDE
   * entre as faces das pontas DELA, e ignora as divisórias que a cortam no
   * meio: numa fachada que atravessa três cômodos, ele dá o comprimento dos
   * três somados.
   *
   * ⚠️ Também não é a cadeia do botão Cotas. Aquela cota os lados do PRÉDIO, na
   * borda do desenho — cômodo no miolo da planta não aparece nela, e mesmo os
   * que aparecem têm o número desenhado longe do cômodo.
   */
  mostrarCotaInterna?: boolean;
  /**
   * Escreve nome, área e perímetro dentro de cada ambiente.
   *
   * ⚠️ Os números vêm de FORA, prontos (`rotulosDeAmbiente`), e não são
   * calculados aqui. É a mesma disciplina de `pontoDaCota`: a lista lateral e o
   * desenho têm de mostrar o MESMO número para o mesmo cômodo, e duas contas
   * paralelas divergem na primeira mudança de fórmula.
   */
  mostrarRotulosAmbiente?: boolean;
  /** Rótulo pronto por ambiente, na ordem de `model.spaces` do nível. */
  rotulosDeAmbiente?: { spaceId: string; linhas: string[] }[];
  /** PLANTA DE FORRO (P2.14): ambientes com forro declarado — recebem a hachura leve de forro. */
  ambientesComForro?: ReadonlySet<string>;
  /**
   * Etiqueta de cada abertura ("PT1", "J2"), pronta — `etiquetasDasAberturas`.
   * Sai com os rótulos de ambiente (mesmo botão): são as duas anotações de
   * identificação da planta, e ligar uma sem a outra não tem uso.
   */
  etiquetasDeAbertura?: ReadonlyMap<string, string>;
  /**
   * CONTORNO DAS UNIDADES (07/12/2026; antes só as paredes geminadas, E2.2): tracejado violeta sobre o eixo,
   * fechando cada unidade — `contornoDasUnidades`. Ausente = desligado em Exibir.
   */
  contornoDasUnidades?: readonly TrechoDoContorno[];
  /** MOBILIÁRIO sugerido (E6.3): retângulos no mundo (mm) com rótulo — desenho, não peça. */
  /** F16 da casa automática: a peça pelo CONTORNO no mundo (o cômodo girado dá peça girada). */
  mobiliario?: { contorno: Point[]; rotulo: string; ok: boolean }[];
  /**
   * Desenha a grade.
   *
   * ⚠️ **Desligar a grade NÃO desliga o ENCAIXE.** O passo continua valendo — é o
   * mesmo `passoEfetivo` que alimenta `capturar`. São coisas separadas de
   * propósito: quem esconde a grade quer ver o desenho limpo (ou conferir contra
   * a planta de fundo), não desenhar fora de medida. Quem quiser passo diferente
   * mexe no seletor de Grade; quem quiser mover mais fino, no de Precisão.
   */
  mostrarGrade?: boolean;
  /** Pinta os ambientes derivados. Desligado, sobra só a geometria. */
  mostrarPreenchimentoAmbientes?: boolean;
  /**
   * Pinta o anel do LOTE com o verde fraco. Desligado, restam as divisas.
   *
   * Toggle SEPARADO do preenchimento dos ambientes, e não um só para os dois:
   * são figuras de níveis diferentes do desenho. O lote é o chão sob tudo, e é
   * justamente ele que se quer apagar para conferir o traçado contra o
   * levantamento topográfico ou a planta de fundo — sem levar junto a cor dos
   * cômodos, que é o que orienta a leitura enquanto se desenha.
   *
   * Vale para o anel já desenhado E para a prévia em curso: são o mesmo
   * preenchimento em dois momentos, e apagar um só faria a cor aparecer e
   * desaparecer conforme o gesto.
   */
  mostrarPreenchimentoTerreno?: boolean;
  /**
   * As curvas de nível da versão de topografia exibida, já recortadas no lote.
   * Vêm de fora do modelo (dado do mundo, `blueprint_study_topografia`); o
   * canvas só desenha. Vazio = sem topografia ou camada desligada.
   */
  curvasDeNivel?: CurvaDeNivel[];
  /** Os pontos cotados em edição — para o usuário ver ONDE está digitando. */
  /** A2: com o nome do caderno de campo, quando há — sai embaixo da cota, com zoom. */
  pontosCotados?: (PontoCotado & { nome?: string })[];
  /**
   * A2: as FEIÇÕES do levantamento, já resolvidas pelo catálogo (cor, traço,
   * símbolo): linhas (cerca, muro, meio-fio…) e marcas pontuais (poste, árvore…).
   * Não são entidades de kernel; somem pelo painel ou por Exibir.
   */
  feicoesDoLevantamento?: {
    linhas: { cor: string; traco: readonly number[]; pontos: Point[] }[];
    marcas: { x: number; y: number; cor: string; simbolo: 'CIRCULO' | 'QUADRADO' | 'TRIANGULO' | 'ARVORE' | 'CRUZ' }[];
  } | null;
  /**
   * Declividade por célula da grade (fase 2): pinta cada célula com a cor da
   * faixa, SOB as curvas. `null` = camada desligada.
   */
  declividade?: { grade: GradeDeElevacao; faixaDaCelula: (number | null)[] } | null;
  /** Corte e aterro por célula: hachura vermelha (corte) e azul (aterro); talude mais claro. */
  terraplenagem?: {
    grade: GradeDeElevacao;
    ladoDaCelula: (LadoDaTerraplenagem | null)[];
    /** Muros de arrimo (fase 6): a aresta e a normal para fora, onde vão os traços da face. */
    muros?: { a: Point; b: Point; normal: Point }[];
  } | null;
  /**
   * Drenagem traçada (fase 6): as linhas, qual está ativa e se cada uma
   * atende ao caimento (a que não atende sai em vermelho).
   */
  drenagem?: { linhas: LinhaDeDrenagem[]; ativa: string | null; atende: Record<string, boolean> } | null;
  /** A ferramenta Drenagem terminou uma polilinha (≥ 2 pontos), no sentido do escoamento. */
  onDrenagemTracada?: (pontos: Point[]) => void;
  /** C2: os eixos de projeto das vias, com as estacas já calculadas (mm), e o ativo. */
  eixosDeVia?: { linhas: { id: string; nome: string; pontos: Point[]; estacas: { x: number; y: number; nome: string; azimuteDeg: number; inteira: boolean }[] }[]; ativa: string | null } | null;
  onEixoDeViaTracado?: (pontos: Point[]) => void;
  /** Mapa hipsométrico (fase 3): classe de cota por célula e a cor de cada classe. */
  hipsometria?: { grade: GradeDeElevacao; classeDaCelula: (number | null)[]; cores: string[] } | null;
  /**
   * Fase 12 (Contour Map Creator): a cor de cada curva pela cota (rampa
   * arco-íris) em vez do marrom único; `null` = marrom.
   */
  corDaCurva?: ((cotaM: number) => string) | null;
  /** Os nós amostrados da grade, um pontinho por nó, na cor da cota ("plot sampling points"). */
  nosDaGrade?: { grade: GradeDeElevacao; cor: (cotaM: number) => string } | null;
  /** A curva clicada: índice em `curvasDeNivel` e o ponto do clique, para o rótulo. */
  curvaEmDestaque?: { indice: number; ponto: Point } | null;
  /**
   * E6.2 — o CENTRO DE CARGAS marcado: a região (círculo tracejado), o centro
   * (cruz) e a posição sugerida (ponto), só no pavimento `levelId`. Marca de
   * VISTA, não peça: o editor a apaga quando o quadro se move.
   */
  centroDeCargas?: { levelId: string; centro: Point; raioMm: number; posicaoSugerida: Point; rotulo: string } | null;
  /**
   * Clique numa curva (modo Selecionar, sem peça sob o cursor). `null` = clique
   * no vazio, que limpa o destaque como limpa a seleção.
   */
  onClicarCurva?: (indice: number | null, ponto: Point) => void;
  /** As linhas desenhadas do perfil altimétrico (fases 4/5), em mm. Tracejadas em roxo. */
  linhasDoPerfil?: Point[][] | null;
  /** Qual delas é a do perfil mostrado — sai mais grossa. */
  linhaDoPerfilAtiva?: number | null;
  /** A ferramenta Perfil terminou uma polilinha (≥ 2 pontos). Não cria entidade de kernel. */
  onPerfilTracado?: (pontos: Point[]) => void;
  /**
   * O PLATÔ EM USO NA PLANTA (25/11/2026 — *"o planta não aparece desenhado na planta"*): contorno azul (a cor do
   * platô no 3D), bolinha em cada canto e a cota no meio (`texto`, o mesmo do 3D). Só leitura: ajustar é no 3D.
   */
  platoNaPlanta?: { anel: Point[]; texto: string } | null;
  /** 25/11/2026: a ferramenta Platô fechou um contorno (≥ 3 cantos distintos). Não cria entidade de kernel. */
  onPlatoDesenhado?: (anel: Point[]) => void;
  /** O contorno fechado não serve (se cruza): o motivo, para a tela dizer. */
  onPlatoRecusado?: (motivo: string) => void;
  /** 07/12/2026: a ferramenta Contorno fechou um polígono (≥ 3 cantos distintos, sem se cruzar). Não cria entidade de kernel. */
  onContornoDesenhado?: (anel: Point[]) => void;
  /** O contorno fechado não serve (se cruza): o motivo, para a tela dizer. */
  onContornoRecusado?: (motivo: string) => void;
  /**
   * Uma cor por ambiente em vez do azul único.
   *
   * O modelo não tem tipo de cômodo, então a cor não significa nada — ela SEPARA.
   * A escolha é determinística (`utils/blueprintCoresAmbiente.ts`) e ancorada em
   * algo intrínseco ao cômodo, não no ordinal do `id`: senão acrescentar uma
   * parede no miolo repintaria a planta inteira.
   */
  coresPorAmbiente?: boolean;
  /** COLORIR POR (E8.2): cor por `spaceId`; quando presente, vence `coresPorAmbiente`. */
  coresDosAmbientes?: Map<string, string>;
  /**
   * PLANTA HUMANIZADA (E8.4): paredes cheias com sombra, mobiliário colorido por
   * família. `pisosHumanizados` dá cor e trama por `spaceId` (o "Colorir por"
   * continua vencendo a cor); `vegetacao` são as árvores do lote e os arbustos.
   */
  humanizada?: boolean;
  pisosHumanizados?: Map<string, EstiloDoPiso>;
  vegetacao?: Planta[];
  /**
   * MULTIUSUÁRIO (E10.1): o que OUTRAS pessoas têm selecionado (= em edição, travado
   * para mim): um crachá na cor da pessoa junto do elemento, com as iniciais.
   */
  /** `travado` (P2, travas explícitas): crachá quadrado em vez de redondo. */
  selecoesRemotas?: { id: string; cor: string; nome: string; travado?: boolean }[];
  /**
   * FASES DE REFORMA (E10.2): id → fase (só EXISTENTE / DEMOLIR; novo não entra).
   * Existente sai em cinza; a demolir, em vermelho tracejado — a convenção de
   * planta de reforma. Vale para parede, abertura, estrutura e componente.
   */
  fases?: ReadonlyMap<string, 'EXISTENTE' | 'DEMOLIR' | 'NOVO'>;
  /** Cota em preto sobre fundo opaco — para planta de fundo escaneada carregada. */
  cotaAltoContraste?: boolean;
  /**
   * Passo de encaixe do MOVER, em mm. `null` = segue a Grade.
   *
   * Existe porque a Grade em automático amarra o passo ao ZOOM
   * (`passoAdaptativo`): afastar a vista fazia o arraste andar de 500 mm ou 1 m
   * por vez, sem nada na tela dizendo por quê — o usuário lê isso como
   * imprecisão da ferramenta, não como escolha do sistema.
   *
   * ⚠️ Vale só para MOVER (arraste da seleção, de vértice, de ponta de divisa e
   * setas do teclado). Traçar parede nova continua no passo da Grade: desenhar
   * grosso e ajustar fino é o fluxo, e um número só mandando nos dois tira isso.
   */
  passoMoverMm?: number | null;
  /**
   * Armado: o próximo arraste marca a REGIÃO de geração em vez de acionar a
   * ferramenta ativa.
   *
   * Existe porque o enquadramento sozinho obriga a dar zoom em SÓ o desenho que
   * interessa — numa prancha de ~23 desenhos isso força um zoom que não é o de
   * leitura. Com a janela, o zoom volta a ser do olho e a região é afirmada.
   *
   * É de um tiro só: o arraste define a região e desarma. Um modo que ficasse
   * ligado transformaria todo arraste seguinte em região nova, inclusive a
   * panorâmica — o gesto mais frequente do editor.
   */
  regiaoArmada?: boolean;
  /** A região já marcada, desenhada por cima do desenho. `null` = usa a vista. */
  regiao?: { x0: number; y0: number; x1: number; y1: number } | null;
  /**
   * VISTA DEPENDENTE (P2.17): o recorte da vista aberta. O que está fora fica
   * esmaecido (continua editável — é o mesmo modelo); ENQUADRAR enquadra o
   * recorte, não o pavimento. `null` = planta inteira.
   */
  recorteDaVista?: { minX: number; minY: number; maxX: number; maxY: number; nome: string; denominador: number } | null;
  /** As vistas dependentes do pavimento, para as linhas de encontro na planta-mãe. */
  vistasDependentesDoNivel?: readonly { id: string; nome: string; recorte: { minX: number; minY: number; maxX: number; maxY: number }; denominador: number }[];
  /**
   * Peças PROPOSTAS por um lançamento automático (pilares 15/09, vigas e lajes
   * 16/09/2026): tracejadas em `COR_PREVIA` enquanto a gaveta da tarefa está
   * aberta. O editor passa só as do pavimento ativo; vazio = nada. Prévia é só
   * desenho — sem acerto de clique.
   */
  pecasPrevistas?: readonly PecaPrevistaNoCanvas[];
  /**
   * Peças ESCONDIDAS no desenho — o olho do painel Componentes (16/09/2026:
   * *"os botões de exibir e ocultar presentes nos componentes na visualização
   * 3D devem estar disponíveis na visualização em planta"*). É o mesmo conjunto
   * que o 3D usa. Filtra o DESENHO e o acerto do clique, e nada mais: a peça
   * continua no modelo, no quantitativo e no arranjo dos ambientes; parede
   * oculta leva as esquadrias dela junto. Vazio = tudo aparece.
   */
  ocultos?: ReadonlySet<string>;
  /**
   * CAMADAS EM MEIO-TOM (04/10/2026): peças desenhadas como referência — com
   * alfa reduzido (`ALFA_ATENUADO`) e FORA do acerto do clique e do laço, para
   * o clique cair na peça de baixo (é para isso que se atenua: traçar uma
   * disciplina por cima da outra). Vazio = nada atenuado.
   */
  atenuados?: ReadonlySet<string>;
  /**
   * A PARTE DA PAREDE QUE É DA OUTRA TORRE (17/12/2026): no pavimento de uma torre, o trecho (e o lado, pelo eixo) da
   * parede que está do lado da outra torre sai em meio-tom — sem cortar a parede. Ver `utils/blueprintParteDaOutraTorre.ts`.
   */
  parteDaOutraTorre?: readonly TrechoDaOutraTorre[];
  /**
   * O TERRENO em meio-tom (camadas): leva junto o que não é peça do modelo —
   * curvas de nível, declividade, terraplenagem, drenagem, cotas do lote.
   */
  terrenoEmMeioTom?: boolean;
  /**
   * Emite a região ao soltar.
   *
   * ⚠️ `null` significa **desistiu do gesto** (arraste curto demais, ou
   * `Escape`), e não "limpe a região". Quem recebe deve apenas DESARMAR e
   * preservar a região já marcada — limpar é ação explícita do painel. Tratar
   * `null` como limpeza faria um Escape distraído apagar o recorte confirmado.
   */
  onRegiaoDefinida?: (r: { x0: number; y0: number; x1: number; y1: number } | null) => void;
  /**
   * CLIQUE ARMADO (09/12/2026): um painel pediu "clique no desenho" (o contorno do lote no PDF, a camada do lote no
   * desenho guardado do DXF). Presente, o próximo clique esquerdo devolve o PONTO DO MUNDO e não faz mais nada — a
   * ferramenta ativa não desenha. Escape devolve `null` (desistir). Quem recebe desarma: é de um tiro só.
   * `encaixado` (L3b, 14/12/2026): o mesmo clique com o ímã das ferramentas (canto, face, grade) — "Por um ponto" alinha
   * a importação a um canto do desenho, e o clique solto erraria o canto por centímetros.
   */
  onPontoArmado?: ((p: Point | null, encaixado?: Point) => void) | null;
  /** Em calibração: recebe os dois pontos clicados, em PIXEL DA IMAGEM. */
  onCalibrar?: (p1: PontoPx, p2: PontoPx) => void;
  /** Formas MEDIDAS já gravadas, para desenhar. */
  medicoes?: FormaMedida[];
  /** Conclui uma forma medida. `null` em `pontos` cancela. */
  onMedicaoPronta?: (tipo: TipoMedida, pontos: Point[]) => void;
  /** F2: a ferramenta "Ambiente" clicou num ambiente fechado — o editor abre o nome dele. */
  onClicarAmbiente?: (spaceId: string) => void;
  /**
   * Dica do rodapé no lugar da padrão da ferramenta — para quem usa o canvas com um sentido próprio
   * do clique (a tela Ambientes: o clique MARCA o cômodo, não o nomeia).
   */
  dica?: string;
  /**
   * DUPLO CLIQUE NO CÔMODO (06/12/2026, *"inclua o duplo clique para abrir a tela de ambientes com ele
   * selecionado"*): com Selecionar, o duplo clique no miolo de um ambiente — sem peça por cima — abre a
   * tela Ambientes com ele marcado.
   */
  onAbrirAmbiente?: (spaceId: string) => void;
  /** Id da medição escolhida na LISTA lateral, para destacar junto com a seleção. */
  medicaoSelecionada?: string | null;
  /** Move a ponta de uma parede. Sem isto, a alça é desenhada e não faz nada. */
  onMoveVertex?: (wallId: string, end: 'a' | 'b', to: Point) => void;
  /**
   * Confirma um trecho de LIMITE — divisa de terreno.
   *
   * Sem `ajustes` como o de parede: limite não tem espessura, logo não tem canto
   * para mitrar. O vértice clicado é o vértice, e é isso.
   */
  onAddLimite?: (a: Point, b: Point, kind: BoundaryKind) => void;
  /** O que a ferramenta `divisa` desenha: limite solto ou faixa restrita (E3.1). */
  kindDaDivisa?: 'DIVISA' | 'RESTRICAO';
  /** Faixas restritas do lote, prontas (`faixasRestritas`), para hachurar. */
  faixasRestritas?: { boundaryId: string; anel: Point[]; rotulo: string }[];
  /** SUB-REGIÕES DO TERRENO (P2.19) do pavimento: preenchidas com a cor e a trama do material, sob tudo. */
  subRegioes?: SubRegiao[];
  /** O material da PRÓXIMA sub-região (prévia). */
  materialDaSubRegiao?: MaterialDeSubRegiao;
  onAddSubRegiao?: (pontos: Point[]) => void;
  /** LOTEAMENTO (B1): quadra, lote e area publica sao poligonos; a via e o EIXO. */
  /** Largura da caixa da via em curso, para a previa mostrar a faixa e nao so o eixo. */
  larguraDaVia?: number;
  /**
   * B2: os lotes PROPOSTOS pela subdivisão, tracejados. Aceitar às cegas seria
   * pior que não propor — a prévia é o que torna a escolha de testada uma
   * decisão e não um palpite.
   */
  lotesPropostos?: Point[][] | null;
  /**
   * A PRÉVIA DA IMPORTAÇÃO (09/12/2026): as paredes que o Importar vai trazer, tracejadas — é aqui que a pessoa
   * compara "Manter como no arquivo" com "Esquadrejar" antes de importar.
   */
  paredesPropostas?: { a: Point; b: Point; espessuraMm: number }[] | null;
  /** As aberturas que a ferramenta ativa aceita, pintadas em âmbar para mostrar onde clicar (ex.: "Excluir vão"). */
  aberturasEmDestaque?: ReadonlySet<string>;
  onAddQuadra?: (pontos: Point[]) => void;
  onAddLote?: (pontos: Point[]) => void;
  onAddAreaPublica?: (pontos: Point[]) => void;
  /** INCÊNDIO (E5.2): fecha o contorno da área de operação dos sprinklers. */
  onAddAreaDeOperacao?: (pontos: Point[]) => void;
  /** ESTUDO DE MASSA (M1): fecha o contorno do bloco de massa. */
  onAddBloco?: (pontos: Point[]) => void;
  /** Blocos com pavimento fora do envelope ou acima do gabarito — contorno vermelho. */
  blocosComProblema?: ReadonlySet<string>;
  /**
   * AS UNIDADES NA PLANTA (28/10/2026, *"mostrar também na planta o posicionamento das unidades"* e *"clicar, segurar e
   * arrastar para a posição desejada"*): por bloco, as fatias do pavimento mostrado (o escolhido no painel; sem
   * escolha, o 1º acima do térreo). Soltar uma fatia sobre outra do mesmo bloco chama `onArrastarUnidade`; clicar
   * sem arrastar, `onClicarUnidade`.
   */
  unidadesNaPlanta?: readonly UnidadesDoBlocoNaPlanta[] | null;
  onArrastarUnidade?: (blocoId: string, de: string, para: string) => void;
  onClicarUnidade?: (blocoId: string, chave: string) => void;
  /** INCÊNDIO (E6.3): as rotas de fuga DERIVADAS, um pedaço por pavimento; vermelho = acima do percurso máximo. */
  rotasDeFuga?: readonly { levelId: string; pontos: Point[]; falta: boolean }[] | null;
  onAddVia?: (eixo: Point[]) => void;
  /** Move a ponta de um limite. Espelha `onMoveVertex`. */
  onMoveBoundaryVertex?: (boundaryId: string, end: 'a' | 'b', to: Point) => void;
  /**
   * Limite aceso por foco vindo de FORA do desenho — a linha sob o cursor no
   * quadro de divisas. Separado de `selectedIds` de propósito: destacar não é
   * selecionar, e passar por seleção faria passar o mouse numa linha da tabela
   * trocar o que os painéis mostram e o que Delete apagaria.
   */
  limiteEmDestaque?: string | null;
  /**
   * Desliza a abertura ao longo da parede que já a hospeda. Sem isto, o arraste
   * mostra a prévia e não grava nada.
   */
  onMoveOpening?: (openingId: string, offsetMm: number) => void;

  // ── Estrutura ─────────────────────────────────────────────────────────────
  /**
   * Que peça o próximo gesto cria. Vem da barra, como `larguraAberturaMm` vem —
   * é o mesmo desenho da abertura: uma ferramenta, o tipo escolhido fora dela.
   */
  estruturalKind?: StructuralKind;
  /**
   * Confirma uma peça estrutural. `pontos` já vem com a cardinalidade da forma
   * (1, 2 ou ≥3) — quem conta os cliques é o canvas, que é quem sabe quando o
   * contorno fechou. As medidas (seção, altura, cota) NÃO vêm daqui: são estado
   * da barra e o editor as junta ao montar o comando, do mesmo jeito que faz com
   * a espessura da parede.
   */
  onAddEstrutural?: (kind: StructuralKind, pontos: Point[]) => void;
  /** Move UM vértice de uma peça. Espelha `onMoveBoundaryVertex`. */
  onMoveStructuralVertex?: (structuralId: string, index: number, to: Point) => void;

  // ── Telhado ───────────────────────────────────────────────────────────────
  /** Confirma uma ÁGUA: o contorno fechou. Inclinação, cota e espessura são estado da barra. */
  onAddAgua?: (pontos: Point[]) => void;
  /** COBERTURA POR EXTRUSÃO (P2.13): o eixo em planta, de A a B. */
  onAddCoberturaExtrusao?: (a: Point, b: Point) => void;
  /** Vão do perfil da extrusão em curso, para a prévia da faixa. */
  vaoDaExtrusaoMm?: number;
  /** Move UM vértice de uma água. Espelha `onMoveStructuralVertex`. */
  onMoveAguaVertex?: (aguaId: string, index: number, to: Point) => void;

  // ── Corte ─────────────────────────────────────────────────────────────────
  /** Confirma uma LINHA DE CORTE: dois cliques, como a viga. */
  onAddCorte?: (a: Point, b: Point) => void;
  /**
   * CORTAR TRECHO (07/12/2026): a parede cujo trecho a ferramenta `cortar-trecho` corta. Cada clique vale pela
   * projeção no eixo dela (presa às pontas); o 2º entrega `onCortarTrecho(a, b)`.
   */
  paredeDoCorteDeTrecho?: { a: Point; b: Point } | null;
  onCortarTrecho?: (a: Point, b: Point) => void;
  /** F12 (12/10/2026): a CÂMERA — 1º clique onde o observador está, 2º para onde olha. */
  onAddCamera?: (posicao: Point, alvo: Point) => void;
  /** EIXO da malha (E1.4): dois cliques. */
  onAddEixo?: (a: Point, b: Point) => void;
  /** ANOTAÇÃO (E8.1): as da planta deste pavimento; o tipo ativo vem da barra. */
  anotacoes?: Anotacao[];
  tipoDeAnotacao?: TipoDeAnotacao;
  /** F7: a região hachurada em RETÂNGULO — dois cliques nos cantos opostos viram os 4 vértices. */
  anotacaoRetangulo?: boolean;
  /**
   * F9 (11/10/2026): a miniatura da BIBLIOTECA solta sobre o canvas — o tipo e o ponto em mm
   * (`pontoDoSoltar`, Y do modelo para cima). Ausente = o canvas não aceita o arraste.
   */
  onSoltarComponente?: (tipoId: TipoDeComponente, at: Point) => void;
  onAddAnotacao?: (tipo: TipoDeAnotacao, pontos: Point[]) => void;
  /** GUARDA-CORPO (E7.3): dois cliques; o tipo ativo vem da barra. */
  tipoDeGuardaCorpo?: TipoDeGuardaCorpo;
  /**
   * Guarda-corpo por peças (10/12/2026): a biblioteca de materiais da organização da planta, por código — a cor e a
   * hachura de cada peça vêm do material dela, lidas na hora de desenhar. Ausente = aparência padrão.
   */
  materiaisPorCodigo?: ReadonlyMap<string, Material>;
  onAddGuardaCorpo?: (a: Point, b: Point) => void;
  /** MURO (0.104.0): dois cliques — um trecho reto; os portões e o tipo saem no painel. */
  onAddMuro?: (a: Point, b: Point) => void;
  /** PAREDE CURVA (P2.12): início, fim e o ponto por onde o arco passa. */
  onAddParedeCurva?: (a: Point, b: Point, passandoPor: Point) => void;
  /** NÚCLEO VERTICAL (E2.4): os que atravessam este pavimento, já filtrados pelo editor. */
  nucleos?: Nucleo[];
  /** Retângulo por dois cantos opostos; o editor põe tipo e pavimentos. */
  onAddNucleo?: (ring: Point[]) => void;
  /**
   * GERAR ESCADA (F3, 16/12/2026): a caixa livre por dois cantos, ou o ponto de um duplo clique (o ambiente de lá).
   * O canvas só entrega; quem gera é o editor.
   */
  onCaixaDaEscada?: (c: { cantos: [Point, Point] } | { ponto: Point }) => void;
  /** TRECHOS DE RODAPÉ (P2.21) do pavimento. */
  rodapes?: TrechoDeRodape[];
  onAddRodape?: (a: Point, b: Point) => void;
  /** VAGAS (E2.5) do pavimento; a ferramenta `vaga` pede o tipo para a prévia. */
  vagas?: Vaga[];
  tipoDeVaga?: TipoDeVaga;
  onAddVaga?: (at: Point) => void;
  onMoveVaga?: (vagaId: string, to: Point) => void;
  /** COMPONENTES (E7.1) do pavimento; a ferramenta `componente` pede o tipo para a prévia. */
  componentes?: Componente[];
  tipoDeComponente?: TipoDeComponente;
  onAddComponente?: (at: Point) => void;
  /** Um TRECHO de rede: as duas pontas em planta. Cota e bitola vêm da barra. */
  onAddTrecho?: (a: Point, b: Point) => void;
  /**
   * REDE EM UM CLIQUE (18/09/2026): a ferramenta `rede` cria a PRUMADA no
   * primeiro clique (a = b), sem esperar o segundo — é o tubo de queda e a
   * coluna de ventilação do esgoto. As cotas continuam vindo da barra.
   */
  redeEmUmClique?: boolean;
  /** Um TERMINAL: onde ele fica. Tipo, cota e disciplina vêm da barra. */
  onAddTerminal?: (at: Point) => void;
  /** Um QUADRO de distribuição: onde ele fica. */
  onAddQuadro?: (at: Point) => void;
  /** Move UMA ponta da linha. Espelha `onMoveBoundaryVertex`. */
  onMoveCorteVertex?: (corteId: string, end: 'a' | 'b', to: Point) => void;
  /** Lanca uma escada/rampa pelo EIXO. O tipo e a largura sao estado da barra. */
  onAddEscada?: (pontos: Point[]) => void;
  onMoveEscadaVertex?: (escadaId: string, index: number, to: Point) => void;
}

interface Vista {
  /** Pixels por milímetro. */
  escala: number;
  /** Deslocamento em pixels. */
  dx: number;
  dy: number;
}

/** Distância de clique para pegar a alça de uma ponta, em pixels de tela. */
const ALCA_PX = 9;

/**
 * Duas referências à mesma ponta solta?
 *
 * Compara PAREDE e EXTREMO, não coordenada: num canto que quase fecha, duas
 * pontas diferentes podem estar a 2 mm uma da outra, e comparar posição
 * confundiria uma com a outra justamente no caso que a ferramenta existe para
 * resolver.
 */
function mesmaPontaSolta(a: PontaSoltaCanvas, b: PontaSoltaCanvas): boolean {
  return a.wallId === b.wallId && a.end === b.end;
}

/** Folga entre a origem do modelo e a borda da área de desenho, em pixels. */
const MARGEM_INICIAL_PX = 60;
/** Dois apertões no MESMO cômodo dentro disto são um duplo clique (o padrão dos sistemas é 500 ms). */
const JANELA_DO_DUPLO_CLIQUE_MS = 500;

/**
 * As primitivas do símbolo 2D da peça tipada — incêndio (E1.3) ou climatização
 * (E3.4) —, ou `null` para quem se desenha como caixa/círculo.
 */
function primitivasDoSimboloDaPeca(t: Terminal, md?: { larguraMm: number; profundidadeMm: number }): PrimitivaDoSimbolo[] | null {
  if (t.disciplina === 'INCENDIO' && temSimboloDeIncendio(t.tipoHidraulico)) return simboloDeIncendio(t.tipoHidraulico, t.posicaoSprinkler);
  if (temSimboloDeClimatizacao(t.tipoHidraulico)) return simboloDeClimatizacao(t.tipoHidraulico, md ? proporcaoDoSimbolo(t.tipoHidraulico, md.larguraMm, md.profundidadeMm) : null);
  return null;
}

export default function BlueprintCanvas({
  model,
  tool,
  levelId,
  selectedIds,
  onSelecionar,
  onSelecionarPeca,
  onMoverSelecao,
  onMoverMedicoes,
  manterJuncoes = false,
  destaqueDePonta = null,
  envelope = [],
  envelopePecas,
  mostrarEnvelope = true,
  onAddWall,
  alinhamento = 'EIXO',
  ladosPoligono = 6,
  onAddPoligono,
  onInverterLado,
  onAddOpening,
  onDelete,
  onCopiar,
  onColar,
  larguraAberturaMm,
  espessuraMm,
  passoGradeMm,
  onPassoEfetivo,
  vaos = [],
  vaoEmDestaque = null,
  pecasDestacadas = null,
  pontasSoltas = [],
  pressoesDaAgua = SEM_PRESSOES,
  marcasDoCalculo = SEM_MARCAS,
  pontaEmJuncao = null,
  onEscolherPontaJuncao,
  onJuntarPontas,
  ortogonal = false,
  mostrarMedidasParedes = false,
  mostrarMedidasLoteMassa = true,
  cotasSubRegioes = false,
  mostrarEixos = true,
  eixosPrevistos,
  mostrarCamadasParedes = false,
  fundo = null,
  referenciasEmPlanta,
  mapaDeFundo = null,
  onMoveVertex,
  onAddLimite,
  kindDaDivisa = 'DIVISA',
  faixasRestritas = SEM_FAIXAS,
  subRegioes = SEM_SUB_REGIOES,
  materialDaSubRegiao = 'GRAMA',
  onAddSubRegiao,
  larguraDaVia = 12000,
  lotesPropostos = null,
  paredesPropostas = null,
  aberturasEmDestaque,
  onAddQuadra,
  onAddLote,
  onAddAreaPublica,
  onAddAreaDeOperacao,
  onAddBloco,
  blocosComProblema = SEM_BLOCOS_COM_PROBLEMA,
  unidadesNaPlanta = null,
  onArrastarUnidade,
  onClicarUnidade,
  rotasDeFuga,
  onAddVia,
  onMoveBoundaryVertex,
  limiteEmDestaque = null,
  onMoveOpening,
  onCalibrar,
  medicoes = [],
  onMedicaoPronta,
  onClicarAmbiente,
  dica,
  onAbrirAmbiente,
  medicaoSelecionada = null,
  enquadrarPrancha = null,
  navegacao = null,
  onVistaMudou,
  onPrimeiroDesenho,
  encaixesAtivos: encaixesAtivosProp,
  mostrarCircuitos = true,
  exibicaoEletrica: exibicaoEletricaProp = EXIBICAO_ELETRICA_PADRAO,
  regiaoArmada = false,
  regiao = null,
  recorteDaVista = null,
  vistasDependentesDoNivel = [],
  pecasPrevistas = SEM_PECAS_PREVISTAS,
  ocultos = SEM_OCULTOS,
  atenuados = SEM_OCULTOS,
  parteDaOutraTorre = SEM_TRECHOS_DA_OUTRA_TORRE,
  terrenoEmMeioTom = false,
  onRegiaoDefinida,
  onPontoArmado = null,
  mostrarCotas = false,
  mostrarCotaInterna = false,
  mostrarRotulosAmbiente = false,
  rotulosDeAmbiente = [],
  ambientesComForro,
  etiquetasDeAbertura,
  contornoDasUnidades,
  mobiliario,
  mostrarGrade = true,
  mostrarPreenchimentoAmbientes = true,
  mostrarPreenchimentoTerreno = true,
  curvasDeNivel = SEM_CURVAS,
  pontosCotados = SEM_PONTOS_COTADOS,
  feicoesDoLevantamento = null,
  declividade = null,
  terraplenagem = null,
  platoNaPlanta = null,
  hipsometria = null,
  corDaCurva = null,
  nosDaGrade = null,
  curvaEmDestaque = null,
  centroDeCargas = null,
  onClicarCurva,
  linhasDoPerfil = null,
  linhaDoPerfilAtiva = null,
  onPerfilTracado,
  onPlatoDesenhado,
  onPlatoRecusado,
  onContornoDesenhado,
  onContornoRecusado,
  drenagem = null,
  onDrenagemTracada,
  eixosDeVia = null,
  onEixoDeViaTracado,
  coresPorAmbiente = false,
  coresDosAmbientes,
  humanizada = false,
  selecoesRemotas,
  fases,
  pisosHumanizados,
  vegetacao,
  cotaAltoContraste = false,
  passoMoverMm = null,
  estruturalKind = 'PILAR',
  onAddEstrutural,
  onMoveStructuralVertex,
  onAddAgua,
  onAddCoberturaExtrusao,
  vaoDaExtrusaoMm,
  onMoveAguaVertex,
  onAddCorte,
  paredeDoCorteDeTrecho,
  onCortarTrecho,
  onAddCamera,
  onAddEixo,
  tipoDeGuardaCorpo = 'GUARDA_CORPO',
  materiaisPorCodigo,
  onAddGuardaCorpo,
  onAddMuro,
  onAddParedeCurva,
  anotacoes = SEM_ANOTACOES,
  tipoDeAnotacao = 'TEXTO',
  anotacaoRetangulo = false,
  onSoltarComponente,
  onAddAnotacao,
  nucleos: nucleosReais = SEM_NUCLEOS,
  onAddNucleo,
  onCaixaDaEscada,
  rodapes: rodapesReais = SEM_RODAPES,
  onAddRodape,
  vagas: vagasReais = SEM_VAGAS,
  tipoDeVaga = 'COMUM',
  onAddVaga,
  onMoveVaga,
  componentes: componentesReais = SEM_COMPONENTES,
  tipoDeComponente = 'CAMA_CASAL',
  onAddComponente,
  onAddTrecho,
  redeEmUmClique = false,
  onAddTerminal,
  onAddQuadro,
  onMoveCorteVertex,
  onAddEscada,
  onMoveEscadaVertex,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** O último apertão da ferramenta Ambiente — o 2º apertão do duplo clique não alterna de novo (M7). */
  const ultimoApertoNoAmbienteRef = useRef<{ id: string; em: number } | null>(null);
  /**
   * SEPARADOR DE AMBIENTE (F3, 11/10/2026): o mesmo gesto da Divisa — traçado
   * aberto, cliques encadeados —, mas sempre `kind: 'DIVISA'`. Mora na aba
   * Arquitetura porque é decisão de PROJETO (sala × entrada), não de lote.
   */
  const ehDivisa = tool === 'divisa' || tool === 'separador';

  // A roda dá zoom sem rolar a página — listener NATIVO com `passive: false`.
  // `aoRolar` é declaração de função, então já existe aqui por içamento.
  useRodaNaoPassiva(canvasRef, aoRolar);
  const containerRef = useRef<HTMLDivElement>(null);

  const [vista, setVista] = useState<Vista>({
    escala: 0.05,
    dx: MARGEM_INICIAL_PX,
    dy: MARGEM_INICIAL_PX,
  });
  /** A origem já foi levada para o rodapé? Só na primeira medida do container. */
  const enquadrado = useRef(false);
  /** Qual prancha a vista já enquadrou. Evita reenquadrar no render seguinte. */
  const pranchaEnquadrada = useRef<string | null>(null);
  const [tamanho, setTamanho] = useState({ w: 800, h: 600 });
  // O DEDO (tablet, 11/12/2026): um dedo é o mouse da ferramenta, dois dedos são a
  // vista (pinça = zoom, andar junto = mover). Os tratadores são declarações de
  // função — já existem aqui por içamento. Ver `useToqueNoDesenho`.
  const toque = useToqueNoDesenho<HTMLCanvasElement>({
    vista,
    setVista,
    escalaMin: ESCALA_MINIMA,
    escalaMax: ESCALA_MAXIMA,
    aoApertar: (e) => {
      // Apertar encerra o hover: durante o arraste/laço o `aoMover` sai cedo e não o atualizaria.
      if (curvaSobOMouse !== null) esquecerCurvaSobOMouse();
      aoApertar(e);
    },
    aoMover,
    aoSoltar,
    aoDuploClique: aoDuploClique,
  });
  /**
   * Última posição do ponteiro, em mm do modelo. REF, não estado: ela muda a
   * cada pixel de movimento do mouse e só é lida quando alguém aperta Ctrl+V.
   * Como estado, ela redesenharia a tela inteira 60 vezes por segundo em toda
   * ferramenta — inclusive nas que não mostram cursor nenhum.
   *
   * `null` até o ponteiro entrar no canvas pela primeira vez: colar sem nunca
   * ter movido o mouse não tem lugar de destino, e inventar um (o centro? a
   * origem?) poria a cópia longe da vista sem explicação.
   */
  const ponteiro = useRef<{ x: number; y: number } | null>(null);
  /**
   * Traçado em curso, na ordem dos cliques. É uma POLILINHA, não só o último
   * ponto: para mitrar o canto, o trecho que está sendo desenhado precisa saber
   * de onde veio (o ponto anterior) e, ao fechar o contorno, para onde o primeiro
   * trecho foi. Guardando só `inicio`, o canto de fechamento ficaria sempre com
   * folga de meia espessura — e é justamente ele que fecha o ambiente.
   */
  const [cadeia, setCadeia] = useState<Point[]>([]);
  /** Contorno/Platô: onde caiu o último clique ANTES da trava — o 2º apertão do duplo clique é comparado com ele. */
  const cruDoContorno = useRef<Point | null>(null);
  /** Contorno/Platô: onde estava o MOUSE (sem ímã) no 1º clique — fechar perto dele fecha. */
  const mouseDoPrimeiroCanto = useRef<{ x: number; y: number } | null>(null);
  /**
   * Trechos já criados nesta cadeia, na ordem: a parede e o LADO com que ela foi
   * traçada. É por eles que o canto é corrigido.
   *
   * O lado entra aqui porque a barra de espaço pode invertê-lo no meio do
   * contorno. Duas paredes de lados diferentes não têm canto para mitrar — a
   * interseção das faces seria calculada com um lado só, e corrigir a ponta da
   * anterior por essa conta a deixaria TORTA, com o eixo fora de paralelo com a
   * linha que a pessoa traçou. Guardado o lado, a junção onde o lado mudou
   * simplesmente não mitra: fica um degrau, que é a consequência honesta de
   * mudar de lado ali.
   */
  const [trechos, setTrechos] = useState<{ wallId: string; lado: AlinhamentoParede }[]>([]);
  /**
   * Ponta em arraste num LIMITE. Estado separado de `movendo` (que é de parede)
   * porque o commit vai para outro comando — `MoveBoundaryVertex`, não
   * `MoveVertex`. Um estado só, com o tipo decidido no fim, esconderia essa
   * bifurcação no lugar mais fácil de errar.
   */
  const [movendoLimite, setMovendoLimite] = useState<{ boundaryId: string; end: 'a' | 'b' } | null>(
    null,
  );
  const inicio = cadeia.length > 0 ? cadeia[cadeia.length - 1] : null;
  const antesDoInicio = cadeia.length > 1 ? cadeia[cadeia.length - 2] : null;
  const ultimoTrecho = trechos.length > 0 ? trechos[trechos.length - 1] : null;
  /** Dá para mitrar a junção com o trecho anterior? Só se o lado não mudou. */
  const mesmoLado = !ultimoTrecho || ultimoTrecho.lado === alinhamento;
  const [cursor, setCursor] = useState<Point | null>(null);
  /**
   * HOVER DA CURVA DE NÍVEL (25/11/2026, *"ao passar o mouse mostre o valor de
   * cada linha"*): o índice em `curvasDeNivel` da curva sob o mouse, com a
   * ferramenta Selecionar. Só muda quando o ÍNDICE muda — o canvas redesenha
   * tudo a cada estado, e redesenhar por pixel de movimento travaria. O rótulo
   * segue o cursor por `transform` no próprio elemento (ref), sem estado.
   */
  const [curvaSobOMouse, setCurvaSobOMouse] = useState<number | null>(null);
  const rotuloDaCurvaRef = useRef<HTMLDivElement | null>(null);
  const hoverDaCurvaRaf = useRef<number | null>(null);
  // Outra ferramenta ou outras curvas (nova versão, curvas ocultas): o índice antigo não vale mais.
  useEffect(() => setCurvaSobOMouse(null), [tool, curvasDeNivel]);
  const [arrastando, setArrastando] = useState(false);
  /**
   * Laço em curso, em MILÍMETRO do modelo.
   *
   * A DIREÇÃO decide o modo, como em todo CAD: da esquerda para a direita pega
   * só o que está inteiramente dentro ("janela"); da direita para a esquerda
   * pega tudo que o retângulo toca ("interseção"). Guardar os dois pontos, em
   * vez de um retângulo normalizado, é o que preserva essa direção.
   */
  const [laco, setLaco] = useState<{ origem: Point; atual: Point } | null>(null);
  /**
   * Arraste da REGIÃO de geração, em curso.
   *
   * Estado próprio, e não `laco` reaproveitado: o laço pertence à ferramenta
   * `selecionar` e produz seleção de entidades. A região é ortogonal à
   * ferramenta ativa — quem a marcou quer seguir desenhando parede ou medindo
   * sem perdê-la.
   */
  const [arrastoRegiao, setArrastoRegiao] = useState<{ origem: Point; atual: Point } | null>(null);
  /**
   * Arraste da seleção inteira: de onde o gesto partiu e quanto já andou.
   *
   * O deslocamento é guardado como VETOR, não como posição de destino, porque é
   * o vetor que se aplica igual a todas as entidades — encaixar cada uma na
   * grade individualmente destruiria as relações internas do conjunto.
   */
  const [movendoSelecao, setMovendoSelecao] = useState<
    { origem: Point; delta: Point } | null
  >(null);
  /** ARRASTAR UMA UNIDADE (28/10/2026): a fatia de origem, a fatia sob o ponteiro e se já saiu do lugar. */
  const [arrastandoUnidade, setArrastandoUnidade] = useState<{ blocoId: string; de: string; nome: string; sobre: string | null; inicio: { px: number; py: number }; ponteiro: { px: number; py: number }; moveu: boolean } | null>(null);
  const [previaAbertura, setPreviaAbertura] = useState<{ wallId: string; offsetMm: number } | null>(null);
  /** Ponta em arraste, e para onde ela iria se soltasse agora. */
  const [movendo, setMovendo] = useState<{ wallId: string; end: 'a' | 'b' } | null>(null);
  const [destinoPonta, setDestinoPonta] = useState<Point | null>(null);
  /** Abertura em arraste, e o offset em que ela pararia se soltasse agora. */
  const [movendoAbertura, setMovendoAbertura] = useState<
    { openingId: string; offsetMm: number } | null
  >(null);
  /**
   * Primeiro ponto da forma fechada em curso — polígono ou retângulo.
   *
   * O que ele SIGNIFICA muda com a ferramenta: no polígono é o CENTRO (o cursor
   * dá a apótema e o giro), no retângulo é um CANTO (o cursor dá o oposto).
   * Um estado só porque o resto do gesto é idêntico nos dois: prévia, `Escape`,
   * e o mesmo lote de paredes mitradas no fim.
   */
  const [ancoraDaForma, setAncoraDaForma] = useState<Point | null>(null);
  /**
   * Trocar de ferramenta ou de pavimento DESISTE do gesto em curso, como o Escape (revisão de 07/12/2026). Sem isto a
   * cadeia ficava presa: o Polígono da tela Ambientes herdava as pontas do Dividir, e o Dividir gravava um separador a
   * partir do último canto do Polígono — ou de um pavimento que nem está mais na tela.
   */
  useEffect(() => {
    setCadeia([]);
    setTrechos([]);
    setAncoraDaForma(null);
  }, [tool, levelId]);
  /** Primeiro ponto da aferição, em milímetro do modelo. */
  const [calibP1, setCalibP1] = useState<Point | null>(null);
  /** Vértices da forma medida em curso. */
  const [medindo, setMedindo] = useState<Point[]>([]);
  /**
   * Peça estrutural em curso, nos gestos de duas etapas.
   *
   * Estado PRÓPRIO, e não `cadeia`/`ancoraDaForma` reaproveitados: `cadeia`
   * pertence ao traçado de parede (e alimenta a prévia mitrada, o `antesDoInicio`
   * e a correção de ponta), `ancoraDaForma` pertence a polígono/retângulo. Um
   * gesto de estrutura que escrevesse neles apareceria como prévia de alvenaria
   * na tela — e um `Escape` no meio limparia o traçado errado.
   *
   * `eixo` guarda o primeiro clique da viga; `anel` acumula o contorno da laje.
   */
  const [eixoEstrutural, setEixoEstrutural] = useState<Point | null>(null);
  const [anelEstrutural, setAnelEstrutural] = useState<Point[]>([]);
  /**
   * Vértice de estrutura em arraste. Espelha `movendoLimite` — e é estado
   * separado pela mesma razão: o commit vai para outro comando.
   */
  const [movendoEstrutura, setMovendoEstrutura] = useState<
    { structuralId: string; index: number } | null
  >(null);
  /** Contorno da ÁGUA em curso — estado próprio, pela razão de `anelEstrutural`. */
  const [anelAgua, setAnelAgua] = useState<Point[]>([]);
  const [movendoAgua, setMovendoAgua] = useState<{ aguaId: string; index: number } | null>(null);
  /** O eixo da escada em curso: polilinha ABERTA, fechada pelo duplo clique. */
  const [caminhoEscada, setCaminhoEscada] = useState<Point[]>([]);
  const [movendoEscada, setMovendoEscada] = useState<{ escadaId: string; index: number } | null>(null);
  /** Primeira ponta da linha de corte em curso. */
  const [pontoCorte, setPontoCorte] = useState<Point | null>(null);
  /** Cortar trecho: o 1º ponto, já no eixo da parede. */
  const [pontoDoTrecho, setPontoDoTrecho] = useState<Point | null>(null);
  /** O ponto do eixo da parede do corte mais perto de `p`, preso às pontas (mm inteiro). */
  const noEixoDoCorte = (p: Point): Point | null => {
    const w = paredeDoCorteDeTrecho;
    if (!w) return null;
    const dx = w.b.x - w.a.x;
    const dy = w.b.y - w.a.y;
    const L2 = dx * dx + dy * dy;
    if (L2 === 0) return null;
    const t = Math.min(1, Math.max(0, ((p.x - w.a.x) * dx + (p.y - w.a.y) * dy) / L2));
    return { x: Math.round(w.a.x + dx * t), y: Math.round(w.a.y + dy * t) };
  };
  /** F12: a posição da câmera em curso (o 2º clique é o alvo). */
  const [pontoCamera, setPontoCamera] = useState<Point | null>(null);
  /** Primeiro clique do EIXO em curso (E1.4). */
  const [pontoEixo, setPontoEixo] = useState<Point | null>(null);
  const [pontoGuardaCorpo, setPontoGuardaCorpo] = useState<Point | null>(null);
  const [pontoMuro, setPontoMuro] = useState<Point | null>(null);
  const [pontoRodape, setPontoRodape] = useState<Point | null>(null);
  /** PAREDE CURVA em curso: [início] ou [início, fim]; o 3º clique fecha. */
  const [arcoEmCurso, setArcoEmCurso] = useState<Point[]>([]);
  /** COBERTURA POR EXTRUSÃO em curso: o primeiro clique do eixo. */
  const [pontoExtrusao, setPontoExtrusao] = useState<Point | null>(null);
  /** ANOTAÇÃO em curso: os vértices já clicados. */
  const [caminhoAnotacao, setCaminhoAnotacao] = useState<Point[]>([]);
  /** O primeiro canto do núcleo em curso (E2.4). */
  const [pontoNucleo, setPontoNucleo] = useState<Point | null>(null);
  /** SUB-REGIÃO em curso: vértices já clicados; fecha no 1º. */
  const [anelSubRegiao, setAnelSubRegiao] = useState<Point[]>([]);
  /**
   * LOTEAMENTO (B1): quadra, lote e area publica compartilham o MESMO estado de
   * anel em curso. Sao o mesmo gesto (poligono que fecha no primeiro vertice) e
   * so uma ferramenta esta ativa por vez; tres estados separados so dariam tres
   * lugares para esquecer de limpar no Esc.
   */
  const [anelDoLoteamento, setAnelDoLoteamento] = useState<Point[]>([]);
  /** A via e polilinha ABERTA: termina no duplo clique, como o perfil. */
  const [eixoEmCurso, setEixoEmCurso] = useState<Point[]>([]);
  /**
   * A primeira ponta do TRECHO de rede em curso.
   *
   * ⚠️ `pontoRede`, e não `trechos`: já existe um estado chamado `trechos` neste
   * arquivo, e ele é a cadeia do TERRENO. Duas coisas com o mesmo nome no mesmo
   * componente é o começo de um bug que ninguém lê no diff.
   */
  const [pontoRede, setPontoRede] = useState<Point | null>(null);

  /**
   * A peça de onde o trecho está SAINDO, e a que está sob o cursor.
   *
   * ─── ⚠️ POR QUE ISTO EXISTE ────────────────────────────────────────────
   *
   * Pedido de 10/09/2026: *"ao selecionar a ferramenta trecho e clicar nos
   * componentes, faça uma sinalização visual da seleção dos componentes"*.
   *
   * Traçar um trecho eram DOIS cliques às cegas: nada dizia em que peça o
   * primeiro tinha agarrado, nada mostrava o traço em curso, e só depois do
   * segundo clique é que o resultado aparecia. Quem errava o primeiro só
   * descobria com o trecho pronto — e desfazer é mais caro que não errar.
   *
   * A ORIGEM é estado (dura entre os dois cliques); a peça SOB O CURSOR é ref,
   * porque muda a cada movimento e um `setState` ali re-renderizaria o
   * componente inteiro a cada pixel. Ela pega carona no `cursor`, que é estado.
   */
  const [pecaOrigemRede, setPecaOrigemRede] = useState<string | null>(null);
  const pecaSobCursorRede = useRef<string | null>(null);

  /**
   * De onde o traço está saindo — só o encaixe PERPENDICULAR precisa disto.
   *
   * Perpendicular a quê, senão? Sem um ponto de partida ele não tem sentido, e
   * por isso simplesmente não se oferece, em vez de escolher uma origem
   * arbitrária que produziria um pé de perpendicular aleatório.
   */
  /** O pavimento ativo — o pé-direito dele decide onde o eletroduto corre na horizontal. */
  const nivelAtual = useMemo(() => model.levels.find((l) => l.id === levelId) ?? null, [model.levels, levelId]);

  const ancoraDoEncaixe = inicio ?? pontoRede ?? ancoraDaForma ?? null;

  /** Nome do circuito por id — o desenho escreve "C1", não o identificador. */
  const circuitosPorId = useMemo(
    () => new Map((model.circuitos ?? []).map((c) => [c.id, c.nome])),
    [model.circuitos],
  );

  /** Ligação por circuito — é ela que diz quais condutores o eletroduto carrega (fase/neutro/terra). */
  const ligacaoPorCircuito = useMemo(
    () => new Map((model.circuitos ?? []).map((c) => [c.id, { ligacao: c.ligacao ?? null }])),
    [model.circuitos],
  );
  /** E2.2: a fiação DERIVADA de cada eletroduto (com retorno) — a mesma lista da prancha e do painel. */
  const fiacaoDaRede = useMemo(() => composicaoDaRede(model), [model]);
  // E2.4: eletrodutos com mais condutores do que se lê em traços levam um número (tabela na folha).
  const trechosNumeradosDaRede = useMemo(() => trechosNumerados(model, fiacaoDaRede), [model, fiacaoDaRede]);
  // O Ø predominante não se escreve; o diferente, uma vez por trecho contínuo (ver `diametrosAnotados`).
  const diametrosDaRede = useMemo(() => diametrosAnotados(model.trechos ?? []), [model.trechos]);
  // O sobe/desce só onde o eletroduto passa de pavimento (25/10/2026) — ver `eletrodutosQuePassamDePavimento`.
  const passamDePavimento = useMemo(() => eletrodutosQuePassamDePavimento(model), [model]);

  /** Os itens elétricos ligados, já com a dependência dos fios aplicada (vale também para um objeto "cru"). */
  const exibicaoEletrica = useMemo(() => comDependenciasAplicadas(exibicaoEletricaProp), [exibicaoEletricaProp]);

  /** Seção declarada por circuito — é ela que vira o `#2,5` ao lado do traço. */
  const secaoPorCircuito = useMemo(
    () =>
      new Map(
        (model.circuitos ?? [])
          .filter((c) => c.secaoMm2 != null)
          .map((c) => [c.id, c.secaoMm2 as number]),
      ),
    [model.circuitos],
  );

  /** Ausente = tudo ligado. Ver a prop. */
  const encaixesAtivos = useMemo(
    () => encaixesAtivosProp ?? new Set<string>(TIPOS_DE_ENCAIXE),
    [encaixesAtivosProp],
  );
  const [movendoCorte, setMovendoCorte] = useState<{ corteId: string; end: 'a' | 'b' } | null>(
    null,
  );

  // Passo em vigor: o escolhido pelo usuario, ou o adaptativo se ele deixou em
  // automatico. E o MESMO valor usado para desenhar a grade e para encaixar o
  // TRACADO — a grade que se ve tem que ser a grade em que se desenha, senao o
  // clique "pula". (Mover tem passo proprio; ver `passoDeMover` abaixo.)
  const passoEfetivo = passoGradeMm ?? passoAdaptativo(vista.escala);
  /**
   * O passo do MOVER. Cai na Grade quando não há precisão manual escolhida.
   *
   * Separado de `passoEfetivo` porque são perguntas diferentes: aquele responde
   * "de quanto em quanto a grade é desenhada e o traçado encaixa", este responde
   * "de quanto em quanto o que já existe se desloca".
   */
  const passoDeMover = passoMoverMm ?? passoEfetivo;

  useEffect(() => {
    onPassoEfetivo?.(passoEfetivo);
  }, [passoEfetivo, onPassoEfetivo]);

  // Memoizadas porque o efeito de DESENHO depende delas: um filtro solto devolve
  // array novo a cada render e faria a planta ser repintada por qualquer mudança
  // de estado da tela, inclusive as que não mexem em geometria nenhuma.
  // ⚠️ `paredesTodasDoNivel` é o que EXISTE; `paredesReais` é o que se VÊ (sem
  // as ocultas). A prévia do arraste usa as que existem: a junção com uma
  // parede escondida continua existindo, e calcular sem ela faria a prévia
  // divergir do commit.
  const paredesTodasDoNivel = useMemo(
    () => model.walls.filter((w) => !levelId || w.levelId === levelId),
    [model.walls, levelId],
  );
  const paredesReais = useMemo(
    () => (ocultos.size ? paredesTodasDoNivel.filter((w) => !ocultos.has(w.id)) : paredesTodasDoNivel),
    [paredesTodasDoNivel, ocultos],
  );
  const aberturasVisiveis = useMemo(
    () => (ocultos.size ? model.openings.filter((o) => !ocultos.has(o.id)) : model.openings),
    [model.openings, ocultos],
  );
  // Lote/divisa e ambiente respeitam `ocultos` desde as CAMADAS (04/10/2026):
  // com o Terreno oculto a divisa sumia do resto mas ficava no desenho, e com
  // a Arquitetura oculta o preenchimento dos ambientes boiava sem paredes.
  const limitesReais = useMemo(
    () => model.boundaries.filter((b) => (!levelId || b.levelId === levelId) && !ocultos.has(b.id)),
    [model.boundaries, levelId, ocultos],
  );
  const ambientesDoNivel = useMemo(
    () => model.spaces.filter((s) => (!levelId || s.levelId === levelId) && !ocultos.has(s.id)),
    [model.spaces, levelId, ocultos],
  );
  /** F2: o ambiente que o clique da ferramenta "Ambiente" vai nomear — realçado sob o cursor. */
  const ambienteRealcado = useMemo(
    () => (tool === 'ambiente' && cursor ? ambienteNoPonto(ambientesDoNivel, cursor) : null),
    [tool, cursor, ambientesDoNivel],
  );
  const estruturasReais = useMemo(
    () => (model.structures ?? []).filter((s) => (!levelId || s.levelId === levelId) && !ocultos.has(s.id)),
    [model.structures, levelId, ocultos],
  );
  const aguasDoNivel = useMemo(
    () => (model.roofs ?? []).filter((r) => (!levelId || r.levelId === levelId) && !ocultos.has(r.id)),
    [model.roofs, levelId, ocultos],
  );
  const escadasDoNivel = useMemo(
    () => (model.stairs ?? []).filter((e) => (!levelId || e.levelId === levelId) && !ocultos.has(e.id)),
    [model.stairs, levelId, ocultos],
  );
  // ⚠️ `...Reais` é o que está NO MODELO; `...DoNivel`, mais abaixo, é o que
  // aparece na tela durante um arraste. Os ids selecionados saem dos REAIS: sair
  // dos deslocados criaria um ciclo (o deslocamento depende de quem está
  // selecionado), e é a mesma separação de `estruturasReais`.
  const trechosReais = useMemo(
    () => (model.trechos ?? []).filter((t) => (!levelId || t.levelId === levelId) && !ocultos.has(t.id)),
    [model.trechos, levelId, ocultos],
  );
  /** As CONEXÕES da planta (27/09/2026, "os tubos e conexoes devem ser detalhados") — ver `blueprintIsometrico`. */
  // Conexão de trechos todos ocultos some (camadas, 04/10/2026).
  const simbolosConexoes2d = useMemo(
    () => simbolosDasConexoes2D(model, levelId ?? null).filter((sc) => !ocultos.size || sc.trechoIds.some((id) => !ocultos.has(id))),
    [model, levelId, ocultos],
  );
  /** As MARCAS da verificação da rede (28/09/2026, E0.1) — ver `blueprintVerificacaoRede`. */
  const marcasDaRede2d = useMemo(
    () =>
      [...marcasDeVerificacao(model, levelId ?? null, pressoesDaAgua), ...marcasDoCalculo.filter((m) => !levelId || m.levelId === levelId)]
        // Marca de peça oculta sai junto (camadas, 04/10/2026).
        .filter((m) => !ocultos.has(m.alvoId)),
    [model, levelId, pressoesDaAgua, marcasDoCalculo, ocultos],
  );
  /** Incêndio E1.4: H-1, SPK-3… — derivados; o rótulo declarado vence. */
  const numerosDeIncendio = useMemo(() => numeracaoDeIncendio(model), [model]);
  const numerosDeClimatizacao = useMemo(() => numeracaoDeClimatizacao(model), [model]);
  const terminaisReais = useMemo(
    () => (model.terminais ?? []).filter((t) => (!levelId || t.levelId === levelId) && !ocultos.has(t.id)),
    [model.terminais, levelId, ocultos],
  );
  const quadrosReais = useMemo(
    () => (model.quadros ?? []).filter((q) => (!levelId || q.levelId === levelId) && !ocultos.has(q.id)),
    [model.quadros, levelId, ocultos],
  );
  // SEM recorte por nível, ao contrário de todas as outras famílias: o plano
  // de corte atravessa a edificação inteira, e a marca dele tem de aparecer em
  // qualquer pavimento que se esteja editando — é assim que se sabe onde o
  // corte passa enquanto se desenha o segundo piso.
  const cortes = useMemo(() => (model.sections ?? []).filter((c) => !ocultos.has(c.id)), [model.sections, ocultos]);
  /** Os EIXOS da malha (E1.4): de todo o projeto, como os cortes. */
  const eixos = useMemo(() => (mostrarEixos ? (model.eixos ?? []).filter((e) => !ocultos.has(e.id)) : []), [model.eixos, ocultos, mostrarEixos]);
  /** GUARDA-CORPOS (E7.3) do pavimento. */
  const guardaCorpos = useMemo(() => (model.guardaCorpos ?? []).filter((g) => (!levelId || g.levelId === levelId) && !ocultos.has(g.id)), [model.guardaCorpos, levelId, ocultos]);
  /** MUROS (0.104.0) do pavimento. */
  const muros = useMemo(() => (model.muros ?? []).filter((m) => (!levelId || m.levelId === levelId) && !ocultos.has(m.id)), [model.muros, levelId, ocultos]);
  /** F12: as CÂMERAS do pavimento ativo. */
  const cameras = useMemo(() => (model.cameras ?? []).filter((c) => (!levelId || c.levelId === levelId) && !ocultos.has(c.id)), [model.cameras, levelId, ocultos]);
  const rodapes = useMemo(() => rodapesReais.filter((r) => (!levelId || r.levelId === levelId) && !ocultos.has(r.id)), [rodapesReais, levelId, ocultos]);
  const revestimentos = useMemo<TrechoDeRevestimento[]>(
    () => (model.revestimentos ?? []).filter((r) => (!levelId || r.levelId === levelId) && !ocultos.has(r.id)),
    [model.revestimentos, levelId, ocultos],
  );

  // ── Seleção ───────────────────────────────────────────────────────────────
  //
  // `selectedIds` é a fonte; tudo o mais aqui é derivado dela. `unicoSelecionado`
  // existe porque duas operações do editor são, por definição, de UM item só —
  // arrastar a alça de uma ponta e deslizar uma abertura. Com N selecionados
  // elas simplesmente não se oferecem, em vez de agirem sobre um item arbitrário
  // do conjunto.
  const selecao = useMemo(() => new Set(selectedIds), [selectedIds]);
  const unicoSelecionado = selectedIds.length === 1 ? selectedIds[0] : null;
  const idsDeParedesSelecionadas = paredesReais.filter((w) => selecao.has(w.id)).map((w) => w.id);
  const idsDeLimitesSelecionados = limitesReais.filter((b) => selecao.has(b.id)).map((b) => b.id);
  const idsDeMedicoesSelecionadas = medicoes.filter((f) => selecao.has(f.id)).map((f) => f.id);
  const idsDeEstruturasSelecionadas = estruturasReais
    .filter((s) => selecao.has(s.id))
    .map((s) => s.id);
  const idsDeAguasSelecionadas = aguasDoNivel.filter((r) => selecao.has(r.id)).map((r) => r.id);
  const idsDeTrechosSelecionados = trechosReais.filter((t) => selecao.has(t.id)).map((t) => t.id);
  /**
   * Um trecho só selecionado, preso a peças nas DUAS pontas: arrastar não o move
   * (a rede não se solta — `deslocamentoDasPontasPresas`), e a barra diz por quê.
   */
  const trechoPresoNasDuasPontas = useMemo(
    () => selectedIds.length === 1 && idsDeTrechosSelecionados.length === 1 && !deslocamentoDasPontasPresas(model, [], [], { x: 1, y: 0 }, idsDeTrechosSelecionados).has(idsDeTrechosSelecionados[0]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, selectedIds],
  );
  const idsDeTerminaisSelecionados = terminaisReais
    .filter((t) => selecao.has(t.id))
    .map((t) => t.id);
  const idsDeQuadrosSelecionados = quadrosReais.filter((q) => selecao.has(q.id)).map((q) => q.id);
  /** P2.4: núcleos, vagas e componentes do pavimento que estão na seleção — arrastam junto. */
  const idsDeNucleosSelecionados = nucleosReais.filter((n) => selecao.has(n.id)).map((n) => n.id);
  const idsDeVagasSelecionadas = vagasReais.filter((v) => selecao.has(v.id)).map((v) => v.id);
  const idsDeComponentesSelecionados = componentesReais.filter((c) => selecao.has(c.id)).map((c) => c.id);

  /**
   * A REDE como aparece AGORA — deslocada durante o arraste.
   *
   * ⚠️ Sem isto, arrastar uma instalação selecionada não mexeria NADA na tela e
   * o cano pularia para o lugar novo ao soltar. O gesto pareceria travado até o
   * instante em que já acabou, que é o pior momento para se descobrir o que
   * estava acontecendo.
   *
   * Delta cru em cada ponta, como a estrutura: o `TranslateEntities` também não
   * estica vizinha nenhuma para a rede — a prévia é exatamente o que o commit
   * vai fazer. E só x e y: a COTA não muda ao arrastar em planta.
   */
  const trechosDoNivel = useMemo(() => {
    const d = movendoSelecao?.delta;
    if (!d || (d.x === 0 && d.y === 0)) return trechosReais;
    // ⚠️ As PONTAS que andam — a MESMA função que o comando usa: as presas às
    // peças, o nó de chegada que só serve à peça e o trecho selecionado, que não
    // se solta (25/10/2026). Sem isto a prévia mostraria o eletroduto parado
    // enquanto a tomada anda, e ao soltar a ponta pularia para a peça: o gesto
    // pareceria errado durante e certo depois, que é o pior dos dois mundos.
    const presas = deslocamentoDasPontasPresas(model, idsDeTerminaisSelecionados, idsDeQuadrosSelecionados, d, idsDeTrechosSelecionados);
    if (presas.size === 0) return trechosReais;
    return trechosReais.map((t) => {
      const lados = presas.get(t.id);
      if (!lados) return t;
      return {
        ...t,
        a: lados.a ? { x: t.a.x + lados.a.x, y: t.a.y + lados.a.y } : t.a,
        b: lados.b ? { x: t.b.x + lados.b.x, y: t.b.y + lados.b.y } : t.b,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trechosReais, movendoSelecao, selecao, model]);

  const terminaisDoNivel = useMemo(() => {
    const d = movendoSelecao?.delta;
    if (!d || (d.x === 0 && d.y === 0)) return terminaisReais;
    const movidos = new Set(idsDeTerminaisSelecionados);
    if (movidos.size === 0) return terminaisReais;
    return terminaisReais.map((t) =>
      movidos.has(t.id) ? { ...t, at: { x: t.at.x + d.x, y: t.at.y + d.y } } : t,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terminaisReais, movendoSelecao, selecao]);

  const quadrosDoNivel = useMemo(() => {
    const d = movendoSelecao?.delta;
    if (!d || (d.x === 0 && d.y === 0)) return quadrosReais;
    const movidos = new Set(idsDeQuadrosSelecionados);
    if (movidos.size === 0) return quadrosReais;
    return quadrosReais.map((q) =>
      movidos.has(q.id) ? { ...q, at: { x: q.at.x + d.x, y: q.at.y + d.y } } : q,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quadrosReais, movendoSelecao, selecao]);

  /**
   * P2.4 — NÚCLEOS, VAGAS e COMPONENTES como aparecem AGORA: deslocados durante
   * o arraste, rígidos, o mesmo que `TranslateEntities` vai gravar. Tudo o que
   * desenha e testa clique usa estas listas — a prévia é o commit.
   */
  const nucleos = useMemo(() => {
    const d = movendoSelecao?.delta;
    if (!d || (d.x === 0 && d.y === 0) || idsDeNucleosSelecionados.length === 0) return nucleosReais;
    const movidos = new Set(idsDeNucleosSelecionados);
    return nucleosReais.map((n) => (movidos.has(n.id) ? { ...n, ring: n.ring.map((p) => ({ x: p.x + d.x, y: p.y + d.y })) } : n));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nucleosReais, movendoSelecao, selecao]);
  const vagas = useMemo(() => {
    const d = movendoSelecao?.delta;
    if (!d || (d.x === 0 && d.y === 0) || idsDeVagasSelecionadas.length === 0) return vagasReais;
    const movidos = new Set(idsDeVagasSelecionadas);
    return vagasReais.map((v) => (movidos.has(v.id) ? { ...v, at: { x: v.at.x + d.x, y: v.at.y + d.y } } : v));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vagasReais, movendoSelecao, selecao]);
  const componentes = useMemo(() => {
    const d = movendoSelecao?.delta;
    if (!d || (d.x === 0 && d.y === 0) || idsDeComponentesSelecionados.length === 0) return componentesReais;
    const movidos = new Set(idsDeComponentesSelecionados);
    return componentesReais.map((c) => (movidos.has(c.id) ? { ...c, at: { x: c.at.x + d.x, y: c.at.y + d.y } } : c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [componentesReais, movendoSelecao, selecao]);

  /**
   * MATERIAL DA PARTE EM PLANTA (3c, entrega 2): o fundo (cor do material do corpo — tampo na bancada — ou do degrau) e
   * as linhas da hachura em mm, por peça. Sem biblioteca ou sem material, a peça não entra e desenha como hoje.
   */
  const pinturasEmPlanta = useMemo(() => {
    const m = new Map<string, { fundo: string | null; linhas: ReturnType<typeof hachuraEmPlanta> }>();
    if (!materiaisPorCodigo) return m;
    for (const c of componentes) {
      const p = pinturaEmPlanta(c, materiaisPorCodigo);
      if (p) m.set(c.id, { fundo: p.fundo, linhas: hachuraEmPlanta(p, contornoDoComponente(c), (c.rotacaoGraus * Math.PI) / 180) });
    }
    for (const e of escadasDoNivel) {
      const p = pinturaEmPlanta({ escada: true, materiais: e.materiais }, materiaisPorCodigo);
      if (p) m.set(e.id, { fundo: p.fundo, linhas: hachuraEmPlanta(p, contornoDaEscada(e)) });
    }
    return m;
  }, [componentes, escadasDoNivel, materiaisPorCodigo]);

  /**
   * COMO OS ELETRODUTOS SÃO DESENHADOS (14–15/09/2026): os confundíveis
   * (mesma reta, ou o leque que sai do mesmo nó) ganham uma leve curva, e os
   * que chegam ao quadro entram espalhados pela frente dele. É desenho, e a
   * mesma conta serve ao traço e ao acerto do clique — ver
   * `blueprintEletrodutoSobreposto.ts`.
   */
  const desenhoDosTrechos = useMemo(() => {
    const { desvios, flechas } = desenhoDosGrupos(trechosDoNivel); // UM agrupamento para os dois mapas
    const entradas = entradasNoQuadro(
      trechosDoNivel,
      quadrosDoNivel.map((q) => ({ id: q.id, at: q.at, larguraMm: medidasDoQuadro(q).larguraMm, rotacaoGraus: giroDaPeca(q) })),
    );
    return { desvios, entradas, flechas };
  }, [trechosDoNivel, quadrosDoNivel]);

  /**
   * Onde cada ponta PARARIA se o arraste fosse solto agora — vazio fora dele.
   *
   * ⚠️ Paredes e limites entram JUNTOS na conta, exatamente como no comando
   * `TranslateEntities`. Calcular separado faria a vizinhança de uma família não
   * enxergar a outra, e a prévia mostraria a divisa desprendendo da parede
   * enquanto o commit as manteria coladas — a linha "pularia" ao soltar, e o
   * usuário aprenderia a não confiar na prévia.
   *
   * A conta vem do KERNEL (`pontasDeslocadas`), a mesma que o comando aplica.
   * Reimplementá-la aqui seria a cópia que diverge em silêncio.
   */
  const deslocamentoDoArraste = useMemo(() => {
    const d = movendoSelecao?.delta;
    const ids = [...idsDeParedesSelecionadas, ...idsDeLimitesSelecionados];
    if (!d || (d.x === 0 && d.y === 0) || ids.length === 0) return null;
    // A reserva das aberturas entra na prévia pela mesma razão: é ela que
    // decide se a ponta da parede movida pode ser aparada até o canto.
    return pontasDeslocadas([...paredesTodasDoNivel, ...limitesReais], ids, d, manterJuncoes, reservaDeAberturas(model));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paredesTodasDoNivel, limitesReais, movendoSelecao, selecao, manterJuncoes, model.openings]);

  const destinosDoArraste = deslocamentoDoArraste?.destinos ?? null;

  /** O tracejado das unidades acompanha a parede durante o arraste (07/12/2026) — o modelo só muda ao soltar. */
  const contornoAVista = useMemo(
    () => (contornoDasUnidades && destinosDoArraste ? deslocarContorno(contornoDasUnidades, [...paredesTodasDoNivel, ...limitesReais], destinosDoArraste) : contornoDasUnidades),
    [contornoDasUnidades, destinosDoArraste, paredesTodasDoNivel, limitesReais],
  );

  /**
   * As junções que este arraste vai desfazer, JÁ no lugar onde ficarão.
   *
   * Desenhadas durante o gesto, não depois: o desencosto silencioso é justamente
   * o defeito que o modo MANTER veio corrigir, e descobri-lo só pelo aviso do
   * painel lateral — às vezes várias edições depois — é o que fazia o anel abrir
   * sem ninguém perceber.
   */
  const desencostesDoArraste = useMemo(() => {
    if (!deslocamentoDoArraste || deslocamentoDoArraste.soltas.length === 0) return [];
    const porId = new Map(
      [...paredesReais, ...limitesReais].map((s) => [s.id, s] as const),
    );
    return deslocamentoDoArraste.soltas.flatMap(({ id, end }) => {
      const original = porId.get(id);
      if (!original) return [];
      const destino = deslocamentoDoArraste.destinos.get(id);
      const p = destino ? destino[end] : original[end];
      return [{ id, end, p }];
    });
  }, [deslocamentoDoArraste, paredesReais, limitesReais]);

  /**
   * As paredes COMO ELAS APARECEM AGORA na tela.
   *
   * Durante o arraste, é o conjunto já deslocado — a mesma escolha que o arraste
   * de abertura faz (desenhar a porta no offset novo, e não um fantasma ao lado
   * dela): o que se vê durante o gesto é exatamente o que fica ao soltar. O
   * modelo só muda no `pointerup`.
   */
  const paredesDoNivel = useMemo(() => {
    if (!destinosDoArraste) return paredesReais;
    return paredesReais.map((w) => {
      const destino = destinosDoArraste.get(w.id);
      return destino ? { ...w, a: destino.a, b: destino.b } : w;
    });
  }, [paredesReais, destinosDoArraste]);

  /** Guarda-corpo por peças: as pegadas de cada guarda-corpo COM lista, fora do laço de desenho (não refaz a cada pan). */
  const pegadasDosGuardaCorpos = useMemo(() => {
    const saida = new Map<string, PegadaDaPeca[]>();
    for (const g of guardaCorpos) if (desenhaPorPecas(g)) saida.set(g.id, pegadasDoGuardaCorpo(g, paredesDoNivel, materiaisPorCodigo));
    return saida;
  }, [guardaCorpos, paredesDoNivel, materiaisPorCodigo]);

  /**
   * As paredes que ORIENTAM a tomada (23/10/2026) — todas as do pavimento, VISÍVEIS OU NÃO.
   *
   * Pedido com print: *"Os símbolos de tomadas devem estar sempre alinhados a 90 graus em relação a
   * parede"*. Com a Arquitetura oculta nas Camadas (no print, só vigas e pilares à vista), `paredesDoNivel`
   * vinha vazia, `apoioDaTomada` não achava parede e caía no padrão +X: todo triângulo apontava para a
   * direita, paralelo à parede. Ocultar é DESENHO — a parede continua lá e a tomada continua nela.
   */
  const paredesParaApoio = useMemo(() => {
    if (!destinosDoArraste) return paredesTodasDoNivel;
    return paredesTodasDoNivel.map((w) => {
      const destino = destinosDoArraste.get(w.id);
      return destino ? { ...w, a: destino.a, b: destino.b } : w;
    });
  }, [paredesTodasDoNivel, destinosDoArraste]);

  /**
   * As estruturas como aparecem AGORA — deslocadas durante o arraste.
   *
   * Fora de `pontasDeslocadas` de propósito, e é a mesma regra do comando
   * `TranslateEntities`: estrutura não tem junção com nada (não entra no arranjo
   * planar), então não há vizinha para esticar. Cada vértice recebe o delta cru,
   * e a prévia é exatamente o que o commit vai fazer.
   */
  const estruturasDoNivel = useMemo(() => {
    const d = movendoSelecao?.delta;
    if (!d || (d.x === 0 && d.y === 0)) return estruturasReais;
    const movidas = new Set(idsDeEstruturasSelecionadas);
    if (movidas.size === 0) return estruturasReais;
    return estruturasReais.map((s) =>
      movidas.has(s.id)
        ? { ...s, pontos: s.pontos.map((p) => ({ x: p.x + d.x, y: p.y + d.y })) }
        : s,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estruturasReais, movendoSelecao, selecao]);

  /**
   * As cadeias de cota do nível, recalculadas só quando a geometria muda.
   *
   * Só quando o botão está ligado: derivar o contorno externo passa pelo
   * arranjo planar inteiro (split, snap, extração de faces), e pagá-lo a cada
   * quadro com a cota desligada seria cobrar de todo mundo por um botão que a
   * maioria não usa.
   */
  const cadeiasDeCota = useMemo(() => {
    if (!mostrarCotas || !levelId) return [];
    const nivel = model.levels.find((l) => l.id === levelId);
    if (!nivel) return [];
    try {
      return cadeiasPorLado(model, nivel);
    } catch {
      // Geometria em estado intermediário (meio de um arraste) pode não fechar
      // contorno. Cota some por um quadro; derrubar o canvas não é opção.
      return [];
    }
  }, [mostrarCotas, model, levelId]);

  /**
   * A medida de cada AMBIENTE, no próprio ambiente.
   *
   * Separada de `cadeiasDeCota` porque responde outra pergunta: aquela cota os
   * lados do PRÉDIO, esta cota os CÔMODOS. Um cômodo no miolo da planta não
   * aparece na primeira — e foi por isso que ligar a cota interna numa planta
   * real não mostrava nada.
   */
  const cotasDeAmbienteDoNivel = useMemo(() => {
    if (!mostrarCotaInterna || !levelId) return [];
    const nivel = model.levels.find((l) => l.id === levelId);
    if (!nivel) return [];
    try {
      return cotasDeAmbiente(model, nivel);
    } catch {
      return [];
    }
  }, [mostrarCotaInterna, model, levelId]);

  /**
   * A ponta solta sob o cursor, na ferramenta Juntar.
   *
   * Mesmo alcance das alças de parede (`ALCA_PX`), pelo mesmo motivo: é o raio em
   * que a mão de quem mira acerta sem precisar de zoom. Em milímetro do modelo o
   * alcance encolhe conforme o zoom aumenta, que é o comportamento certo — de
   * perto, a mira fica mais fina.
   */
  const pontaSobCursor = useMemo(() => {
    if (tool !== 'juntar' || !cursor) return null;
    const alcance = ALCA_PX / vista.escala;
    let melhor: PontaSoltaCanvas | null = null;
    let menor = Infinity;
    for (const ponta of pontasSoltas) {
      const d = Math.hypot(ponta.p.x - cursor.x, ponta.p.y - cursor.y);
      if (d <= alcance && d < menor) {
        menor = d;
        melhor = ponta;
      }
    }
    return melhor;
  }, [tool, cursor, pontasSoltas, vista.escala]);

  /** Os limites como aparecem agora — mesma regra das paredes. */
  const limitesDoNivel = useMemo(() => {
    if (!destinosDoArraste) return limitesReais;
    return limitesReais.map((b) => {
      const destino = destinosDoArraste.get(b.id);
      return destino ? { ...b, a: destino.a, b: destino.b } : b;
    });
  }, [limitesReais, destinosDoArraste]);

  /** As medições como aparecem agora — deslocadas junto durante o arraste. */
  const medicoesDoNivel = useMemo(() => {
    const d = movendoSelecao?.delta;
    if (!d || (d.x === 0 && d.y === 0)) return medicoes;
    return medicoes.map((f) =>
      selecao.has(f.id)
        ? { ...f, pontos: f.pontos.map((p) => ({ x: p.x + d.x, y: p.y + d.y })) }
        : f,
    );
  }, [medicoes, movendoSelecao, selecao]);

  // ── Conversões ────────────────────────────────────────────────────────────
  //
  // O Y DO MODELO CRESCE PARA CIMA; o da tela, para baixo. A inversão vive
  // AQUI, nestas duas funções, e em nenhum outro lugar.
  //
  // Ela faltava. O modelo é Y para cima em todo o resto do sistema — a
  // exportação em PDF inverte explicitamente, o DXF grava Y cru porque DXF
  // também é Y para cima, e `blueprintUnderlay` converte pixel de imagem para
  // milímetro invertendo o sinal. Só a tela somava Y direto, e o resultado era
  // desenhar tudo espelhado na vertical em relação ao que sai no papel.
  //
  // Numa planta retangular isso não salta aos olhos: o retângulo virado de
  // cabeça para baixo é o mesmo retângulo. O que denunciou foi a planta de
  // fundo, que tem conteúdo assimétrico — a marca do canto superior da imagem
  // aparecia embaixo. Ver `docs/spikes/medicoes/passeio.mjs`.
  const paraTela = useCallback(
    (p: Point) => ({ x: p.x * vista.escala + vista.dx, y: -p.y * vista.escala + vista.dy }),
    [vista],
  );

  const paraMundo = useCallback(
    (px: number, py: number) => ({
      x: (px - vista.dx) / vista.escala,
      y: -(py - vista.dy) / vista.escala,
    }),
    [vista],
  );

  /**
   * MAPA DE FUNDO (12/10/2026): cada ladrilho é uma imagem baixada uma vez e
   * guardada aqui; quando ela chega, o contador força um redesenho. Erro fica
   * marcado para não pedir de novo a cada quadro. `crossOrigin` anônimo: os dois
   * servidores mandam `Access-Control-Allow-Origin: *` (medido), então o canvas
   * não fica "contaminado" — uma leitura de pixel dele continuaria possível.
   */
  const ladrilhos = useRef(new Map<string, HTMLImageElement | 'erro'>());
  const [ladrilhosCarregados, setLadrilhosCarregados] = useState(0);
  const imagemDoLadrilho = useCallback((url: string): HTMLImageElement | null => {
    const c = ladrilhos.current;
    const ja = c.get(url);
    if (ja === 'erro') return null;
    if (ja) return ja.complete && ja.naturalWidth > 0 ? ja : null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setLadrilhosCarregados((n) => n + 1);
    // 26/11/2026: o erro também redesenha — é o que faz o recuo para o pai acontecer.
    img.onerror = () => {
      c.set(url, 'erro');
      setLadrilhosCarregados((n) => n + 1);
    };
    img.src = url;
    c.set(url, img);
    // Teto do cache: os mais antigos saem (a ordem do Map é a de inserção).
    while (c.size > 400) c.delete(c.keys().next().value!);
    return null;
  }, []);

  /**
   * Os pontos de encaixe das peças de CONCRETO do nível, prontos.
   *
   * Memoizado, e não recalculado dentro de `capturar`: aquela função roda a cada
   * movimento do ponteiro, e `contornoEmPlanta` faz trigonometria de seção
   * girada e aloca um anel por peça. Numa prancha de fôrmas com centenas de
   * pilares isso seria refeito sessenta vezes por segundo para devolver sempre
   * o mesmo resultado.
   */
  /**
   * Os pontos de conexão separados em QUEM ANDA e QUEM FICA, para a conexão
   * automática do arraste (`encaixarConexao`).
   *
   * Sai das estruturas REAIS, não das deslocadas: a conta parte da posição
   * original e soma o delta ela mesma. Usar as já deslocadas somaria o
   * deslocamento duas vezes.
   *
   * A peça em arraste é a SELECIONADA — o mesmo conjunto que `TranslateEntities`
   * vai mover —, então "quem anda" e "quem fica" é exatamente a partição da
   * seleção. Uma peça não pode se conectar a si mesma: os cantos dela andam
   * junto, a distância entre eles nunca muda, e o par mais próximo seria sempre
   * ela consigo, a zero.
   */
  /**
   * Os pontos de conexão de cada PAREDE, calculados uma vez por edição.
   *
   * Memo PRÓPRIO, e não dentro do de baixo, por causa do custo: cada canto
   * consulta `extensaoDeCanto`, que varre as paredes do nível para saber se a
   * ponta tem vizinha — a lista inteira sai em O(n²). Uma vez por mudança de
   * GEOMETRIA isso é barato; refeito a cada clique de seleção, não seria.
   *
   * A PAREDE entrou na conexão em 01/09/2026: o teste do usuário num estudo real
   * mostrou pilar encostado em parede a 43, 47, 51, 55 e 75 mm do canto — perto
   * o bastante para parecer grudado na tela, longe o bastante para não estar.
   * Faltavam os pontos, não o gesto.
   */
  const conexoesDasParedes = useMemo(
    () =>
      paredesReais.map((w) => {
        const p = pontosDeConexaoDaParede(paredesReais, w);
        return { id: w.id, pontos: [...p.eixo, ...p.cantos] };
      }),
    [paredesReais],
  );

  const conexoesDoNivel = useMemo(() => {
    const andam: Point[] = [];
    const ficam: Point[] = [];
    for (const s of estruturasReais) {
      const p = pontosDeConexaoEstrutural(s);
      (selecao.has(s.id) ? andam : ficam).push(...p.eixo, ...p.cantos);
    }
    for (const { id, pontos } of conexoesDasParedes) {
      (selecao.has(id) ? andam : ficam).push(...pontos);
    }
    return { andam, ficam };
  }, [estruturasReais, conexoesDasParedes, selecao]);

  /** O par que está grudado agora, para o desenho marcar. `null` = nenhum. */
  const [conexaoArmada, setConexaoArmada] = useState<ConexaoEncaixada | null>(null);

  const encaixesDeEstrutura = useMemo(() => {
    const eixo: Point[] = [];
    const cantos: Point[] = [];
    for (const s of estruturasDoNivel) {
      // A PEÇA EM ARRASTE não é alvo de si mesma. `movendoEstrutura` captura
      // pela mesma função, e numa viga fina os cantos ficam a meia largura da
      // ponta do eixo — dentro do raio de encaixe em zoom de trabalho. Sem este
      // corte, arrastar a ponta da viga a grudaria no canto DELA MESMA e o eixo
      // sairia deslocado meia largura para o lado, sem que ninguém tenha pedido.
      if (movendoEstrutura?.structuralId === s.id) continue;
      const p = pontosDeConexaoEstrutural(s);
      eixo.push(...p.eixo);
      cantos.push(...p.cantos);
    }
    return { eixo, cantos };
  }, [estruturasDoNivel, movendoEstrutura]);

  /**
   * O que o ímã GEOMÉTRICO enxerga: segmentos com corpo e peças circulares.
   *
   * Separado dos pontos avulsos de propósito — `MEIO`, `SOBRE`, `INTERSECAO`,
   * `PERPENDICULAR` e `EXTENSAO` precisam da RETA, não de uma lista de pontos.
   */
  const segmentosParaEncaixe = useMemo(() => {
    const saida: SegmentoParaEncaixe[] = paredesDoNivel.map((w) => ({
      id: w.id,
      a: w.a,
      b: w.b,
      espessuraMm: w.thicknessMm,
    }));
    for (const t of trechosReais) saida.push({ id: t.id, a: t.a, b: t.b, espessuraMm: t.bitolaMm });
    // GUARDA-CORPO E CORRIMÃO (P2.45): a varanda em L são DUAS peças de dois
    // cliques, e sem o trecho anterior aqui a segunda só emendava na primeira
    // se o clique acertasse o mesmo milímetro — não havia ímã nenhum entre elas.
    // Espessura nominal para o ímã ter corpo; a peça não tem espessura no modelo.
    for (const g of guardaCorpos) {
      for (let i = 1; i < g.pontos.length; i++) {
        saida.push({ id: g.id, a: g.pontos[i - 1], b: g.pontos[i], espessuraMm: g.espessuraMm ?? ESPESSURA_DO_GUARDA_CORPO_MM });
      }
    }
    // EIXOS: linha sem corpo — o ímã puxa para a linha (SOBRE/PERPENDICULAR) e
    // para os cruzamentos (INTERSECAO), que é para isso que a malha existe.
    for (const e of eixos) saida.push({ id: e.id, a: e.a, b: e.b });

    // ─── ⚠️ ESTRUTURA, TERRENO E TELHADO (14/10/2026) ────────────────────────
    //
    // Usuário: *"verifique se alguma outro componentes nao esta funcionando com
    // o imã"*. Medido em navegador (docs/spikes/encaixe-laje/passeio-alvos.mjs):
    // viga e laje prendiam só pela ponta e pelo canto — a FACE da viga e a
    // BORDA da laje não existiam para Sobre, Meio, Interseção nem Perpendicular;
    // e divisa de terreno e água de telhado não existiam para o ímã nenhum. Uma
    // parede encostada na face de uma viga, ou um beiral alinhado à divisa,
    // caía na grade a centímetros dela.
    //
    // O `id` é o da PEÇA: é por ele que o arraste tira a selecionada dos alvos.
    for (const s of estruturasDoNivel) {
      // A peça em arraste não é alvo de si mesma — a mesma regra dos pontos.
      if (movendoEstrutura?.structuralId === s.id) continue;
      const forma = FORMA_ESTRUTURAL[s.kind];
      if (forma === 'LINHA') {
        // A viga pelo EIXO com corpo: dá o eixo, as duas faces e o meio.
        for (let i = 1; i < s.pontos.length; i++) {
          saida.push({ id: s.id, a: s.pontos[i - 1], b: s.pontos[i], espessuraMm: s.larguraMm });
        }
      } else {
        // Laje pelo contorno; pilar pelas faces do corpo (o circular fica com o
        // CENTRO, abaixo). Sem espessura: a borda JÁ é a face.
        const anel = forma === 'AREA' ? s.pontos : s.circular ? [] : pontosDeConexaoEstrutural(s).cantos;
        for (let i = 0; i < anel.length && anel.length >= 2; i++) {
          saida.push({ id: s.id, a: anel[i], b: anel[(i + 1) % anel.length] });
        }
      }
    }
    for (const b of limitesDoNivel) saida.push({ id: b.id, a: b.a, b: b.b });
    for (const r of aguasDoNivel) {
      for (let i = 0; i < r.pontos.length && r.pontos.length >= 2; i++) {
        saida.push({ id: r.id, a: r.pontos[i], b: r.pontos[(i + 1) % r.pontos.length] });
      }
    }
    return saida;
  }, [paredesDoNivel, trechosReais, eixos, guardaCorpos, estruturasDoNivel, movendoEstrutura, limitesDoNivel, aguasDoNivel]);

  /**
   * Os VÉRTICES de divisa e de água — entram na urna da EXTREMIDADE em
   * `capturar`, ao lado das pontas de parede. Sem eles, fechar uma divisa no
   * canto do terreno ou começar a segunda água na cumeeira da primeira dependia
   * de acertar o mesmo milímetro (medido em 14/10/2026: caía na grade).
   */
  const verticesDeContorno = useMemo(() => {
    const p: Point[] = [];
    for (const b of limitesDoNivel) p.push(b.a, b.b);
    for (const r of aguasDoNivel) p.push(...r.pontos);
    return p;
  }, [limitesDoNivel, aguasDoNivel]);

  /** As peças circulares, para o encaixe no CENTRO. */
  const circulosParaEncaixe = useMemo(
    () =>
      estruturasDoNivel
        .filter((s) => s.circular && FORMA_ESTRUTURAL[s.kind] === 'PONTO')
        .map((s) => ({ id: s.id, centro: s.pontos[0], raioMm: s.larguraMm / 2 })),
    [estruturasDoNivel],
  );

  /**
   * O ÚLTIMO encaixe, para a marca na tela.
   *
   * ⚠️ REF, e não estado: `capturar` roda a cada movimento do ponteiro, e um
   * `setState` ali re-renderizaria o componente inteiro a cada pixel. O desenho
   * já é redisparado pelo `cursor`, que é estado — a marca pega carona nele.
   */
  const ultimoEncaixe = useRef<{ ponto: Point; tipo: string } | null>(null);

  /**
   * Captura em três etapas: extremidade de EIXO, CANTO do corpo e, por último,
   * grade. Geometria existente sempre ganha da grade — cair na grade a 1 mm de
   * distância deixa um vão que não fecha e o usuário não vê.
   *
   * O canto existe porque a extremidade do eixo fica no MEIO da espessura: quem
   * copia uma planta de fundo aponta o canto que está na tela, e ali não havia
   * ponto de encaixe nenhum. Quando o clique também está sendo interpretado como
   * face (`preferirCanto`), o canto passa na frente do eixo; desenhando pelo
   * eixo, a ordem se inverte. Assim o ímã sempre puxa para o mesmo tipo de ponto
   * que o traçado está produzindo.
   *
   * ─── O CONCRETO ENTRA NAS DUAS ETAPAS (31/08/2026) ──────────────────────────
   *
   * A peça estrutural não era alvo de encaixe nenhum: pilar, viga e laje eram
   * invisíveis para o ímã, e a única coisa que se via nela eram as alças do
   * eixo. Pedido do usuário, com print de uma viga selecionada: *"os pontos de
   * conexão para os componentes estruturais são apenas no eixo. deve ser também
   * nos cantos"*. Por isso o eixo e os cantos da peça entram nas MESMAS duas
   * urnas da parede, e não numa terceira: encostar a face de uma viga na face de
   * um pilar é o mesmo gesto que encostar a face de duas paredes, e o
   * `preferirCanto` já sabe qual deles o traçado está pedindo.
   */
  const capturar = useCallback(
    (
      mundo: { x: number; y: number },
      preferirCanto = false,
      /**
       * Passo do arredondamento na grade. PARÂMETRO, não dependência: quem move
       * passa `passoDeMover` e quem desenha não passa nada. Fosse dependência do
       * `useCallback`, mudar a precisão do mover recriaria a função e o traçado
       * herdaria um passo que não é o dele.
       *
       * `null` = SEM GRADE: prende nas peças, e fora delas devolve o ponto cru.
       * É o caso de Medir e Contar (14/10/2026) — a grade deslocaria o vértice
       * apontado no desenho de fundo, mas o canto de uma parede é exatamente o
       * que se quer medir, e ali o ímã acerta o milímetro que o olho não acerta.
       */
      passoDoEncaixe: number | null = passoEfetivo,
    ): Point => {
      const limite = SNAP_PX / vista.escala;
      let melhorEixo: Point | null = null;
      let distEixo = Infinity;
      let melhorCanto: Point | null = null;
      let distCanto = Infinity;

      for (const w of paredesDoNivel) {
        for (const end of ['a', 'b'] as const) {
          const extremo = w[end];
          const d = Math.hypot(extremo.x - mundo.x, extremo.y - mundo.y);
          if (d < limite && d < distEixo) {
            melhorEixo = extremo;
            distEixo = d;
          }

          // PORTÃO DE DISTÂNCIA antes de qualquer conta de canto. `isFreeWallEnd`
          // varre todas as paredes, então chamá-la para cada ponta seria
          // quadrático a cada movimento do mouse — com 20 mil paredes é o que
          // trava a aba (Spike B). O canto mais afastado da ponta do eixo está a
          // uma espessura dela, então nada além disso pode ganhar.
          if (d > limite + w.thicknessMm) continue;

          // ⚠️ PONTA UNIDA A UMA VIZINHA: os cantos saem do CRUZAMENTO DAS
          // FACES, não do retângulo esticado. O avanço da junção estica as duas
          // faces: a externa acerta o canto de fora, mas a interna passa do
          // canto de dentro e termina dentro da vizinha — e o canto INTERNO do
          // cômodo não existia para o ímã (print do usuário, 14/10/2026: a laje
          // prendia 150 mm ao lado dele). Ver `cantosDaJuncao`.
          const vizinhas = paredesDoNivel.filter(
            (o) =>
              o.id !== w.id &&
              ((o.a.x === extremo.x && o.a.y === extremo.y) || (o.b.x === extremo.x && o.b.y === extremo.y)),
          );
          const daJuncao =
            vizinhas.length === 1
              ? cantosDaJuncao(
                  extremo,
                  end === 'a' ? w.b : w.a,
                  w.thicknessMm,
                  vizinhas[0].a.x === extremo.x && vizinhas[0].a.y === extremo.y ? vizinhas[0].b : vizinhas[0].a,
                  vizinhas[0].thicknessMm,
                ).map((c) => point(c.x, c.y))
              : [];
          // Fora disso (ponta livre, ou três paredes no mesmo vértice), o
          // retângulo — `extensaoDeCanto` devolve 0 na ponta livre. Só os dois
          // cantos DESTA ponta: os da outra entram quando o laço chegar nela.
          let cantos: Point[] = daJuncao;
          if (cantos.length === 0) {
            const r = cantosDaParede(
              w.a,
              w.b,
              w.thicknessMm,
              extensaoDeCanto(paredesDoNivel, w, 'a'),
              extensaoDeCanto(paredesDoNivel, w, 'b'),
            );
            cantos = end === 'a' ? [r[0], r[3]] : [r[1], r[2]];
          }
          for (const c of cantos) {
            if (!c) continue;
            const dc = Math.hypot(c.x - mundo.x, c.y - mundo.y);
            if (dc < limite && dc < distCanto) {
              melhorCanto = c;
              distCanto = dc;
            }
          }
        }
      }

      for (const p of encaixesDeEstrutura.eixo) {
        const d = Math.hypot(p.x - mundo.x, p.y - mundo.y);
        if (d < limite && d < distEixo) {
          melhorEixo = p;
          distEixo = d;
        }
      }
      for (const c of encaixesDeEstrutura.cantos) {
        const d = Math.hypot(c.x - mundo.x, c.y - mundo.y);
        if (d < limite && d < distCanto) {
          melhorCanto = c;
          distCanto = d;
        }
      }

      // PONTAS DE GUARDA-CORPO (P2.45): entram na urna do EIXO, junto das pontas
      // de parede. A varanda em L sao DUAS pecas de dois cliques, e sem isto a
      // segunda so emendava na primeira se o clique acertasse o mesmo milimetro.
      for (const g of guardaCorpos) {
        if (g.pontos.length === 0) continue;
        for (const q of [g.pontos[0], g.pontos[g.pontos.length - 1]]) {
          const d = Math.hypot(q.x - mundo.x, q.y - mundo.y);
          if (d < limite && d < distEixo) {
            melhorEixo = q;
            distEixo = d;
          }
        }
      }
      for (const q of verticesDeContorno) {
        const d = Math.hypot(q.x - mundo.x, q.y - mundo.y);
        if (d < limite && d < distEixo) {
          melhorEixo = q;
          distEixo = d;
        }
      }

      // ⚠️ A EXTREMIDADE e o CANTO continuam sendo resolvidos aqui, e não no
      // motor geométrico: este laço carrega o portão de distância que evita a
      // varredura quadrática de `isFreeWallEnd` com 20 mil paredes. Mudar isso
      // de lugar seria trocar uma otimização medida por elegância.
      //
      // ⚠️ O tipo DESLIGADO sai da disputa ANTES dela, e não depois. Escolhia-se
      // um vencedor pela preferência e só então se perguntava se ele estava
      // ligado — desligado, o ponto ia direto para a grade e o OUTRO candidato,
      // ligado e no alcance, nunca era tentado. Relato de 14/10/2026: só
      // "Extremidade" ligada, desenhando pela face (o padrão), e a laje não
      // achava ponta de parede nenhuma — o canto ganhava, era recusado, e pronto.
      const candidatos: Array<[Point | null, 'CANTO' | 'EXTREMIDADE']> = preferirCanto
        ? [[melhorCanto, 'CANTO'], [melhorEixo, 'EXTREMIDADE']]
        : [[melhorEixo, 'EXTREMIDADE'], [melhorCanto, 'CANTO']];
      for (const [achado, tipoAntigo] of candidatos) {
        if (achado && encaixesAtivos.has(tipoAntigo)) {
          ultimoEncaixe.current = { ponto: point(achado.x, achado.y), tipo: tipoAntigo };
          return ultimoEncaixe.current.ponto;
        }
      }

      // Os NOTÁVEIS — meio, sobre, interseção, perpendicular, extensão, centro.
      const geo = encaixeGeometrico(segmentosParaEncaixe, circulosParaEncaixe, mundo, {
        limite,
        ativos: encaixesAtivos,
        ancora: ancoraDoEncaixe,
      });
      if (geo) {
        const p = point(Math.round(geo.ponto.x), Math.round(geo.ponto.y));
        ultimoEncaixe.current = { ponto: p, tipo: geo.tipo };
        return p;
      }
      ultimoEncaixe.current = null;

      // LIMITAR antes de chamar `point()`. O kernel recusa coordenada fora de
      // ±1.000.000 mm com KernelError, e `capturar` roda a cada movimento do
      // mouse — sem o limite, afastar a vista e mover o cursor levantaria uma
      // exceção não tratada dentro do handler de ponteiro e derrubaria a aba.
      const limitar = (v: number) => Math.max(-LIMITE_MM, Math.min(LIMITE_MM, v));

      if (passoDoEncaixe === null) return { x: limitar(mundo.x), y: limitar(mundo.y) } as Point;

      return point(
        limitar(Math.round(mundo.x / passoDoEncaixe) * passoDoEncaixe),
        limitar(Math.round(mundo.y / passoDoEncaixe) * passoDoEncaixe),
      );
    },
    [
      paredesDoNivel,
      encaixesDeEstrutura,
      guardaCorpos,
      verticesDeContorno,
      vista.escala,
      passoEfetivo,
      encaixesAtivos,
      segmentosParaEncaixe,
      circulosParaEncaixe,
      ancoraDoEncaixe,
    ],
  );

  /**
   * Ponto do traçado de parede: a captura normal, mais o FECHAMENTO do contorno.
   *
   * Sem tratar o fechamento, voltar ao ponto de partida dependeria de acertar o
   * mesmo milímetro duas vezes — e 1 mm de diferença não se vê na tela, mas deixa
   * o contorno aberto e o ambiente sem aparecer. Grudar no primeiro ponto da
   * cadeia também é o que permite mitrar o canto de fechamento.
   */
  const capturarTracado = useCallback(
    (mundo: { x: number; y: number }): Point => {
      const p = capturar(mundo, alinhamento !== 'EIXO');
      const zero = cadeia[0];
      if (
        zero &&
        cadeia.length >= 3 &&
        Math.hypot(zero.x - p.x, zero.y - p.y) < SNAP_PX / vista.escala
      ) {
        return zero;
      }
      return p;
    },
    [capturar, alinhamento, cadeia, vista.escala],
  );

  /**
   * Ponto do traçado de REDE: a captura normal, e a PEÇA elétrica vence.
   *
   * ⚠️ DEPOIS de `capturarTracado`, e não antes: `const` não é içado, e declarar
   * este bloco acima dele derrubava a aba com "used before its declaration" —
   * o mesmo TDZ que já derrubou a vista 3D em 05/09 e o canônico do circuito em
   * 08/09. A ordem aqui é obrigatória, não estética.
   *
   * ⚠️ A peça vence a grade e vence o canto de parede, e é isso que faz "clicar
   * no componente" ser clicar no componente. Sem isto, o encaixe só acontecia
   * na hora de gravar: o cursor não dava sinal nenhum, o traço da prévia nascia
   * ao lado da tomada, e só depois de soltar é que ele pulava para ela — o
   * gesto parecia errado até o instante em que já tinha acabado.
   *
   * A marca do ímã aparece junto, no ponto da peça: é a mesma sinalização do
   * resto do desenho, e responde "agarrou onde?" antes do clique.
   */
  const capturarRede = useCallback(
    (mundo: { x: number; y: number }): Point => {
      const bruto = capturarTracado(mundo);
      if (!levelId) return bruto;
      const peca = encaixarEmPecaEletrica(bruto, model, levelId, TOLERANCIA_ENCAIXE_MM);
      pecaSobCursorRede.current = peca.id;
      if (!peca.id) return bruto;
      // ⚠️ SEM a marca do ímã aqui, e de propósito. O anel azul já diz que a
      // peça foi agarrada, e diz melhor: ele contorna a peça inteira em vez de
      // apontar um ponto. Duas marcas para o mesmo fato viram ruído — e o
      // rótulo saía ERRADO, "Extremidade", que é ponta de parede e não peça.
      ultimoEncaixe.current = null;
      return point(peca.ponto.x, peca.ponto.y);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [capturarTracado, model, levelId],
  );


  /**
   * O polígono em curso, do centro até o cursor. `[]` enquanto não houver um.
   *
   * O cursor fica no MEIO DE UM LADO, não num vértice: o lado sob ele nasce
   * perpendicular ao arraste, e com a trava ortogonal todo polígono de lados
   * pares sai alinhado aos eixos da planta. Medindo pelo vértice — como era —
   * um quadrado saía como losango, girado 45°, que foi o defeito relatado em
   * uso. O porquê completo está em `poligonoPeloLado`.
   */
  const verticesPoligono = useMemo(() => {
    if (!ancoraDaForma || !cursor) return [];
    if (tool === 'retangulo') return retanguloPorCantos(ancoraDaForma, cursor);

    const dx = cursor.x - ancoraDaForma.x;
    const dy = cursor.y - ancoraDaForma.y;
    return poligonoPeloLado(
      ancoraDaForma,
      Math.hypot(dx, dy),
      ladosPoligono,
      Math.atan2(dy, dx),
    );
  }, [ancoraDaForma, cursor, ladosPoligono, tool]);

  /**
   * Os eixos das N paredes do polígono, com os cantos MITRADOS.
   *
   * É o mesmo caminho do fechamento manual: cada lado consulta os dois vizinhos
   * do contorno, e por isso as pontas coincidem em vez de ficarem a meia
   * espessura umas das outras. Um polígono cujos cantos não fecham não deriva
   * ambiente nenhum — e o sintoma apareceria longe daqui, na lista vazia.
   */
  const eixosDoPoligono = useCallback(
    (vertices: Point[]) =>
      vertices.map((_, i) => {
        const n = vertices.length;
        return eixoDaParede(
          { a: vertices[i], b: vertices[(i + 1) % n] },
          espessuraMm,
          alinhamento,
          { antes: vertices[(i + n - 1) % n], depois: vertices[(i + 2) % n] },
        );
      }),
    [espessuraMm, alinhamento],
  );

  /** O ponto fecha o contorno em curso? Exige triângulo — dois pontos não fecham. */
  const fechandoContorno = useCallback(
    (p: Point) => cadeia.length >= 3 && p.x === cadeia[0].x && p.y === cadeia[0].y,
    [cadeia],
  );

  /**
   * Onde, ao longo do eixo da parede, cai o cursor — em mm a partir de `a`.
   *
   * A LARGURA VEM POR PARÂMETRO, e isso não é detalhe: ela era lida de
   * `larguraAberturaMm`, que é a largura do seletor da BARRA — a da próxima
   * abertura a inserir. Arrastar uma porta de 700 com a barra em 2000 grampearia
   * o movimento pela largura errada, e a porta pararia longe da ponta da parede
   * sem explicação na tela.
   *
   * O resultado ja vem preso dentro dos limites uteis para uma abertura dessa
   * largura: e o kernel que recusaria, e recusar depois do clique seria pior do
   * que nao deixar errar.
   */
  const offsetNaParede = useCallback(
    (w: Wall, mundo: { x: number; y: number }, larguraMm: number): number => {
      const dx = w.b.x - w.a.x;
      const dy = w.b.y - w.a.y;
      const comp2 = dx * dx + dy * dy;
      if (comp2 === 0) return 0;
      const t = ((mundo.x - w.a.x) * dx + (mundo.y - w.a.y) * dy) / comp2;
      const comp = wallLength(w);
      const centro = t * comp;
      const bruto = centro - larguraMm / 2;
      return Math.round(Math.max(0, Math.min(comp - larguraMm, bruto)));
    },
    [],
  );

  /** Distância do cursor ao longo do eixo, em mm a partir de `a`. Sem grampo. */
  const distanciaNoEixo = useCallback((w: Wall, mundo: { x: number; y: number }): number => {
    const dx = w.b.x - w.a.x;
    const dy = w.b.y - w.a.y;
    const comp2 = dx * dx + dy * dy;
    if (comp2 === 0) return 0;
    const t = ((mundo.x - w.a.x) * dx + (mundo.y - w.a.y) * dy) / comp2;
    return t * wallLength(w);
  }, []);

  /**
   * Qual abertura daquela parede está SOB o cursor.
   *
   * Teste preciso: o cursor caiu dentro do vão, entre `offsetMm` e
   * `offsetMm + widthMm`. O teste antigo comparava a distância até o começo do
   * vão com a maior das duas larguras (a da abertura e a do seletor da barra), e
   * acertava a quase um metro de distância. Isso passava para SELECIONAR, mas
   * não serve para decidir "o usuário pegou ESTA porta para arrastar" — com ele,
   * apertar na parede ao lado da porta empurraria a porta.
   */
  const aberturaSob = useCallback(
    (w: Wall, mundo: { x: number; y: number }): Opening | null => {
      const d = distanciaNoEixo(w, mundo);
      return (
        aberturasVisiveis.find(
          (o) => !atenuados.has(o.id) && o.wallId === w.id && d >= o.offsetMm && d <= o.offsetMm + o.widthMm,
        ) ?? null
      );
    },
    [aberturasVisiveis, distanciaNoEixo, atenuados],
  );

  const paredeSob = useCallback(
    (mundo: { x: number; y: number }): Wall | null => {
      const limite = HIT_PX / vista.escala;
      for (const w of paredesDoNivel) {
        if (atenuados.has(w.id)) continue;
        const dx = w.b.x - w.a.x;
        const dy = w.b.y - w.a.y;
        const comp2 = dx * dx + dy * dy;
        if (comp2 === 0) continue;
        let t = ((mundo.x - w.a.x) * dx + (mundo.y - w.a.y) * dy) / comp2;
        t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(w.a.x + t * dx - mundo.x, w.a.y + t * dy - mundo.y);
        if (d < limite + espessuraMm / 2) return w;
      }
      return null;
    },
    [paredesDoNivel, vista.escala, espessuraMm, atenuados],
  );

  /**
   * Qual LIMITE está sob o cursor.
   *
   * Sem meia espessura na conta, ao contrário de `paredeSob`: limite não tem
   * corpo — é uma linha. A tolerância é só a folga de clique.
   */
  const limiteSob = useCallback(
    (mundo: { x: number; y: number }): Boundary | null => {
      const limite = HIT_PX / vista.escala;
      for (const b of limitesDoNivel) {
        if (atenuados.has(b.id)) continue;
        if (distanciaAoSegmento(b.a, b.b, mundo) <= limite) return b;
      }
      return null;
    },
    [limitesDoNivel, vista.escala, atenuados],
  );

  /**
   * Qual ESTRUTURA está sob o cursor.
   *
   * Dentro do contorno conta — a peça tem corpo, e clicar no meio de um pilar é
   * o gesto natural. A borda entra pela distância, para a laje grande continuar
   * pegável pela linha quando outra coisa estiver desenhada por cima do miolo.
   *
   * A peça CIRCULAR é testada pelo raio, não pelo quadrado que
   * `contornoEmPlanta` devolve: com o quadrado, o canto de uma estaca ⌀300
   * pegaria 60 mm fora do concreto, e clicar ali selecionaria uma peça onde não
   * há peça nenhuma.
   *
   * Percorre de trás para frente para que a peça desenhada POR CIMA seja a
   * escolhida — é o que a ordem de desenho promete ao olho.
   */
  const estruturaSob = useCallback(
    (mundo: { x: number; y: number }): Structural | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = estruturasDoNivel.length - 1; i >= 0; i--) {
        const s = estruturasDoNivel[i];
        if (atenuados.has(s.id)) continue;
        if (s.circular && FORMA_ESTRUTURAL[s.kind] === 'PONTO') {
          const c = s.pontos[0];
          if (Math.hypot(c.x - mundo.x, c.y - mundo.y) <= s.larguraMm / 2 + folga) return s;
          continue;
        }
        const anel = contornoEmPlanta(s);
        if (pointInPolygon(anel, arredondar(mundo))) return s;
        for (let k = 0; k < anel.length; k++) {
          if (distanciaAoSegmento(anel[k], anel[(k + 1) % anel.length], mundo) <= folga) return s;
        }
      }
      return null;
    },
    [estruturasDoNivel, vista.escala, atenuados],
  );

  /**
   * Qual ÁGUA está sob o cursor — SÓ PELA BORDA, nunca pelo miolo.
   *
   * Ao contrário da estrutura, que se pega clicando no meio do pilar, a água
   * cobre a casa INTEIRA: se o miolo contasse, nenhuma parede nem porta debaixo
   * dela seria clicável de novo. A borda é o traço que se vê, e é onde se
   * espera pegar um contorno. Última na prioridade de seleção pela mesma razão.
   */
  const aguaSob = useCallback(
    (mundo: { x: number; y: number }): Agua | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = aguasDoNivel.length - 1; i >= 0; i--) {
        const r = aguasDoNivel[i];
        if (atenuados.has(r.id)) continue;
        for (let k = 0; k < r.pontos.length; k++) {
          if (distanciaAoSegmento(r.pontos[k], r.pontos[(k + 1) % r.pontos.length], mundo) <= folga) return r;
        }
      }
      return null;
    },
    [aguasDoNivel, vista.escala, atenuados],
  );

  /**
   * Qual ESCADA esta sob o cursor: pela PEGADA inteira, como a estrutura.
   * Ao contrario da agua (que so se pega pela borda porque cobre a casa), a
   * escada e pequena e solida: clicar em cima dela e querer ela.
   */
  const escadaSob = useCallback(
    (mundo: { x: number; y: number }): Escada | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = escadasDoNivel.length - 1; i >= 0; i--) {
        const e = escadasDoNivel[i];
        if (atenuados.has(e.id)) continue;
        const anel = contornoDaEscada(e);
        if (anel.length < 3) continue;
        if (pointInPolygon(anel, arredondar(mundo))) return e;
        for (let k = 0; k < anel.length; k++) {
          if (distanciaAoSegmento(anel[k], anel[(k + 1) % anel.length], mundo) <= folga) return e;
        }
      }
      return null;
    },
    [escadasDoNivel, vista.escala, atenuados],
  );

  /** Qual NÚCLEO VERTICAL está sob o cursor — pela caixa inteira, como a escada. */
  /** Qual SUB-REGIÃO está sob o cursor — pelo polígono (a última desenhada por cima). */
  const subRegiaoSob = useCallback(
    (mundo: { x: number; y: number }): SubRegiao | null => {
      const p = arredondar(mundo);
      for (let i = subRegioes.length - 1; i >= 0; i--) {
        const s = subRegioes[i];
        if (ocultos.has(s.id) || s.pontos.length < 3) continue;
        if (pointInPolygon(s.pontos, p)) return s;
      }
      return null;
    },
    [subRegioes, ocultos, atenuados],
  );
  /** Qual BLOCO DE MASSA (M1) está sob o cursor — pelo polígono, o último por cima. */
  const blocoSob = useCallback(
    (mundo: { x: number; y: number }): { id: string } | null => {
      const p = arredondar(mundo);
      const blocos = model.blocos ?? [];
      for (let i = blocos.length - 1; i >= 0; i--) {
        const b = blocos[i];
        if (ocultos.has(b.id) || b.pontos.length < 3 || (levelId && b.levelId !== levelId)) continue;
        if (pointInPolygon(b.pontos, p)) return b;
      }
      return null;
    },
    [model.blocos, ocultos, atenuados, levelId],
  );
  const nucleoSob = useCallback(
    (mundo: { x: number; y: number }): Nucleo | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = nucleos.length - 1; i >= 0; i--) {
        const n = nucleos[i];
        if (ocultos.has(n.id) || n.ring.length < 3) continue;
        if (pointInPolygon(n.ring, arredondar(mundo))) return n;
        for (let k = 0; k < n.ring.length; k++) {
          if (distanciaAoSegmento(n.ring[k], n.ring[(k + 1) % n.ring.length], mundo) <= folga) return n;
        }
      }
      return null;
    },
    [nucleos, ocultos, atenuados, vista.escala],
  );

  /** Qual COMPONENTE está sob o cursor — pelo retângulo. */
  const componenteSob = useCallback(
    (mundo: { x: number; y: number }): Componente | null => {
      // FAMÍLIAS ANINHADAS (P2.18): as PEÇAS ganham do conjunto que as envolve —
      // o pai só é pego no vão entre os filhos (ou pelo painel do filho).
      const p = arredondar(mundo);
      let pai: Componente | null = null;
      for (let i = componentes.length - 1; i >= 0; i--) {
        const c = componentes[i];
        if (ocultos.has(c.id)) continue;
        if (!pointInPolygon(contornoDoComponente(c), p)) continue;
        if (CATALOGO_DE_COMPONENTES[c.tipoId]?.simbolo === 'CONJUNTO') {
          pai = pai ?? c;
          continue;
        }
        return c;
      }
      return pai;
    },
    [componentes, ocultos, atenuados],
  );
  /** Qual VAGA está sob o cursor — pelo retângulo. */
  const vagaSob = useCallback(
    (mundo: { x: number; y: number }): Vaga | null => {
      for (let i = vagas.length - 1; i >= 0; i--) {
        const v = vagas[i];
        if (ocultos.has(v.id)) continue;
        if (pointInPolygon(contornoDaVaga(v), arredondar(mundo))) return v;
      }
      return null;
    },
    [vagas, ocultos, atenuados],
  );

  /** Qual EIXO está sob o cursor — pela linha. */
  const eixoSob = useCallback(
    (mundo: { x: number; y: number }): Eixo | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = eixos.length - 1; i >= 0; i--) {
        if (distanciaAoSegmento(eixos[i].a, eixos[i].b, mundo) <= folga) return eixos[i];
      }
      return null;
    },
    [eixos, vista.escala],
  );

  /** Qual ANOTAÇÃO está sob o cursor (texto pela caixa, linha/leader/cota pelos segmentos, hachura pelo polígono). */
  const anotacaoSob = useCallback(
    (mundo: { x: number; y: number }): Anotacao | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = anotacoes.length - 1; i >= 0; i--) {
        if (ocultos.has(anotacoes[i].id)) continue;
        if (distanciaAAnotacao(anotacoes[i], mundo) <= folga) return anotacoes[i];
      }
      return null;
    },
    [anotacoes, ocultos, vista.escala],
  );

  /** Qual GUARDA-CORPO está sob o cursor — por qualquer trecho da polilinha. */
  const rodapeSob = useCallback(
    (mundo: { x: number; y: number }): TrechoDeRodape | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = rodapes.length - 1; i >= 0; i--) {
        const r = rodapes[i];
        if (atenuados.has(r.id)) continue;
        for (let k = 1; k < r.pontos.length; k++) {
          if (distanciaAoSegmento(r.pontos[k - 1], r.pontos[k], mundo) <= folga) return r;
        }
      }
      return null;
    },
    [rodapes, vista.escala, atenuados],
  );
  /** Qual TRECHO DE REVESTIMENTO está sob o cursor (13/12/2026) — depois do rodapé, que fica por cima dele. */
  const revestimentoSob = useCallback(
    (mundo: { x: number; y: number }): TrechoDeRevestimento | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = revestimentos.length - 1; i >= 0; i--) {
        const r = revestimentos[i];
        if (atenuados.has(r.id)) continue;
        for (let k = 1; k < r.pontos.length; k++) {
          if (distanciaAoSegmento(r.pontos[k - 1], r.pontos[k], mundo) <= folga) return r;
        }
      }
      return null;
    },
    [revestimentos, vista.escala, atenuados],
  );
  const guardaCorpoSob = useCallback(
    (mundo: { x: number; y: number }): GuardaCorpo | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = guardaCorpos.length - 1; i >= 0; i--) {
        const g = guardaCorpos[i];
        if (atenuados.has(g.id)) continue;
        for (let k = 1; k < g.pontos.length; k++) {
          if (distanciaAoSegmento(g.pontos[k - 1], g.pontos[k], mundo) <= folga) return g;
        }
      }
      return null;
    },
    [guardaCorpos, vista.escala, atenuados],
  );

  /** MURO (0.104.0): sob o cursor pelo eixo, com a meia espessura de folga além do toque. */
  const muroSob = useCallback(
    (mundo: { x: number; y: number }): Muro | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = muros.length - 1; i >= 0; i--) {
        const m = muros[i];
        if (atenuados.has(m.id)) continue;
        for (let k = 1; k < m.pontos.length; k++) {
          if (distanciaAoSegmento(m.pontos[k - 1], m.pontos[k], mundo) <= folga + m.espessuraMm / 2) return m;
        }
      }
      return null;
    },
    [muros, vista.escala, atenuados],
  );

  /** F12: qual CÂMERA está sob o cursor — pelo corpo (a posição), símbolo de tamanho fixo na tela. */
  const cameraSob = useCallback(
    (mundo: { x: number; y: number }): { id: string } | null => {
      const folga = (HIT_PX * 1.5) / vista.escala;
      for (let i = cameras.length - 1; i >= 0; i--) {
        if (Math.hypot(cameras[i].posicao.x - mundo.x, cameras[i].posicao.y - mundo.y) <= folga) return cameras[i];
      }
      return null;
    },
    [cameras, vista.escala],
  );

  /** Qual LINHA DE CORTE está sob o cursor — pela linha, que é tudo que ela é. */
  const corteSob = useCallback(
    (mundo: { x: number; y: number }): Corte | null => {
      const folga = HIT_PX / vista.escala;
      for (let i = cortes.length - 1; i >= 0; i--) {
        if (distanciaAoSegmento(cortes[i].a, cortes[i].b, mundo) <= folga) return cortes[i];
      }
      return null;
    },
    [cortes, vista.escala],
  );

  /**
   * Qual forma MEDIDA está sob o cursor.
   *
   * Existia a prop para avisar da seleção e não existia o teste que a dispara —
   * medição só era selecionável pela lista lateral. Sem isto, uma medição não
   * pode ser pega para arrastar, e "selecionar parte e mover" deixaria de fora
   * justamente a camada que fica por cima da planta de fundo.
   */
  const medicaoSob = useCallback(
    (mundo: { x: number; y: number }): FormaMedida | null => {
      const limite = HIT_PX / vista.escala;
      for (const f of medicoes) {
        if (f.pontos.length === 0) continue;
        if (f.tipo === 'PONTO') {
          if (f.pontos.some((p) => Math.hypot(p.x - mundo.x, p.y - mundo.y) <= limite)) return f;
          continue;
        }
        // Dentro do polígono conta: é uma área, e clicar no meio dela é o gesto
        // natural. A borda entra pelo teste de distância logo abaixo.
        if (f.tipo === 'POLIGONO' && pointInPolygon(f.pontos, arredondar(mundo))) return f;
        for (let i = 0; i + 1 < f.pontos.length; i++) {
          if (distanciaAoSegmento(f.pontos[i], f.pontos[i + 1], mundo) <= limite) return f;
        }
        if (f.tipo === 'POLIGONO' && f.pontos.length > 2) {
          const ultimo = f.pontos[f.pontos.length - 1];
          if (distanciaAoSegmento(ultimo, f.pontos[0], mundo) <= limite) return f;
        }
      }
      return null;
    },
    [medicoes, vista.escala],
  );

  /**
   * Qual QUADRO está sob o cursor.
   *
   * ─── ⚠️ POR QUE ISTO NÃO EXISTIA, E O QUE ISSO CUSTOU ───────────────────────
   *
   * Trecho, terminal e quadro eram DESENHADOS, tinham painel de propriedades,
   * entravam no `TranslateEntities` e no `Delete` — e não estavam na cadeia de
   * acerto do clique. Ou seja: tudo o que vem DEPOIS da seleção funcionava, e a
   * seleção nunca acontecia. Publiquei quatro famílias que só se podia
   * desenhar, e o defeito só apareceu quando alguém tentou usá-las (09/09/2026).
   *
   * ⚠️ O alcance é em PIXELS, e não em milímetros: o quadro é um SÍMBOLO de lado
   * fixo na tela (9 px), porque uma caixa real de 40 cm sumiria na planta
   * inteira. Um alcance em mm pegaria metros de área com o zoom afastado e menos
   * que o próprio símbolo com o zoom perto — em nenhum dos dois o clique casaria
   * com o que se vê.
   */
  const quadroSob = useCallback(
    (mundo: { x: number; y: number }) => acertoQuadro(atenuados.size ? quadrosDoNivel.filter((q) => !atenuados.has(q.id)) : quadrosDoNivel, mundo, HIT_PX / vista.escala),
    [quadrosDoNivel, vista.escala, atenuados],
  );

  /**
   * Onde o SÍMBOLO da tomada está, para o clique: o triângulo é desenhado
   * adiante do ponto (a barra encosta na face e o triângulo vem depois dela,
   * no ambiente — ver o laço de desenho), e clicar nele tem de pegar a tomada.
   * Cada tomada entra duas vezes no acerto: no ponto e no centro do símbolo.
   */
  const terminaisParaAcerto = useMemo(() => {
    const extras: typeof terminaisDoNivel = [];
    for (const t of terminaisDoNivel) {
      if (t.disciplina !== 'ELETRICA' || (t.tipoEletrico !== 'TUG' && t.tipoEletrico !== 'TUE')) continue;
      const apoio = apoioDaTomada(t, paredesParaApoio);
      const tamanhoMm = Math.max(medidasDoTerminal(t).larguraMm, 10 / vista.escala) * FATOR_DO_SIMBOLO_DE_TOMADA;
      extras.push({ ...t, at: simboloDaTomada(t.at, apoio, tamanhoMm).centro, larguraMm: tamanhoMm });
    }
    return [...terminaisDoNivel, ...extras];
  }, [terminaisDoNivel, paredesParaApoio, vista.escala]);

  /** Qual TERMINAL está sob o cursor — em pixels, pela razão do quadro. */
  const terminalSob = useCallback(
    (mundo: { x: number; y: number }) => {
      const achado = acertoTerminal(atenuados.size ? terminaisParaAcerto.filter((t) => !atenuados.has(t.id)) : terminaisParaAcerto, mundo, HIT_PX / vista.escala);
      // O acerto pode ter caído na cópia (o símbolo): devolve o terminal real.
      return achado ? (terminaisDoNivel.find((t) => t.id === achado.id) ?? null) : null;
    },
    [terminaisDoNivel, terminaisParaAcerto, vista.escala, atenuados],
  );

  /** Qual TRECHO está sob o cursor. A PRUMADA é o caso difícil — ver o módulo. */
  const trechoSob = useCallback(
    (mundo: { x: number; y: number }) => {
      // A PRUMADA continua com o acerto do módulo (círculo pela bitola). Os
      // demais são medidos contra a geometria DESENHADA — curva e entrada no
      // quadro —, senão o clique no arco cairia no vazio.
      const alcance = HIT_PX / vista.escala;
      const geometria = geometriaDesenhada(trechosDoNivel, desenhoDosTrechos.desvios, desenhoDosTrechos.entradas, vista.escala, undefined, desenhoDosTrechos.flechas);
      for (let i = geometria.length - 1; i >= 0; i--) {
        const g = geometria[i];
        const t = trechosDoNivel[i];
        if (atenuados.has(t.id)) continue;
        if (t.a.x === t.b.x && t.a.y === t.b.y) {
          if (acertoTrecho([t], mundo, alcance)) return t;
          continue;
        }
        for (let k = 0; k + 1 < g.pontos.length; k++) {
          if (distanciaAoSegmento(g.pontos[k], g.pontos[k + 1], mundo) <= alcance) return t;
        }
      }
      return null;
    },
    [trechosDoNivel, desenhoDosTrechos, vista.escala, atenuados],
  );

  /**
   * As peças do pavimento que o LAÇO e o Ctrl+A enxergam — as mesmas famílias que o clique seleciona (ver
   * `utils/blueprintLacoDeSelecao`). Os REAIS (no modelo), não os deslocados de um arraste em curso.
   */
  const pecasDoLaco = useMemo<PecasDoLaco>(() => {
    const visivel = <T extends { id: string }>(xs: readonly T[]) => xs.filter((x) => !ocultos.has(x.id));
    return {
      paredes: paredesDoNivel,
      limites: limitesDoNivel,
      estruturas: estruturasDoNivel,
      medicoes,
      trechos: trechosReais,
      terminais: terminaisReais,
      quadros: quadrosReais,
      guardaCorpos,
      muros,
      rodapes,
      revestimentos,
      cameras,
      componentes: visivel(componentesReais),
      vagas: visivel(vagasReais),
      nucleos: visivel(nucleosReais),
      escadas: escadasDoNivel,
      blocos: visivel((model.blocos ?? []).filter((b) => !levelId || b.levelId === levelId)),
      subRegioes: visivel(subRegioes),
      aguas: aguasDoNivel,
    };
  }, [
    ocultos, paredesDoNivel, limitesDoNivel, estruturasDoNivel, medicoes, trechosReais, terminaisReais, quadrosReais,
    guardaCorpos, muros, rodapes, revestimentos, cameras, componentesReais, vagasReais, nucleosReais, escadasDoNivel,
    model.blocos, levelId, subRegioes, aguasDoNivel,
  ]);

  /** O que o laço pegou — esquerda → direita só o INTEIRO dentro; direita → esquerda tudo que toca. */
  const idsNoLaco = useCallback(
    (origem: Point, atual: Point): string[] => idsNoLacoDasPecas(origem, atual, pecasDoLaco, atenuados),
    [pecasDoLaco, atenuados],
  );

  // ── Tamanho ───────────────────────────────────────────────────────────────
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // Com Y para cima, a origem do modelo tem de nascer PERTO DO RODAPÉ da
    // área de desenho — é a convenção de CAD, e é o que mantém visível tanto o
    // que já foi desenhado (que vive em Y positivo) quanto o que se desenha
    // agora. Deixar a origem no topo daria uma faixa de 60 px de área útil e o
    // resto da planta acima da borda, invisível sem arrastar.
    const medir = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setTamanho({ w, h });
      if (!enquadrado.current && h > 0) {
        enquadrado.current = true;
        setVista((v) => ({ ...v, dy: h - MARGEM_INICIAL_PX }));
      }
    };

    const ro = new ResizeObserver(medir);
    ro.observe(el);
    medir();
    return () => ro.disconnect();
  }, []);

  // ── Informar o retângulo visível ──────────────────────────────────────────
  //
  // Sai do MESMO `paraTela` invertido, e não de uma conta paralela: duplicar a
  // transformação aqui criaria uma segunda verdade sobre onde as coisas estão,
  // que envelheceria sozinha na primeira mudança de convenção do Y.
  useEffect(() => {
    if (!onVistaMudou || tamanho.w <= 0 || tamanho.h <= 0) return;
    const paraMundoX = (px: number) => (px - vista.dx) / vista.escala;
    const paraMundoY = (py: number) => (vista.dy - py) / vista.escala;
    onVistaMudou({
      x0: paraMundoX(0),
      x1: paraMundoX(tamanho.w),
      // O Y da tela cresce para baixo e o do modelo para cima: o topo da tela
      // é o MAIOR Y do modelo. Trocar os dois daria uma região vazia, e uma
      // região vazia não gera nada — falha silenciosa.
      y0: paraMundoY(tamanho.h),
      y1: paraMundoY(0),
    });
  }, [onVistaMudou, vista, tamanho]);

  // ── Enquadrar a prancha ───────────────────────────────────────────────────
  //
  // Sem isto, uma prancha A0 recém-importada aparece como uma mancha de
  // ~300×59 px encostada no rodapé, com 28% da altura dentro da vista e o
  // resto abaixo da borda — medido em Chrome real, com prancha de projeto, em
  // `docs/spikes/prancha-real/`. É ilegível a ponto de parecer que a
  // importação falhou.
  //
  // A causa é a vista NASCER FIXA (escala 0,05 e origem no rodapé), o que é
  // certo para começar um desenho do zero e errado quando entra uma imagem de
  // tamanho arbitrário.
  //
  // ⚠️ **A escala aferida NÃO é tocada aqui.** `mmPorPixel` continua nascendo
  // em 1, obviamente errado, porque é essa obviedade que empurra o usuário a
  // aferir antes de traçar (`useBlueprintUnderlay.ts`). O que se conserta é o
  // ENQUADRAMENTO — mostrar a prancha inteira —, não a escala. Um fundo bem
  // enquadrado e mal aferido continua parecendo errado, e deve.
  useEffect(() => {
    if (!enquadrarPrancha || !fundo) return;
    if (pranchaEnquadrada.current === enquadrarPrancha) return;
    // O container ainda não foi medido: enquadrar agora daria uma vista
    // calculada sobre um tamanho que não é o da tela.
    if (tamanho.w <= 0 || tamanho.h <= 0) return;

    const larguraPx = fundo.imagem.naturalWidth;
    const alturaPx = fundo.imagem.naturalHeight;
    if (larguraPx <= 0 || alturaPx <= 0) return;

    pranchaEnquadrada.current = enquadrarPrancha;
    // A vista inicial já foi resolvida por esta, e a do rodapé não deve
    // sobrescrevê-la se o container for medido de novo.
    enquadrado.current = true;

    // Os QUATRO cantos, não só dois: com a prancha girada pela aferição, o
    // retângulo em milímetro não é o retângulo em pixel, e usar duas pontas
    // cortaria o que gira para fora.
    const cantos = (
      [
        { px: 0, py: 0 },
        { px: larguraPx, py: 0 },
        { px: larguraPx, py: alturaPx },
        { px: 0, py: alturaPx },
      ] as const
    ).map((p) => pixelParaModelo(fundo.underlay, p));

    const xs = cantos.map((c) => c.x);
    const ys = cantos.map((c) => c.y);
    const larguraMm = Math.max(...xs) - Math.min(...xs);
    const alturaMm = Math.max(...ys) - Math.min(...ys);
    if (larguraMm <= 0 || alturaMm <= 0) return;

    const util = (v: number) => Math.max(1, v - 2 * MARGEM_INICIAL_PX);
    // Mesmos limites da roda do mouse: uma vista que o zoom não consegue
    // reproduzir seria um estado sem volta.
    const escala = Math.max(
      ESCALA_MINIMA,
      Math.min(ESCALA_MAXIMA, Math.min(util(tamanho.w) / larguraMm, util(tamanho.h) / alturaMm)),
    );

    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    // Resolve `paraTela(centro) = centro da tela`. O sinal do Y acompanha
    // `paraTela`: y = -p.y * escala + dy.
    setVista({
      escala,
      dx: tamanho.w / 2 - cx * escala,
      dy: tamanho.h / 2 + cy * escala,
    });
  }, [enquadrarPrancha, fundo, tamanho]);

  // ── Navegação pela barra (17/09/2026) ─────────────────────────────────────
  //
  // ENQUADRAR olha o que existe NO PAVIMENTO — parede, divisa, estrutura pela
  // seção, telhado, escada, instalações — e, sem nada disso, a prancha de
  // fundo. Zoom ± mantém o CENTRO da tela no lugar (a roda mantém o cursor,
  // mas aqui não há cursor sobre a planta: o clique foi na barra). 1:100 é a
  // escala de impressão mais comum: 1 m do modelo = 1 cm na tela, a 96 dpi.
  const navegacaoAtendida = useRef(0);
  useEffect(() => {
    if (!navegacao || navegacao.seq === navegacaoAtendida.current) return;
    if (tamanho.w <= 0 || tamanho.h <= 0) return;
    navegacaoAtendida.current = navegacao.seq;
    const limitar = (e: number) => Math.max(ESCALA_MINIMA, Math.min(ESCALA_MAXIMA, e));
    const noCentro = (escala: number) => {
      const cx = tamanho.w / 2;
      const cy = tamanho.h / 2;
      const antes = paraMundo(cx, cy);
      setVista({ escala, dx: cx - antes.x * escala, dy: cy + antes.y * escala });
    };
    if (navegacao.acao === 'ZOOM_MAIS') return noCentro(limitar(vista.escala * 1.25));
    if (navegacao.acao === 'ZOOM_MENOS') return noCentro(limitar(vista.escala / 1.25));
    if (navegacao.acao === 'ESCALA_1_100') return noCentro(limitar(96 / 25.4 / 100));
    if (navegacao.acao === 'CENTRALIZAR') {
      const alvo = navegacao.em;
      if (!alvo) return;
      // Aproxima só se estiver longe demais para ver o detalhe; quem já está
      // perto continua na escala em que estava, porque mudar o zoom sob o
      // cursor de quem revisa é desorientador.
      const escala = limitar(Math.max(vista.escala, navegacao.escalaMinima ?? 0));
      setVista({
        escala,
        dx: tamanho.w / 2 - alvo.x * escala,
        dy: tamanho.h / 2 + alvo.y * escala,
      });
      return;
    }

    /** A vista que cabe o retângulo, com a margem; um ponto só (uma tomada) ganha 2 m de largura para não ir ao zoom máximo. */
    const enquadrarRetangulo = (minX: number, minY: number, maxX: number, maxY: number) => {
      const larguraMm = Math.max(2000, maxX - minX);
      const alturaMm = Math.max(2000, maxY - minY);
      const util = (v: number) => Math.max(1, v - 2 * MARGEM_INICIAL_PX);
      const escala = limitar(Math.min(util(tamanho.w) / larguraMm, util(tamanho.h) / alturaMm));
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      setVista({ escala, dx: tamanho.w / 2 - cx * escala, dy: tamanho.h / 2 + cy * escala });
    };
    if (navegacao.caixa) {
      const c = navegacao.caixa;
      enquadrarRetangulo(c.minX, c.minY, c.maxX, c.maxY);
      return;
    }

    const pontos: Point[] = [];
    // VISTA DEPENDENTE: o enquadramento é o do recorte.
    if (recorteDaVista) pontos.push({ x: recorteDaVista.minX, y: recorteDaVista.minY } as Point, { x: recorteDaVista.maxX, y: recorteDaVista.maxY } as Point);
    for (const w of recorteDaVista ? [] : paredesReais) pontos.push(w.a, w.b);
    for (const b of limitesReais) pontos.push(b.a, b.b);
    for (const e of estruturasReais) pontos.push(...contornoEmPlanta(e));
    // BLOCOS DE MASSA (27/10/2026): fora da conta, bloco sem lote (ou além dele) não entrava no quadro.
    for (const b of recorteDaVista ? [] : model.blocos ?? []) if ((!levelId || b.levelId === levelId) && !ocultos.has(b.id)) pontos.push(...b.pontos);
    for (const r of aguasDoNivel) pontos.push(...r.pontos);
    for (const e of escadasDoNivel) pontos.push(...e.pontos);
    for (const t of trechosReais) pontos.push(t.a, t.b);
    for (const t of terminaisReais) pontos.push(t.at);
    for (const q of quadrosReais) pontos.push(q.at);
    // EIXOS (07/10/2026): passam além do desenho e a bolha mora na ponta — fora da conta, as bolhas saíam da tela.
    // Só os visíveis (`eixos` já respeita "Eixos" de Exibir).
    for (const e of recorteDaVista ? [] : eixos) pontos.push(e.a, e.b);
    if (pontos.length === 0 && fundo) {
      const lw = fundo.imagem.naturalWidth;
      const lh = fundo.imagem.naturalHeight;
      for (const p of [{ px: 0, py: 0 }, { px: lw, py: 0 }, { px: lw, py: lh }, { px: 0, py: lh }]) {
        pontos.push(pixelParaModelo(fundo.underlay, p) as Point);
      }
    }
    if (pontos.length === 0) return;
    const xs = pontos.map((p) => p.x);
    const ys = pontos.map((p) => p.y);
    enquadrarRetangulo(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navegacao, tamanho]);

  /** HUMANIZADA (E8.4): a trama de cada ambiente em mm, recortada uma vez por modelo/estilo — não a cada quadro. */
  const tramasDosPisos = useMemo(() => {
    if (!pisosHumanizados) return undefined;
    const m = new Map<string, { segmentos: ReturnType<typeof tramaDoPiso>; cor: string }>();
    for (const s of ambientesDoNivel) {
      const e = pisosHumanizados.get(s.id);
      if (!e || e.moduloMm <= 0) continue;
      m.set(s.id, { segmentos: tramaDoPiso(s, e), cor: e.corDoTraco });
    }
    return m;
  }, [pisosHumanizados, ambientesDoNivel]);

  /**
   * F6 (kernel 0.96.0): a HACHURA DE MATERIAL do piso na planta técnica — a da camada do
   * TOPO do piso declarado (a de acabamento, a que se vê). Em mm, uma vez por modelo; a
   * humanizada continua com a trama colorida dela (`tramasDosPisos`).
   */
  /** Os ambientes vazios do pavimento (kernel 0.132.0). */
  const idsVazios = useMemo(() => {
    const vazias = new Set((model.labels ?? []).filter((l) => l.semPiso).map((l) => l.uid));
    return new Set(ambientesDoNivel.filter((s) => !!s.labelUid && vazias.has(s.labelUid)).map((s) => s.id));
  }, [model.labels, ambientesDoNivel]);
  const tramasDeMaterial = useMemo(() => {
    const m = new Map<string, ReturnType<typeof linhasDoPadrao>>();
    for (const s of ambientesDoNivel) {
      // VAZIO — SEM PISO (kernel 0.132.0): o X de canto a canto, a marca de vazio do desenho técnico.
      if (idsVazios.has(s.id)) {
        m.set(s.id, linhasDoVazio(s.ring, s.holes));
        continue;
      }
      const piso = acabamentosDoAmbiente(model, s)?.piso;
      const h = piso?.[piso.length - 1]?.hachura;
      if (h) m.set(s.id, linhasDoPadrao(h, s.ring, s.holes));
    }
    return m;
  }, [model, ambientesDoNivel, idsVazios]);

  // ── Desenho ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // CAMADAS EM MEIO-TOM (04/10/2026): cada laço de peça chama `meioTom(...)`
    // no começo da peça; o alfa da camada MULTIPLICA o que o desenho já usa
    // (ver `instalarMeioTom`), então nenhum `globalAlpha = x` existente muda.
    const fatorDoMeioTom = instalarMeioTom(ctx);
    fatorDoMeioTom.base = 1;
    let regiaoEmMeioTom = false;
    const meioTom = (atenuado: boolean, ignorarRegiao = false) => {
      const alvo = atenuado || (regiaoEmMeioTom && !ignorarRegiao) ? ALFA_ATENUADO : 1;
      if (fatorDoMeioTom.base === alvo) return;
      const logico = ctx.globalAlpha;
      fatorDoMeioTom.base = alvo;
      ctx.globalAlpha = logico;
    };

    // devicePixelRatio: sem isso a planta fica borrada em tela de alta densidade.
    const dpr = window.devicePixelRatio || 1;
    canvas.width = tamanho.w * dpr;
    canvas.height = tamanho.h * dpr;
    canvas.style.width = `${tamanho.w}px`;
    canvas.style.height = `${tamanho.h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, tamanho.w, tamanho.h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, tamanho.w, tamanho.h);
    // Simbologia e textos crescem com o zoom — ver `fatorDeAnotacao`.
    const fz = fatorDeAnotacao(vista.escala);

    // ── Mapa de fundo (12/10/2026) ──────────────────────────────────────────
    //
    // O primeiro de tudo — debaixo até da planta de fundo e da grade. Cada
    // ladrilho entra pela mesma composição da planta de fundo: a afim pixel do
    // ladrilho → mm (`afimDoLadrilho`, Mercator + "Onde fica" + giro do norte)
    // seguida de `paraTela`. A área pedida são os QUATRO cantos da tela: com o
    // norte girado, ela não é um retângulo alinhado no mundo.
    if (mapaDeFundo && mapaDeFundo.fontes.length > 0) {
      const g = mapaDeFundo.georreferencia;
      const cantosDaTela = [paraMundo(0, 0), paraMundo(tamanho.w, 0), paraMundo(tamanho.w, tamanho.h), paraMundo(0, tamanho.h)];
      for (const { fonte, opacidade } of mapaDeFundo.fontes) {
        const z = zoomDoLadrilho(vista.escala, g.latitude, FONTE_DO_MAPA[fonte].maxNativeZoom);
        for (const t of ladrilhosDaArea(cantosDaTela, g, z)) {
          // 26/11/2026: ladrilho que falhou (o satélite fora das cidades, acima do zoom 17) → o recorte do pai.
          let img: HTMLImageElement | null = null;
          let recorte = { sx: 0, sy: 0, lado: 256 };
          for (let n = 0; n <= NIVEIS_DE_RECUO && t.z - n >= 0; n++) {
            const r = ladrilhoAcima(t, n);
            const url = urlDoLadrilho(fonte, r.pai);
            img = imagemDoLadrilho(url);
            if (img) {
              recorte = r.recorte;
              break;
            }
            if (ladrilhos.current.get(url) !== 'erro') break; // ainda carregando: espera, não sobe
          }
          if (!img) continue;
          const a = afimDoLadrilho(t, g);
          const o = paraTela(a.origem);
          const ex = paraTela({ x: a.origem.x + a.porPxX.x, y: a.origem.y + a.porPxX.y });
          const ey = paraTela({ x: a.origem.x + a.porPxY.x, y: a.origem.y + a.porPxY.y });
          ctx.save();
          ctx.globalAlpha = opacidade;
          ctx.setTransform((ex.x - o.x) * dpr, (ex.y - o.y) * dpr, (ey.x - o.x) * dpr, (ey.y - o.y) * dpr, o.x * dpr, o.y * dpr);
          // Meio pixel a mais de cada lado do ladrilho: sem ele a junta entre dois
          // vizinhos aparece como um fio branco no zoom em que a escala não é inteira.
          ctx.drawImage(img, recorte.sx, recorte.sy, recorte.lado, recorte.lado, -0.25, -0.25, 256.5, 256.5);
          ctx.restore();
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // ── Planta de fundo ──────────────────────────────────────────────────────
    //
    // ANTES de tudo, inclusive da grade. Geometria nunca pode ficar atrás da
    // imagem: o que se está desenhando sumiria sob o que se está copiando.
    //
    // A matriz sai da composição de duas transformações que já existem —
    // pixel da imagem → milímetro do modelo (a aferição) e milímetro → tela (a
    // vista). Compor evita reimplementar escala e deslocamento aqui, que é como
    // o fundo e o desenho saem de sincronia ao dar zoom.
    if (fundo) {
      // Os vetores da matriz saem de três pontos: onde cai a origem da imagem e
      // para onde apontam um pixel em x e um em y. Compor assim, em vez de
      // reconstruir escala e deslocamento à mão, é o que mantém o fundo colado
      // no desenho ao dar zoom — reimplementar a conta aqui é como os dois saem
      // de sincronia.
      const o = paraTela(pixelParaModelo(fundo.underlay, { px: 0, py: 0 }));
      const ex = paraTela(pixelParaModelo(fundo.underlay, { px: 1, py: 0 }));
      const ey = paraTela(pixelParaModelo(fundo.underlay, { px: 0, py: 1 }));

      ctx.save();
      ctx.globalAlpha = fundo.opacidade;
      ctx.setTransform(
        (ex.x - o.x) * dpr,
        (ex.y - o.y) * dpr,
        (ey.x - o.x) * dpr,
        (ey.y - o.y) * dpr,
        o.x * dpr,
        o.y * dpr,
      );
      if (fundo.vetor) {
        // E10.4c: as linhas do DXF no MESMO espaço de pixel do PNG (a mesma matriz),
        // com o traço fixo em ~1 pixel de tela qualquer que seja o zoom.
        const escala = Math.hypot(ex.x - o.x, ex.y - o.y) || 1;
        desenharFundo(ctx, fundo.vetor.plano, fundo.vetor.leitura, { ...fundo.vetor.opcoes, larguraFixaPx: 1 / escala });
      } else {
        ctx.drawImage(fundo.imagem, 0, 0);
      }
      ctx.restore();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // F9 (10/10/2026): o IFC de referência cortado na planta — linhas finas de fundo, como a
    // planta de fundo: antes da grade e de tudo o que se desenha, para nunca cobrir o desenho.
    if (referenciasEmPlanta && referenciasEmPlanta.length) {
      ctx.save();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.beginPath();
      for (const s of referenciasEmPlanta) {
        const p = paraTela(s.a);
        const q = paraTela(s.b);
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Grade. Duas granularidades: fina no passo em vigor, forte a cada 5 —
    // a forte dá a referência de leitura sem que a fina precise ser densa.
    //
    // Sem `if` que possa pular o bloco inteiro: no modo automático o passo já é
    // escolhido para caber na tela, e no modo fixo a densidade é escolha do
    // usuário. Era o antigo `if (passoTela > 4)` que fazia a grade evaporar no
    // zoom out — o pior tipo de sumiço, porque parece que a tela quebrou.
    // Cores da cota resolvidas UMA VEZ, e não a cada chamada de rótulo: o alto
    // contraste muda quatro coisas juntas, e espalhar o ternário pelos sete
    // pontos de desenho é como uma delas acaba ficando para trás.
    const corTextoCota = cotaAltoContraste ? COR_COTA_TEXTO_FORTE : COR_COTA_TEXTO;
    const corTextoCotaInterna = cotaAltoContraste
      ? COR_COTA_TEXTO_FORTE
      : COR_COTA_TEXTO_INTERNA;
    const corLinhaCota = cotaAltoContraste ? COR_COTA_LINHA_FORTE : COR_COTA_LINHA;
    const corLinhaCotaInterna = cotaAltoContraste
      ? COR_COTA_LINHA_FORTE
      : COR_COTA_LINHA_INTERNA;
    const fundoCota = cotaAltoContraste ? 1 : undefined;

    const passoTela = passoEfetivo * vista.escala;
    const desenhar = mostrarGrade && passoTela >= 3;

    if (desenhar) {
      const x0 = Math.floor(-vista.dx / passoTela);
      const y0 = Math.floor(-vista.dy / passoTela);
      const nx = Math.ceil(tamanho.w / passoTela) + 1;
      const ny = Math.ceil(tamanho.h / passoTela) + 1;
      // Com a grade muito fina, só as linhas fortes — senão vira mancha cinza.
      // Sobre o mapa de fundo, cores e limiar próprios (`estiloDaGrade`): o cinza
      // claro opaco virava um quadriculado branco por cima das cores.
      const grade = estiloDaGrade(!!mapaDeFundo && mapaDeFundo.fontes.length > 0, passoTela);
      const soFortes = grade.soFortes;

      ctx.lineWidth = 1;
      for (let i = 0; i <= nx; i++) {
        const indice = x0 + i;
        const forte = indice % 5 === 0;
        if (soFortes && !forte) continue;
        ctx.strokeStyle = forte ? grade.corForte : grade.cor;
        const gx = Math.round(indice * passoTela + vista.dx) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, tamanho.h);
        ctx.stroke();
      }
      for (let i = 0; i <= ny; i++) {
        const indice = y0 + i;
        const forte = indice % 5 === 0;
        if (soFortes && !forte) continue;
        ctx.strokeStyle = forte ? grade.corForte : grade.cor;
        const gy = Math.round(indice * passoTela + vista.dy) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(tamanho.w, gy);
        ctx.stroke();
      }
    }

    // Ambientes derivados — pintados antes das paredes para ficarem por baixo.
    // Fora da faixa do guarda-corpo: a varanda para na face interna dele, como o ambiente na da parede.
    const recortou = recortarForaDosGuardaCorpos(ctx, guardaCorpos, paredesDoNivel, paraTela, tamanho.w, tamanho.h);
    for (const s of mostrarPreenchimentoAmbientes ? ambientesDoNivel : []) {
      meioTom(atenuados.has(s.id));
      if (s.ring.length < 3) continue;
      // O `fillStyle` entra DENTRO do laço porque com `coresPorAmbiente` ele
      // muda a cada ambiente. Fora dele só valeria para o primeiro.
      ctx.fillStyle = coresDosAmbientes?.get(s.id) ?? pisosHumanizados?.get(s.id)?.cor ?? (coresPorAmbiente ? corDoAmbiente(s) : COR_AMBIENTE);
      ctx.beginPath();
      const p0 = paraTela(s.ring[0]);
      ctx.moveTo(p0.x, p0.y);
      for (const p of s.ring.slice(1)) {
        const t = paraTela(p);
        ctx.lineTo(t.x, t.y);
      }
      ctx.closePath();
      for (const buraco of s.holes) {
        if (buraco.length < 3) continue;
        const h0 = paraTela(buraco[0]);
        ctx.moveTo(h0.x, h0.y);
        // Sentido inverso: é o que faz o `evenodd` recortar em vez de preencher.
        for (const p of [...buraco].slice(1).reverse()) {
          const t = paraTela(p);
          ctx.lineTo(t.x, t.y);
        }
        ctx.closePath();
      }
      ctx.fill('evenodd');
      // HUMANIZADA (E8.4): a trama do piso (juntas, tábuas, tufos), já recortada pelo ambiente em mm.
      const trama = tramasDosPisos?.get(s.id);
      if (trama && trama.segmentos.length > 0) {
        ctx.strokeStyle = trama.cor;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (const seg of trama.segmentos) {
          const a = paraTela(seg.a);
          const b = paraTela(seg.b);
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      }
      // F6: a hachura de MATERIAL do piso (planta técnica) — a humanizada já tem a dela. O vazio sai nas duas.
      const material = humanizada && !idsVazios.has(s.id) ? undefined : tramasDeMaterial.get(s.id);
      if (material && material.length > 0) {
        ctx.strokeStyle = COR_HACHURA_DA_CAMADA;
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        for (const seg of material) {
          const a = paraTela(seg.a);
          const b = paraTela(seg.b);
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      }
    }
    // O meio-tom volta ANTES do restore: o fator e o alfa real voltam juntos ao que eram no save.
    meioTom(false);
    if (recortou) ctx.restore();

    // F7 — REGIÕES NO PLANO DE FUNDO: logo depois do piso, ABAIXO das paredes e dos móveis (o
    // tapete que não cobre o sofá). Só a região hachurada vai para cá (invariante do kernel).
    for (const a of anotacoesNaOrdem(anotacoes, 'FUNDO')) {
      if (ocultos.has(a.id) || a.pontos.length < 3) continue;
      const cor = selecao.has(a.id) ? COR_SELECIONADA : a.cor || COR_ANOTACAO;
      const anel = a.pontos.map(paraTela);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(anel[0].x, anel[0].y);
      for (const q of anel.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.closePath();
      if (a.fundo) {
        ctx.fillStyle = a.fundo;
        ctx.fill();
      }
      ctx.strokeStyle = cor;
      ctx.lineWidth = selecao.has(a.id) ? 2 : 1.2;
      ctx.setLineDash(tracejadoMm(a.traco, a.alturaMm, a.tracejadoMm).map((d) => Math.max(2, d * vista.escala)));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (const [p, q] of linhasDaRegiao(a)) {
        const tp = paraTela(p);
        const tq = paraTela(q);
        ctx.moveTo(tp.x, tp.y);
        ctx.lineTo(tq.x, tq.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // AMBIENTE SOB O CURSOR (F2): a ferramenta "Ambiente" realça o que o clique
    // vai nomear. Por baixo das paredes, como o preenchimento: tinge o interior,
    // não a alvenaria. Os furos ficam de fora (`evenodd`) — o pátio não é a casa.
    if (ambienteRealcado && ambienteRealcado.ring.length >= 3) {
      const recortouRealce = recortarForaDosGuardaCorpos(ctx, guardaCorpos, paredesDoNivel, paraTela, tamanho.w, tamanho.h);
      ctx.fillStyle = 'rgba(37, 99, 235, 0.18)';
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const anel of [ambienteRealcado.ring, ...ambienteRealcado.holes]) {
        if (anel.length < 3) continue;
        const q0 = paraTela(anel[0]);
        ctx.moveTo(q0.x, q0.y);
        for (const p of anel.slice(1)) {
          const t = paraTela(p);
          ctx.lineTo(t.x, t.y);
        }
        ctx.closePath();
      }
      ctx.fill('evenodd');
      ctx.stroke();
      if (recortouRealce) ctx.restore();
    }

    // HUMANIZADA (E8.4): a SOMBRA das paredes, sob as paredes e sobre os pisos.
    if (humanizada) {
      ctx.fillStyle = COR_SOMBRA;
      for (const w of paredesDoNivel) {
        meioTom(atenuados.has(w.id));
        const anel = sombraDaParede(paredesDoNivel, w).map(paraTela);
        if (anel.length < 4) continue;
        ctx.beginPath();
        ctx.moveTo(anel[0].x, anel[0].y);
        for (const q of anel.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        ctx.fill();
      }
      meioTom(false);
    }

    // Paredes — desenhadas VAZADAS, na convencao de planta arquitetonica: duas
    // linhas paralelas com o miolo vazio, e nao um traco cheio.
    //
    // Feito em duas passadas em vez de calcular a uniao booleana dos corpos:
    //
    //   1. traco GROSSO na espessura da parede -> silhueta cheia. Nas junçoes as
    //      pinceladas se sobrepoem e a uniao sai de graca, sem geometria nenhuma.
    //   2. traco BRANCO mais fino por cima -> escava o miolo, deixando so a borda.
    //
    // O miolo escavado tambem se une nas junçoes, entao o interior fica continuo
    // de um comodo para o outro — que e exatamente o que a planta de referencia
    // mostra, sem linha cruzando dentro do encontro de paredes.
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';


    // O AVANÇO DA PONTA vive no KERNEL, não aqui.
    //
    // Ele tinha uma cópia neste arquivo e outra na exportação, as duas com a
    // mesma conta — meia espessura sempre — que só fecha o canto em 90°. Num
    // hexágono a pincelada ultrapassava o canto e sobrava farpa em cada
    // vértice. A conta certa e o porquê estão em `extensaoDeCanto`.

    // Geometria de desenho de cada parede.
    //
    // O detalhe que faz o canto funcionar: ESTENDER a pincelada em meia espessura
    // nas pontas que encontram outra parede. Com corte reto terminando no eixo,
    // sobra um quadrado vazio de meia espessura no canto externo — era o degrau
    // que aparecia em cada esquina. Estendendo, as pinceladas das duas paredes
    // cobrem esse quadrado exatamente, e o canto sai VIVO, não arredondado.
    //
    // Na ponta LIVRE não se estende: a parede ficaria meia espessura mais longa
    // do que é.
    const traco = paredesDoNivel.map((w) => {
      const a = paraTela(w.a);
      const b = paraTela(w.b);
      const comp = Math.hypot(b.x - a.x, b.y - a.y);
      const ux = comp > 0 ? (b.x - a.x) / comp : 0;
      const uy = comp > 0 ? (b.y - a.y) / comp : 0;
      const cheia = Math.max(1, w.thicknessMm * vista.escala);
      const meia = cheia / 2;
      return {
        w,
        a,
        b,
        ux,
        uy,
        comp,
        cheia,
        // Em MILÍMETRO no kernel, em PIXEL aqui: a pincelada é desenhada em
        // tela. Em 90° isto dá exatamente `meia`, como antes.
        extA: extensaoDeCanto(paredesDoNivel, w, 'a') * vista.escala,
        extB: extensaoDeCanto(paredesDoNivel, w, 'b') * vista.escala,
        // PAREDE CURVA (P2.12): a faceta é pintada como ARCO do círculo dela, e
        // não como corda — em tela, com o centro e os ângulos das duas pontas.
        // Facetas vizinhas do mesmo arco emendam sozinhas: mesmo círculo.
        arco: w.arco
          ? (() => {
              const c = paraTela(w.arco.centro);
              const raioPx = w.arco.raioMm * vista.escala;
              const t0 = Math.atan2(a.y - c.y, a.x - c.x);
              const t1 = Math.atan2(b.y - c.y, b.x - c.x);
              let delta = t1 - t0;
              while (delta > Math.PI) delta -= 2 * Math.PI;
              while (delta < -Math.PI) delta += 2 * Math.PI;
              return { c, raioPx, t0, t1, antiHorario: delta < 0 };
            })()
          : null,
        // A EMENDA entre facetas do mesmo arco não é canto: o miolo branco
        // atravessa a junta (senão cada junta sai como um risco radial).
        emendaA: !!w.arco && paredesDoNivel.some((o) => o !== w && o.arco && o.arco.raioMm === w.arco!.raioMm && o.arco.centro.x === w.arco!.centro.x && o.arco.centro.y === w.arco!.centro.y && ((o.a.x === w.a.x && o.a.y === w.a.y) || (o.b.x === w.a.x && o.b.y === w.a.y))),
        emendaB: !!w.arco && paredesDoNivel.some((o) => o !== w && o.arco && o.arco.raioMm === w.arco!.raioMm && o.arco.centro.x === w.arco!.centro.x && o.arco.centro.y === w.arco!.centro.y && ((o.a.x === w.b.x && o.a.y === w.b.y) || (o.b.x === w.b.x && o.b.y === w.b.y))),
      };
    });
    /** Caminho da faceta: arco quando há círculo, corda quando não há. `ext` em px nas pontas. */
    const caminhoDaFaceta = (t: (typeof traco)[number], extA: number, extB: number) => {
      ctx.beginPath();
      if (t.arco && t.arco.raioPx > 0) {
        const dA = extA / t.arco.raioPx;
        const dB = extB / t.arco.raioPx;
        const s = t.arco.antiHorario ? -1 : 1;
        ctx.arc(t.arco.c.x, t.arco.c.y, t.arco.raioPx, t.arco.t0 - s * dA, t.arco.t1 + s * dB, t.arco.antiHorario);
      } else {
        ctx.moveTo(t.a.x - t.ux * extA, t.a.y - t.uy * extA);
        ctx.lineTo(t.b.x + t.ux * extB, t.b.y + t.uy * extB);
      }
    };

    // Passada 1 — silhueta. FASES (E10.2): existente em cinza, a demolir em vermelho tracejado.
    for (const t of traco) {
      meioTom(atenuados.has(t.w.id));
      if (t.comp < 0.5) continue;
      const fase = fases?.get(t.w.id);
      const corDaFase = fase && fase !== 'NOVO' ? COR_DA_FASE[fase] : null;
      // A demolir: faixa cheia, vermelha e tracejada (meio transparente para o que está atrás continuar legível).
      ctx.strokeStyle = selecao.has(t.w.id) ? COR_SELECIONADA : corDaFase?.tracejado ? 'rgba(220, 38, 38, 0.75)' : corDaFase ? corDaFase.traco : humanizada ? COR_PAREDE_HUMANIZADA : COR_PAREDE;
      ctx.lineWidth = t.cheia;
      if (corDaFase?.tracejado) ctx.setLineDash([Math.max(8, t.cheia * 1.5), Math.max(5, t.cheia)]);
      caminhoDaFaceta(t, t.extA, t.extB);
      ctx.stroke();
      if (corDaFase?.tracejado) ctx.setLineDash([]);
    }
    meioTom(false);

    // Passada 2 — escavar o miolo, com a MESMA extensão nas junções para que o
    // interior de um cômodo continue no outro sem linha atravessando o encontro.
    ctx.strokeStyle = '#ffffff';
    // HUMANIZADA: a parede fica CHEIA (a convenção da planta de venda) — não se escava o miolo.
    // A DEMOLIR (E10.2) também fica cheia: o tracejado vermelho só se lê na faixa inteira.
    for (const t of humanizada ? [] : traco.filter((x) => fases?.get(x.w.id) !== 'DEMOLIR')) {
      meioTom(atenuados.has(t.w.id));
      const miolo = t.cheia - 2 * LINHA_PAREDE_PX;
      // Muito longe, a parede vira uma linha e não há miolo para escavar. Deixar
      // sólida é o certo: contorno de meio pixel viraria sujeira cinza.
      if (miolo < 1 || t.comp < 0.5) continue;

      // O miolo avança MENOS que a silhueta — exatamente uma espessura de linha.
      //
      // Era daqui que vinha o canto aberto: estendendo o branco tanto quanto o
      // escuro, a escavação de uma parede alcançava a borda EXTERNA da outra e
      // apagava a linha dela. A silhueta estava certa o tempo todo; o branco é
      // que comia o contorno do vizinho.
      //
      // A mesma conta serve para a ponta livre, onde `ext` é 0 e o resultado fica
      // negativo — ou seja, recua e deixa borda fechando a extremidade.
      //
      // CONTINUAÇÃO EM LINHA (14/12/2026, varanda do Garden): a ponta que segue numa paralela tão ou mais grossa
      // (20 + 15 cm alinhadas pela face) passa o miolo por cima da linha que fecha a outra — senão um risco atravessa
      // o encontro, que no CAD é uma face só. A mais grossa mantém a linha: é o degrau que sobra ao lado da fina.
      const continuaNaGrossa = (end: 'a' | 'b') => {
        const o = paredeQueContinuaNaPonta(paredesDoNivel, t.w, end);
        return !!o && o.thicknessMm >= t.w.thicknessMm;
      };
      const recA = t.emendaA ? LINHA_PAREDE_PX : continuaNaGrossa('a') ? Math.max(LINHA_PAREDE_PX, t.extA - LINHA_PAREDE_PX) : t.extA - LINHA_PAREDE_PX;
      const recB = t.emendaB ? LINHA_PAREDE_PX : continuaNaGrossa('b') ? Math.max(LINHA_PAREDE_PX, t.extB - LINHA_PAREDE_PX) : t.extB - LINHA_PAREDE_PX;
      if (t.comp + recA + recB <= 0) continue;

      ctx.lineWidth = miolo;
      caminhoDaFaceta(t, recA, recB);
      ctx.stroke();
    }
    meioTom(false);

    // CORTINA DE VIDRO e BRISE (P2.20): marcas por cima da parede — traços
    // curtos a cada módulo (os montantes) e um azul leve no miolo; o brise é uma
    // faixa tracejada afastada da face, com as lâminas riscadas.
    for (const t of traco) {
      meioTom(atenuados.has(t.w.id));
      if (t.comp < 0.5) continue;
      const w = t.w;
      if (w.cortina) {
        const nx = -t.uy;
        const ny = t.ux;
        ctx.save();
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 1;
        const meia = t.cheia / 2;
        if (t.cheia >= 4) {
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = '#bae6fd';
          ctx.beginPath();
          ctx.moveTo(t.a.x + nx * meia, t.a.y + ny * meia);
          ctx.lineTo(t.b.x + nx * meia, t.b.y + ny * meia);
          ctx.lineTo(t.b.x - nx * meia, t.b.y - ny * meia);
          ctx.lineTo(t.a.x - nx * meia, t.a.y - ny * meia);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        const passoPx = w.cortina.moduloMm * vista.escala;
        if (passoPx >= 4) {
          for (let d = 0; d <= t.comp + 0.5; d += passoPx) {
            const x = t.a.x + t.ux * Math.min(d, t.comp);
            const y = t.a.y + t.uy * Math.min(d, t.comp);
            ctx.beginPath();
            ctx.moveTo(x + nx * (meia + 3), y + ny * (meia + 3));
            ctx.lineTo(x - nx * (meia + 3), y - ny * (meia + 3));
            ctx.stroke();
          }
        }
        ctx.restore();
      }
      if (w.brise) {
        const lado = w.brise.lado === 'DIREITA' ? 1 : -1;
        // Normal à DIREITA de a→b em tela (y invertido): (uy, -ux)·lado.
        const nx = t.uy * lado;
        const ny = -t.ux * lado;
        const meia = t.cheia / 2;
        const afast = w.brise.afastamentoMm * vista.escala;
        const larg = Math.max(3, w.brise.laminaMm * vista.escala);
        const d0 = meia + afast;
        const d1 = d0 + larg;
        ctx.save();
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(t.a.x + nx * d0, t.a.y + ny * d0);
        ctx.lineTo(t.b.x + nx * d0, t.b.y + ny * d0);
        ctx.moveTo(t.a.x + nx * d1, t.a.y + ny * d1);
        ctx.lineTo(t.b.x + nx * d1, t.b.y + ny * d1);
        ctx.stroke();
        // Lâminas: verticais em planta são traços transversais a cada passo; horizontais, uma linha central tracejada.
        if (w.brise.orientacao === 'VERTICAL') {
          const passoPx = w.brise.passoMm * vista.escala;
          if (passoPx >= 3) {
            for (let d = passoPx / 2; d < t.comp; d += passoPx) {
              const x = t.a.x + t.ux * d;
              const y = t.a.y + t.uy * d;
              ctx.beginPath();
              ctx.moveTo(x + nx * d0, y + ny * d0);
              ctx.lineTo(x + nx * d1, y + ny * d1);
              ctx.stroke();
            }
          }
        } else {
          ctx.setLineDash([6, 3]);
          const dm = (d0 + d1) / 2;
          ctx.beginPath();
          ctx.moveTo(t.a.x + nx * dm, t.a.y + ny * dm);
          ctx.lineTo(t.b.x + nx * dm, t.b.y + ny * dm);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }
    }
    meioTom(false);

    // Passada 3 — as CAMADAS, pintadas dentro do miolo já escavado.
    //
    // ─── POR QUE DEPOIS DA ESCAVAÇÃO, E NÃO ENTRE AS DUAS ────────────────────
    //
    // A passada 2 pinta o miolo de branco. Desenhar as faixas antes dela seria
    // pintar para em seguida apagar.
    //
    // ─── POR QUE AS FAIXAS SÃO RECORTADAS NO MIOLO ──────────────────────────
    //
    // As duas faixas das pontas invadiriam a linha de contorno da parede se
    // fossem pintadas na espessura cheia — e o contorno é o que separa esta
    // parede da vizinha. Recortar em `miolo/2` tira exatamente a espessura da
    // linha de cada lado e deixa TODAS as juntas internas na posição real: o que
    // se perde é 1,2 px de acabamento em cada face, não a proporção entre as
    // camadas.
    if (mostrarCamadasParedes) {
      for (const t of traco) {
        meioTom(atenuados.has(t.w.id));
        const camadas = t.w.camadas;
        if (!camadas?.length || t.comp < 0.5 || t.arco) continue;
        // Fina demais na tela: as faixas viram um borrão que esconde o contorno
        // em vez de informar. Mesma decisão do `miolo < 1` acima.
        if (t.cheia < LIMIAR_CAMADAS_PX) continue;

        const miolo = t.cheia - 2 * LINHA_PAREDE_PX;
        if (miolo < 1) continue;

        // A MESMA extensão da passada 2 — herdar `recA`/`recB` é o que faz as
        // faixas morrerem onde o branco morre, sem comer o contorno da vizinha
        // no canto mitrado.
        const recA = t.extA - LINHA_PAREDE_PX;
        const recB = t.extB - LINHA_PAREDE_PX;
        if (t.comp + recA + recB <= 0) continue;

        const x0 = t.a.x - t.ux * recA;
        const y0 = t.a.y - t.uy * recA;
        const x1 = t.b.x + t.ux * recB;
        const y1 = t.b.y + t.uy * recB;

        // A composição é gravada da face ESQUERDA para a DIREITA do sentido
        // `a → b`. A normal do canvas aponta para o outro lado (o eixo Y da tela
        // é invertido — ver o cabeçalho sobre o espelhamento), então o percurso
        // sai de `-cheia/2` e sobe. Trocar o sinal aqui espelharia a composição,
        // e numa parede de reboco simétrico ninguém notaria.
        const escala = t.cheia / t.w.thicknessMm;
        const limite = miolo / 2;
        let borda = -t.cheia / 2;

        for (const c of camadas) {
          const inicio = borda;
          const fim = borda + c.espessuraMm * escala;
          borda = fim;

          const a = Math.max(inicio, -limite);
          const b = Math.min(fim, limite);
          const largura = b - a;
          if (largura <= 0) continue;

          // A normal em PIXEL: perpendicular ao versor da parede na tela.
          const centro = (a + b) / 2;
          const nx = -t.uy * centro;
          const ny = t.ux * centro;

          // A aparência da camada (13/12/2026): hachura própria → material da biblioteca → cor por função.
          const ap = aparenciaDaCamada(c, materiaisPorCodigo);
          ctx.strokeStyle = ap.cor;
          ctx.lineWidth = largura;
          ctx.beginPath();
          ctx.moveTo(x0 + nx, y0 + ny);
          ctx.lineTo(x1 + nx, y1 + ny);
          ctx.stroke();

          // HACHURA DA CAMADA (F6, kernel 0.96.0): o padrão dentro da faixa. A faixa vai
          // para mm do modelo (`paraMundo`), o padrão é o MESMO do PDF (`linhasDoPadrao`),
          // girado pelo ângulo da parede — o tijolo corre ao longo dela.
          if (ap.hachura) {
            const canto = (x: number, y: number, v: number) => paraMundo(x - t.uy * v, y + t.ux * v) as Point;
            const faixa = [canto(x0, y0, a), canto(x1, y1, a), canto(x1, y1, b), canto(x0, y0, b)];
            const angulo = Math.atan2(t.w.b.y - t.w.a.y, t.w.b.x - t.w.a.x);
            ctx.strokeStyle = COR_HACHURA_DA_CAMADA;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            for (const sg of linhasDoPadrao(ap.hachura, faixa, [], angulo)) {
              const p = paraTela(sg.a);
              const q = paraTela(sg.b);
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(q.x, q.y);
            }
            ctx.stroke();
          }
        }
      }
      meioTom(false);
    }

    // A PARTE DA OUTRA TORRE (17/12/2026): lava de branco o trecho da parede que é da outra torre — a parede inteira ou
    // só a meia espessura do lado de lá do eixo —, o mesmo meio-tom das peças atenuadas (ALFA_ATENUADO sobre o branco).
    // Um caminho só, todos no mesmo sentido: onde dois trechos se encontram (no eixo da divisa) não clareia duas vezes.
    if (parteDaOutraTorre.length) {
      const porId = new Map(traco.map((t) => [t.w.id, t]));
      ctx.save();
      ctx.beginPath();
      for (const p of parteDaOutraTorre) {
        const t = porId.get(p.wallId);
        if (!t || t.comp < 0.5) continue;
        const L = Math.hypot(t.w.b.x - t.w.a.x, t.w.b.y - t.w.a.y);
        if (L <= 0) continue;
        const ini = (p.t0 / L) * t.comp - (p.t0 <= 0.5 ? t.extA : 0);
        const fim = (p.t1 / L) * t.comp + (p.t1 >= L - 0.5 ? t.extB : 0);
        // A esquerda de a→b NO MUNDO, levada para a tela (a tela inverte o y).
        const nx = t.uy;
        const ny = -t.ux;
        const meia = t.cheia / 2;
        const [d0, d1] = p.lado === 'ESQ' ? [0, meia] : p.lado === 'DIR' ? [-meia, 0] : [-meia, meia];
        const ponto = (s: number, d: number) => ({ x: t.a.x + t.ux * s + nx * d, y: t.a.y + t.uy * s + ny * d });
        const q = [ponto(ini, d0), ponto(fim, d0), ponto(fim, d1), ponto(ini, d1)];
        const area = q.reduce((acc, v, i) => acc + v.x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * v.y, 0);
        if (area < 0) q.reverse();
        ctx.moveTo(q[0].x, q[0].y);
        for (const v of q.slice(1)) ctx.lineTo(v.x, v.y);
        ctx.closePath();
      }
      ctx.fillStyle = `rgba(255,255,255,${1 - ALFA_ATENUADO})`;
      ctx.fill('nonzero');
      ctx.restore();
    }

    // Aberturas — desenhadas DEPOIS das paredes, em tres etapas:
    //   1. vao: branco atravessando a espessura inteira, abrindo o buraco;
    //   2. batentes: as duas linhas que fecham a parede nas laterais do vao;
    //   3. simbolo: arco de giro na porta, folha fina na janela.
    //
    // Sem os batentes o vao ficaria com as bordas da parede correndo soltas por
    // dentro dele, que e o erro classico de quem so apaga o trecho.
    const paredePorId = new Map(paredesDoNivel.map((w) => [w.id, w]));

    for (const o of aberturasVisiveis) {
      meioTom(atenuados.has(o.id));
      const w = paredePorId.get(o.wallId);
      if (!w) continue;

      const comp = wallLength(w);
      if (comp <= 0) continue;
      const ux = (w.b.x - w.a.x) / comp;
      const uy = (w.b.y - w.a.y) / comp;
      // Normal do eixo, para atravessar a espessura.
      const nx = -uy;
      const ny = ux;
      const meia = w.thicknessMm / 2;

      // ARRASTE: a própria abertura é desenhada no offset novo, em vez de um
      // fantasma ao lado dela. Assim vão, batentes e arco de giro acompanham o
      // gesto inteiro — e o que se vê durante o arraste é exatamente o que fica
      // ao soltar. O modelo só muda no `pointerup`.
      const offsetMm =
        movendoAbertura?.openingId === o.id ? movendoAbertura.offsetMm : o.offsetMm;

      const ini = { x: w.a.x + ux * offsetMm, y: w.a.y + uy * offsetMm };
      const fim = {
        x: w.a.x + ux * (offsetMm + o.widthMm),
        y: w.a.y + uy * (offsetMm + o.widthMm),
      };

      const t1 = paraTela({ x: ini.x + nx * meia, y: ini.y + ny * meia } as Point);
      const t2 = paraTela({ x: ini.x - nx * meia, y: ini.y - ny * meia } as Point);
      const t3 = paraTela({ x: fim.x - nx * meia, y: fim.y - ny * meia } as Point);
      const t4 = paraTela({ x: fim.x + nx * meia, y: fim.y + ny * meia } as Point);

      // 1. abrir o vao — branco; selecionada ou em destaque, o miolo pintado e contornado (o vão SE VÊ).
      const realce = selecao.has(o.id) ? COR_ABERTURA_SELECIONADA : aberturasEmDestaque?.has(o.id) ? COR_ABERTURA_EM_DESTAQUE : null;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(t1.x, t1.y);
      ctx.lineTo(t2.x, t2.y);
      ctx.lineTo(t3.x, t3.y);
      ctx.lineTo(t4.x, t4.y);
      ctx.closePath();
      ctx.fill();
      if (realce) {
        ctx.fillStyle = realce.fundo;
        ctx.fill();
        ctx.strokeStyle = realce.contorno;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 2. batentes
      const faseDaAbertura = fases?.get(o.id) ?? fases?.get(o.wallId);
      ctx.strokeStyle = selecao.has(o.id) ? COR_SELECIONADA : faseDaAbertura && faseDaAbertura !== 'NOVO' ? COR_DA_FASE[faseDaAbertura].traco : COR_PAREDE;
      ctx.lineWidth = LINHA_PAREDE_PX;
      ctx.beginPath();
      ctx.moveTo(t1.x, t1.y);
      ctx.lineTo(t2.x, t2.y);
      ctx.moveTo(t3.x, t3.y);
      ctx.lineTo(t4.x, t4.y);
      ctx.stroke();

      const larguraTela = Math.hypot(t4.x - t1.x, t4.y - t1.y);
      if (larguraTela < 4) continue;

      // 3. simbolo
      if (o.configuracao && o.kind !== 'passage') {
        // ESQUADRIA CONFIGURÁVEL (F8, 0.98.0): as folhas declaradas — a mesma geometria do PDF e do
        // DXF (`simboloDasFolhas`); desde 0.110.0 também a porta de correr de folhas. Sem configuração,
        // os ramos abaixo, como sempre (a de deslizar e a embutida ficam no ramo da `sliding`).
        for (const sg of simboloDasFolhas(o, w, offsetMm)) {
          const p = paraTela(sg.a as Point);
          const q = paraTela(sg.b as Point);
          ctx.save();
          if (sg.tracejado) ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.stroke();
          ctx.restore();
        }
      } else if (o.kind === 'passage') {
        // VÃO LIVRE não tem símbolo: é o buraco na parede, e os batentes que a
        // etapa 2 já desenhou são tudo que existe para mostrar. Desenhar folha
        // ou arco aqui afirmaria uma esquadria que ninguém vai comprar.
      } else if (o.kind === 'sliding') {
        // PORTA DE CORRER — sem arco, porque não gira.
        //
        // A folha é desenhada RECOLHIDA, no lugar onde ela some quando a porta
        // abre. É a convenção de planta e é a informação que decide obra: na
        // embutida, quanto de parede precisa estar oco; na de face, quanto de
        // parede precisa ficar LIVRE de armário, quadro e interruptor.
        //
        // Os dois booleanos da porta de abrir servem sem mudar de sentido:
        //   hingeAtStart  → para qual ponta a folha recolhe
        //   swingReversed → sobre qual face ela corre (só na de face)
        const recuoX = o.hingeAtStart ? -ux : ux;
        const recuoY = o.hingeAtStart ? -uy : uy;
        const bordaX = o.hingeAtStart ? ini.x : fim.x;
        const bordaY = o.hingeAtStart ? ini.y : fim.y;

        // EMBUTIDA: a folha entra na parede, então corre no EIXO. Tracejada
        // porque está escondida dentro da alvenaria — cheia afirmaria uma
        // peça visível que ninguém vê em obra.
        //
        // DE FACE: corre encostada numa das faces, e é sólida — ela está ali,
        // à vista, ocupando a parede.
        // ⚠️ A folha de FACE fica FORA da parede, não SOBRE ela.
        //
        // A primeira versão desenhava em `meia` — exatamente sobre a face — e o
        // traço sumia dentro do contorno da própria parede. Só apareceu ao
        // OLHAR o símbolo renderizado: nenhum teste de unidade vê uma linha
        // que coincide com outra.
        //
        // `ESPESSURA_FOLHA_MM` afasta o suficiente para a folha ler como peça
        // própria, encostada na parede — que é o que ela é, e é a convenção de
        // planta para porta de correr aparente.
        const ESPESSURA_FOLHA_MM = 45;
        const desloc = o.embutida
          ? 0
          : (o.swingReversed ? -1 : 1) * (meia + ESPESSURA_FOLHA_MM);
        const p1 = paraTela({
          x: bordaX + nx * desloc,
          y: bordaY + ny * desloc,
        } as Point);
        const p2 = paraTela({
          x: bordaX + recuoX * o.widthMm + nx * desloc,
          y: bordaY + recuoY * o.widthMm + ny * desloc,
        } as Point);

        ctx.save();
        if (o.embutida) ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();

        // NÃO há traço de sentido. Tentei um, e renderizado ele virou um risco
        // solto no meio do vão — lido como sujeira, não como direção. A POSIÇÃO
        // da folha já diz para que lado ela recolhe, que é a informação toda.
      } else if (o.kind === 'window') {
        // Janela: folha fina no eixo da parede.
        const e1 = paraTela(ini as Point);
        const e2 = paraTela(fim as Point);
        ctx.beginPath();
        ctx.moveTo(e1.x, e1.y);
        ctx.lineTo(e2.x, e2.y);
        ctx.stroke();
      } else {
        // Porta: folha aberta a 90 graus mais o arco de giro, como em planta.
        //
        // DOIS EIXOS INDEPENDENTES — `hingeAtStart` (girar) e `swingReversed`
        // (espelhar) — ver o comentário de `Opening` em `model.ts`. Cada um
        // troca o SINAL de um dos dois vetores a partir do pivô:
        //
        //   eixoRef  aponta da dobradiça para a OUTRA ponta do vão (onde a
        //            folha fica quando fechada, encostada na parede);
        //   folha    aponta da dobradiça para DENTRO do cômodo em que abre.
        //
        // O pivô em si também muda: com a dobradiça na ponta final, ele nasce
        // em `fim`, não em `ini`.
        const pivMm = o.hingeAtStart
          ? { x: ini.x + nx * meia * (o.swingReversed ? -1 : 1), y: ini.y + ny * meia * (o.swingReversed ? -1 : 1) }
          : { x: fim.x + nx * meia * (o.swingReversed ? -1 : 1), y: fim.y + ny * meia * (o.swingReversed ? -1 : 1) };
        const piv = paraTela(pivMm as Point);
        const raio = larguraTela;

        const eixoRefX = o.hingeAtStart ? ux : -ux;
        const eixoRefY = o.hingeAtStart ? uy : -uy;
        const folhaX = o.swingReversed ? -nx : nx;
        const folhaY = o.swingReversed ? -ny : ny;

        // Os ângulos são de TELA, e os vetores acima são de modelo: o Y entra
        // negado, como em `paraTela`.
        const angEixo = Math.atan2(-eixoRefY, eixoRefX);
        const angFolha = Math.atan2(-folhaY, folhaX);

        ctx.beginPath();
        ctx.moveTo(piv.x, piv.y);
        ctx.lineTo(piv.x + Math.cos(angFolha) * raio, piv.y + Math.sin(angFolha) * raio);
        ctx.stroke();

        // `eixoRef` e `folha` são sempre perpendiculares entre si (um é a
        // rotação de 90° do outro, com sinais próprios), então o arco entre os
        // dois é sempre um quarto de círculo — falta só escolher o SENTIDO
        // certo, o da volta curta. Invertendo QUALQUER um dos dois vetores
        // sozinho, a volta curta troca de sentido; invertendo os DOIS ao mesmo
        // tempo, ela volta a ser a de antes — por isso o teste é um XOR dos
        // dois flags, não a soma de cada um isolado.
        const antiHorario = o.hingeAtStart !== o.swingReversed;
        ctx.beginPath();
        ctx.arc(piv.x, piv.y, raio, angEixo, angFolha, antiHorario);
        ctx.stroke();
      }

      // ETIQUETA ("PT1", "J2"): do lado OPOSTO ao da cota da parede (`lado −1`),
      // para as duas não se escreverem uma sobre a outra; só a partir de 14 px
      // de vão, senão vira ruído no zoom afastado.
      const etiqueta = etiquetasDeAbertura?.get(o.id);
      if (etiqueta && mostrarRotulosAmbiente && larguraTela >= 14 && movendoAbertura?.openingId !== o.id) {
        rotuloDoTraco(
          ctx,
          etiqueta,
          paraTela(ini as Point),
          paraTela(fim as Point),
          Math.max(w.thicknessMm * vista.escala, 2),
          selecao.has(o.id) ? COR_SELECIONADA : COR_PAREDE,
          -1,
        );
      }

      // Durante o arraste, a distância até o início da parede — é o número que
      // decide onde soltar, e conferi-lo só depois de soltar seria tarde. Mesma
      // razão do comprimento em tempo real no arraste de ponta de parede.
      if (movendoAbertura?.openingId === o.id) {
        // `rotuloDoTraco`, e não uma conta própria: ele afasta PERPENDICULAR ao
        // vão. Deslocar "para cima" na tela funcionaria só em parede
        // horizontal — numa parede vertical o número cairia em cima dela.
        rotuloDoTraco(
          ctx,
          `${(offsetMm / 1000).toFixed(2).replace('.', ',')} m`,
          paraTela(ini as Point),
          paraTela(fim as Point),
          Math.max(w.thicknessMm * vista.escala, 2),
          COR_SELECIONADA,
        );
      }
    }
    meioTom(false);

    // Medidas das paredes — opcional, ligado pelo botão "Medidas" da barra.
    //
    // Reaproveita o MESMO `traco` da silhueta: os pontos em tela já saem
    // corretos para qualquer zoom/deslocamento, e a espessura em pixel
    // (`t.cheia`) é o que `rotuloDoTraco` usa para afastar o número de cima da
    // faixa da parede — o defeito que motivou `rotuloDoTraco` para começo de
    // conversa (a cota caindo por cima da própria parede em zoom out).
    //
    // Cota de EIXO, não de face: é o que o kernel guarda e o que o campo
    // "Comprimento" do painel de propriedades já mostra. Cotar a face exigiria
    // descontar espessura aqui E lá, e as duas cópias divergem cedo ou tarde.
    if (mostrarMedidasParedes) {
      for (const t of traco) {
        meioTom(atenuados.has(t.w.id));
        if (t.comp < MIN_PX_COTA_PAREDE) continue;
        const mm = wallLength(t.w);

        // DE QUE LADO CAI CADA NÚMERO — e, na divisória, QUAIS números saem.
        //
        // A régua é o AMBIENTE derivado, não a orientação da tela.
        //
        // PERÍMETRO (ambiente de um lado só): interno para dentro, eixo para
        // fora. É a convenção de prancha.
        //
        // DIVISÓRIA (ambiente dos DOIS lados): o interno sai REPETIDO, um de
        // cada lado, e o eixo não sai. Um rótulo por parede não serve aos dois
        // cômodos: seja qual for o lado escolhido, um deles lê o interno e o
        // outro lê o eixo — e foi exatamente essa a queixa do print de
        // 28/08/2026, "duas paredes com dimensões iguais, porém com medidas
        // internas diferentes". O eixo é o número DE FORA, e divisória não tem
        // lado de fora.
        //
        // SEM AMBIENTE NENHUM: nada a decidir, vale o arranjo de sempre.
        const amb = ambientesNaParede(model.spaces, t.w);
        const entreAmbientes = !!amb && amb.positivo && amb.negativo;
        const umLadoSo = !!amb && amb.positivo !== amb.negativo;

        let ladoInterna: 1 | -1 = -1;
        if (umLadoSo && amb) {
          const paraDentro = amb.positivo
            ? amb.normal
            : { x: -amb.normal.x, y: -amb.normal.y };
          const { nx, ny } = normalDoTraco(t.a, t.b);
          // A normal do modelo em direção de TELA: o Y do canvas é espelhado, e
          // a escala é positiva, então só o sinal de Y inverte.
          ladoInterna = nx * paraDentro.x + ny * -paraDentro.y > 0 ? 1 : -1;
        }

        const interna = faceInternaMm(paredesDoNivel, t.w);
        // Só quando difere do eixo: em parede de pontas livres o avanço é zero
        // e os dois números seriam idênticos — repetir a mesma cota dos dois
        // lados é ruído, não informação.
        const temInterna = interna > 0 && Math.abs(interna - mm) >= 1;

        // O eixo sai em toda parede MENOS na divisória que já mostra o interno
        // dos dois lados. Se o interno não for desenhado, o eixo sai de qualquer
        // forma — parede sem número nenhum seria pior que o aperto visual.
        if (!(entreAmbientes && temInterna)) {
          rotuloDoTraco(
            ctx,
            `${(mm / 1000).toFixed(2).replace('.', ',')} m`,
            t.a,
            t.b,
            t.cheia,
            corTextoCota,
            (ladoInterna * -1) as 1 | -1,
            fundoCota,
          );
        }

        // ── A FACE INTERNA ──────────────────────────────────────────────────
        //
        // O vão livre entre os cantos: é a cota que diz se o móvel cabe, e a
        // que o pedido de 24/08/2026 chamou de "medida interna". Sai de
        // `faceInternaMm`, que desconta a MESMA mitra que a silhueta desenha —
        // não uma segunda conta de espessura, que divergiria da primeira.
        if (temInterna) {
          // "LIVRE", NÃO "INT.".
          //
          // O rótulo dizia "int.", e isso o fazia passar por medida de AMBIENTE
          // — que ele não é. `faceInternaMm` mede o vão da PAREDE entre as faces
          // das pontas DELA, e ignora as divisórias que a cortam no meio: numa
          // fachada que atravessa três cômodos, ele dá os três somados. Foi essa
          // colisão de vocabulário que produziu o "int. 5,67" ao lado de uma
          // cozinha de 2,20 nos prints de 28/08/2026 — dois números certos
          // respondendo perguntas diferentes, com o mesmo nome.
          //
          // Quem responde por ambiente é a cadeia INTERNA (botão "Interna"), e
          // "livre" é o mesmo vocabulário que o painel da parede já usa: "Livre
          // entre faces: X m · o eixo mede Y m".
          const texto = `livre ${(interna / 1000).toFixed(2).replace('.', ',')} m`;
          const lados: (1 | -1)[] = entreAmbientes ? [1, -1] : [ladoInterna];
          for (const l of lados) {
            rotuloDoTraco(ctx, texto, t.a, t.b, t.cheia, corTextoCotaInterna, l, fundoCota);
          }
        }
      }
      meioTom(false);
    }

    // ── PLANTA DE FORRO (P2.14): hachura leve (quadriculado) no ambiente com forro declarado ──
    if (ambientesComForro && ambientesComForro.size > 0) {
      ctx.save();
      for (const s of ambientesDoNivel) {
        meioTom(atenuados.has(s.id));
        if (s.ring.length < 3 || !ambientesComForro.has(s.id)) continue;
        const pts = s.ring.map(paraTela);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        for (const furo of s.holes ?? []) {
          const f = furo.map(paraTela);
          if (f.length < 3) continue;
          ctx.moveTo(f[0].x, f[0].y);
          for (const q of f.slice(1)) ctx.lineTo(q.x, q.y);
          ctx.closePath();
        }
        ctx.clip('evenodd');
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.28)';
        ctx.lineWidth = 1;
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        const y0 = Math.min(...ys);
        const y1 = Math.max(...ys);
        // Passo de 600 mm em tela (a placa de forro), nunca menor que 10 px.
        const passo = Math.max(10, 600 * vista.escala);
        for (let x = x0; x <= x1; x += passo) {
          ctx.beginPath();
          ctx.moveTo(x, y0);
          ctx.lineTo(x, y1);
          ctx.stroke();
        }
        for (let y = y0; y <= y1; y += passo) {
          ctx.beginPath();
          ctx.moveTo(x0, y);
          ctx.lineTo(x1, y);
          ctx.stroke();
        }
        ctx.restore();
      }
      meioTom(false);
      ctx.restore();
    }

    // ── RÓTULO DO AMBIENTE: nome, área e perímetro ───────────────────────────
    //
    // Ancorado no ponto da ETIQUETA quando ela existe — é onde o usuário a pôs,
    // e respeitar isso é o que permite tirar o rótulo de cima de um móvel ou de
    // uma escada. Sem etiqueta, `interiorPoint` garante um ponto DENTRO do anel,
    // que o centróide sozinho não garante num "L".
    if (mostrarRotulosAmbiente) {
      ctx.save();
      for (const s of ambientesDoNivel) {
        meioTom(atenuados.has(s.id));
        if (s.ring.length < 3) continue;
        const pronto = rotulosDeAmbiente.find((r) => r.spaceId === s.id);
        if (!pronto || pronto.linhas.length === 0) continue;

        // ⚠️ A etiqueta que o KERNEL ligou ao ambiente (`labelUid`), e não "a primeira com o ponto no anel": esta
        // não desconta buraco, e a do Shaft fechado DENTRO da Circulação (no anel externo dela) vinha primeiro — o
        // nome da Circulação saía em cima do Shaft (print de 08/12/2026).
        const etiqueta = s.labelUid ? model.labels.find((l) => l.uid === s.labelUid) : undefined;
        // Posição gravada dentro da parede (o Corredor do Garden, 18/12/2026): o nome vai para o meio do vão.
        const ancora = paraTela(ancoraDoRotulo(s, etiqueta));

        // SÓ SAI SE COUBER. Mesma régua da cadeia de cotas: rótulo que
        // transborda o cômodo suja o desenho fingindo informar. A largura do
        // ambiente na tela é medida pela caixa envolvente do anel.
        ctx.font = `600 ${Math.round(11 * fz)}px system-ui, sans-serif`;
        const larguraTexto = Math.max(...pronto.linhas.map((t) => ctx.measureText(t).width));
        const telaX = s.ring.map((p) => paraTela(p).x);
        const telaY = s.ring.map((p) => paraTela(p).y);
        const larguraPx = Math.max(...telaX) - Math.min(...telaX);
        const alturaPx = Math.max(...telaY) - Math.min(...telaY);
        if (larguraPx < larguraTexto + 8) continue;
        if (alturaPx < pronto.linhas.length * 13 + 6) continue;

        const alturaLinha = Math.round(13 * fz);
        let topo = ancora.y - ((pronto.linhas.length - 1) * alturaLinha) / 2;
        // A LUZ DE TETO nasce no centro do cômodo — o mesmo ponto do rótulo.
        // Com uma luz a menos de 24 px da âncora, o bloco do nome sobe para
        // cima do símbolo e do rótulo dele ("Luz teto · C4", que fica à
        // direita, acima do círculo): nome do ambiente e luminária deixam de
        // se escrever um por cima do outro (15/09/2026).
        const luzNoCentro = terminaisDoNivel.find((t) => {
          if (!ehLuz(t)) return false;
          const q = paraTela(t.at);
          return Math.hypot(q.x - ancora.x, q.y - ancora.y) < 24 * fz;
        });
        if (luzNoCentro) {
          const raioDaLuz = emTela(medidasDoTerminal(luzNoCentro).larguraMm / 2) * FATOR_DO_SIMBOLO_DE_LUZ;
          const fundoDoBloco = ancora.y - raioDaLuz - 14 * fz;
          topo = fundoDoBloco - (pronto.linhas.length - 1) * alturaLinha;
        }
        pronto.linhas.forEach((texto, i) => {
          escreverRotulo(ctx, texto, ancora.x, topo + i * alturaLinha, COR_ROTULO_AMBIENTE, Math.round(11 * fz));
        });
      }
      meioTom(false);
      ctx.restore();
    }

    // ── COTA DE CADA AMBIENTE, dentro do próprio ambiente ────────────────────
    //
    // Desenhada com afastamento NEGATIVO: `pontoDaCota` desloca pela normal para
    // FORA do anel, e o anel do ambiente vem anti-horário, então o negativo cai
    // dentro do cômodo. Sem regra nova, e a mesma conversão local→mundo que a
    // cadeia por lado usa.
    if (cotasDeAmbienteDoNivel.length > 0) {
      ctx.save();
      ctx.strokeStyle = corLinhaCotaInterna;
      ctx.lineWidth = 1;
      // ⚠️ A FOLGA EM PIXEL É SOMADA À MEIA ESPESSURA, não usada sozinha.
      //
      // O anel do ambiente corre pelo EIXO das paredes. Afastar só uns pixels
      // deixa a cota DENTRO DA FAIXA DESENHADA da parede — que é onde ela
      // apareceu no print de 28/08/2026. Vencer meia espessura primeiro é o que
      // a põe do lado de dentro do cômodo em qualquer zoom e em qualquer
      // espessura.
      const folgaPx = 10;

      for (const cota of cotasDeAmbienteDoNivel) {
        // Uma linha só, rente à parede que a cota mede.
        const dentroMm = cota.meiaEspessuraMm + folgaPx / vista.escala;
        const a = paraTela(pontoDaCota(cota.lado, cota.de, -dentroMm) as Point);
        const b = paraTela(pontoDaCota(cota.lado, cota.ate, -dentroMm) as Point);
        const compPx = Math.hypot(b.x - a.x, b.y - a.y);
        if (compPx < MIN_PX_COTA_PAREDE) continue;

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        for (const p of [a, b]) {
          ctx.beginPath();
          ctx.moveTo(p.x - 3, p.y + 3);
          ctx.lineTo(p.x + 3, p.y - 3);
          ctx.stroke();
        }

        // Rótulo só se couber: cota que não se lê suja o desenho fingindo
        // informar. A linha e os tiques ficam, e já mostram o trecho medido.
        ctx.font = `600 ${Math.round(11 * fz)}px system-ui, sans-serif`;
        if (compPx < ctx.measureText(cota.rotulo).width + 10) continue;

        let ang = Math.atan2(b.y - a.y, b.x - a.x);
        if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
        ctx.save();
        ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
        ctx.rotate(ang);
        escreverRotulo(ctx, cota.rotulo, 0, 0, corTextoCotaInterna, Math.round(11 * fz), fundoCota);
        ctx.restore();
      }
      ctx.restore();
    }

    // ── CADEIAS DE COTA por lado ─────────────────────────────────────────────
    //
    // A convenção de prancha: total pela face externa, parcial quebrando nos
    // eixos das divisórias, e a cota de cada ambiente pela face interna.
    //
    // A geometria vem inteira de `utils/blueprintCotas.ts` — os números, a
    // conversão local→mundo e a normal para fora. Aqui só se desenha. É o que
    // mantém tela, PDF e DXF com os MESMOS números: cota que diverge entre o
    // papel e o CAD é pior que cota nenhuma.
    // O DESENHO DE UMA CADEIA DE COTA — fora do `if` das cadeias das paredes desde 04/10/2026: as cotas do LOTE
    // (por fora da divisa) usam o mesmo traço, os mesmos tiques e a mesma regra de rótulo.
    // Afastamento em PIXEL DE TELA, convertido para mm do modelo: a cota tem
    // de manter a mesma folga em qualquer zoom, senão em zoom afastado ela
    // encosta na planta e em zoom próximo some da tela.
    const passoPx = 22;
    const passoMm = passoPx / vista.escala;
    const folgaBaseMm = 10 / vista.escala;
    // A FAIXA OCUPADA PELAS COTAS neste quadro (px de tela) — os eixos, desenhados depois, põem a bolha por fora dela
    // (08/10/2026, *"cotas e eixo se sobrepondo. eixos devem ficar mais externos"*).
    const faixaDasCotas = faixaVazia();
    // Os pontos (px) do que as cotas já ocupam — para a cadeia do LOTE começar além das da edificação (10/10/2026).
    const pontosDasCotas: { x: number; y: number }[] = [];
    const marcarCota = (...pts: { x: number; y: number }[]) => {
      crescerFaixa(faixaDasCotas, ...pts);
      pontosDasCotas.push(...pts);
    };
    // As caixas dos rótulos de cota já escritos neste quadro (px): o rótulo POR FORA não pode cair em cima de outro.
    const rotulosDeCotaPostos: { x0: number; y0: number; x1: number; y1: number }[] = [];

    const desenharCadeia = (
      lado: LadoDoContorno,
      segmentos: { de: number; ate: number; rotulo: string; vao?: boolean }[],
      nivelAfastamento: number,
      /**
       * Abaixo disto (px) o trecho some inteiro. As cadeias das paredes usam o mínimo das medidas; as do LOTE passam
       * ~0: na prancha o trecho curto (um afastamento de 1 m em zoom afastado) mantém a linha e os tiques, e só o
       * número fica de fora quando não cabe — sem a linha, a cadeia parecia não começar no canto do lote.
       */
      minimoPx: number = MIN_PX_COTA_PAREDE,
      /** Afastamento a MAIS, mm do modelo — a cadeia do lote além das cotas da edificação (10/10/2026). */
      extraMm = 0,
    ): { de: number; ate: number }[] => {
      ctx.strokeStyle = corLinhaCota;
      const afasta = folgaBaseMm + passoMm * nivelAfastamento + extraMm;
      // Os trechos que SAÍRAM: só eles ganham linha de chamada.
      const desenhados: { de: number; ate: number }[] = [];
      for (const [indice, seg] of segmentos.entries()) {
        const a = paraTela(pontoDaCota(lado, seg.de, afasta) as Point);
        const b = paraTela(pontoDaCota(lado, seg.ate, afasta) as Point);
        if (Math.hypot(b.x - a.x, b.y - a.y) < minimoPx) continue;
        desenhados.push(seg);
        marcarCota(a, b);

        // O VÃO ganha traço mais forte: numa cadeia de esquadria o que se
        // procura é onde estão as aberturas, e sem distinção elas se perdem
        // no meio dos trechos de parede.
        ctx.lineWidth = seg.vao ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.lineWidth = 1;

        // Tique a 45° — a marca de fim de cota do desenho de arquitetura.
        for (const p of [a, b]) {
          ctx.beginPath();
          ctx.moveTo(p.x - 3, p.y + 3);
          ctx.lineTo(p.x + 3, p.y - 3);
          ctx.stroke();
        }

        // O RÓTULO QUE NÃO CABE NO TRECHO VAI PARA FORA (08/10/2026, *"quero sim"* à oferta de escrever o número ao
        // lado do trecho curto, como na prancha — o recuo de 1,50 m em zoom afastado só mostrava os tiques). No 1º
        // trecho da cadeia, antes do início; no último, depois do fim; no meio, do outro lado da linha. Se ainda assim
        // cair em cima de outro rótulo, fica de fora: cota ilegível suja o desenho fingindo informar.
        const compPx = Math.hypot(b.x - a.x, b.y - a.y);
        ctx.font = `600 ${Math.round(11 * fz)}px system-ui, sans-serif`;
        const larguraTexto = ctx.measureText(seg.rotulo).width;
        const onde = ondeFicaORotulo(indice, segmentos.length, compPx, larguraTexto, 10);
        const cabe = onde === 'MEIO';

        // O TEXTO ACOMPANHA O LADO.
        //
        // Sem girar, os três níveis da cadeia de um lado VERTICAL caem lado a
        // lado e leem como um número só — medido no harness: "3,80 6,20 6,20"
        // numa fileira. Girado, cada nível fica na sua linha de cota, que é a
        // convenção de prancha e o que também faz o lado OBLÍQUO se ler.
        //
        // O ângulo é normalizado para o texto nunca sair de cabeça para
        // baixo: de pernas para o ar ele é ilegível mesmo estando no lugar.
        let ang = Math.atan2(b.y - a.y, b.x - a.x);
        if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;

        // ⚠️ O AFASTAMENTO DO RÓTULO É CALCULADO ANTES DE GIRAR.
        //
        // Ele saía como `(0, -7)` DEPOIS da rotação, e "para cima" no
        // referencial girado inverte justamente nos lados em que a
        // normalização acima soma π. Medido num retângulo: em três lados o
        // rótulo ficava 7 px para dentro da própria linha de cota e no quarto
        // ficava 7 px para fora — a mesma família do defeito das Medidas.
        //
        // A direção "para fora" vem de dois pontos da MESMA conta de
        // `pontoDaCota`, um metro afastado do outro: assim ela acompanha o
        // espelhamento do Y do canvas sem repetir a regra aqui.
        const tMeio = (seg.de + seg.ate) / 2;
        const foraPx = paraTela(pontoDaCota(lado, tMeio, afasta + 1000) as Point);
        const meioPx = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const fx = foraPx.x - meioPx.x;
        const fy = foraPx.y - meioPx.y;
        const cf = Math.hypot(fx, fy) || 1;

        // 7 px PARA DENTRO da linha, do lado do desenho — o mesmo lugar em que
        // o rótulo já caía nos três lados que estavam certos.
        let centro = { x: meioPx.x - (fx / cf) * 7, y: meioPx.y - (fy / cf) * 7 };
        if (!cabe) {
          const dx = (b.x - a.x) / (compPx || 1);
          const dy = (b.y - a.y) / (compPx || 1);
          const recuo = larguraTexto / 2 + 8;
          const primeiro = onde === 'ANTES';
          const ultimo = onde === 'DEPOIS';
          centro = primeiro
            ? { x: a.x - dx * recuo - (fx / cf) * 7, y: a.y - dy * recuo - (fy / cf) * 7 }
            : ultimo
              ? { x: b.x + dx * recuo - (fx / cf) * 7, y: b.y + dy * recuo - (fy / cf) * 7 }
              : { x: meioPx.x + (fx / cf) * 9, y: meioPx.y + (fy / cf) * 9 };
        }
        // A caixa do rótulo na tela (girado de `ang`), para não escrever um sobre o outro.
        const altura = Math.round(11 * fz) + 2;
        const meiaL = (Math.abs(Math.cos(ang)) * larguraTexto + Math.abs(Math.sin(ang)) * altura) / 2;
        const meiaA = (Math.abs(Math.sin(ang)) * larguraTexto + Math.abs(Math.cos(ang)) * altura) / 2;
        const caixa = { x0: centro.x - meiaL, y0: centro.y - meiaA, x1: centro.x + meiaL, y1: centro.y + meiaA };
        if (!cabe && rotulosDeCotaPostos.some((r) => r.x0 < caixa.x1 && caixa.x0 < r.x1 && r.y0 < caixa.y1 && caixa.y0 < r.y1)) continue;
        rotulosDeCotaPostos.push(caixa);
        // O rótulo de fora também ocupa a faixa das cotas: a bolha do eixo vai além dele.
        if (!cabe) marcarCota({ x: caixa.x0, y: caixa.y0 }, { x: caixa.x1, y: caixa.y1 }, { x: caixa.x0, y: caixa.y1 }, { x: caixa.x1, y: caixa.y0 });

        ctx.save();
        ctx.translate(centro.x, centro.y);
        ctx.rotate(ang);
        escreverRotulo(ctx, seg.rotulo, 0, 0, corTextoCota, Math.round(11 * fz), fundoCota);
        ctx.restore();
      }
      return desenhados;
    };

    // LINHAS DE CHAMADA (07/10/2026) — *"veja que o início e fim das cotas encostam aonde inicia e termina a
    // medida"*. Uma por quebra do lado: da FACE do objeto (+ folga) até um pouco além da linha de cota mais externa
    // que quebra ali. A regra (e as folgas) mora em `LINHA_DE_CHAMADA`, a mesma do PDF e do DXF.
    const desenharChamadas = (lado: LadoDoContorno, faceMm: number, cadeias: { segmentos: { de: number; ate: number }[]; nivel: number }[], extraMm = 0) => {
      ctx.strokeStyle = corLinhaCota;
      ctx.lineWidth = 0.75;
      const inicio = faceMm + LINHA_DE_CHAMADA.folgaTelaPx / vista.escala;
      for (const ch of chamadasDoLado(cadeias)) {
        const fim = folgaBaseMm + passoMm * ch.nivel + extraMm + LINHA_DE_CHAMADA.ultrapassaTelaPx / vista.escala;
        if (fim <= inicio) continue;
        const a = paraTela(pontoDaCota(lado, ch.t, inicio) as Point);
        const b = paraTela(pontoDaCota(lado, ch.t, fim) as Point);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        marcarCota(b);
      }
      ctx.lineWidth = 1;
    };

    if (mostrarCotas && cadeiasDeCota.length > 0) {
      ctx.save();
      ctx.strokeStyle = corLinhaCota;
      ctx.lineWidth = 1;

      for (const c of cadeiasDeCota) {
        const cadeiasDoLado: [SegmentoDeCota[], number][] = [
          [c.aberturas, AFASTAMENTO_COTA.aberturas],
          [c.internas, AFASTAMENTO_COTA.internas],
          [c.parcial, AFASTAMENTO_COTA.parcial],
          [[c.total], AFASTAMENTO_COTA.total],
        ];
        // C12 (10/10/2026): a cadeia vai além das peças de fora (a condensadora na fachada) — 150 mm de respiro.
        const alemDasPecas = c.pecasForaMm > 0 ? Math.max(0, c.pecasForaMm + 150 - folgaBaseMm) : 0;
        const desenhadas = cadeiasDoLado.map(([segs, nivel]) => ({ segmentos: desenharCadeia(c.lado, segs, nivel, MIN_PX_COTA_PAREDE, alemDasPecas), nivel }));
        desenharChamadas(c.lado, c.faceExternaMm, desenhadas, alemDasPecas);
      }
      ctx.restore();
    }

    // ── SELEÇÕES REMOTAS (E10.1): crachá na cor da pessoa no elemento que ela edita. ──
    // Paredes (meio do eixo), aberturas (o vão), componentes e ambientes (o centro);
    // o resto fica sem crachá — a trava vale igual, só não tem onde pendurar.
    if (selecoesRemotas && selecoesRemotas.length > 0) {
      const ancoraDe = (id: string): Point | null => {
        const w = paredesDoNivel.find((x) => x.id === id);
        if (w) return { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 } as Point;
        const o = model.openings.find((x) => x.id === id);
        if (o) {
          const pw = paredesDoNivel.find((x) => x.id === o.wallId);
          if (!pw) return null;
          const comp = Math.hypot(pw.b.x - pw.a.x, pw.b.y - pw.a.y) || 1;
          const t = (o.offsetMm + o.widthMm / 2) / comp;
          return { x: pw.a.x + (pw.b.x - pw.a.x) * t, y: pw.a.y + (pw.b.y - pw.a.y) * t } as Point;
        }
        const c = componentes.find((x) => x.id === id);
        if (c) return c.at;
        const amb = ambientesDoNivel.find((x) => x.id === id);
        if (amb && amb.ring.length >= 3) {
          // O centro do anel: onde o nome do ambiente costuma estar.
          return { x: amb.ring.reduce((soma, q) => soma + q.x, 0) / amb.ring.length, y: amb.ring.reduce((soma, q) => soma + q.y, 0) / amb.ring.length } as Point;
        }
        return null;
      };
      ctx.save();
      ctx.font = `600 ${Math.round(9 * fz)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const s of selecoesRemotas) {
        const anc = ancoraDe(s.id);
        if (!anc) continue;
        const p = paraTela(anc);
        const r = 10;
        ctx.fillStyle = s.cor;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (s.travado) ctx.rect(p.x + 12 - r, p.y - 12 - r, 2 * r, 2 * r);
        else ctx.arc(p.x + 12, p.y - 12, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(s.nome.split(/\s+/).map((x) => x[0] ?? '').join('').slice(0, 2).toUpperCase(), p.x + 12, p.y - 12);
        // O laço até o elemento.
        ctx.strokeStyle = s.cor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + 12 - r * 0.7, p.y - 12 + r * 0.7);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ── VEGETAÇÃO SIMBÓLICA (E8.4): copa com traço, arbusto menor; só na humanizada. ──
    for (const v of vegetacao ?? []) {
      const c = paraTela(v.at);
      const r = v.raioMm * vista.escala;
      if (r < 2) continue;
      ctx.fillStyle = v.tipo === 'ARVORE' ? COR_VEGETACAO.copa : COR_VEGETACAO.arbusto;
      ctx.strokeStyle = COR_VEGETACAO.traco;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (v.tipo === 'ARVORE' && r >= 8) {
        // Raios curtos da copa: o símbolo clássico de árvore em planta.
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const g = (i / 8) * Math.PI * 2 + 0.3;
          ctx.moveTo(c.x + r * 0.35 * Math.cos(g), c.y + r * 0.35 * Math.sin(g));
          ctx.lineTo(c.x + r * 0.95 * Math.cos(g), c.y + r * 0.95 * Math.sin(g));
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(c.x, c.y, Math.max(1, r * 0.08), 0, Math.PI * 2);
        ctx.fillStyle = COR_VEGETACAO.traco;
        ctx.fill();
      }
    }

    // CAMADAS: o terreno em meio-tom leva junto o que não é peça (curvas, declividade, terraplenagem, cotas do lote).
    regiaoEmMeioTom = terrenoEmMeioTom;
    meioTom(false);
    // ── LIMITES (divisas de terreno) ─────────────────────────────────────────
    //
    // Traço fino TRACEJADO, nunca a faixa cheia da parede. A distinção não é
    // estética: limite não tem material, não entra no orçamento e não se
    // constrói. Desenhá-lo com a mesma gramática da parede faria alguém cotar
    // alvenaria em cima de uma divisa jurídica.
    //
    // O anel do TERRENO ganha preenchimento fraco — é a única figura da tela
    // cuja ÁREA é o produto, e vê-la preenchida é o que diz "este é o lote".
      // LOTEAMENTO (B1). O rotulo do lote nao segue o toggle de ambiente: numero
      // e area sao o conteudo do desenho de loteamento, nao anotacao opcional.
      // Some so quando nao caberia -- abaixo de ~4 px por metro fica ilegivel.
      const mostrarRotulos = vista.escala * 1000 >= 4;
      // LOTEAMENTO (B1). A ordem importa: a VIA e o chao de todos (vem primeiro),
      // depois a area publica, depois a quadra (so contorno, para nao tapar os
      // lotes) e por fim o LOTE, que e o que se vende e precisa ficar legivel.
      for (const v of model.vias ?? []) {
        meioTom(atenuados.has(v.id));
        if (v.eixo.length < 2 || ocultos.has(v.id)) continue;
        const faixa = faixaDaVia(v.eixo, v.larguraMm);
        if (faixa.length < 3) continue;
        const pts = faixa.map(paraTela);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        ctx.fillStyle = selecao.has(v.id) ? '#dbeafe' : '#e5e7eb';
        ctx.fill();
        ctx.strokeStyle = selecao.has(v.id) ? COR_SELECIONADA : '#94a3b8';
        ctx.lineWidth = selecao.has(v.id) ? 2 : 1;
        ctx.stroke();
        // As calcadas, com o traco mais leve do que o alinhamento.
        for (const calcada of calcadasDaVia(v)) {
          if (calcada.length < 3) continue;
          const cp = calcada.map(paraTela);
          ctx.beginPath();
          ctx.moveTo(cp[0].x, cp[0].y);
          for (const q of cp.slice(1)) ctx.lineTo(q.x, q.y);
          ctx.closePath();
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.5)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
        ctx.restore();
        if (mostrarRotulos) {
          // ⚠️ O meio da via é o meio do COMPRIMENTO, não o vértice do meio da
          // lista: num eixo de dois pontos `eixo[length/2]` é a PONTA, e o nome
          // da rua ia parar fora da tela. O print da B1 pegou isso.
          const t = paraTela(pontoMedioDaPolilinha(v.eixo));
          escreverRotulo(ctx, v.nome, t.x, t.y, '#475569', Math.round(11 * fz));
        }
      }
      meioTom(false);

      for (const a of model.areasPublicas ?? []) {
        meioTom(atenuados.has(a.id));
        if (a.pontos.length < 3 || ocultos.has(a.id)) continue;
        const ficha = FICHA_DA_AREA_PUBLICA[a.tipo];
        const pts = a.pontos.map(paraTela);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        ctx.fillStyle = ficha.cor;
        ctx.globalAlpha = 0.7;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = selecao.has(a.id) ? COR_SELECIONADA : '#64748b';
        ctx.lineWidth = selecao.has(a.id) ? 2 : 1;
        ctx.stroke();
        ctx.restore();
        if (mostrarRotulos) {
          const c = centroide(a.pontos);
          const t = paraTela(c);
          escreverRotulo(ctx, a.nome || ficha.rotulo, t.x, t.y - 7, '#334155', Math.round(11 * fz));
          escreverRotulo(ctx, `${areaEmM2(a.pontos).toFixed(2).replace('.', ',')} m\u00b2`, t.x, t.y + 7, '#475569', Math.round(10 * fz));
        }
      }
      meioTom(false);

      // INCÊNDIO (E5.2): a área de operação dos sprinklers — tracejada, com o nome e a área.
      (model.areasDeOperacao ?? []).forEach((a, i) => {
        meioTom(atenuados.has(a.id), true);
        if (a.pontos.length < 3 || ocultos.has(a.id) || (levelId && a.levelId !== levelId)) return;
        const pts = a.pontos.map(paraTela);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        ctx.fillStyle = COR_DA_AREA_DE_OPERACAO;
        ctx.globalAlpha = 0.25;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = selecao.has(a.id) ? COR_SELECIONADA : '#c2410c';
        ctx.lineWidth = selecao.has(a.id) ? 2.5 : 1.5;
        ctx.setLineDash([8, 4]);
        ctx.stroke();
        ctx.restore();
        if (mostrarRotulos) {
          // O centroide de um contorno em L cai FORA dele: o rótulo vai a um ponto interior.
          const t = paraTela(interiorPoint(a.pontos));
          escreverRotulo(ctx, a.nome ?? `AO-${i + 1}`, t.x, t.y - 7, '#9a3412', Math.round(11 * fz));
          escreverRotulo(ctx, `${areaEmM2(a.pontos).toFixed(1).replace('.', ',')} m\u00b2`, t.x, t.y + 7, '#9a3412', Math.round(10 * fz));
        }
      });
      meioTom(false);

      // ESTUDO DE MASSA (M1): o bloco — preenchido pela cor do uso, com o rótulo
      // "nome · N pav · altura". Contorno vermelho tracejado quando algum
      // pavimento dele sai do envelope ou passa do gabarito: é o que o estudo
      // quer ver sem abrir relatório. Arrastado com a seleção, anda na prévia.
      // 28/10/2026: o subsolo "Torre B · Garagem" tem o MESMO contorno da torre — os dois nomes saíam um em cima do
      // outro. O contorno de cada bloco acima do chão, para o de baixo escrever o seu sob o contorno.
      const contornoDe = (pts: readonly Point[]) => pts.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';');
      const contornosAcimaDoChao = new Set((model.blocos ?? []).filter((x) => x.cotaBaseMm >= 0).map((x) => `${x.levelId}|${contornoDe(x.pontos)}`));
      const blocosComUnidades = new Set((unidadesNaPlanta ?? []).map((g) => g.blocoId));
      for (const b of model.blocos ?? []) {
        meioTom(atenuados.has(b.id));
        if (b.pontos.length < 3 || ocultos.has(b.id) || (levelId && b.levelId !== levelId)) continue;
        const dMov = selecao.has(b.id) && movendoSelecao ? movendoSelecao.delta : null;
        const pontosDoBloco = dMov ? b.pontos.map((p) => ({ x: p.x + dMov.x, y: p.y + dMov.y })) : b.pontos;
        const pts = pontosDoBloco.map(paraTela);
        const problema = blocosComProblema.has(b.id);
        const selecionado = selecao.has(b.id);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        ctx.fillStyle = COR_DO_USO_DO_BLOCO[b.uso];
        ctx.globalAlpha = b.cotaBaseMm < 0 ? 0.15 : 0.35;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = selecionado ? COR_SELECIONADA : problema ? '#dc2626' : '#334155';
        ctx.lineWidth = selecionado ? 2.5 : 1.8;
        if (problema || b.cotaBaseMm < 0) ctx.setLineDash([8, 4]);
        ctx.stroke();
        ctx.restore();
        if (mostrarRotulos) {
          // O nome no meio do bloco — a não ser que o meio esteja ocupado: pelas unidades (vai para cima do contorno)
          // ou pela torre de mesmo contorno, no subsolo (vai para baixo).
          const xs = pts.map((q) => q.x);
          const ys = pts.map((q) => q.y);
          const meioX = (Math.min(...xs) + Math.max(...xs)) / 2;
          const deSubsolo = b.cotaBaseMm < 0 && contornosAcimaDoChao.has(`${b.levelId}|${contornoDe(b.pontos)}`);
          const t = deSubsolo
            ? { x: meioX, y: Math.max(...ys) + 16 * fz }
            : blocosComUnidades.has(b.id)
              ? { x: meioX, y: Math.min(...ys) - 30 * fz }
              : paraTela(interiorPoint(pontosDoBloco));
          escreverRotulo(ctx, rotuloDoBloco(b), t.x, t.y - 7, problema ? '#b91c1c' : '#0f172a', Math.round(11 * fz));
          escreverRotulo(ctx, `${areaEmM2(pontosDoBloco).toFixed(1).replace('.', ',')} m² de projeção`, t.x, t.y + 7, '#475569', Math.round(10 * fz));
        }
      }
      meioTom(false);

      // AS UNIDADES NA PLANTA (28/10/2026): as fatias do pavimento mostrado, com o nome; a que está sendo arrastada em
      // âmbar e a que vai receber em azul.
      for (const g of unidadesNaPlanta ?? []) {
        if (ocultos.has(g.blocoId) || (levelId && g.levelId !== levelId)) continue;
        const doArrasto = arrastandoUnidade?.blocoId === g.blocoId ? arrastandoUnidade : null;
        for (const f of g.fatias) {
          if (f.anel.length < 3) continue;
          const pts = f.anel.map(paraTela);
          const origem = doArrasto?.moveu && doArrasto.de === f.chave;
          const alvo = doArrasto?.moveu && doArrasto.sobre === f.chave && doArrasto.de !== f.chave;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
          ctx.closePath();
          ctx.fillStyle = origem ? '#fde68a' : alvo ? '#93c5fd' : f.selecionada ? '#fef3c7' : '#ffffff';
          ctx.globalAlpha = origem || alvo ? 0.8 : 0.55;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = alvo ? '#1d4ed8' : '#1e40af';
          ctx.lineWidth = alvo ? 2 : 1;
          if (!alvo) ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.restore();
          if (mostrarRotulos) {
            const c = paraTela(interiorPoint(f.anel));
            escreverRotulo(ctx, f.nome, c.x, c.y, origem ? '#92400e' : '#1e3a8a', Math.round(11 * fz));
          }
        }
        if (mostrarRotulos && g.fatias.length > 0) {
          const todos = g.fatias.flatMap((f) => f.anel.map(paraTela));
          const xs = todos.map((q) => q.x);
          escreverRotulo(ctx, g.pavimento, (Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...todos.map((q) => q.y)) - 10 * fz, '#1e40af', Math.round(10 * fz));
        }
      }
      if (arrastandoUnidade?.moveu) {
        escreverRotulo(ctx, arrastandoUnidade.nome, arrastandoUnidade.ponteiro.px, arrastandoUnidade.ponteiro.py - 16, '#92400e', 12);
      }

      // INCÊNDIO (E6.3): as rotas de fuga — tracejadas, com a seta no fim (o sentido da fuga). As que
      // estouram o limite vão POR CIMA: o pedaço do térreo de uma rota vermelha que vem de cima corre
      // junto das verdes do térreo, e desenhado antes delas sumia (o harness `rota-de-fuga` pegou).
      for (const r of [...(rotasDeFuga ?? [])].sort((x, y) => Number(x.falta) - Number(y.falta))) {
        if (r.pontos.length < 2 || (levelId && r.levelId !== levelId)) continue;
        const pts = r.pontos.map(paraTela);
        const cor = r.falta ? '#dc2626' : '#16a34a';
        ctx.save();
        ctx.strokeStyle = cor;
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 5]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.stroke();
        ctx.setLineDash([]);
        const a = pts[pts.length - 2];
        const b = pts[pts.length - 1];
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        ctx.fillStyle = cor;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - 10 * Math.cos(ang - 0.4), b.y - 10 * Math.sin(ang - 0.4));
        ctx.lineTo(b.x - 10 * Math.cos(ang + 0.4), b.y - 10 * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      for (const q of model.quadras ?? []) {
        meioTom(atenuados.has(q.id));
        if (q.pontos.length < 3 || ocultos.has(q.id)) continue;
        const pts = q.pontos.map(paraTela);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.strokeStyle = selecao.has(q.id) ? COR_SELECIONADA : '#334155';
        ctx.lineWidth = selecao.has(q.id) ? 2.5 : 1.5;
        ctx.setLineDash([10, 5]);
        ctx.stroke();
        ctx.restore();
      }
      meioTom(false);

      for (const l of model.lotes ?? []) {
        meioTom(atenuados.has(l.id));
        if (l.pontos.length < 3 || ocultos.has(l.id)) continue;
        const pts = l.pontos.map(paraTela);
        const selecionado = selecao.has(l.id);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        // Encravado sai em ambar: e o lote que a conferencia vai acusar, e ver
        // isso no desenho vale mais do que le-lo num relatorio depois.
        ctx.fillStyle = l.tipo === 'ENCRAVADO' ? '#fef3c7' : l.tipo === 'REMANESCENTE' ? '#f1f5f9' : '#ffffff';
        ctx.globalAlpha = 0.85;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = selecionado ? COR_SELECIONADA : '#475569';
        ctx.lineWidth = selecionado ? 2.5 : 1.2;
        ctx.stroke();
        ctx.restore();
        if (mostrarRotulos) {
          const c = centroide(l.pontos);
          const t = paraTela(c);
          escreverRotulo(ctx, l.numero, t.x, t.y - 7, '#0f172a', Math.round(12 * fz));
          escreverRotulo(ctx, `${areaEmM2(l.pontos).toFixed(2).replace('.', ',')} m\u00b2`, t.x, t.y + 7, '#475569', Math.round(10 * fz));
        }
      }
      meioTom(false);

      // B2: a PROPOSTA de subdivisão, tracejada e com a área de cada lote.
      if (lotesPropostos && lotesPropostos.length > 0) {
        for (const anel of lotesPropostos) {
          if (anel.length < 3) continue;
          const pts = anel.map(paraTela);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
          ctx.closePath();
          ctx.fillStyle = '#dbeafe';
          ctx.globalAlpha = 0.45;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = COR_PREVIA;
          ctx.setLineDash([8, 5]);
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
          if (mostrarRotulos) {
            const c = centroide(anel);
            const t = paraTela(c);
            escreverRotulo(ctx, `${areaEmM2(anel).toFixed(2).replace('.', ',')} m²`, t.x, t.y, '#1d4ed8', Math.round(10 * fz));
          }
        }
      }

      // A PRÉVIA DA IMPORTAÇÃO (09/12/2026): a faixa da espessura, clara, e o eixo tracejado por cima.
      if (paredesPropostas && paredesPropostas.length > 0) {
        ctx.save();
        for (const w of paredesPropostas) {
          const pa = paraTela(w.a);
          const pb = paraTela(w.b);
          const Lmm = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
          const Lpx = Math.hypot(pb.x - pa.x, pb.y - pa.y);
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.setLineDash([]);
          ctx.strokeStyle = COR_PREVIA;
          ctx.globalAlpha = 0.18;
          ctx.lineWidth = Math.max(2, Lmm > 0 ? (w.espessuraMm * Lpx) / Lmm : 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.setLineDash([6, 4]);
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Previa do loteamento em curso: poligono para quadra/lote/area publica,
      // e a CAIXA da via (nao so o eixo) enquanto se traca a rua -- e a largura
      // que diz se a rua cabe entre as quadras.
      if ((tool === 'quadra' || tool === 'lote' || tool === 'area-publica' || tool === 'area-operacao' || tool === 'bloco') && anelDoLoteamento.length > 0 && cursor) {
        const pts = [...anelDoLoteamento, cursor].map(paraTela);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        if (pts.length >= 3) {
          ctx.fillStyle = tool === 'area-publica' ? FICHA_DA_AREA_PUBLICA.VERDE.cor : tool === 'area-operacao' ? COR_DA_AREA_DE_OPERACAO : tool === 'bloco' ? COR_DO_USO_DO_BLOCO.RESIDENCIAL : '#e2e8f0';
          ctx.globalAlpha = 0.4;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.strokeStyle = COR_PREVIA;
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
        // BLOCO (04/10/2026): cada lado já clicado e o lado em curso com o comprimento, como a ferramenta Terreno.
        if (tool === 'bloco') {
          const mundo = [...anelDoLoteamento, cursor];
          for (let i = 0; i + 1 < mundo.length; i += 1) {
            const a = pts[i];
            const z = pts[i + 1];
            if (Math.hypot(z.x - a.x, z.y - a.y) < MIN_PX_COTA_PAREDE) continue;
            rotuloDoTraco(ctx, metrosDoRotulo(Math.hypot(mundo[i + 1].x - mundo[i].x, mundo[i + 1].y - mundo[i].y)), a, z, 2, COR_PREVIA, pts.length >= 3 ? ladoDeFora(a, z, pts) : 1);
          }
        }
      }
      if (tool === 'via' && eixoEmCurso.length > 0 && cursor) {
        const eixo = [...eixoEmCurso, cursor];
        const faixa = faixaDaVia(eixo, larguraDaVia);
        ctx.save();
        if (faixa.length >= 3) {
          const fp = faixa.map(paraTela);
          ctx.beginPath();
          ctx.moveTo(fp[0].x, fp[0].y);
          for (const q of fp.slice(1)) ctx.lineTo(q.x, q.y);
          ctx.closePath();
          ctx.fillStyle = '#e5e7eb';
          ctx.globalAlpha = 0.5;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        const ep = eixo.map(paraTela);
        ctx.beginPath();
        ctx.moveTo(ep[0].x, ep[0].y);
        for (const q of ep.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.strokeStyle = COR_PREVIA;
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

    if (limitesDoNivel.length > 0) {
      // Durante o traçado quem preenche é a PRÉVIA, que já mostra o lote com o
      // lado em curso. Preencher os dois empilha alpha sobre alpha e produz uma
      // cunha mais escura que não significa nada.
      const tracandoTerreno = tool === 'terreno' && cadeia.length > 0;
      const anel =
        tracandoTerreno || !mostrarPreenchimentoTerreno ? [] : anelDoTerreno(limitesDoNivel);
      if (anel.length >= 3) {
        ctx.fillStyle = COR_TERRENO_FUNDO;
        ctx.beginPath();
        const t0 = paraTela(anel[0]);
        ctx.moveTo(t0.x, t0.y);
        for (const p of anel.slice(1)) {
          const t = paraTela(p);
          ctx.lineTo(t.x, t.y);
        }
        ctx.closePath();
        ctx.fill();
      }

      // ── Curvas de nível ────────────────────────────────────────────────
      //
      // Entre o preenchimento do lote e as divisas: a curva é o CHÃO, e a
      // divisa se lê por cima dele. Mestra mais grossa e com a cota escrita;
      // intermediária fina e mais clara — sem depender só de cor (§10.5 do PRD).
      // ── Declividade e corte/aterro: células pintadas SOB as curvas ─────
      //
      // Uma célula por vez, com o mesmo `paraTela` das curvas: pintar a grade
      // como imagem esticada desalinharia meio pixel a cada zoom.
      const pintarCelulas = (
        grade: GradeDeElevacao,
        corDaCelula: (i: number) => string | null,
      ) => {
        const esp = grade.espacamentoMm;
        for (let l = 0; l + 1 < grade.linhas; l++) {
          for (let c = 0; c + 1 < grade.colunas; c++) {
            const cor = corDaCelula(l * (grade.colunas - 1) + c);
            if (!cor) continue;
            const a = paraTela({ x: grade.origem.x + c * esp, y: grade.origem.y + (l + 1) * esp });
            const b = paraTela({ x: grade.origem.x + (c + 1) * esp, y: grade.origem.y + l * esp });
            ctx.fillStyle = cor;
            ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
          }
        }
      };
      if (hipsometria) {
        ctx.save();
        ctx.globalAlpha = 0.5;
        pintarCelulas(hipsometria.grade, (i) => {
          const k = hipsometria.classeDaCelula[i];
          return k === null ? null : (hipsometria.cores[k] ?? null);
        });
        ctx.restore();
      }
      if (declividade) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        pintarCelulas(declividade.grade, (i) => {
          const f = declividade.faixaDaCelula[i];
          return f === null ? null : FAIXAS_DE_DECLIVIDADE[f].cor;
        });
        ctx.restore();
      }
      if (terraplenagem) {
        ctx.save();
        ctx.globalAlpha = 0.35;
        pintarCelulas(terraplenagem.grade, (i) => {
          const lado = terraplenagem.ladoDaCelula[i];
          // A faixa de talude é a mesma cor, mais fraca: é consequência do
          // platô, não o platô — e o olho precisa separar os dois. A via de
          // serviço é platô (cota do platô), então leva a cor cheia.
          return lado === 'CORTE' || lado === 'VIA_CORTE'
            ? COR_CORTE_TERRA
            : lado === 'ATERRO' || lado === 'VIA_ATERRO'
              ? COR_ATERRO
              : lado === 'TALUDE_CORTE'
                ? COR_TALUDE_CORTE
                : lado === 'TALUDE_ATERRO'
                  ? COR_TALUDE_ATERRO
                  : null;
        });
        ctx.restore();
        // Muros de arrimo (fase 6): traço grosso na aresta e "dentes" curtos
        // para o lado de fora — a convenção de muro de arrimo em planta.
        if (terraplenagem.muros && terraplenagem.muros.length > 0) {
          ctx.save();
          ctx.strokeStyle = COR_MURO;
          ctx.lineCap = 'butt';
          for (const m of terraplenagem.muros) {
            const a = paraTela(m.a);
            const b = paraTela(m.b);
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
            const comp = Math.hypot(b.x - a.x, b.y - a.y);
            if (comp < 8) continue;
            // A normal em tela: o eixo Y da tela é espelhado, então a normal
            // do mundo vai pelo mesmo `paraTela` (diferença de dois pontos).
            const o = paraTela({ x: 0, y: 0 });
            const nt = paraTela({ x: m.normal.x * 1000, y: m.normal.y * 1000 });
            const nl = Math.hypot(nt.x - o.x, nt.y - o.y) || 1;
            const nx = (nt.x - o.x) / nl;
            const ny = (nt.y - o.y) / nl;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (let s = 6; s < comp; s += 12) {
              const t = s / comp;
              const px = a.x + (b.x - a.x) * t;
              const py = a.y + (b.y - a.y) * t;
              ctx.moveTo(px, py);
              ctx.lineTo(px + nx * 7, py + ny * 7);
            }
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Drenagem traçada (fase 6): linha cheia azul-água com setas no sentido
      // do escoamento e o nome no início; a ativa mais grossa; a que não
      // atende ao caimento, vermelha. Não é entidade de kernel.
      if (drenagem && drenagem.linhas.length > 0) {
        ctx.save();
        for (const linha of drenagem.linhas) {
          if (linha.pontos.length < 2) continue;
          const ativa = linha.id === drenagem.ativa;
          const cor = drenagem.atende[linha.id] === false ? COR_DRENAGEM_FALHA : COR_DRENAGEM;
          const pts = linha.pontos.map(paraTela);
          ctx.strokeStyle = cor;
          ctx.fillStyle = cor;
          ctx.globalAlpha = ativa || drenagem.ativa === null ? 1 : 0.6;
          ctx.lineWidth = ativa ? 2.5 : 1.75;
          ctx.setLineDash(linha.tipo === 'TUBO' ? [10, 4] : []);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (const t of pts.slice(1)) ctx.lineTo(t.x, t.y);
          ctx.stroke();
          ctx.setLineDash([]);
          // Uma seta por trecho, no meio, apontando para onde a água vai.
          for (let i = 0; i + 1 < pts.length; i++) {
            const p = pts[i];
            const q = pts[i + 1];
            const comp = Math.hypot(q.x - p.x, q.y - p.y);
            if (comp < 14) continue;
            const ux = (q.x - p.x) / comp;
            const uy = (q.y - p.y) / comp;
            const mx = (p.x + q.x) / 2;
            const my = (p.y + q.y) / 2;
            ctx.beginPath();
            ctx.moveTo(mx + ux * 5, my + uy * 5);
            ctx.lineTo(mx - ux * 4 - uy * 4, my - uy * 4 + ux * 4);
            ctx.lineTo(mx - ux * 4 + uy * 4, my - uy * 4 - ux * 4);
            ctx.closePath();
            ctx.fill();
          }
          // O deságue: círculo vazado no último ponto.
          const fim = pts[pts.length - 1];
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(fim.x, fim.y, 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.font = `${ativa ? 'bold ' : ''}${Math.round(10 * fz)}px sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(linha.nome, pts[0].x + 6, pts[0].y - 4);
        }
        ctx.restore();
      }

      if (curvasDeNivel.length > 0) {
        ctx.save();
        const tracarCurva = (c: CurvaDeNivel, i: number) => {
          if (c.pontos.length < 2) return;
          const destacada = curvaEmDestaque?.indice === i;
          const sobOMouse = !destacada && curvaSobOMouse === i;
          ctx.strokeStyle = destacada
            ? COR_SELECIONADA
            : corDaCurva
              ? corDaCurva(c.cotaM)
              : sobOMouse
                ? COR_CURVA_SOB_O_MOUSE
                : COR_CURVA_DE_NIVEL;
          // Colorida pela cota, a curva é a informação: sai cheia, como no
          // Contour Map Creator (traço 2, sem transparência).
          ctx.lineWidth = destacada || sobOMouse ? 2.6 : corDaCurva ? (c.mestra ? 2 : 1.4) : c.mestra ? 1.6 : 0.8;
          ctx.globalAlpha = destacada || sobOMouse || corDaCurva ? 1 : c.mestra ? 0.9 : 0.55;
          ctx.beginPath();
          const p0 = paraTela(c.pontos[0]);
          ctx.moveTo(p0.x, p0.y);
          for (const p of c.pontos.slice(1)) {
            const q = paraTela(p);
            ctx.lineTo(q.x, q.y);
          }
          ctx.stroke();
        };
        // A curva sob o mouse por ÚLTIMO, por cima das vizinhas.
        curvasDeNivel.forEach((c, i) => {
          if (i !== curvaSobOMouse) tracarCurva(c, i);
        });
        if (curvaSobOMouse !== null && curvasDeNivel[curvaSobOMouse]) tracarCurva(curvasDeNivel[curvaSobOMouse], curvaSobOMouse);
        ctx.globalAlpha = 1;

        // O rótulo da curva clicada: cota e comprimento, no ponto do clique.
        const cd = curvaEmDestaque ? curvasDeNivel[curvaEmDestaque.indice] : undefined;
        if (cd && curvaEmDestaque) {
          const t = paraTela(curvaEmDestaque.ponto);
          const texto = `${formatarCotaM(cd.cotaM)} m · ${comprimentoDaCurvaM(cd).toFixed(1).replace('.', ',')} m`;
          ctx.font = `${Math.round(11 * fz)}px sans-serif`;
          const w = ctx.measureText(texto).width + 10;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
          ctx.strokeStyle = COR_SELECIONADA;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(t.x + 8, t.y - 22, w, 18, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = COR_SELECIONADA;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(texto, t.x + 13, t.y - 13);
        }
        ctx.font = `${Math.round(10 * fz)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const c of curvasDeNivel) {
          if (!c.mestra || c.pontos.length < 2) continue;
          const m = paraTela(c.pontos[Math.floor(c.pontos.length / 2)]);
          const texto = formatarCotaM(c.cotaM);
          // Halo branco: a cota precisa ler sobre o preenchimento do lote e das
          // salas, e sobre a planta de fundo.
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.strokeText(texto, m.x, m.y);
          ctx.fillStyle = corDaCurva ? corDaCurva(c.cotaM) : COR_CURVA_DE_NIVEL;
          ctx.fillText(texto, m.x, m.y);
        }
        ctx.restore();
      }

      // O platô em uso (25/11/2026): por cima das curvas, para não sumir no meio delas.
      if (platoNaPlanta && platoNaPlanta.anel.length >= 3) {
        ctx.save();
        const cantos = platoNaPlanta.anel.map(paraTela);
        ctx.beginPath();
        cantos.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
        ctx.closePath();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = COR_PLATO;
        ctx.setLineDash([]);
        ctx.stroke();
        // As bolinhas do 3D: branco com aro azul, pequenas.
        ctx.lineWidth = 1.5;
        for (const c of cantos) {
          ctx.beginPath();
          ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.stroke();
        }
        // A cota no meio da caixa do contorno, com halo branco (como as cotas das curvas).
        const xs = cantos.map((c) => c.x);
        const ys = cantos.map((c) => c.y);
        const meio = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
        ctx.font = `600 ${Math.round(12 * fz)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.strokeText(platoNaPlanta.texto, meio.x, meio.y);
        ctx.fillStyle = COR_PLATO;
        ctx.fillText(platoNaPlanta.texto, meio.x, meio.y);
        ctx.restore();
      }

      // Nós da grade (fase 12, "plot sampling points"): um pontinho por nó
      // amostrado, na cor da cota — mostra ONDE a fonte foi lida.
      if (nosDaGrade) {
        ctx.save();
        const { origem, espacamentoMm: esp, colunas, linhas, cotasM } = nosDaGrade.grade;
        const r = Math.max(1.2, Math.min(3, (esp * vista.escala) / 6));
        for (let l = 0; l < linhas; l++) {
          for (let c = 0; c < colunas; c++) {
            const cota = cotasM[l * colunas + c];
            if (cota === null) continue;
            const t = paraTela({ x: origem.x + c * esp, y: origem.y + l * esp });
            ctx.fillStyle = nosDaGrade.cor(cota);
            ctx.beginPath();
            ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Pontos cotados: cruz + cota. É o que o usuário está digitando no
      // painel, e sem ver onde cada ponto cai ele não tem como conferir.
      if (pontosCotados.length > 0) {
        ctx.save();
        ctx.strokeStyle = COR_PONTO_COTADO;
        ctx.fillStyle = COR_PONTO_COTADO;
        ctx.lineWidth = 1.2;
        ctx.font = `${Math.round(10 * fz)}px sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        for (const p of pontosCotados) {
          const q = paraTela(p);
          ctx.beginPath();
          ctx.moveTo(q.x - 5, q.y);
          ctx.lineTo(q.x + 5, q.y);
          ctx.moveTo(q.x, q.y - 5);
          ctx.lineTo(q.x, q.y + 5);
          ctx.stroke();
          ctx.fillText(formatarCotaM(p.cotaM), q.x + 6, q.y - 3);
          // A2: o nome do ponto, embaixo — só com zoom, senão 500 nomes viram mancha.
          if (p.nome && vista.escala > 0.03) {
            ctx.save();
            ctx.globalAlpha = 0.7;
            ctx.textBaseline = 'top';
            ctx.fillText(p.nome, q.x + 6, q.y + 2);
            ctx.restore();
          }
        }
        ctx.restore();
      }

      // FEIÇÕES DO LEVANTAMENTO (A2): as linhas na cor e traço da feição, e
      // as marcas pontuais com o símbolo — sobre os pontos, sob os eixos.
      if (feicoesDoLevantamento) {
        ctx.save();
        for (const l of feicoesDoLevantamento.linhas) {
          if (l.pontos.length < 2) continue;
          const pts = l.pontos.map(paraTela);
          ctx.strokeStyle = l.cor;
          ctx.lineWidth = 1.75;
          ctx.setLineDash([...l.traco]);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (const t of pts.slice(1)) ctx.lineTo(t.x, t.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        for (const m of feicoesDoLevantamento.marcas) {
          const q = paraTela(m);
          ctx.strokeStyle = m.cor;
          ctx.fillStyle = m.cor;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          if (m.simbolo === 'CIRCULO') ctx.arc(q.x, q.y, 4.5, 0, Math.PI * 2);
          else if (m.simbolo === 'QUADRADO') ctx.rect(q.x - 4, q.y - 4, 8, 8);
          else if (m.simbolo === 'TRIANGULO') {
            ctx.moveTo(q.x, q.y - 5);
            ctx.lineTo(q.x + 5, q.y + 4);
            ctx.lineTo(q.x - 5, q.y + 4);
            ctx.closePath();
          } else if (m.simbolo === 'ARVORE') {
            ctx.arc(q.x, q.y, 7, 0, Math.PI * 2);
            ctx.moveTo(q.x + 2, q.y);
            ctx.arc(q.x, q.y, 2, 0, Math.PI * 2);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // EIXOS DE PROJETO das vias (C2): linha cheia em âmbar, um traço curto
      // transversal por estaca (as inteiras mais longas, com o nome), e o nome
      // da via no início. Não são entidades de kernel — apagam-se pela gaveta.
      if (eixosDeVia && eixosDeVia.linhas.length > 0) {
        ctx.save();
        for (const via of eixosDeVia.linhas) {
          if (via.pontos.length < 2) continue;
          const ativa = via.id === eixosDeVia.ativa;
          const pts = via.pontos.map(paraTela);
          ctx.strokeStyle = COR_EIXO_DE_VIA;
          ctx.fillStyle = COR_EIXO_DE_VIA;
          ctx.globalAlpha = ativa || eixosDeVia.ativa === null ? 1 : 0.55;
          ctx.lineWidth = ativa ? 2.5 : 1.75;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (const t of pts.slice(1)) ctx.lineTo(t.x, t.y);
          ctx.stroke();
          ctx.font = `${Math.round(9 * fz)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          for (const e of via.estacas) {
            const t = paraTela({ x: e.x, y: e.y });
            const az = (e.azimuteDeg * Math.PI) / 180;
            // transversal em tela: o Y da tela cresce para baixo, então a direita do azimute é (cos, +sen)
            const nx = Math.cos(az);
            const ny = Math.sin(az);
            const meio = e.inteira ? 6 : 3.5;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(t.x - nx * meio, t.y - ny * meio);
            ctx.lineTo(t.x + nx * meio, t.y + ny * meio);
            ctx.stroke();
            if (e.inteira && vista.escala > 0.004) ctx.fillText(e.nome.replace('+0,00', ''), t.x + nx * (meio + 8), t.y + ny * (meio + 8) + 4);
          }
          ctx.font = `${ativa ? 'bold ' : ''}${Math.round(10 * fz)}px sans-serif`;
          ctx.textAlign = 'left';
          ctx.fillText(via.nome, pts[0].x + 6, pts[0].y - 4);
        }
        ctx.restore();
      }

      // As linhas desenhadas do PERFIL (fases 4/5): tracejadas em roxo, um
      // ponto por vértice e o rótulo numerado no início; a ativa sai mais
      // grossa. Não são entidades de kernel — não se selecionam nem se movem;
      // apagam-se pelo painel.
      if (linhasDoPerfil && linhasDoPerfil.length > 0) {
        ctx.save();
        linhasDoPerfil.forEach((linha, indice) => {
          if (linha.length < 2) return;
          const ativa = indice === linhaDoPerfilAtiva;
          const pts = linha.map(paraTela);
          ctx.strokeStyle = COR_PERFIL;
          ctx.globalAlpha = ativa || linhaDoPerfilAtiva === null ? 1 : 0.55;
          ctx.lineWidth = ativa ? 2.5 : 1.5;
          ctx.setLineDash([8, 4]);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (const t of pts.slice(1)) ctx.lineTo(t.x, t.y);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = COR_PERFIL;
          for (const t of pts) {
            ctx.beginPath();
            ctx.arc(t.x, t.y, ativa ? 3.5 : 3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.font = `${ativa ? 'bold ' : ''}${Math.round(10 * fz)}px sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(linhasDoPerfil.length > 1 ? `Perfil ${indice + 1}` : 'Perfil', pts[0].x + 6, pts[0].y - 4);
        });
        ctx.restore();
      }

      // SUB-REGIÕES DO TERRENO (P2.19): o chão do lote — cor do material, trama
      // leve, contorno; nome e área quando cabem. Sob as faixas e as divisas.
      for (const s of subRegioes) {
        meioTom(atenuados.has(s.id));
        if (s.pontos.length < 3 || ocultos.has(s.id)) continue;
        const ficha = FICHA_DO_MATERIAL_DE_SUB_REGIAO[s.material];
        const pts = s.pontos.map(paraTela);
        const selecionada = selecao.has(s.id);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        ctx.fillStyle = ficha.cor;
        ctx.globalAlpha = 0.8;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.clip();
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        const y0 = Math.min(...ys);
        const y1 = Math.max(...ys);
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
        ctx.fillStyle = 'rgba(71, 85, 105, 0.45)';
        ctx.lineWidth = 0.8;
        const passo = Math.max(8, 500 * vista.escala);
        if (ficha.hachura === 'PONTOS') {
          for (let x = x0; x <= x1; x += passo) for (let y = y0; y <= y1; y += passo) { ctx.beginPath(); ctx.arc(x + ((Math.round(y / passo) % 2) * passo) / 2, y, 1, 0, Math.PI * 2); ctx.fill(); }
        } else if (ficha.hachura === 'GRADE') {
          for (let x = x0; x <= x1; x += passo) { ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); }
          for (let y = y0; y <= y1; y += passo) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
        } else if (ficha.hachura === 'DIAGONAL') {
          for (let d = x0 - (y1 - y0); d < x1; d += passo) { ctx.beginPath(); ctx.moveTo(d, y1); ctx.lineTo(d + (y1 - y0), y0); ctx.stroke(); }
        } else if (ficha.hachura === 'ONDAS') {
          for (let y = y0 + passo / 2; y <= y1; y += passo) { ctx.beginPath(); for (let x = x0; x <= x1; x += 4) ctx.lineTo(x, y + Math.sin(x / 6) * 2); ctx.stroke(); }
        }
        ctx.restore();
        ctx.strokeStyle = selecionada ? COR_SELECIONADA : 'rgba(71, 85, 105, 0.7)';
        ctx.lineWidth = selecionada ? 2 : 1;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        ctx.stroke();
        if (x1 - x0 >= 60 && y1 - y0 >= 24) {
          const cx = (x0 + x1) / 2;
          const cy = (y0 + y1) / 2;
          const area = Math.abs(polygonArea(s.pontos)) / 1e6;
          escreverRotulo(ctx, s.nome || ficha.rotulo, cx, cy - 7, '#334155', Math.round(11 * fz));
          escreverRotulo(ctx, `${area.toFixed(2).replace('.', ',')} m²${ficha.permeavel ? ' · permeável' : ''}`, cx, cy + 7, '#475569', Math.round(10 * fz));
        }
      }
      meioTom(false);
      // Prévia da sub-região em curso.
      if (tool === 'subregiao' && anelSubRegiao.length > 0 && cursor) {
        const ficha = FICHA_DO_MATERIAL_DE_SUB_REGIAO[materialDaSubRegiao];
        const pts = [...anelSubRegiao, cursor].map(paraTela);
        ctx.save();
        ctx.fillStyle = ficha.cor;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        if (pts.length >= 3) ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = COR_PREVIA;
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // FAIXAS RESTRITAS (E3.1): a faixa hachurada, ANTES das linhas, para a
      // linha da restrição ficar por cima. O rótulo no meio da faixa.
      for (const f of faixasRestritas) {
        if (f.anel.length < 3) continue;
        const pts = f.anel.map(paraTela);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        ctx.fillStyle = COR_RESTRICAO_FUNDO;
        ctx.fill();
        ctx.clip();
        ctx.strokeStyle = COR_RESTRICAO;
        ctx.lineWidth = 1;
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        const x0 = Math.min(...xs);
        const x1 = Math.max(...xs);
        const y0 = Math.min(...ys);
        const y1 = Math.max(...ys);
        for (let d = x0 - (y1 - y0); d < x1; d += 12) {
          ctx.beginPath();
          ctx.moveTo(d, y1);
          ctx.lineTo(d + (y1 - y0), y0);
          ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = COR_RESTRICAO;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const q of pts.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        if (x1 - x0 >= 40) {
          ctx.font = `600 ${Math.round(9 * fz)}px ui-sans-serif, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = COR_RESTRICAO;
          ctx.fillText(f.rotulo, (x0 + x1) / 2, (y0 + y1) / 2);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
        }
      }

      // O anel do lote em tela: é por ele que o rótulo de cada lado escolhe o lado de FORA (04/10/2026).
      const anelDoLoteNoNivel = anelDoTerreno(limitesDoNivel);
      const anelDoLoteTela = anelDoLoteNoNivel.length >= 3 ? anelDoLoteNoNivel.map(paraTela) : null;
      for (const b of limitesDoNivel) {
        meioTom(atenuados.has(b.id));
        const a = paraTela(b.a);
        const z = paraTela(b.b);
        const selecionado = selecao.has(b.id);
        const destacado = b.id === limiteEmDestaque;
        ctx.strokeStyle = selecionado
          ? COR_SELECIONADA
          : b.kind === 'TERRENO'
            ? COR_TERRENO
            : b.kind === 'RESTRICAO'
              ? COR_RESTRICAO
              : COR_DIVISA;
        // Destaque engrossa sem trocar a cor: cor é o que distingue TERRENO de
        // DIVISA de selecionado, e pintar o destaque por cima dela apagaria a
        // informação em vez de somar.
        ctx.lineWidth = selecionado ? 2.5 : destacado ? 4 : 1.5;
        ctx.setLineDash([10, 5]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(z.x, z.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Cota de cada divisa, no MESMO botão "Medidas" das paredes. É a medida
        // que se confere contra o memorial descritivo, e ela não pode depender
        // de outro controle que ninguém liga.
        //
        // O PAPEL vai junto da cota, na mesma etiqueta: é o par que se lê contra
        // a escritura ("frente 12,00 m"). Divisa sem papel não ganha rótulo
        // nenhum — inventar um para o que ninguém classificou faria a tela
        // afirmar algo que o modelo não guarda.
        //
        // 04/10/2026: o rótulo do lado do LOTE cai por FORA do lote. As cotas do lote e da massa propriamente ditas
        // são as cadeias por fora da divisa, logo abaixo.
        const compPx = Math.hypot(z.x - a.x, z.y - a.y);
        if (mostrarMedidasParedes && compPx >= MIN_PX_COTA_PAREDE) {
          const mm = Math.round(Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y));
          const medida = `${(mm / 1000).toFixed(2).replace('.', ',')} m`;
          const papel = b.papel ? ROTULO_CURTO_DO_PAPEL[b.papel] : null;
          rotuloDoTraco(
            ctx,
            papel ? `${papel} ${medida}` : medida,
            a,
            z,
            2,
            selecionado ? COR_SELECIONADA : COR_TERRENO,
            b.kind === 'TERRENO' ? ladoDeFora(a, z, anelDoLoteTela) : 1,
          );
        }
      }
      meioTom(false);

      // Alças da divisa selecionada, pela mesma convenção da parede: só na que
      // está SOZINHA na seleção, e desenhadas — ponta arrastável sem marca é
      // ação que ninguém encontra.
      const limiteParaAlca = limitesDoNivel.find((b) => b.id === unicoSelecionado);
      if (limiteParaAlca && !movendoLimite && !movendoSelecao) {
        for (const extremo of [limiteParaAlca.a, limiteParaAlca.b]) {
          const t = paraTela(extremo);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = COR_SELECIONADA;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.rect(t.x - 4, t.y - 4, 8, 8);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // COTAS DO LOTE E DA MASSA (04/10/2026) — *"as medidas devem estar nas laterais externas da planta e não dentro
    // da planta. veja exemplo de uma planta baixa"*. Por FORA da divisa, como na prancha: perto do lote, o lado
    // repartido pelo que está implantado (afastamento | bloco | afastamento — e o contorno das paredes, quando as
    // cadeias delas estão ligadas); mais para fora, o total do lado. Nada escrito dentro do lote. Sem lote fechado,
    // a cota vai em volta do próprio bloco. Fora do `if (limitesDoNivel.length > 0)`: bloco sem lote também é cotado.
    if (mostrarMedidasLoteMassa) {
      const blocosDoNivel = (model.blocos ?? [])
        .filter((bl) => bl.pontos.length >= 3 && !ocultos.has(bl.id) && (!levelId || bl.levelId === levelId))
        .map((bl) => {
          const dMov = selecao.has(bl.id) && movendoSelecao ? movendoSelecao.delta : null;
          return dMov ? bl.pontos.map((q) => ({ x: q.x + dMov.x, y: q.y + dMov.y })) : bl.pontos;
        });
      // A conta é a mesma da exportação (`cadeiasDoContorno`); a chamada nasce NA divisa (face 0).
      ctx.save();
      ctx.lineWidth = 1;
      // Os DETALHES do lote também repartem (08/10/2026): o envelope recuado — só quando está à vista, a cota não
      // aponta para o que não se desenha —, as faixas de restrição e as divisas internas.
      const envelopeVisivel = mostrarEnvelope ? (envelopePecas?.length ? envelopePecas : envelope.length >= 3 ? [envelope] : []) : [];
      const subRegioesNaCota = cotasSubRegioes ? subRegioes.filter((s) => s.pontos.length >= 3 && !ocultos.has(s.id)).map((s) => s.pontos) : [];
      const detalhes = detalhesDoLote(limitesDoNivel, envelopeVisivel, subRegioesNaCota);
      // ALÉM DAS COTAS DA EDIFICAÇÃO (10/10/2026): com a parede perto da divisa, as cadeias dela atravessam a divisa;
      // a do lote começa além do que elas já ocupam (`alcanceAlemDoLado`), com 6 px de respiro.
      const dasParedes = [...pontosDasCotas];
      for (const c of cadeiasDoContorno(anelDoLoteFechado(limitesDoNivel), blocosDoNivel, cadeiasDeCota, detalhes)) {
        const a = paraTela(c.lado.a);
        const b = paraTela(c.lado.b);
        const comprimento = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const fora = paraTela(pontoDaCota(c.lado, 0, 1000) as Point);
        const cn = Math.hypot(fora.x - a.x, fora.y - a.y) || 1;
        const alcance = alcanceAlemDoLado(dasParedes, {
          a,
          u: { x: (b.x - a.x) / comprimento, y: (b.y - a.y) / comprimento },
          n: { x: (fora.x - a.x) / cn, y: (fora.y - a.y) / cn },
          comprimento,
        });
        const extraMm = deslocamentoDaCadeiaDoLote(alcance, 6, 10) / vista.escala;
        const desenhadas: { segmentos: { de: number; ate: number }[]; nivel: number }[] = [];
        if (c.parcial.length > 0) desenhadas.push({ segmentos: desenharCadeia(c.lado, c.parcial, 1, 1, extraMm), nivel: 1 });
        const nivelDoTotal = c.parcial.length > 0 ? 2 : 1;
        desenhadas.push({ segmentos: desenharCadeia(c.lado, [c.total], nivelDoTotal, 1, extraMm), nivel: nivelDoTotal });
        desenharChamadas(c.lado, 0, desenhadas, extraMm);
      }
      ctx.restore();
    }

    regiaoEmMeioTom = false;
    meioTom(false);

    // ── Estrutura ────────────────────────────────────────────────────────────
    //
    // DEPOIS das paredes e dos limites, e antes do envelope: o concreto está
    // cortado no plano e aparece por cima da alvenaria, que é a hierarquia de
    // leitura de uma planta de fôrmas. A LAJE sai primeiro dentro do bloco —
    // ela cobre uma área grande e, desenhada por último, apagaria os pilares
    // que estão dentro dela.
    if (estruturasDoNivel.length > 0) {
      const ordenadas = [...estruturasDoNivel].sort((a, b) => {
        const peso = (s: Structural) => (s.kind === 'LAJE' ? 0 : s.baseMm < 0 ? 1 : 2);
        return peso(a) - peso(b);
      });

      for (const s of ordenadas) {
        meioTom(atenuados.has(s.id));
        const forma = FORMA_ESTRUTURAL[s.kind];
        const selecionado = selecao.has(s.id);
        // Abaixo do piso = oculto em planta. É convenção de prancha, não
        // enfeite: sem ela, o bloco de coroamento e o pilar que ele sustenta
        // ficam indistinguíveis, e eles se sobrepõem quase sempre.
        const enterrada = s.baseMm < 0;

        const faseDaPeca = fases?.get(s.id);
        const traco = selecionado
          ? COR_SELECIONADA
          : faseDaPeca && faseDaPeca !== 'NOVO'
            ? COR_DA_FASE[faseDaPeca].traco
            : enterrada
              ? COR_FUNDACAO
              : COR_ESTRUTURA;
        const preenchimento =
          s.kind === 'LAJE'
            ? COR_LAJE_FUNDO
            : enterrada
              ? COR_FUNDACAO_FUNDO
              : COR_ESTRUTURA_FUNDO;

        ctx.fillStyle = preenchimento;
        ctx.strokeStyle = traco;
        ctx.lineWidth = selecionado ? 2.5 : 1.5;
        ctx.setLineDash(enterrada ? [6, 4] : []);

        if (s.circular && forma === 'PONTO') {
          // Círculo de verdade, não o quadrado que `contornoEmPlanta` devolve:
          // ali o polígono é o contrato, aqui o que se vê tem de ser a peça.
          const c = paraTela(s.pontos[0]);
          const raioPx = (s.larguraMm / 2) * vista.escala;
          ctx.beginPath();
          ctx.arc(c.x, c.y, Math.max(1, raioPx), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          const anel = contornoEmPlanta(s).map(paraTela);
          ctx.beginPath();
          ctx.moveTo(anel[0].x, anel[0].y);
          for (const p of anel.slice(1)) ctx.lineTo(p.x, p.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // O RÓTULO ("P1", "V3") no centro da peça, sob o mesmo botão "Medidas"
        // das paredes e das divisas. É o número que se confere contra a prancha
        // do calculista, e ele não pode depender de um controle próprio que
        // ninguém liga.
        if (s.rotulo && mostrarMedidasParedes) {
          const anel = contornoEmPlanta(s);
          const cx = anel.reduce((t, p) => t + p.x, 0) / anel.length;
          const cy = anel.reduce((t, p) => t + p.y, 0) / anel.length;
          const t = paraTela({ x: cx, y: cy });
          // Só quando a peça tem tamanho de tela para caber o texto — a mesma
          // razão de `MIN_PX_COTA_PAREDE` existir para a cota da parede.
          const larguraPx = s.larguraMm * vista.escala;
          if (larguraPx >= MIN_PX_COTA_PAREDE) {
            ctx.fillStyle = selecionado ? COR_SELECIONADA : '#ffffff';
            ctx.font = `600 ${Math.round(10 * fz)}px ui-sans-serif, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(s.rotulo, t.x, t.y);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
          }
        }
      }
      meioTom(false);

      // Alças da peça selecionada — mesma convenção da parede e da divisa: só na
      // que está SOZINHA na seleção, e desenhadas, porque vértice arrastável sem
      // marca é ação que ninguém encontra.
      const paraAlca = estruturasDoNivel.find((s) => s.id === unicoSelecionado);
      if (paraAlca && !movendoEstrutura && !movendoSelecao) {
        const conexao = pontosDeConexaoEstrutural(paraAlca);

        // OS CANTOS, primeiro e por baixo: são ponto de ENCAIXE, não alça. A
        // forma diz isso sem legenda — círculo pequeno e vazado, contra o
        // quadrado cheio da alça. Fossem o mesmo desenho, o usuário arrastaria
        // o canto esperando esticar a peça, e o kernel só sabe mover o EIXO
        // (mover um canto de viga não define nada: a largura sairia do nada).
        for (const c of conexao.cantos) {
          const t = paraTela(c);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = COR_SELECIONADA;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(t.x, t.y, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        for (const p of paraAlca.pontos) {
          const t = paraTela(p);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = COR_SELECIONADA;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.rect(t.x - 4, t.y - 4, 8, 8);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // ── Telhado ──────────────────────────────────────────────────────────────
    //
    // Depois do concreto: a cobertura é o que está mais ALTO, e desenhada por
    // cima se lê como o que passa por cima de tudo. SEM PREENCHIMENTO, de
    // propósito: uma água cobre a casa inteira, e um fundo — mesmo leve —
    // apagaria a leitura de ambientes e paredes, que é a razão de a planta
    // baixa existir. Fica o contorno, a seta de caimento e o rótulo da
    // inclinação; o volume é assunto do 3D e das elevações.
    for (const r of aguasDoNivel) {
      meioTom(atenuados.has(r.id));
      const selecionado = selecao.has(r.id);
      const cor = selecionado ? COR_SELECIONADA : COR_TELHADO;
      const anel = r.pontos.map(paraTela);
      ctx.strokeStyle = cor;
      ctx.lineWidth = selecionado ? 2.5 : 1.5;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(anel[0].x, anel[0].y);
      for (const p of anel.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.stroke();

      // A SETA DE CAIMENTO: do miolo em direção ao beiral. É a única coisa no
      // desenho que diz para que lado a água escorre — sem ela, duas águas
      // espelhadas são indistinguíveis em planta. Para o beiral = CONTRA a
      // normal interna; o Y de tela é invertido, daí o sinal em cada eixo.
      const plano = planoDaAgua(r);
      const cx = r.pontos.reduce((t, p) => t + p.x, 0) / r.pontos.length;
      const cy = r.pontos.reduce((t, p) => t + p.y, 0) / r.pontos.length;
      const c = paraTela({ x: cx, y: cy });
      const dx = -plano.n.x;
      const dy = plano.n.y;
      const compPx = 28;
      const ponta = { x: c.x + dx * compPx, y: c.y + dy * compPx };
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(ponta.x, ponta.y);
      ctx.stroke();
      ctx.fillStyle = cor;
      ctx.beginPath();
      ctx.moveTo(ponta.x, ponta.y);
      ctx.lineTo(ponta.x - dx * 7 + dy * 4, ponta.y - dy * 7 - dx * 4);
      ctx.lineTo(ponta.x - dx * 7 - dy * 4, ponta.y - dy * 7 + dx * 4);
      ctx.closePath();
      ctx.fill();

      // O "30%" atrás da seta: a única propriedade da água que a planta mostra,
      // e a que mais se confere contra a prancha.
      ctx.font = `600 ${Math.round(10 * fz)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${r.inclinacaoPct}%`, c.x - dx * 14, c.y - dy * 14);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
    meioTom(false);

    // ── ESCADA E RAMPA ──────────────────────────────────────────────────────
    //
    // O simbolo de prancha: a pegada, um traco por espelho, a seta de subida e
    // a QUEBRA a 45 graus. A quebra existe porque a planta baixa e um corte a
    // 1,50 m do piso: acima dessa altura o lance nao aparece, e desenha-lo
    // inteiro seria desenhar o que a planta nao mostra. Aqui os degraus acima
    // do plano saem tracejados, que e a convencao para o que esta acima do
    // corte. A rampa nao tem espelho nem quebra: contorno, seta e o rotulo.
    // ── INSTALAÇÕES ────────────────────────────────────────────────────────
    //
    // Traço fino na cor da disciplina — cor é o único jeito de distinguir quatro
    // redes sobrepostas, e o traço é FINO de propósito: o cano não é elemento
    // construtivo, e desenhá-lo com o peso de uma parede faria a planta parecer
    // um projeto hidráulico onde ela é uma planta baixa.
    //
    // ⚠️ A PRUMADA vira um CÍRCULO, e não um traço de comprimento zero. As duas
    // pontas estão no mesmo lugar em planta: desenhada como linha, ela sumiria
    // da tela — e o trecho que sobe pela parede é o mais comum de uma
    // instalação. O círculo é a convenção de projeto para o tubo que atravessa
    // o plano do desenho.
    // ── SOBREPOSTOS: a leve curva (14/09/2026) ─────────────────────────────
    //
    // Dois eletrodutos pela mesma reta viravam um traço só, e a contagem de
    // condutores de um cobria a do outro (relato com print). A convenção da
    // prancha é o arco leve nos repetidos, cada um para um lado. É desenho:
    // o trecho continua reto no modelo e no 3D, e o ACERTO DO CLIQUE segue o
    // traço desenhado (`geometriaDesenhada`). Desde 24/10/2026 ("Curvas, como
    // no seu print") todo eletroduto elétrico fora da parede tem o arco base
    // (flecha de 12 % do comprimento, teto de 300 mm) e o nível dos sobrepostos
    // soma-se a ele (7 px no meio por nível, em tela) — o do mesmo grupo usa a
    // flecha do mais longo, para não se cruzarem.
    // ── OS TEXTOS DA PLANTA, SEM COLISÃO (22/10/2026) ────────────────────────
    //
    // Pedido com dois prints da planta Garden, elétrica ligada: *"Veja a total confusão de
    // sobreposicões de testos e componentes."* Cada texto saía a uma distância FIXA do próprio
    // símbolo — "Luz teto · C3", o "-20-" e o "600 VA" da tomada, o "N cond." do trecho cheio, o
    // Ø — sem olhar o vizinho. Agora os laços dos trechos e dos pontos só DESENHAM os símbolos e
    // ANOTAM os textos aqui; um passe único, depois dos pontos, posiciona todos juntos
    // (`posicionarAnotacoes`: prioridade, colado quando há lugar, linha de chamada quando não há —
    // decisão do usuário) e escreve.
    //
    // Afastado (abaixo do zoom de trabalho) o texto não encolhe e a planta encolhe: não há papel
    // para o Ø, o "N cond." e a seção, que se leem de perto. Eles saem; o circuito, a pendência, a
    // potência, a instrução e o número do trecho ficam.
    const longeDemais = vista.escala < ESCALA_DE_ANOTACAO_PX_MM;
    const anotacoesDaPlanta: (AnotacaoAPosicionar & { linhas: { texto: string; fonte: string; px: number; cor: string; largura: number; altura: number }[]; centrar: boolean; atenuada: boolean })[] = [];
    const obstaculosDasAnotacoes: ObstaculoNaTela[] = [];
    const segmentosDasAnotacoes: SegmentoNaTela[] = [];
    const anotar = (a: {
      id: string;
      donoId: string;
      ancora: CaixaNaTela;
      prioridade: number;
      linhas: { texto: string; px: number; peso?: string; cor: string; altura?: number }[];
      /** Os cantos superiores esquerdos preferidos, dada a largura e a altura do bloco medido. */
      preferidas?: (w: number, h: number) => PontoNaTela[];
      centrar?: boolean;
      atenuada: boolean;
      /** A sigla das peças tipadas (hidráulica, climatização): não some no zoom do lote. */
      naoEletrica?: boolean;
    }) => {
      if (longeDemais && a.prioridade >= PRIORIDADE_DA_ANOTACAO.DETALHE) return;
      if (vista.escala < ESCALA_MINIMA_DA_CHAMADA_PX_MM && !a.naoEletrica) return;
      const linhas = a.linhas.map((l) => {
        const fonte = `${l.peso ? `${l.peso} ` : ''}${Math.round(l.px)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.font = fonte;
        return { texto: l.texto, fonte, px: Math.round(l.px), cor: l.cor, largura: ctx.measureText(l.texto).width, altura: l.altura ?? Math.round(l.px) };
      });
      const largura = Math.max(...linhas.map((l) => l.largura));
      const altura = linhas.reduce((s, l) => s + l.altura, 0);
      anotacoesDaPlanta.push({
        id: a.id,
        donoId: a.donoId,
        largura,
        altura,
        ancora: a.ancora,
        prioridade: a.prioridade,
        preferidas: a.preferidas?.(largura, altura),
        linhas,
        centrar: a.centrar ?? false,
        atenuada: a.atenuada,
      });
    };
    /** A caixa de um conjunto de pontos de tela. */
    const caixaDosPontos = (pts: { x: number; y: number }[], folga = 0): CaixaNaTela => ({
      x0: Math.min(...pts.map((p) => p.x)) - folga,
      y0: Math.min(...pts.map((p) => p.y)) - folga,
      x1: Math.max(...pts.map((p) => p.x)) + folga,
      y1: Math.max(...pts.map((p) => p.y)) + folga,
    });
    const caixaDoCirculo = (c: { x: number; y: number }, r: number): CaixaNaTela => ({ x0: c.x - r, y0: c.y - r, x1: c.x + r, y1: c.y + r });

    const { desvios, entradas, flechas } = desenhoDosTrechos;
    for (const t of trechosDoNivel) {
      meioTom(atenuados.has(t.id));
      const selecionado = selecao.has(t.id);
      const entrada = entradas.get(t.id);
      const aMundo = entrada?.a ?? t.a;
      const bMundo = entrada?.b ?? t.b;
      const p = paraTela(aMundo);
      const q = paraTela(bMundo);
      // O ARCO (24/10/2026, "Curvas, como no seu print"): o trecho elétrico é desenhado em arco, e os
      // sobrepostos somam o deslocamento ao arco base. A MESMA conta do acerto do clique
      // (`geometriaDesenhada`): o que se vê é o que se pega. A curva é afim — levar o controle e o
      // meio à tela dá a mesma curva que levar a polilinha.
      const arco = arcoDoTrecho(aMundo, bMundo, {
        eletrico: desenhaEmArco(t),
        nivel: desvios.get(t.id) ?? 0,
        passoMm: vista.escala > 0 ? PASSO_DA_CURVA_PX / vista.escala : 0,
        flechaBaseMm: flechas.get(t.id),
      });
      const curva = { controle: paraTela(arco.controle), meio: paraTela(arco.meio) };
      // O traço é obstáculo dos textos: eles preferem não cruzá-lo (ver `anotar`). O obstáculo é o ARCO
      // (a polilinha), não a corda — senão o texto fugiria de uma reta que não está desenhada.
      if (p.x !== q.x || p.y !== q.y) {
        const noArco = arco.pontos.map(paraTela);
        for (let k = 0; k + 1 < noArco.length; k++) segmentosDasAnotacoes.push({ id: t.id, a: noArco[k], b: noArco[k + 1] });
      }
      // ── O TUBO DETALHADO (27/09/2026, "detalhado também no 2d") ──────────
      //
      // Água e esgoto com zoom para isso viram a FAIXA do tubo — duas bordas
      // na largura real e o miolo claro na cor da rede —, como o isométrico de
      // referência; a prumada vira o círculo da seção, cheio. Abaixo de
      // `LARGURA_MINIMA_DO_DETALHE_PX`, e no trecho sobreposto (desviado em
      // arco), continua o traço de sempre.
      const hidraulico = t.disciplina === 'AGUA_FRIA' || t.disciplina === 'AGUA_QUENTE' || t.disciplina === 'ESGOTO';
      const larguraPx = t.bitolaMm * vista.escala;
      const ehPrumada = p.x === q.x && p.y === q.y;
      // A vertical do eletroduto que fica no pavimento (não passa ao de cima nem ao de baixo).
      const eletrodutoQueNaoPassa = t.disciplina === 'ELETRICA' && !passamDePavimento.has(t.id);
      const detalhado = hidraulico && larguraPx >= LARGURA_MINIMA_DO_DETALHE_PX && (desvios.get(t.id) ?? 0) === 0;
      const faixa = detalhado && !ehPrumada ? faixaDoTubo2D(p, q, larguraPx) : null;
      // C11 (10/10/2026): a LINHA FRIGORÍGENA em par (líquido e sucção) é desenhada como os DOIS
      // tubos lado a lado, na largura do envelope — a mesma conta do IFC e do 3D (`parDaLinhaEmPlanta`).
      // No zoom de conjunto os dois traços se encostam e leem como um; de perto, separam.
      const par = (desvios.get(t.id) ?? 0) === 0 ? parDaLinhaEmPlanta({ ...t, a: entrada?.a ?? t.a, b: entrada?.b ?? t.b }) : null;
      if (par) {
        ctx.save();
        ctx.strokeStyle = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA[t.disciplina];
        ctx.setLineDash(t.sugerido ? [3, 3] : embutidoNoPiso(t) ? [6, 3] : []);
        for (const tubo of par) {
          const pa = paraTela(tubo.a);
          const pb = paraTela(tubo.b);
          ctx.beginPath();
          if (ehPrumada) {
            ctx.lineWidth = selecionado ? 2 : 1.25;
            ctx.arc(pa.x, pa.y, Math.max(emTela(tubo.diametroMm / 2), 1.5), 0, Math.PI * 2);
          } else {
            ctx.lineWidth = Math.max(tubo.diametroMm * vista.escala, selecionado ? 2 : 1.25);
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pb.x, pb.y);
          }
          ctx.stroke();
        }
        ctx.restore();
      } else if (detalhado) {
        const cor = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA[t.disciplina];
        ctx.save();
        ctx.strokeStyle = cor;
        ctx.fillStyle = cor;
        ctx.lineWidth = selecionado ? 2 : 1.25;
        ctx.setLineDash(t.sugerido ? [3, 3] : embutidoNoPiso(t) ? [6, 3] : []);
        ctx.beginPath();
        if (faixa) {
          ctx.moveTo(faixa.bordaA[0].x, faixa.bordaA[0].y);
          ctx.lineTo(faixa.bordaA[1].x, faixa.bordaA[1].y);
          ctx.lineTo(faixa.bordaB[1].x, faixa.bordaB[1].y);
          ctx.lineTo(faixa.bordaB[0].x, faixa.bordaB[0].y);
          ctx.closePath();
        } else {
          ctx.arc(p.x, p.y, larguraPx / 2, 0, Math.PI * 2);
        }
        ctx.globalAlpha = 0.18;
        ctx.fill();
        ctx.globalAlpha = 1;
        if (faixa) {
          // Só as BORDAS: fechar o retângulo riscaria o tubo em cada emenda.
          ctx.beginPath();
          ctx.moveTo(faixa.bordaA[0].x, faixa.bordaA[0].y);
          ctx.lineTo(faixa.bordaA[1].x, faixa.bordaA[1].y);
          ctx.moveTo(faixa.bordaB[0].x, faixa.bordaB[0].y);
          ctx.lineTo(faixa.bordaB[1].x, faixa.bordaB[1].y);
        }
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.strokeStyle = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA[t.disciplina];
        // A BITOLA de verdade, com piso de traço: um eletroduto de 25 mm num zoom
        // de conjunto é meio pixel, e meio pixel some. Acima do piso o que se vê
        // é a largura real do tubo — que é o que faz um coletor de 100 mm parecer
        // um coletor e não outro eletroduto.
        ctx.lineWidth = Math.max(t.bitolaMm * vista.escala, selecionado ? 2.5 : 1.5);
        // ── CONTÍNUA × PONTILHADA: a convenção da NBR 5410 ──────────────────
        //
        // Contínua = embutido na parede ou no teto. Pontilhada = embutido no
        // piso. Quem lê a prancha sabe por onde passar o cabo sem abrir o corte.
        //
        // ⚠️ A regra é a MESMA para as quatro disciplinas, e isso substitui o
        // "esgoto é sempre tracejado" que estava aqui. O motivo antigo era o
        // mesmo — "o que corre enterrado" —, só que afirmado pela disciplina em
        // vez da cota: um esgoto no forro do andar de baixo saía pontilhado
        // dizendo que estava no chão.
        //
        // ⚠️ O preço, declarado: em preto e branco, um eletroduto no piso e um
        // esgoto no piso passam a ter o mesmo traço. Eles se separam pela cor e
        // pela bitola, e numa prancha ELÉTRICA — que é onde esta convenção vale —
        // todas as linhas são elétricas.
        // SUGERIDO (lançamento automático, ainda não confirmado): pontilhado
        // fino, o mesmo tracejado do anel da tomada sugerida — mover ou aceitar
        // devolve o traço à convenção (contínuo / pontilhado no piso).
        ctx.setLineDash(t.sugerido ? [3, 3] : embutidoNoPiso(t) ? [6, 3] : []);
        ctx.beginPath();
        if (p.x === q.x && p.y === q.y) {
          // A prumada vista de cima é a SEÇÃO do tubo: raio = meia bitola. A do eletroduto que fica no
          // pavimento (a descida do forro à tomada) não se desenha: o círculo é metade do símbolo de
          // sobe/desce, e a planta à mão não marca nada ali. Selecionada, aparece — para se ver o que se pegou.
          if (!eletrodutoQueNaoPassa || selecionado) ctx.arc(p.x, p.y, emTela(t.bitolaMm / 2), 0, Math.PI * 2);
        } else {
          ctx.moveTo(p.x, p.y);
          ctx.quadraticCurveTo(curva.controle.x, curva.controle.y, q.x, q.y);
        }
        ctx.stroke();
      }

      // ── SOBE / DESCE, na convenção da NBR 5410 ────────────────────────────
      //
      // Círculo na base com seta saindo a 45° = eletroduto que SOBE; seta
      // chegando ao círculo = que DESCE. Vale para o eletroduto com desnível:
      // a prumada, e o "L" na ponta em que ele sobe pela parede.
      //
      // SÓ ENTRE PAVIMENTOS (25/10/2026, *"o simbolo de subir se trata somente
      // quando sobe de uma pavimento para outro"*): subir até a laje ou descer do
      // forro à tomada é o mesmo pavimento, e não leva símbolo.
      const sentido = t.disciplina === 'ELETRICA' && !eletrodutoQueNaoPassa ? sentidoDoEletroduto(t, MESMA_COTA_MM) : null;
      if (sentido) {
        // Onde está a vertical do "L"? Na ponta oposta à horizontal — a mesma
        // regra do 3D, para a seta ficar onde o cilindro sobe.
        const segs = segmentosDoEletroduto(t, nivelAtual?.defaultHeightMm ?? 2800);
        const vertical = segs.find((sg) => sg.a.x === sg.b.x && sg.a.y === sg.b.y);
        if (vertical) {
          const c = paraTela(vertical.a);
          const comp = 14 * fz;
          // A seta a 45° para a direita e para cima na tela.
          const fim = { x: c.x + comp, y: c.y - comp };
          ctx.save();
          ctx.setLineDash([]);
          ctx.lineWidth = 1.25;
          ctx.strokeStyle = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA.ELETRICA;
          ctx.fillStyle = ctx.strokeStyle;
          ctx.beginPath();
          ctx.moveTo(c.x, c.y);
          ctx.lineTo(fim.x, fim.y);
          ctx.stroke();
          // A ponta da seta: no FIM quando sobe, no CÍRCULO quando desce.
          const alvo = sentido === 'SOBE' ? fim : c;
          const dirX = sentido === 'SOBE' ? 1 : -1;
          const dirY = sentido === 'SOBE' ? -1 : 1;
          ctx.beginPath();
          ctx.moveTo(alvo.x, alvo.y);
          ctx.lineTo(alvo.x - dirX * 5, alvo.y - dirY * 1);
          ctx.lineTo(alvo.x - dirX * 1, alvo.y - dirY * 5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // ── Ø, CONDUTORES POR CIRCUITO — a simbologia da NBR 5444 ─────────────
      //
      // Cada condutor é um traço cruzando a linha, e o DESENHO do traço diz o
      // que ele é: fase reto; neutro com o pé no topo; retorno só de um lado;
      // terra com a barra no topo (o "T").
      //
      // UM GRUPO POR CIRCUITO (15/09/2026, pedido com print: *"a representação
      // dos circuitos está confusa. Precisa haver uma separação entre um
      // circuito e outro"*): num tronco com cinco circuitos os quinze traços
      // saíam colados e os números "3 4 7 8 9" em cima de tudo. Agora os
      // condutores de cada circuito formam um grupo, com um vão entre grupos;
      // em cima de CADA grupo o número do circuito dele, embaixo a seção dele.
      // O "Ø 25" fica à esquerda de tudo, abaixo da linha, sem brigar com os
      // números. Quando o trecho é curto, o passo encolhe até caber.
      //
      // ⚠️ A seção NÃO é um campo do trecho: ela é a do circuito. Um número
      // próprio aqui poderia divergir do que o quadro de cargas conta, e a
      // prancha diria 2,5 num traço que a tabela soma como 4.
      if (t.disciplina === 'ELETRICA' && mostrarCircuitos) {
        const prumada = p.x === q.x && p.y === q.y;
        const comp = Math.hypot(q.x - p.x, q.y - p.y);
        ctx.fillStyle = '#334155';
        if (prumada || comp <= 24) {
          // Prumada (círculo) ou trecho curtíssimo: só o Ø, ao lado. A prumada que não se desenha
          // (fica no pavimento, ver acima) também não leva o Ø — seria um número solto ao lado da tomada.
          const c = prumada ? p : curva.meio;
          if (diametrosDaRede.escrever.has(t.id) && exibicaoEletrica.diametro && !(prumada && eletrodutoQueNaoPassa && !selecionado)) anotar({
            id: `diametro:${t.id}`,
            donoId: t.id,
            ancora: caixaDoCirculo(c, Math.max(emTela(t.bitolaMm / 2), 3)),
            prioridade: PRIORIDADE_DA_ANOTACAO.DIAMETRO,
            linhas: [{ texto: `Ø ${t.bitolaMm}`, px: 9 * fz, cor: '#334155' }],
            preferidas: (_w, h) => [{ x: c.x + 8 * fz, y: c.y - 6 * fz - h }],
            atenuada: atenuados.has(t.id),
          });
        } else {
          const meio = curva.meio;
          const ux = (q.x - p.x) / comp;
          const uy = (q.y - p.y) / comp;
          // A marca é PERPENDICULAR ao traço, inclinada, como na prancha; a
          // "cima" é o lado −n (na tela, acima de uma linha horizontal).
          const nx = -uy;
          const ny = ux;
          const MEIA = 5 * fz; // meia altura do traço, px (cresce com o zoom)
          let passo = 5 * fz; // entre condutores do mesmo circuito
          let vao = 11 * fz; // entre grupos (circuitos)
          const idsDoTrecho = circuitosDoTrecho(t);
          // E2.2: a composição DERIVADA (fase, neutro, retorno, terra por esquema e
          // caminho); a base por ligação só quando o motor não alcança o trecho.
          const lista =
            fiacaoDaRede.get(t.id)?.lista ??
            condutoresDoEletroduto(
              t,
              idsDoTrecho.map((cid) => ({ id: cid, ligacao: ligacaoPorCircuito.get(cid)?.ligacao ?? null })),
            );
          // E2.4: trecho CHEIO (mais condutores que o limite) — um número num
          // círculo no lugar dos traços; a composição está na tabela da folha e
          // no painel do trecho. Nenhum grupo se desenha.
          const numerado = trechosNumeradosDaRede.get(t.id) ?? null;
          // Um círculo por TRONCO: os outros pedaços do mesmo tronco ficam só com o traço.
          if (numerado?.principal && exibicaoEletrica.fios) {
            const r = 7 * fz;
            ctx.setLineDash([]);
            ctx.lineWidth = 1.25;
            ctx.strokeStyle = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA.ELETRICA;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(meio.x, meio.y, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#334155';
            ctx.textAlign = 'center';
            ctx.font = `bold ${Math.round(9 * fz)}px ui-sans-serif, system-ui, sans-serif`;
            ctx.fillText(numerado.rotulo, meio.x, meio.y + 3 * fz);
            // O círculo é símbolo (fica no traço); o "N cond." é texto e procura lugar.
            const circulo = caixaDoCirculo(meio, r + 1);
            obstaculosDasAnotacoes.push({ id: `numero:${t.id}`, caixa: circulo });
            const ox = meio.x + nx * (r + 6 * fz);
            const oy = meio.y + ny * (r + 6 * fz);
            if (exibicaoEletrica.condutoresDoTrecho) anotar({
              id: `condutores:${t.id}`,
              donoId: `numero:${t.id}`,
              ancora: circulo,
              prioridade: PRIORIDADE_DA_ANOTACAO.DETALHE,
              linhas: [{ texto: `${numerado.condutores} cond.`, px: 8 * fz, cor: '#334155' }],
              preferidas: (w, h) => [{ x: ox - w / 2, y: oy - h / 2 }],
              atenuada: atenuados.has(t.id),
            });
          }
          // Grupos consecutivos por circuito (retornos sem dono viram grupo próprio).
          const grupos: { circuitoId: string | null; tipos: TipoDeCondutor[] }[] = [];
          for (const c of numerado ? [] : lista) {
            const ultimo = grupos[grupos.length - 1];
            if (ultimo && ultimo.circuitoId === c.circuitoId) ultimo.tipos.push(c.tipo);
            else grupos.push({ circuitoId: c.circuitoId, tipos: [c.tipo] });
          }
          let total = grupos.reduce((w, g) => w + (g.tipos.length - 1) * passo, 0) + Math.max(0, grupos.length - 1) * vao;
          // Encolhe o passo e o vão até caber no trecho (com 8 px de folga em cada ponta).
          const util = Math.max(8, comp - 16);
          let fator = 1;
          if (total > util) {
            fator = Math.max(0.45, util / total);
            passo *= fator;
            vao *= fator;
            total *= fator;
          }
          // ── MENOS TEXTO (15/09/2026, print: *"olha que confusão de sobreposições"*) ──
          // Num trecho curto os grupos encolhem até se tocar e os números em
          // cima viram uma mancha: quando o passo teve de encolher abaixo de
          // 75 %, ficam só os traços — o número do circuito está no ponto e no
          // trecho vizinho, mais longo. A seção sai UMA vez, centrada, quando
          // é a mesma em todos os circuitos do trecho (o caso comum: 2,5 em
          // tudo); só se diferem é que cada grupo leva a sua. E o Ø só quando
          // há folga além dos grupos — repeti-lo em cada trechinho não informa.
          const cabeTexto = fator >= 0.75;
          const secoesDoTrecho = grupos
            .map((g) => (g.circuitoId ? secaoPorCircuito.get(g.circuitoId) ?? null : null))
            .filter((x): x is number => x != null);
          const secaoUnica = secoesDoTrecho.length > 0 && secoesDoTrecho.every((x) => x === secoesDoTrecho[0]) ? secoesDoTrecho[0] : null;
          const cabeDiametro = comp - total >= 44 * fz;
          const emTelaRel = (cx: number, cy: number, r: { t: number; s: number }) => ({
            x: cx + ux * r.t * MEIA + nx * r.s * MEIA,
            y: cy + uy * r.t * MEIA + ny * r.s * MEIA,
          });
          ctx.setLineDash([]);
          ctx.lineWidth = 1.25;
          ctx.strokeStyle = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA.ELETRICA;
          ctx.textAlign = 'center';
          let cursor = -total / 2;
          /** A caixa dos traços entre `de` e `ate` ao longo do trecho (meia altura do traço para cada lado). */
          const caixaDosTracos = (de: number, ate: number) =>
            caixaDosPontos(
              [de - MEIA * 0.5, ate + MEIA * 0.5].flatMap((d) => [-1, 1].map((sn) => ({ x: meio.x + ux * d + nx * sn * MEIA, y: meio.y + uy * d + ny * sn * MEIA }))),
              1,
            );
          // O texto "em cima" (−n) e "embaixo" (+n) do conjunto, pelo CENTRO do texto.
          const acima = (x: number, y: number) => ({ x: x - nx * (MEIA + 4 * fz), y: y - ny * (MEIA + 4 * fz) });
          const abaixo = (x: number, y: number) => ({ x: x + nx * (MEIA + 4 * fz), y: y + ny * (MEIA + 4 * fz) });
          const peloCentro = (c: { x: number; y: number }, w: number, h: number) => ({ x: c.x - w / 2, y: c.y - h / 2 });
          for (const [gi, g] of grupos.entries()) {
            const larg = (g.tipos.length - 1) * passo;
            // Fios desligados: nenhum traço (nem o obstáculo deles) — a geometria segue a mesma.
            if (exibicaoEletrica.fios) g.tipos.forEach((tipo, k) => {
              const d = cursor + k * passo;
              const cx = meio.x + ux * d;
              const cy = meio.y + uy * d;
              for (const seg of tracosDoCondutor(tipo)) {
                const a = emTelaRel(cx, cy, seg.de);
                const b = emTelaRel(cx, cy, seg.ate);
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.stroke();
              }
            });
            const centro = cursor + larg / 2;
            const gx = meio.x + ux * centro;
            const gy = meio.y + uy * centro;
            // Os traços do grupo são símbolo: nenhum texto os cobre.
            const idDoGrupo = `grupo:${t.id}:${gi}`;
            const caixaDoGrupo = caixaDosTracos(cursor, cursor + larg);
            if (exibicaoEletrica.fios) obstaculosDasAnotacoes.push({ id: idDoGrupo, caixa: caixaDoGrupo });
            if (cabeTexto) {
              // O número do circuito em cima do SEU grupo (embaixo, se em cima não couber)…
              const numero = g.circuitoId ? numeroDoCircuito(circuitosPorId.get(g.circuitoId)) : 'r';
              if (exibicaoEletrica.circuitoNosFios) anotar({
                id: `circuito:${t.id}:${gi}`,
                donoId: idDoGrupo,
                ancora: caixaDoGrupo,
                prioridade: PRIORIDADE_DA_ANOTACAO.IDENTIFICACAO,
                linhas: [{ texto: numero, px: 9 * fz, peso: 'bold', cor: '#334155' }],
                preferidas: (w, h) => [peloCentro(acima(gx, gy), w, h), peloCentro(abaixo(gx, gy), w, h)],
                atenuada: atenuados.has(t.id),
              });
              // …e a seção dele embaixo, só quando os circuitos do trecho diferem.
              const secao = g.circuitoId ? secaoPorCircuito.get(g.circuitoId) : null;
              if (secao != null && secaoUnica == null && exibicaoEletrica.bitola) {
                anotar({
                  id: `secao:${t.id}:${gi}`,
                  donoId: idDoGrupo,
                  ancora: caixaDoGrupo,
                  prioridade: PRIORIDADE_DA_ANOTACAO.DETALHE,
                  linhas: [{ texto: String(secao).replace('.', ','), px: 9 * fz, cor: '#334155' }],
                  preferidas: (w, h) => [peloCentro(abaixo(gx, gy), w, h), peloCentro(acima(gx, gy), w, h)],
                  atenuada: atenuados.has(t.id),
                });
              }
            }
            cursor += larg + vao;
          }
          const caixaDoConjunto = caixaDosTracos(-total / 2, total / 2);
          if (cabeTexto && secaoUnica != null && exibicaoEletrica.bitola) {
            // A seção comum a todos, uma vez, embaixo do conjunto.
            anotar({
              id: `secao:${t.id}`,
              donoId: `conjunto:${t.id}`,
              ancora: caixaDoConjunto,
              prioridade: PRIORIDADE_DA_ANOTACAO.DETALHE,
              linhas: [{ texto: String(secaoUnica).replace('.', ','), px: 9 * fz, cor: '#334155' }],
              preferidas: (w, h) => [peloCentro(abaixo(meio.x, meio.y), w, h), peloCentro(acima(meio.x, meio.y), w, h)],
              atenuada: atenuados.has(t.id),
            });
          }
          if (cabeDiametro && diametrosDaRede.escrever.has(t.id) && exibicaoEletrica.diametro) {
            // O Ø à esquerda do conjunto, abaixo da linha — fora do caminho dos números.
            const ox = meio.x - ux * (total / 2 + 6 * fz) + nx * (MEIA + 4 * fz);
            const oy = meio.y - uy * (total / 2 + 6 * fz) + ny * (MEIA + 4 * fz);
            anotar({
              id: `diametro:${t.id}`,
              donoId: `conjunto:${t.id}`,
              ancora: caixaDoConjunto,
              prioridade: PRIORIDADE_DA_ANOTACAO.DIAMETRO,
              linhas: [{ texto: `Ø ${t.bitolaMm}`, px: 9 * fz, cor: '#334155' }],
              preferidas: (w, h) => [{ x: ox - w, y: oy - h / 2 }],
              atenuada: atenuados.has(t.id),
            });
          }
          ctx.textAlign = 'start';
        }
      }
      // O DN do trecho HIDRÁULICO (18/09/2026): é o que o lançamento automático
      // dimensiona, e uma rede de água sem o diâmetro escrito não se confere. Vai
      // junto do meio do trecho, na cor da disciplina, quando o trecho tem
      // comprimento para o texto não sobrepor o traço vizinho.
      if (t.disciplina !== 'ELETRICA' && mostrarCircuitos) {
        const prumada = p.x === q.x && p.y === q.y;
        const comp = Math.hypot(q.x - p.x, q.y - p.y);
        if (hidraulico) {
          // "ø100 mm · i 1 %" PARALELO ao tubo, acima da faixa — o mesmo ø do
          // 3D. Sem espaço ao longo do tubo, fica de fora (não sobrepõe o vizinho).
          const texto = rotuloDoTrecho2D(t);
          ctx.fillStyle = COR_DA_DISCIPLINA[t.disciplina];
          ctx.font = `${Math.round(9 * fz)}px ui-sans-serif, system-ui, sans-serif`;
          if (prumada) {
            // Só a prumada com NOME (TQ, Ventilação): a descida curta sob o
            // aparelho caía em cima da sigla dele ("VS" sobre "ø100 mm", visto
            // no harness) e repetia o ø que o ramal horizontal já escreve.
            if (t.rotulo) {
              ctx.textAlign = 'start';
              ctx.fillText(texto, p.x + Math.max(larguraPx / 2, 3) + 4 * fz, p.y - 5 * fz);
            }
          } else if (ctx.measureText(texto).width <= comp - 8) {
            const m = curva.meio;
            ctx.save();
            ctx.translate(m.x, m.y);
            ctx.rotate(anguloDeLeitura(p, q));
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(texto, 0, -(Math.max(larguraPx, 2) / 2 + 2 * fz));
            ctx.restore();
          }
          ctx.textAlign = 'start';
          ctx.textBaseline = 'alphabetic';
        } else if (prumada || comp >= 28 * fz) {
          const c = prumada ? p : curva.meio;
          ctx.fillStyle = COR_DA_DISCIPLINA[t.disciplina];
          ctx.font = `${Math.round(9 * fz)}px ui-sans-serif, system-ui, sans-serif`;
          ctx.textAlign = 'start';
          // No esgoto com caimento, o "i" vai junto: é o que se confere na prancha.
          const compMm = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y);
          const desnivel = Math.abs(t.cotaBMm - t.cotaAMm);
          const caimento = t.disciplina === 'ESGOTO' && !prumada && compMm > 0 && desnivel > 0 ? ` · i ${((desnivel / compMm) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} %` : '';
          // O duto (P2.2) é "Ø" (diâmetro equivalente); cano é DN.
          // E7.1: o duto retangular se escreve LxA.
          ctx.fillText(`${t.disciplina === 'MECANICA' ? (t.alturaDutoMm != null ? `${t.bitolaMm}×${t.alturaDutoMm}` : `Ø ${t.bitolaMm}`) : `DN ${t.bitolaMm}`}${caimento}`, c.x + 6 * fz, c.y - 5 * fz);
        }
      }
    }
    meioTom(false);
    ctx.setLineDash([]);

    // ── CONEXÕES (27/09/2026) ──────────────────────────────────────────────
    //
    // Joelho, tê, junção 45°, luva e redução deduzidos dos encontros: a BOLSA
    // (mais grossa que o tubo, na cor da rede escurecida) em cada boca, anel na
    // boca que sobe/desce, e um disco no nó da peça que muda direção. Por cima
    // dos tubos — é o que se confere no encontro.
    for (const sc of simbolosConexoes2d) {
      meioTom(sc.trechoIds.every((id) => atenuados.has(id) || ocultos.has(id)));
      ctx.strokeStyle = sc.cor;
      ctx.fillStyle = sc.cor;
      ctx.lineCap = 'butt';
      // DETALHADA (zoom com a bolsa >= 4 px): cada bolsa é o retângulo da peça
      // com contorno, e o corpo um disco contornado — o desenho da conexão, e
      // não uma mancha. Longe, o traço grosso de antes.
      const detalhada =
        Math.max(0, ...sc.bolsas.map((b) => b.larguraMm), ...sc.aneis.map((r) => r * 2)) * vista.escala >= LARGURA_MINIMA_DO_DETALHE_PX;
      const contornar = () => {
        ctx.strokeStyle = COR_DO_CONTORNO_DA_PECA;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.strokeStyle = sc.cor;
      };
      ctx.setLineDash([]);
      for (const b of sc.bolsas) {
        const p = paraTela(b.de);
        const q = paraTela(b.para);
        const f = detalhada ? faixaDoTubo2D(p, q, b.larguraMm * vista.escala) : null;
        if (f) {
          ctx.beginPath();
          ctx.moveTo(f.bordaA[0].x, f.bordaA[0].y);
          ctx.lineTo(f.bordaA[1].x, f.bordaA[1].y);
          ctx.lineTo(f.bordaB[1].x, f.bordaB[1].y);
          ctx.lineTo(f.bordaB[0].x, f.bordaB[0].y);
          ctx.closePath();
          ctx.fill();
          contornar();
          continue;
        }
        ctx.lineWidth = Math.max(b.larguraMm * vista.escala, 3);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      const c = paraTela(sc.no);
      for (const r of sc.aneis) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, Math.max(emTela(r), 3), 0, Math.PI * 2);
        if (detalhada) {
          ctx.fill();
          contornar();
        } else {
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
      if (sc.raioDoCorpoMm != null) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, Math.max(emTela(sc.raioDoCorpoMm), 2.5), 0, Math.PI * 2);
        ctx.fill();
        if (detalhada) contornar();
      }
    }
    meioTom(false);

    // ── VERIFICAÇÃO DA REDE (28/09/2026, E0.1 do roadmap hidrossanitário) ─
    //
    // Ponta aberta: anel vermelho tracejado no fim do tubo que não liga em
    // nada. DN fora do necessário: o texto junto do trecho (vermelho abaixo,
    // âmbar acima). Louça sem ponto: anel âmbar na peça. Tamanho em PIXEL —
    // a marca tem de aparecer em qualquer zoom, e não é medida de nada.
    //
    // 10/10/2026 (teste no app real): o TEXTO da marca sai num passe próprio, DEPOIS
    // das peças — antes ele era pintado primeiro e a evaporadora, o "AC" e o "2345 VA"
    // ficavam por cima, ilegíveis. Na marca de uma peça com medidas, o texto desce
    // para baixo da peça (meia diagonal dela), em vez de nascer sobre o símbolo.
    const terminalPorIdDaMarca = new Map((model.terminais ?? []).map((t) => [t.id, t]));
    const textosDasMarcas: { texto: string; x: number; y: number; cor: string; largura: number; atenuada: boolean }[] = [];
    for (const mv of marcasDaRede2d) {
      meioTom(atenuados.has(mv.alvoId));
      const c = paraTela(mv.at);
      const cor = mv.severidade === 'ERRO' ? '#dc2626' : '#d97706';
      ctx.save();
      ctx.strokeStyle = cor;
      ctx.fillStyle = cor;
      if (mv.tipo === 'PONTA_ABERTA' || mv.tipo === 'LOUCA_SEM_PONTO') {
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.arc(c.x, c.y, mv.tipo === 'PONTA_ABERTA' ? 9 : 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (mv.tipo !== 'PONTA_ABERTA') {
        ctx.font = `bold ${Math.round(9 * fz)}px ui-sans-serif, system-ui, sans-serif`;
        const largura = ctx.measureText(mv.texto).width;
        const alvo = terminalPorIdDaMarca.get(mv.alvoId);
        const sobreAPeca = alvo && alvo.at.x === mv.at.x && alvo.at.y === mv.at.y ? medidasDoTerminal(alvo) : null;
        // Logo abaixo da peça: a meia ALTURA dela na tela pelo giro (na hi-wall deitada, a meia
        // profundidade), e não a meia diagonal — que numa peça larga e rasa afastava demais o texto.
        const giroDaMarca = ((alvo?.rotacaoGraus ?? 0) * Math.PI) / 180;
        const meiaAlturaMm = sobreAPeca ? (Math.abs(Math.sin(giroDaMarca)) * sobreAPeca.larguraMm + Math.abs(Math.cos(giroDaMarca)) * sobreAPeca.profundidadeMm) / 2 : 0;
        const abaixo = sobreAPeca ? emTela(meiaAlturaMm) + 26 * fz : (mv.tipo === 'LOUCA_SEM_PONTO' ? 16 : 10) * fz;
        textosDasMarcas.push({ texto: mv.texto, x: c.x - largura / 2, y: c.y + abaixo, cor, largura, atenuada: atenuados.has(mv.alvoId) });
      }
      ctx.restore();
    }
    meioTom(false);

    // 11/10/2026 (teste no app real): o RÓTULO das peças tipadas ("EV-1", "SF-1", "CD-1") sai num
    // passe próprio, depois do laço, FORA da caixa da peça e sem cobrir outro rótulo nem outra peça
    // (`posicionarRotulos`). Antes ia a meio "raio" do centro — a menor medida —, e na peça
    // comprida caía em cima dela; dois vizinhos se encostavam.
    const caixaDaPecaNaTela = (t: Terminal): CaixaNaTela => {
      const k = cantosDaPeca(t.at, medidasDoTerminal(t), giroDaPeca(t)).map(paraTela);
      const c = paraTela(t.at);
      // Ao menos o símbolo mínimo (4 px de raio), como o desenho do ponto.
      return {
        x0: Math.min(c.x - 4, ...k.map((p) => p.x)),
        y0: Math.min(c.y - 4, ...k.map((p) => p.y)),
        x1: Math.max(c.x + 4, ...k.map((p) => p.x)),
        y1: Math.max(c.y + 4, ...k.map((p) => p.y)),
      };
    };
    for (const t of terminaisDoNivel) {
      meioTom(atenuados.has(t.id));
      const selecionado = selecao.has(t.id);
      // EM ESCALA: o diâmetro é a largura declarada da peça. Antes disto era um
      // círculo de 4 px fixos, que num zoom de trabalho fica menor que a
      // espessura da parede ao lado — o ponto parecia um respingo de tinta.
      const md = medidasDoTerminal(t);
      const ehTomada = t.disciplina === 'ELETRICA' && (t.tipoEletrico === 'TUG' || t.tipoEletrico === 'TUE');
      // ── ONDE O SÍMBOLO DA TOMADA FICA (15/09 e 25/10/2026) ─────────────────
      //
      // A PONTA DA BARRA encosta na FACE interna da parede; a barra sai da base
      // do triângulo e o símbolo inteiro fica no ambiente (*"o que deve estar
      // gravada na face da parede é a barra que sai da seta"*). O ponto (`at`)
      // continua onde está — na face, que é onde a peça é instalada —, só o
      // desenho anda (`simboloDaTomada`).
      const apoio = ehTomada ? apoioDaTomada(t, paredesParaApoio) : null;
      const tamanhoMm = ehTomada ? Math.max(md.larguraMm, 10 / vista.escala) * FATOR_DO_SIMBOLO_DE_TOMADA : 0;
      const simbolo = apoio ? simboloDaTomada(t.at, apoio, tamanhoMm) : null;
      const centroDoSimbolo = simbolo ? simbolo.centro : t.at;
      // `c` é o CENTRO DO SÍMBOLO: na tomada, adiante do ponto; nos demais, o ponto.
      const c = paraTela(centroDoSimbolo);
      // A peça é obstáculo de todo texto que não é dela (ver `anotar`).
      obstaculosDasAnotacoes.push({ id: t.id, caixa: caixaDaPecaNaTela(t) });

      // ── A SUGERIDA: um anel TRACEJADO em volta, na cor de prévia ─────────
      //
      // O ponto que o sistema pôs e ninguém confirmou tem de parecer o que é:
      // provisório. Tracejado é a convenção de "ainda não é" em toda a planta
      // (a prévia do traçado, o encaixe), e azul de prévia é a cor dela. Mover
      // o ponto limpa a marca e o anel some — ver `Terminal.sugerida`.
      if (t.sugerida) {
        // Na tomada o anel envolve o SÍMBOLO (1,5× a peça, canto do triângulo
        // a ~0,71 do tamanho), não a peça — senão o tracejado cortaria a base.
        // Na luz, o raio dobrado do símbolo.
        const raio = ehTomada
          ? emTela(tamanhoMm) * 0.72 + 6
          : Math.max(emTela(md.larguraMm / 2) * (ehLuz(t) ? FATOR_DO_SIMBOLO_DE_LUZ : 1), 5) + 6;
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = COR_PREVIA;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(c.x, c.y, raio, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // ── A TOMADA (TUG/TUE) com a simbologia da NBR 5444 ──────────────────
      //
      // Triângulo com haste para a parede, apontando para dentro do ambiente.
      // O PREENCHIMENTO diz a altura: vazio = baixa, meio = média, cheio =
      // alta, e a de piso vai dentro de um quadrado. Em cima a potência,
      // embaixo o circuito entre traços — é assim que a prancha se lê.
      //
      // ⚠️ O tamanho é de SÍMBOLO, com piso de 10 px: a norma não desenha a
      // tomada em escala, e um triângulo de 5 px com metade cheia é um borrão.
      // Em 14/09/2026 o símbolo cresceu 50% (*"Aumentar 50% símbolo tomadas"*):
      // no zoom de trabalho o triângulo de 10 px sumia ao lado da parede e o
      // preenchimento de altura (vazio/meio/cheio) não se distinguia. Só o
      // DESENHO cresce — a peça (`medidasDoTerminal`), o acerto do clique e o
      // encaixe continuam na medida real.
      if (ehTomada && apoio) {
        const cor = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA.ELETRICA;
        const [b1, b2, apice] = trianguloDaTomada(centroDoSimbolo, apoio.graus, tamanhoMm).map(paraTela) as [
          { x: number; y: number },
          { x: number; y: number },
          { x: number; y: number },
        ];
        const altura = alturaDaTomada(t.cotaMm);
        const meioDaBase = { x: (b1.x + b2.x) / 2, y: (b1.y + b2.y) / 2 };

        ctx.save();
        ctx.setLineDash([]);
        ctx.strokeStyle = cor;
        ctx.fillStyle = cor;
        ctx.lineWidth = selecionado ? 2 : 1.5;

        // A BARRA, da base para trás até a FACE (a ponta é o que encosta na parede).
        const ponta = paraTela(simbolo!.pontaDaHaste);
        ctx.beginPath();
        ctx.moveTo(meioDaBase.x, meioDaBase.y);
        ctx.lineTo(ponta.x, ponta.y);
        ctx.stroke();

        // O triângulo, branco por dentro para não sumir sobre a parede.
        ctx.beginPath();
        ctx.moveTo(b1.x, b1.y);
        ctx.lineTo(b2.x, b2.y);
        ctx.lineTo(apice.x, apice.y);
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.stroke();

        // O preenchimento pela altura.
        if (altura === 'ALTA') {
          ctx.fillStyle = cor;
          ctx.fill();
        } else if (altura === 'MEDIA') {
          // A METADE de b2 para o ápice: o lado "de baixo" do símbolo.
          ctx.beginPath();
          ctx.moveTo(meioDaBase.x, meioDaBase.y);
          ctx.lineTo(b2.x, b2.y);
          ctx.lineTo(apice.x, apice.y);
          ctx.closePath();
          ctx.fillStyle = cor;
          ctx.fill();
        } else if (altura === 'PISO') {
          const lado = Math.hypot(apice.x - meioDaBase.x, apice.y - meioDaBase.y) * 1.6;
          ctx.beginPath();
          ctx.rect(c.x - lado / 2, c.y - lado / 2, lado, lado);
          ctx.stroke();
        }
        ctx.restore();

        // O símbolo inteiro — triângulo, haste e o anel da sugerida — é a âncora dos textos dela.
        const anelDaSugerida = t.sugerida ? emTela(tamanhoMm) * 0.72 + 6 : 0;
        const caixaDaTomada = caixaDosPontos(
          [b1, b2, apice, ponta, ...(t.sugerida ? [{ x: c.x - anelDaSugerida, y: c.y - anelDaSugerida }, { x: c.x + anelDaSugerida, y: c.y + anelDaSugerida }] : [])],
          1,
        );
        obstaculosDasAnotacoes.push({ id: t.id, caixa: caixaDaTomada });

        if (mostrarCircuitos) {
          const circuito = circuitosPorId.get(t.circuitoId ?? '');
          const alturaDoTriangulo = Math.hypot(apice.x - meioDaBase.x, apice.y - meioDaBase.y);
          // A direção do ÁPICE é o lado do ambiente; a base está na parede — e
          // na parede passa o eletroduto, com os números dos condutores. Os
          // textos da tomada vão todos para o lado do ambiente, um embaixo do
          // outro, na direção do ápice (15/09/2026: a potência "em cima" caía
          // em cima do eletroduto, e o número lia-se misturado aos dos
          // condutores). E só o NÚMERO do circuito entre traços, como na
          // norma — o nome inteiro ("C9 — TUG Ambiente 4 2") atravessava a
          // parede vizinha.
          const dx = alturaDoTriangulo > 0 ? (apice.x - meioDaBase.x) / alturaDoTriangulo : 0;
          const dy = alturaDoTriangulo > 0 ? (apice.y - meioDaBase.y) / alturaDoTriangulo : 1;
          const passoTexto = 11 * fz;
          const folga = alturaDoTriangulo / 2 + 4;
          // As linhas empilham SEMPRE na vertical (texto é horizontal): com o
          // ápice para cima/baixo, o bloco fica abaixo/acima do símbolo,
          // centrado; com o ápice para um lado, o bloco fica desse lado,
          // alinhado pela borda que encosta no símbolo, centrado na altura.
          const vertical = Math.abs(dy) >= Math.abs(dx);
          // O BLOCO (22/10/2026): circuito, potência e instrução andam juntos — o motor move o
          // bloco inteiro, nunca separa a potência do circuito dela. O lugar preferido é o de
          // sempre: do lado do ápice, centrado (ápice para cima/baixo) ou encostado (para o lado).
          // Preferências: o bloco monta só com as linhas LIGADAS; sem nenhuma, não se anota. A
          // pendência ("-?-", tomada sem circuito) nunca se esconde, nem com o circuito desligado.
          const linhasDaTomada = [
            // Circuito entre traços, como na norma; "?" quando falta.
            ...(exibicaoEletrica.circuitoNoPonto || !circuito
              ? [{ texto: `-${circuito ? numeroDoCircuito(circuito) : '?'}-`, px: 10 * fz, peso: 'bold' as const, cor: circuito ? '#334155' : COR_ALERTA, altura: passoTexto }]
              : []),
            // Potência na linha seguinte — só quando declarada: "0 W" numa tomada
            // seria afirmar carga zero onde ninguém informou nada.
            ...(t.potenciaW != null && exibicaoEletrica.potencia ? [{ texto: `${t.potenciaW} ${UNIDADE_DE_POTENCIA}`, px: 10 * fz, peso: 'bold' as const, cor: '#334155', altura: passoTexto }] : []),
            // A instrução da sugerida ("Posicione sobre a bancada da pia"): é o
            // que o ponto pede a quem olha, e some junto com a marca ao mover.
            ...(t.sugerida && t.rotulo && exibicaoEletrica.instrucaoSugerida ? [{ texto: t.rotulo, px: 10 * fz, peso: 'italic' as const, cor: COR_PREVIA, altura: passoTexto }] : []),
          ];
          if (linhasDaTomada.length > 0) anotar({
            id: `tomada:${t.id}`,
            donoId: t.id,
            ancora: caixaDaTomada,
            prioridade: circuito ? PRIORIDADE_DA_ANOTACAO.CIRCUITO : PRIORIDADE_DA_ANOTACAO.PENDENCIA,
            linhas: linhasDaTomada,
            centrar: true,
            preferidas: (w, h) => [
              vertical
                ? { x: c.x - w / 2, y: (dy || 1) > 0 ? c.y + folga : c.y - folga - h }
                : { x: dx > 0 ? c.x + folga : c.x - folga - w, y: c.y - h / 2 },
            ],
            atenuada: atenuados.has(t.id),
          });
          if (t.comando && exibicaoEletrica.comando) {
            // A letra do comando do outro lado do bloco de texto.
            const pc = vertical ? { x: c.x + folga + 6 * fz, y: c.y } : { x: c.x, y: c.y - Math.sign(dy || 1) * (folga + 6 * fz) };
            anotar({
              id: `comando:${t.id}`,
              donoId: t.id,
              ancora: caixaDaTomada,
              prioridade: PRIORIDADE_DA_ANOTACAO.IDENTIFICACAO,
              linhas: [{ texto: t.comando, px: 11 * fz, peso: 'italic bold', cor: COR_DA_DISCIPLINA.ELETRICA }],
              preferidas: (w, h) => [{ x: pc.x - w / 2, y: pc.y - h / 2 }],
              atenuada: atenuados.has(t.id),
            });
          }
        }
        continue;
      }

      // ── O PONTO DE LIGAÇÃO DIRETA (NBR 5410 9.5.2.3) ─────────────────────
      //
      // Chuveiro, aquecedor: caixa na parede, SEM tomada. Um quadrado com a
      // diagonal — a caixa de ligação —, branco por dentro, no tamanho de
      // símbolo (piso de 10 px) como a tomada. Não é o triângulo: desenhar
      // tomada onde a norma proíbe tomada seria a prancha mentindo.
      // E1.1: os EQUIPAMENTOS (AC, motor, portão, VE, espera) usam a mesma caixa —
      // a sigla ao lado é que diz qual é.
      const ehLigacaoDireta =
        t.disciplina === 'ELETRICA' && (t.tipoEletrico === 'LIGACAO_DIRETA' || (!!t.tipoEletrico && TIPOS_DE_EQUIPAMENTO_ELETRICO.has(t.tipoEletrico)));
      if (ehLigacaoDireta) {
        const cor = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA.ELETRICA;
        const lado = Math.max(emTela(md.larguraMm), 10);
        ctx.save();
        ctx.setLineDash([]);
        ctx.lineWidth = selecionado ? 2 : 1.5;
        ctx.strokeStyle = cor;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.rect(c.x - lado / 2, c.y - lado / 2, lado, lado);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(c.x - lado / 2, c.y + lado / 2);
        ctx.lineTo(c.x + lado / 2, c.y - lado / 2);
        ctx.stroke();
        ctx.restore();
      }

      // ── A CAIXA DE PASSAGEM (E1.2) — quadrado sem diagonal, nas medidas ──
      const ehCaixaDePassagem = t.disciplina === 'ELETRICA' && t.tipoEletrico === 'CAIXA_PASSAGEM';
      if (ehCaixaDePassagem) {
        const cor = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA.ELETRICA;
        const lado = Math.max(emTela(md.larguraMm), 8);
        ctx.save();
        ctx.setLineDash([]);
        ctx.lineWidth = selecionado ? 2 : 1.5;
        ctx.strokeStyle = cor;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.rect(c.x - lado / 2, c.y - lado / 2, lado, lado);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // ── A ENTRADA DE ENERGIA (E4.3): entrada de serviço e medidor ────────
      const ehEntrada = t.disciplina === 'ELETRICA' && (t.tipoEletrico === 'ENTRADA_SERVICO' || t.tipoEletrico === 'MEDIDOR');
      if (ehEntrada) {
        const cor = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA.ELETRICA;
        const lado = Math.max(emTela(md.larguraMm), 10);
        ctx.save();
        ctx.setLineDash([]);
        ctx.lineWidth = selecionado ? 2 : 1.5;
        ctx.strokeStyle = cor;
        ctx.fillStyle = '#ffffff';
        if (t.tipoEletrico === 'MEDIDOR') {
          // Retângulo com "kWh" — a caixa de medição.
          ctx.beginPath();
          ctx.rect(c.x - lado * 0.7, c.y - lado / 2, lado * 1.4, lado);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = cor;
          ctx.font = `${Math.max(7, Math.round(lado * 0.5))}px ui-sans-serif, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('kWh', c.x, c.y + lado * 0.2);
        } else {
          // Círculo com a seta do ramal que chega.
          ctx.beginPath();
          ctx.arc(c.x, c.y, lado / 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(c.x - lado, c.y);
          ctx.lineTo(c.x - lado / 2, c.y);
          ctx.stroke();
          ctx.fillStyle = cor;
          ctx.beginPath();
          ctx.moveTo(c.x - lado / 2, c.y);
          ctx.lineTo(c.x - lado * 0.8, c.y - lado * 0.2);
          ctx.lineTo(c.x - lado * 0.8, c.y + lado * 0.2);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // ── O INTERRUPTOR — a simbologia informada em 10/09/2026 ──────────────
      //
      //   uma seção: círculo vazio, letra em cima à direita;
      //   duas seções: círculo com o diâmetro vertical, letras a | b em cima;
      //   três seções: círculo em Y, letras a, b em cima e c embaixo;
      //   paralelo (three way): círculo CHEIO (cinza);
      //   intermediário (four way): metade esquerda HACHURADA.
      //
      // As letras vêm de `comando`, uma por seção ("ab", "abc"). O rótulo
      // "Int · C1" vai para BAIXO do símbolo, porque em cima é onde as letras
      // moram. Tamanho de símbolo, com piso de 7 px de raio: um círculo em Y
      // com 4 px vira uma mancha.
      const ehInterruptor = t.disciplina === 'ELETRICA' && t.tipoEletrico === 'INTERRUPTOR';
      if (ehInterruptor) {
        const cor = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA.ELETRICA;
        const r = Math.max(emTela(md.larguraMm / 2), 7);
        const variante = t.interruptor ?? 'UMA_SECAO';
        ctx.save();
        ctx.setLineDash([]);
        ctx.lineWidth = selecionado ? 2 : 1.5;
        ctx.strokeStyle = cor;
        ctx.fillStyle = variante === 'PARALELO' ? '#9ca3af' : '#ffffff';
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (variante === 'INTERMEDIARIO') {
          // A metade esquerda hachurada: recorta o semicírculo e risca a 45°.
          ctx.save();
          ctx.beginPath();
          ctx.arc(c.x, c.y, r, Math.PI / 2, (3 * Math.PI) / 2);
          ctx.closePath();
          ctx.clip();
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let d = -2 * r; d <= 2 * r; d += Math.max(3, r / 2.5)) {
            ctx.moveTo(c.x - r + d, c.y + r);
            ctx.lineTo(c.x - r + d + 2 * r, c.y - r);
          }
          ctx.stroke();
          ctx.restore();
        }
        if (variante === 'DUAS_SECOES' || variante === 'INTERMEDIARIO') {
          ctx.beginPath();
          ctx.moveTo(c.x, c.y - r);
          ctx.lineTo(c.x, c.y + r);
          ctx.stroke();
        }
        if (variante === 'TRES_SECOES') {
          // O Y: um raio para cima e dois para baixo, a 120°.
          ctx.beginPath();
          for (const ang of [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6]) {
            ctx.moveTo(c.x, c.y);
            ctx.lineTo(c.x + r * Math.cos(ang), c.y + r * Math.sin(ang));
          }
          ctx.stroke();
        }
        // As letras, uma por seção, nas posições do símbolo.
        const letras = (t.comando ?? '').split('');
        ctx.fillStyle = COR_DA_DISCIPLINA.ELETRICA;
        ctx.font = `italic bold ${Math.round(11 * fz)}px ui-sans-serif, system-ui, sans-serif`;
        const secoes = secoesDoInterruptor(t);
        const posicoes: [number, number, CanvasTextAlign][] =
          secoes === 1
            ? [[c.x + r * 0.8, c.y - r - 1, 'left']]
            : secoes === 2
              ? [
                  [c.x - r * 0.9, c.y - r - 1, 'right'],
                  [c.x + r * 0.9, c.y - r - 1, 'left'],
                ]
              : [
                  [c.x - r * 0.9, c.y - r - 1, 'right'],
                  [c.x + r * 0.9, c.y - r - 1, 'left'],
                  [c.x, c.y + r + 11, 'center'],
                ];
        posicoes.forEach(([x, y, align], i) => {
          const letra = letras[i];
          if (!letra || !exibicaoEletrica.comando) return;
          ctx.textAlign = align;
          ctx.fillText(letra, x, y);
        });
        ctx.textAlign = 'start';
        ctx.restore();
      }

      // ── A CAIXA DE ESGOTO DETALHADA (27/09/2026, "detalhado também no 2d") ─
      //
      // CI e CG: a parede da caixa e a TAMPA dentro, com a sigla; CS e ralo
      // sifonado: o corpo redondo e a GRELHA. Só com zoom para isso (meia
      // largura >= 6 px); longe, o símbolo cheio de sempre.
      // E4.2: o reservatório entra no mesmo desenho — prisma ou cilindro, com volume e papel.
      const pegada = pegadaDaCaixa2D(t) ?? pegadaDoReservatorio2D(t);
      const caixaDetalhada = !!pegada && emTela(Math.min(pegada.larguraMm, pegada.profundidadeMm) / 2) >= 6;
      if (pegada && caixaDetalhada) {
        const contorno = selecionado ? COR_SELECIONADA : COR_DO_CONTORNO_DA_PECA;
        const centro = paraTela(t.at);
        const sigla = !t.tipoHidraulico
          ? ''
          : t.tipoHidraulico === 'RESERVATORIO'
            ? `${SIGLA_DO_PONTO_HIDRAULICO[t.tipoHidraulico]}${t.papelReservatorio === 'INFERIOR' ? ' inf.' : ''}${t.volumeL != null ? ` ${t.volumeL} L` : ''}`
            : SIGLA_DO_PONTO_HIDRAULICO[t.tipoHidraulico];
        ctx.save();
        ctx.setLineDash([]);
        if (pegada.forma === 'PRISMA') {
          const poligono = (l: number, pr: number) => {
            const k = cantosDaPeca(t.at, { larguraMm: l, profundidadeMm: pr, alturaMm: 0 }, giroDaPeca(t)).map(paraTela);
            ctx.beginPath();
            ctx.moveTo(k[0].x, k[0].y);
            for (const v of k.slice(1)) ctx.lineTo(v.x, v.y);
            ctx.closePath();
          };
          poligono(pegada.larguraMm, pegada.profundidadeMm);
          ctx.fillStyle = '#f4f4f5';
          ctx.fill();
          ctx.strokeStyle = contorno;
          ctx.lineWidth = selecionado ? 2.5 : 1.5;
          ctx.stroke();
          // A tampa: 60 mm de parede de cada lado.
          poligono(Math.max(pegada.larguraMm - 120, pegada.larguraMm * 0.6), Math.max(pegada.profundidadeMm - 120, pegada.profundidadeMm * 0.6));
          ctx.fillStyle = '#d4d4d8';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = '#27272a';
          ctx.font = `bold ${Math.round(11 * fz)}px ui-sans-serif, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(sigla, centro.x, centro.y);
        } else {
          const r = emTela(pegada.larguraMm / 2);
          ctx.beginPath();
          ctx.arc(centro.x, centro.y, r, 0, Math.PI * 2);
          ctx.fillStyle = '#f4f4f5';
          ctx.fill();
          ctx.strokeStyle = contorno;
          ctx.lineWidth = selecionado ? 2.5 : 1.5;
          ctx.stroke();
          // A grelha: disco interno com a malha, recortada nele. A CAIXA D'ÁGUA
          // cilíndrica (E4.2) tem TAMPA, não grelha: o disco liso e o nome dentro.
          const ri = r * 0.72;
          const reservatorio = t.tipoHidraulico === 'RESERVATORIO';
          ctx.beginPath();
          ctx.arc(centro.x, centro.y, reservatorio ? r - Math.max(emTela(60), 1) : ri, 0, Math.PI * 2);
          ctx.fillStyle = '#d4d4d8';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.stroke();
          if (reservatorio) {
            ctx.fillStyle = '#27272a';
            ctx.font = `bold ${Math.round(11 * fz)}px ui-sans-serif, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(sigla, centro.x, centro.y);
          }
          ctx.clip();
          ctx.strokeStyle = '#71717a';
          ctx.beginPath();
          for (let k = -2; k <= 2; k++) {
            const d = (k * ri) / 2.5;
            ctx.moveTo(centro.x - ri, centro.y + d);
            ctx.lineTo(centro.x + ri, centro.y + d);
            ctx.moveTo(centro.x + d, centro.y - ri);
            ctx.lineTo(centro.x + d, centro.y + ri);
          }
          if (!reservatorio) ctx.stroke();
        }
        ctx.restore();
        if (pegada.forma === 'CILINDRO' && t.tipoHidraulico !== 'RESERVATORIO') {
          // A sigla da CS/ralo vai por fora: dentro, a grelha não deixa ler.
          const r = emTela(pegada.larguraMm / 2);
          ctx.fillStyle = COR_DA_DISCIPLINA[t.disciplina];
          ctx.font = `bold ${Math.round(11 * fz)}px ui-sans-serif, system-ui, sans-serif`;
          ctx.fillText(sigla, centro.x + r + 3, centro.y - r - 2);
        }
        ctx.textAlign = 'start';
        ctx.textBaseline = 'alphabetic';
      } else if (primitivasDoSimboloDaPeca(t)) {
        // ── A REDE DE INCÊNDIO (E1.3, 30/09/2026): o símbolo técnico, e não a
        // caixa cheia. O lado é a MAIOR medida da peça (o abrigo do hidrante tem
        // 900 mm), com mínimo de 14 px para o sprinkler de 80 mm não sumir.
        // D1 (10/10/2026): o equipamento de climatização retangular desenha na proporção
        // da peça — o lado é a LARGURA, e o símbolo vem com a profundidade relativa.
        const proporcional = proporcaoDoSimbolo(t.tipoHidraulico, md.larguraMm, md.profundidadeMm) != null;
        const lado = Math.max(emTela(proporcional ? md.larguraMm : Math.max(md.larguraMm, md.profundidadeMm)), 14);
        const cor = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA[t.disciplina];
        ctx.save();
        ctx.setLineDash([]);
        ctx.translate(c.x, c.y);
        ctx.rotate((-(giroDaPeca(t) ?? 0) * Math.PI) / 180);
        ctx.lineWidth = selecionado ? 2.5 : 1.5;
        ctx.strokeStyle = cor;
        // Climatização E3.4: o mesmo laço desenha o símbolo de climatização (EV, CD, difusor…).
        for (const pr of primitivasDoSimboloDaPeca(t, md)!) {
          ctx.beginPath();
          if (pr.tipo === 'circulo') {
            ctx.arc(pr.cx * lado, pr.cy * lado, pr.r * lado, 0, Math.PI * 2);
            ctx.fillStyle = pr.cheio ? cor : '#ffffff';
            ctx.fill();
            ctx.stroke();
          } else if (pr.tipo === 'poligono') {
            pr.pontos.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * lado, y * lado) : ctx.lineTo(x * lado, y * lado)));
            ctx.closePath();
            ctx.fillStyle = pr.cheio ? cor : '#ffffff';
            ctx.fill();
            ctx.stroke();
          } else if (pr.tipo === 'linha') {
            ctx.moveTo(pr.x1 * lado, pr.y1 * lado);
            ctx.lineTo(pr.x2 * lado, pr.y2 * lado);
            ctx.stroke();
          } else {
            ctx.fillStyle = cor;
            ctx.font = `bold ${Math.max(8, Math.round(pr.altura * lado))}px ui-sans-serif, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(pr.texto, pr.x * lado, pr.y * lado);
          }
        }
        ctx.restore();
      } else {
        ctx.fillStyle = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA[t.disciplina];
        ctx.beginPath();
        if (ehLigacaoDireta || ehInterruptor) {
          // Já desenhado acima; o caminho vazio abaixo não pinta nada.
        } else if (terminalEhRedondo(t)) {
          // Redondo é o símbolo de ponto, e é o caso comum. A LUZ sai com o
          // dobro do raio (`FATOR_DO_SIMBOLO_DE_LUZ`).
          const raio = emTela(md.larguraMm / 2) * (ehLuz(t) ? FATOR_DO_SIMBOLO_DE_LUZ : 1);
          ctx.arc(c.x, c.y, selecionado ? raio + 1.5 : raio, 0, Math.PI * 2);
        } else {
          // ⚠️ Quem declarou largura e profundidade DIFERENTES declarou uma peça
          // retangular: desenhá-la redonda esconderia a medida que a pessoa
          // acabou de informar — e esconderia o giro junto, porque um círculo
          // girado é o mesmo círculo.
          const cantos = cantosDaPeca(t.at, md, giroDaPeca(t)).map(paraTela);
          ctx.moveTo(cantos[0].x, cantos[0].y);
          for (const k of cantos.slice(1)) ctx.lineTo(k.x, k.y);
          ctx.closePath();
        }
        ctx.fill();
        // Anel branco por fora: sem ele o ponto some quando cai em cima de uma
        // parede preenchida, que é justamente onde tomada e ponto de água ficam.
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // ── O TERMINAL MECÂNICO (P2.2): o X do difusor dentro da peça ─────────
      // (E3.3: o terminal de ar TIPADO já tem o seu símbolo acima; o X fica para o de texto livre.)
      if (t.disciplina === 'MECANICA' && !selecionado && !temSimboloDeClimatizacao(t.tipoHidraulico)) {
        const meio = emTela(Math.min(md.larguraMm, md.profundidadeMm) / 2);
        if (meio >= 3) {
          ctx.save();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(c.x - meio * 0.6, c.y - meio * 0.6);
          ctx.lineTo(c.x + meio * 0.6, c.y + meio * 0.6);
          ctx.moveTo(c.x + meio * 0.6, c.y - meio * 0.6);
          ctx.lineTo(c.x - meio * 0.6, c.y + meio * 0.6);
          ctx.stroke();
          ctx.restore();
        }
      }

      // ── O PONTO HIDRÁULICO TIPADO (18/09/2026) ────────────────────────────
      //
      // A sigla da ficha ao lado do símbolo — "CH", "VS", "CS" — é o que faz a
      // planta hidráulica se ler sem clicar, como o "TUG · C1" faz na elétrica.
      // E uma marca DENTRO da peça para as que têm desenho consagrado: ralo
      // seco com a diagonal, ralo/caixa sifonada com a cruz, caixa d'água e
      // caixas de inspeção/gordura com o nome escrito quando cabem.
      if (t.tipoHidraulico && !selecionado && !caixaDetalhada) {
        // Incêndio E1.4: a peça numerada escreve o NÚMERO (H-2), não só a sigla.
        const sigla = numerosDeIncendio.get(t.id)?.numero ?? numerosDeClimatizacao.get(t.id)?.numero ?? SIGLA_DO_PONTO_HIDRAULICO[t.tipoHidraulico];
        const meio = emTela(Math.min(md.larguraMm, md.profundidadeMm) / 2);
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.25;
        if (t.tipoHidraulico === 'RALO_SECO' && meio >= 3) {
          ctx.beginPath();
          ctx.moveTo(c.x - meio * 0.6, c.y - meio * 0.6);
          ctx.lineTo(c.x + meio * 0.6, c.y + meio * 0.6);
          ctx.stroke();
        } else if ((t.tipoHidraulico === 'RALO_SIFONADO' || t.tipoHidraulico === 'CAIXA_SIFONADA') && meio >= 3) {
          ctx.beginPath();
          ctx.moveTo(c.x - meio * 0.7, c.y);
          ctx.lineTo(c.x + meio * 0.7, c.y);
          ctx.moveTo(c.x, c.y - meio * 0.7);
          ctx.lineTo(c.x, c.y + meio * 0.7);
          ctx.stroke();
        }
        const grande = meio >= 14;
        ctx.font = `bold ${Math.round(11 * fz)}px ui-sans-serif, system-ui, sans-serif`;
        if (grande && (t.tipoHidraulico === 'RESERVATORIO' || t.tipoHidraulico === 'CAIXA_INSPECAO' || t.tipoHidraulico === 'CAIXA_GORDURA' || t.tipoHidraulico === 'CAIXA_SEPARADORA' || t.tipoHidraulico === 'POCO_DE_RECALQUE')) {
          // Peça grande: o nome DENTRO, em branco; o volume da caixa d'água junto.
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(t.tipoHidraulico === 'RESERVATORIO' && t.volumeL != null ? `${sigla} ${t.volumeL} L` : sigla, c.x, c.y);
        } else {
          // Posicionado e desenhado depois do laço, junto com os textos elétricos (ver `anotar`).
          anotar({
            id: `sigla:${t.id}`,
            donoId: t.id,
            ancora: caixaDaPecaNaTela(t),
            prioridade: PRIORIDADE_DA_ANOTACAO.IDENTIFICACAO,
            linhas: [{ texto: sigla, px: 11 * fz, peso: 'bold', cor: COR_DA_DISCIPLINA[t.disciplina] }],
            atenuada: atenuados.has(t.id),
            naoEletrica: true,
          });
        }
        ctx.restore();
      }

      // ── O CIRCUITO, escrito ao lado do ponto ──────────────────────────────
      //
      // ⚠️ Ele não aparecia em lugar nenhum do desenho. Saber a que circuito uma
      // tomada pertence exigia SELECIONAR a tomada e ler o painel — uma por vez.
      // Relato de uso em 09/09/2026: *"aparentemente o circuito só aparece
      // quando selecionado"*. Numa prancha elétrica de verdade, cada ponto
      // carrega o número do circuito ao lado; é assim que se confere a divisão
      // sem clicar em nada.
      //
      // ⚠️ E o ponto SEM circuito ganha um anel âmbar: é a pendência que o painel
      // de cargas conta, e contá-la sem mostrar ONDE ela está deixa a busca por
      // conta de quem lê. Âmbar é a cor de alerta do sistema.
      if (t.disciplina === 'ELETRICA' && mostrarCircuitos) {
        const circuito = circuitosPorId.get(t.circuitoId ?? '');
        // O raio DESENHADO (a luz sai 2× maior): com o raio da peça, o rótulo
        // da luz nascia dentro do círculo.
        const raio = emTela(md.larguraMm / 2) * (ehLuz(t) ? FATOR_DO_SIMBOLO_DE_LUZ : 1);
        // ⚠️ O ponto sem circuito escreve "?" NO MESMO LUGAR do nome — e não
        // ganha um anel em volta, como eu tinha feito primeiro.
        //
        // O anel era âmbar (#d97706) e o ponto elétrico é âmbar (#eab308): no
        // print do harness ele não lia como alerta, lia como parte do símbolo.
        // A contagem de pixels tinha aprovado — 375 deles —, e só olhar mostrou
        // que a cor certa em cima da cor errada não comunica nada.
        //
        // No lugar do nome, a leitura é imediata: onde os outros dizem "C1",
        // este diz "não se sabe".
        // A SIGLA do tipo vem junto do circuito: "TUG · C1" diz de relance o
        // que é e quem alimenta — as duas perguntas que se faz olhando um ponto
        // numa prancha elétrica. Sem tipo, a sigla vira "?" também.
        const sigla = t.tipoEletrico ? SIGLA_DO_PONTO_ELETRICO[t.tipoEletrico] : null;
        // Só o NÚMERO do circuito ("Luz teto · C4"), não o nome inteiro — o
        // nome ("C4 — Iluminação Ambiente 4") atravessava o cômodo e caía em
        // cima do rótulo do ambiente e dos condutores (15/09/2026). O nome
        // completo está no quadro de cargas e no painel do ponto.
        // E6.3: INFRAESTRUTURA (caixa de passagem, terra, entrada, medidor) não tem
        // circuito por natureza — "CP · ?" dizia "falta circuito" onde não falta
        // nada, e a caixa automática aparece em toda rede longa.
        const infra = !!t.tipoEletrico && TIPOS_DE_INFRAESTRUTURA_ELETRICA.has(t.tipoEletrico);
        // 22/10/2026 (decisão do usuário): na LUMINÁRIA só "C3" — o círculo com a potência dentro
        // já diz que é luz; "Luz teto · C3" era a metade do ruído do print do Garden.
        const luminaria = t.tipoEletrico?.startsWith('ILUMINACAO') ?? false;
        const numeroDoPonto = circuito ? `C${numeroDoCircuito(circuito)}` : '?';
        const texto = luminaria ? numeroDoPonto : infra && !circuito ? `${sigla ?? '?'}` : `${sigla ?? '?'} · ${numeroDoPonto}`;
        const alerta = !(sigla && (circuito || infra));
        // A âncora dos textos é o SÍMBOLO desenhado: o círculo da luz (2×), a caixa da LD, o
        // interruptor com as letras das seções em cima (e a 3ª embaixo), e o anel da sugerida.
        const rInt = Math.max(raio, 7);
        const caixaDoSimbolo = ehInterruptor
          ? { x0: c.x - rInt - 8 * fz, y0: c.y - rInt - 12 * fz, x1: c.x + rInt + 8 * fz, y1: c.y + rInt + (secoesDoInterruptor(t) === 3 ? 14 * fz : 1) }
          : ehLigacaoDireta
            ? caixaDoCirculo(c, Math.max(emTela(md.larguraMm), 10) / 2 + 1)
            : caixaDoCirculo(c, Math.max(raio, 4) + 1);
        const anelDaSugerida = t.sugerida ? Math.max(raio, 5) + 6 : 0;
        const ancora = t.sugerida
          ? caixaDosPontos([{ x: caixaDoSimbolo.x0, y: caixaDoSimbolo.y0 }, { x: caixaDoSimbolo.x1, y: caixaDoSimbolo.y1 }, { x: c.x - anelDaSugerida, y: c.y - anelDaSugerida }, { x: c.x + anelDaSugerida, y: c.y + anelDaSugerida }])
          : caixaDoSimbolo;
        obstaculosDasAnotacoes.push({ id: t.id, caixa: ancora });
        // Circuito no ponto desligado: some o rótulo, MENOS a pendência (ponto sem circuito / sem tipo).
        if (exibicaoEletrica.circuitoNoPonto || alerta) anotar({
          id: `ponto:${t.id}`,
          donoId: t.id,
          ancora,
          prioridade: alerta ? PRIORIDADE_DA_ANOTACAO.PENDENCIA : PRIORIDADE_DA_ANOTACAO.CIRCUITO,
          linhas: [{ texto, px: 11 * fz, peso: 'bold', cor: alerta ? COR_ALERTA : '#334155' }],
          // O interruptor: embaixo e à direita — em cima estão as letras das seções.
          preferidas: ehInterruptor ? (_w, h) => [{ x: c.x + rInt + 3, y: c.y + rInt + (secoesDoInterruptor(t) === 3 ? 26 : 10) - h }] : undefined,
          atenuada: atenuados.has(t.id),
        });

        // ── A POTÊNCIA DENTRO DO CÍRCULO, na convenção da prancha ──────────
        //
        // É o número que se lê dentro do símbolo de luminária: 100, 160, 200.
        // ⚠️ Só na ILUMINAÇÃO: numa tomada o número dentro do símbolo não é
        // convenção nenhuma, e escrevê-lo ali faria a prancha parecer dizer
        // algo que ela não diz.
        //
        // ⚠️ E só quando CABE. Escrito num círculo de 5 px, o número vira uma
        // mancha que esconde o próprio símbolo — pior que não escrever.
        // Na LIGAÇÃO DIRETA a potência vai EMBAIXO, centrada: é o chuveiro de
        // 5.500 VA — o número que decide o circuito dele. Embaixo, e não em
        // cima como na tomada, porque em cima já está "LD · C1" à direita e o
        // print do harness mostrou os dois textos um sobre o outro.
        if (ehLigacaoDireta && t.potenciaW != null && exibicaoEletrica.potencia) {
          anotar({
            id: `potencia:${t.id}`,
            donoId: t.id,
            ancora,
            prioridade: PRIORIDADE_DA_ANOTACAO.VALOR,
            linhas: [{ texto: `${t.potenciaW} ${UNIDADE_DE_POTENCIA}`, px: 10 * fz, peso: 'bold', cor: '#334155' }],
            preferidas: (w) => [{ x: c.x - w / 2, y: ancora.y1 + 2 }],
            atenuada: atenuados.has(t.id),
          });
        }
        if (luminaria && t.potenciaW != null && raio >= 9 && exibicaoEletrica.potencia) {
          ctx.fillStyle = '#ffffff';
          ctx.font = `bold ${Math.min(Math.round(11 * fz), raio)}px ui-sans-serif, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(t.potenciaW), c.x, c.y);
          ctx.textAlign = 'start';
          ctx.textBaseline = 'alphabetic';
        }

        // ── A LETRA DO COMANDO ────────────────────────────────────────────
        //
        // "a", "b", "c": o interruptor `a` comanda a luminária `a`. Vai do
        // outro lado do símbolo, para não disputar espaço com o par
        // tipo · circuito — os dois são lidos ao mesmo tempo.
        if (t.comando && !ehInterruptor && exibicaoEletrica.comando) {
          anotar({
            id: `comando:${t.id}`,
            donoId: t.id,
            ancora,
            prioridade: PRIORIDADE_DA_ANOTACAO.IDENTIFICACAO,
            linhas: [{ texto: t.comando, px: 11 * fz, peso: 'italic bold', cor: COR_DA_DISCIPLINA.ELETRICA }],
            preferidas: (_w, h) => [{ x: c.x + raio + 3, y: c.y + raio + 10 - h }],
            atenuada: atenuados.has(t.id),
          });
        }
      }
    }
    meioTom(false);

    // Os textos da planta — os elétricos e as siglas das peças tipadas —, posicionados JUNTOS e
    // sem colisão (ver `anotar`, acima): a chamada primeiro (por baixo), o fundo branco e o texto.
    {
      // O texto das marcas da verificação (escrito logo depois, por cima) também é obstáculo.
      const marcas = textosDasMarcas.map((tm, i) => ({ id: `marca:${i}`, caixa: { x0: tm.x - 3, y0: tm.y - 9 * fz, x1: tm.x + tm.largura + 3, y1: tm.y + 3 * fz } }));
      const postos = posicionarAnotacoes(anotacoesDaPlanta, [...obstaculosDasAnotacoes, ...marcas], {
        segmentos: segmentosDasAnotacoes,
        ...(vista.escala < ESCALA_MINIMA_DA_CHAMADA_PX_MM ? { raioMaximo: 0 } : {}),
      });
      anotacoesDaPlanta.forEach((a, i) => {
        const p = postos[i];
        meioTom(a.atenuada);
        ctx.save();
        ctx.setLineDash([]);
        if (p.chamada) {
          ctx.strokeStyle = COR_DA_CHAMADA;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(p.chamada.de.x, p.chamada.de.y);
          ctx.lineTo(p.chamada.ate.x, p.chamada.ate.y);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(p.x - 1, p.y, a.largura + 2, a.altura);
        ctx.textAlign = 'start';
        ctx.textBaseline = 'top';
        let y = p.y;
        for (const l of a.linhas) {
          ctx.font = l.fonte;
          ctx.fillStyle = l.cor;
          ctx.fillText(l.texto, a.centrar ? p.x + (a.largura - l.largura) / 2 : p.x, y + (l.altura - l.px) / 2);
          y += l.altura;
        }
        ctx.restore();
      });
      meioTom(false);
    }

    // O texto das marcas da verificação, POR CIMA das peças (ver o passe das marcas, acima).
    for (const tm of textosDasMarcas) {
      meioTom(tm.atenuada);
      ctx.save();
      ctx.font = `bold ${Math.round(9 * fz)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillRect(tm.x - 3, tm.y - 9 * fz, tm.largura + 6, 12 * fz);
      ctx.fillStyle = tm.cor;
      ctx.textAlign = 'start';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(tm.texto, tm.x, tm.y);
      ctx.restore();
    }
    meioTom(false);

    // O QUADRO: um retângulo com o nome ao lado. Símbolo, não medida — ele é
    // uma caixa de 30 a 60 cm e desenhá-lo em escala real o faria sumir na
    // planta inteira, que é justamente onde se procura por ele.
    for (const q of quadrosDoNivel) {
      meioTom(atenuados.has(q.id));
      const selecionado = selecao.has(q.id);
      const c = paraTela(q.at);
      // EM ESCALA, e não mais um quadrado de 9 px: a pegada em planta é
      // LARGURA × PROFUNDIDADE. A altura não aparece aqui — ela é a dimensão
      // vertical, e planta baixa não a mostra; ela vive no 3D e no corte.
      const m = medidasDoQuadro(q);
      // ⚠️ Os cantos vêm em coordenadas do MODELO e passam pelo MESMO `paraTela`
      // do resto da planta. Girar em pixels concordaria com a parede ao lado por
      // acaso, e deixaria de concordar no dia em que a convenção do Y mudasse.
      const k = cantosDaPeca(q.at, m, giroDaPeca(q)).map(paraTela);
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = selecionado ? COR_SELECIONADA : COR_DA_DISCIPLINA.ELETRICA;
      ctx.lineWidth = selecionado ? 2.5 : 1.75;
      ctx.beginPath();
      ctx.moveTo(k[0].x, k[0].y);
      for (const canto of k.slice(1)) ctx.lineTo(canto.x, canto.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // A diagonal é a convenção de prancha para quadro de distribuição — e ela
      // gira junto, senão o símbolo se desmancharia na peça girada.
      ctx.beginPath();
      ctx.moveTo(k[0].x, k[0].y);
      ctx.lineTo(k[2].x, k[2].y);
      ctx.stroke();
      if (q.nome) {
        ctx.fillStyle = '#334155';
        ctx.font = `${Math.round(10 * fz)}px ui-sans-serif, system-ui, sans-serif`;
        // O rótulo fica FORA da caixa girada, à direita do canto mais à direita
        // e acima do mais alto: preso a um canto fixo, ele entraria por cima do
        // desenho em metade dos ângulos.
        ctx.fillText(q.nome, Math.max(...k.map((p) => p.x)) + 3, Math.min(...k.map((p) => p.y)) - 2);
      }
    }
    meioTom(false);

    // E6.2 — CENTRO DE CARGAS: a região em círculo tracejado, a cruz no centro e
    // o ponto da posição sugerida (na parede). Por cima dos quadros: é a marca
    // que se procura. Só no pavimento dela.
    if (centroDeCargas && (!levelId || centroDeCargas.levelId === levelId)) {
      const c = paraTela(centroDeCargas.centro);
      const r = Math.max(6, centroDeCargas.raioMm * vista.escala);
      const cor = COR_DA_DISCIPLINA.ELETRICA;
      ctx.save();
      ctx.strokeStyle = cor;
      ctx.fillStyle = 'rgba(234, 179, 8, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(c.x - 6, c.y);
      ctx.lineTo(c.x + 6, c.y);
      ctx.moveTo(c.x, c.y - 6);
      ctx.lineTo(c.x, c.y + 6);
      ctx.stroke();
      const s = paraTela(centroDeCargas.posicaoSugerida);
      if (Math.hypot(s.x - c.x, s.y - c.y) > 2) {
        ctx.fillStyle = cor;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#334155';
      ctx.font = `${Math.round(10 * fz)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(centroDeCargas.rotulo, c.x, c.y - r - 3);
      ctx.restore();
    }

    /** A hachura do material da peça (3c, entrega 2): fina, embaixo dos traços do símbolo. */
    const desenharHachuraDaPeca = (linhas: ReturnType<typeof hachuraEmPlanta>) => {
      ctx.save();
      ctx.strokeStyle = COR_HACHURA_DA_CAMADA;
      ctx.lineWidth = 0.7;
      ctx.setLineDash([]);
      ctx.beginPath();
      for (const sg of linhas) {
        const p = paraTela(sg.a);
        const q = paraTela(sg.b);
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
      ctx.restore();
    };

    for (const e of escadasDoNivel) {
      meioTom(atenuados.has(e.id));
      const selecionado = selecao.has(e.id);
      const cor = selecionado ? COR_SELECIONADA : COR_ESCADA;
      const anel = contornoDaEscada(e).map(paraTela);
      if (anel.length < 3) continue;

      const pinturaDaEscada = pinturasEmPlanta.get(e.id);
      ctx.fillStyle = pinturaDaEscada?.fundo ?? COR_ESCADA_FUNDO;
      ctx.strokeStyle = cor;
      ctx.lineWidth = selecionado ? 2 : 1.25;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(anel[0].x, anel[0].y);
      for (const q of anel.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (pinturaDaEscada?.linhas.length) desenharHachuraDaPeca(pinturaDaEscada.linhas);

      const CORTE_DA_PLANTA_MM = 1500;
      ctx.lineWidth = 1;
      for (const d of degrausDaEscada(model, e)) {
        const a = paraTela(d.a);
        const b = paraTela(d.b);
        ctx.strokeStyle = cor;
        ctx.setLineDash(d.cotaMm > CORTE_DA_PLANTA_MM ? [4, 3] : []);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // A SETA DE SUBIDA pelo eixo, com a ponta no ultimo vertice, e um
      // circulo no inicio: e de onde se sobe. Juntos tiram a ambiguidade de
      // sentido que uma escada reta teria.
      const eixo = e.pontos.map(paraTela);
      ctx.strokeStyle = cor;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(eixo[0].x, eixo[0].y);
      for (const q of eixo.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.stroke();
      const pen = eixo[eixo.length - 2] ?? eixo[0];
      const ult = eixo[eixo.length - 1];
      const ang = Math.atan2(ult.y - pen.y, ult.x - pen.x);
      ctx.fillStyle = cor;
      ctx.beginPath();
      ctx.moveTo(ult.x, ult.y);
      ctx.lineTo(ult.x - 8 * Math.cos(ang - 0.45), ult.y - 8 * Math.sin(ang - 0.45));
      ctx.lineTo(ult.x - 8 * Math.cos(ang + 0.45), ult.y - 8 * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(eixo[0].x, eixo[0].y, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `600 ${Math.round(9 * fz)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const prefixo = e.rotulo ? `${e.rotulo} · ` : '';
      ctx.fillText(`${prefixo}${e.tipo === 'RAMPA' ? 'rampa' : 'sobe'}`, eixo[0].x + 6, eixo[0].y - 8);
      ctx.textBaseline = 'alphabetic';
    }
    meioTom(false);

    // ── COMPONENTES (E7.1): caixa com o símbolo da ficha; sugerido tracejado. ──
    for (const c of componentes) {
      meioTom(atenuados.has(c.id));
      if (ocultos.has(c.id)) continue;
      const selecionado = selecao.has(c.id);
      const familia = humanizada ? COR_DA_FAMILIA[c.familia] : null;
      const faseDoComponente = fases?.get(c.id);
      const corDaFaseDoComponente = faseDoComponente && faseDoComponente !== 'NOVO' ? COR_DA_FASE[faseDoComponente] : null;
      const cor = selecionado ? COR_SELECIONADA : corDaFaseDoComponente ? corDaFaseDoComponente.traco : familia ? familia.traco : COR_COMPONENTE;
      const anel = contornoDoComponente(c).map(paraTela);
      // FAMÍLIAS ANINHADAS (P2.18): o CONJUNTO é agrupamento — contorno tracejado
      // fino, sem preenchimento, para os filhos aparecerem por dentro.
      const ehPai = CATALOGO_DE_COMPONENTES[c.tipoId]?.simbolo === 'CONJUNTO';
      ctx.fillStyle = corDaFaseDoComponente ? corDaFaseDoComponente.fundo : familia ? familia.fundo : COR_COMPONENTE_FUNDO;
      ctx.strokeStyle = cor;
      ctx.lineWidth = selecionado ? 2 : ehPai ? 0.9 : 1.1;
      ctx.setLineDash(ehPai ? [7, 4] : c.sugerido || corDaFaseDoComponente?.tracejado ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(anel[0].x, anel[0].y);
      for (const q of anel.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.closePath();
      const pinturaDoComponente = ehPai ? undefined : pinturasEmPlanta.get(c.id);
      // 3c, entrega 2: com material, o fundo é o dele — menos na fase de reforma, cuja cor diz mais.
      if (pinturaDoComponente?.fundo && !corDaFaseDoComponente) ctx.fillStyle = pinturaDoComponente.fundo;
      if (!ehPai) ctx.fill();
      ctx.strokeStyle = cor;
      // F16: a CAIXA só é contornada quando diz algo (selecionada, sugerida, fase de reforma, conjunto) — no
      // resto, o contorno é o do SÍMBOLO (cantos arredondados, a bacia oval), e a caixa por cima o duplicaria.
      if (selecionado || ehPai || c.sugerido || corDaFaseDoComponente) ctx.stroke();
      ctx.setLineDash([]);
      // A hachura DEPOIS do contorno: ela abre um path novo, e o stroke da caixa riscaria as linhas dela.
      if (pinturaDoComponente?.linhas.length && !corDaFaseDoComponente) desenharHachuraDaPeca(pinturaDoComponente.linhas);
      if (ehPai) continue;
      // Símbolo: no espaço local da peça (x ao longo da largura, y da frente ao encosto),
      // levado ao mundo pelos cantos: anel[0]→anel[1] é a largura, anel[0]→anel[3] a profundidade.
      const ux = { x: (anel[1].x - anel[0].x), y: (anel[1].y - anel[0].y) };
      const uy = { x: (anel[3].x - anel[0].x), y: (anel[3].y - anel[0].y) };
      const P = (fx: number, fy: number) => ({ x: anel[0].x + ux.x * fx + uy.x * fy, y: anel[0].y + ux.y * fx + uy.y * fy });
      const larguraPx = Math.hypot(ux.x, ux.y);
      const profPx = Math.hypot(uy.x, uy.y);
      if (larguraPx >= 10 && profPx >= 10) {
        ctx.strokeStyle = cor;
        // F16: o símbolo do TIPO nas medidas da peça (`linhasDoMobiliario` — a mesma fonte dos dois PDFs e da
        // miniatura), com a pena de cada linha e o detalhe fino só com a peça grande o bastante na tela.
        // Polilinhas em mm LOCAIS (x ao longo da largura, y da frente ao encosto), levadas à tela pelos cantos.
        const detalhe = Math.min(larguraPx, profPx) >= PX_MINIMO_DO_DETALHE;
        for (const l of linhasDoMobiliario(c.tipoId, c.larguraMm, c.profundidadeMm, { detalhe })) {
          ctx.lineWidth = PENA_PX[l.pena] * (selecionado ? 1.3 : 1);
          ctx.setLineDash(l.tracejado ? [4, 3] : []);
          ctx.beginPath();
          l.pts.forEach(([x, y], i) => {
            const q = P(x / c.larguraMm, y / c.profundidadeMm);
            if (i) ctx.lineTo(q.x, q.y);
            else ctx.moveTo(q.x, q.y);
          });
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
      // A FOLGA de manutenção da reserva (E11.1), tracejada e fina: é o que o clash confere.
      const folgaMm = c.familia === 'CLIMATIZACAO' ? (CATALOGO_DE_COMPONENTES[c.tipoId]?.folgaMm ?? 0) : 0;
      if (folgaMm > 0) {
        const anelDaFolga = contornoDoComponente({ at: c.at, larguraMm: c.larguraMm + 2 * folgaMm, profundidadeMm: c.profundidadeMm + 2 * folgaMm, rotacaoGraus: c.rotacaoGraus }).map(paraTela);
        ctx.strokeStyle = cor;
        ctx.lineWidth = 0.8;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(anelDaFolga[0].x, anelDaFolga[0].y);
        for (const q of anelDaFolga.slice(1)) ctx.lineTo(q.x, q.y);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (larguraPx >= 40 && profPx >= 14) {
        ctx.font = `${Math.round(8 * fz)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = cor;
        const centroPx = P(0.5, 0.3);
        // O OUTRO (3c) escreve o nome do modelo — a caixa sozinha não diz o que é.
        ctx.fillText(textoDaPecaNaPlanta(c) ?? (c.rotulo || CATALOGO_DE_COMPONENTES[c.tipoId]?.rotulo || c.tipoId), centroPx.x, centroPx.y);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
    }
    meioTom(false);
    // Prévia do componente sob o cursor.
    if (tool === 'componente' && cursor) {
      const f = CATALOGO_DE_COMPONENTES[tipoDeComponente];
      const anel = contornoDoComponente({ at: cursor, larguraMm: f.larguraMm, profundidadeMm: f.profundidadeMm, rotacaoGraus: 0 }).map(paraTela);
      ctx.strokeStyle = COR_COMPONENTE;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(anel[0].x, anel[0].y);
      for (const q of anel.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ── VAGAS (E2.5): retângulo com o tipo e o número; sugerida tracejada. ──
    for (const v of vagas) {
      meioTom(atenuados.has(v.id));
      if (ocultos.has(v.id)) continue;
      const selecionado = selecao.has(v.id);
      const cor = selecionado ? COR_SELECIONADA : COR_VAGA;
      const anel = contornoDaVaga(v).map(paraTela);
      ctx.fillStyle = COR_VAGA_FUNDO;
      ctx.strokeStyle = cor;
      ctx.lineWidth = selecionado ? 2 : 1.25;
      ctx.setLineDash(v.sugerida ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(anel[0].x, anel[0].y);
      for (const q of anel.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      // Faixa da PCD: a terça parte do lado direito, hachurada com a diagonal.
      if (v.tipo === 'PCD') {
        const t = 1200 / v.larguraMm;
        const p0 = { x: anel[0].x + (anel[1].x - anel[0].x) * (1 - t), y: anel[0].y + (anel[1].y - anel[0].y) * (1 - t) };
        const p3 = { x: anel[3].x + (anel[2].x - anel[3].x) * (1 - t), y: anel[3].y + (anel[2].y - anel[3].y) * (1 - t) };
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(anel[2].x, anel[2].y);
        ctx.stroke();
      }
      const cx = (anel[0].x + anel[2].x) / 2;
      const cy = (anel[0].y + anel[2].y) / 2;
      const larguraPx = Math.hypot(anel[1].x - anel[0].x, anel[1].y - anel[0].y);
      if (larguraPx >= 18) {
        ctx.font = `600 ${Math.round(9 * fz)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = cor;
        const sigla = v.tipo === 'COMUM' ? '' : v.tipo === 'PCD' ? 'PCD' : v.tipo === 'IDOSO' ? 'IDOSO' : 'MOTO';
        ctx.fillText([v.numero ?? '', sigla].filter(Boolean).join(' ') || 'vaga', cx, cy);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
    }
    meioTom(false);
    // Prévia da vaga sob o cursor.
    if (tool === 'vaga' && cursor) {
      const d = DIMENSAO_DA_VAGA[tipoDeVaga];
      const anel = contornoDaVaga({ at: cursor, larguraMm: d.larguraMm, comprimentoMm: d.comprimentoMm, rotacaoGraus: 0 }).map(paraTela);
      ctx.strokeStyle = COR_VAGA;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(anel[0].x, anel[0].y);
      for (const q of anel.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ── NÚCLEO VERTICAL (E2.4): caixa com as diagonais (o símbolo de vazio na
    // planta) e o rótulo. Desenhado em todo pavimento que atravessa.
    for (const n of nucleos) {
      meioTom(atenuados.has(n.id));
      if (ocultos.has(n.id) || n.ring.length < 3) continue;
      const selecionado = selecao.has(n.id);
      const cor = selecionado ? COR_SELECIONADA : COR_NUCLEO;
      const anel = n.ring.map(paraTela);
      ctx.fillStyle = COR_NUCLEO_FUNDO;
      ctx.strokeStyle = cor;
      ctx.lineWidth = selecionado ? 2 : 1.5;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(anel[0].x, anel[0].y);
      for (const q of anel.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Diagonais: canto a canto oposto (no retângulo, o X clássico).
      const xs = anel.map((p) => p.x);
      const ys = anel.map((p) => p.y);
      const c0 = { x: Math.min(...xs), y: Math.min(...ys) };
      const c1 = { x: Math.max(...xs), y: Math.max(...ys) };
      ctx.lineWidth = 1;
      ctx.setLineDash(n.tipo === 'SHAFT' ? [4, 3] : []);
      ctx.beginPath();
      ctx.moveTo(c0.x, c0.y);
      ctx.lineTo(c1.x, c1.y);
      ctx.moveTo(c1.x, c0.y);
      ctx.lineTo(c0.x, c1.y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (c1.x - c0.x >= 28) {
        ctx.font = `600 ${Math.round(9 * fz)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = cor;
        const texto = n.rotulo || (n.tipo === 'ELEVADOR' ? 'ELEV.' : 'SHAFT');
        ctx.fillText(texto, (c0.x + c1.x) / 2, (c0.y + c1.y) / 2);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
    }
    meioTom(false);
    // Prévia do núcleo em curso: retângulo tracejado do primeiro canto ao cursor.
    if ((tool === 'nucleo' || tool === 'gerar-escada') && pontoNucleo && cursor) {
      const a = paraTela(pontoNucleo);
      const z = paraTela(cursor);
      ctx.strokeStyle = COR_NUCLEO;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(Math.min(a.x, z.x), Math.min(a.y, z.y), Math.abs(z.x - a.x), Math.abs(z.y - a.y));
      ctx.setLineDash([]);
      rotuloDoTraco(ctx, `${(Math.abs(cursor.x - pontoNucleo.x) / 1000).toFixed(2).replace('.', ',')} × ${(Math.abs(cursor.y - pontoNucleo.y) / 1000).toFixed(2).replace('.', ',')} m`, a, z, 2, COR_NUCLEO);
    }

    // Alcas da escada selecionada: nos vertices do EIXO, que e o que se
    // arrasta. A pegada segue sozinha.
    const escadaParaAlca = escadasDoNivel.find((e) => e.id === unicoSelecionado);
    if (escadaParaAlca && !movendoEscada && !movendoSelecao) {
      for (const q of escadaParaAlca.pontos) {
        const t = paraTela(q);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = COR_SELECIONADA;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.rect(t.x - 4, t.y - 4, 8, 8);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Previa da escada em arraste de vertice: a pegada com o vertice ja no
    // destino, pela razao da previa da estrutura.
    if (movendoEscada && destinoPonta) {
      const e = escadasDoNivel.find((x) => x.id === movendoEscada.escadaId);
      if (e) {
        const pontos = e.pontos.map((q, i) => (i === movendoEscada.index ? destinoPonta : q));
        const anel = contornoDaEscada({ ...e, pontos }).map(paraTela);
        if (anel.length >= 3) {
          ctx.strokeStyle = COR_SELECIONADA;
          ctx.lineWidth = 1.5;
          ctx.globalAlpha = 0.5;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(anel[0].x, anel[0].y);
          for (const q of anel.slice(1)) ctx.lineTo(q.x, q.y);
          ctx.closePath();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }
      }
    }

    // Alças da água selecionada — a mesma convenção da estrutura.
    const aguaParaAlca = aguasDoNivel.find((r) => r.id === unicoSelecionado);
    if (aguaParaAlca && !movendoAgua && !movendoSelecao) {
      for (const p of aguaParaAlca.pontos) {
        const t = paraTela(p);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = COR_SELECIONADA;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.rect(t.x - 4, t.y - 4, 8, 8);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Prévia da água em arraste de vértice — pela razão da prévia da estrutura.
    if (movendoAgua && destinoPonta) {
      const r = aguasDoNivel.find((x) => x.id === movendoAgua.aguaId);
      if (r) {
        const anel = r.pontos
          .map((p, i) => (i === movendoAgua.index ? destinoPonta : p))
          .map(paraTela);
        ctx.strokeStyle = COR_SELECIONADA;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(anel[0].x, anel[0].y);
        for (const p of anel.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
    }

    // PRÉVIA DA PEÇA EM ARRASTE — onde ela para se soltar agora.
    //
    // A parede e a divisa já tinham a sua desde sempre; a estrutura, não. Sem
    // ela, arrastar um pilar não mostra NADA até soltar: a peça fica no lugar
    // antigo, o cursor anda sozinho e não há como saber se o encaixe pegou —
    // que é metade da confusão do relato de 01/09/2026.
    //
    // Usa `contornoEmPlanta` sobre uma cópia com o vértice já no destino: a
    // mesma função do desenho de verdade, então a prévia não pode divergir da
    // peça que vai nascer.
    if (movendoEstrutura && destinoPonta) {
      const s = estruturasDoNivel.find((x) => x.id === movendoEstrutura.structuralId);
      if (s) {
        const pontos = s.pontos.map((p, i) =>
          i === movendoEstrutura.index ? destinoPonta : p,
        );
        ctx.strokeStyle = COR_SELECIONADA;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        if (s.circular && FORMA_ESTRUTURAL[s.kind] === 'PONTO') {
          const c = paraTela(pontos[0]);
          ctx.arc(c.x, c.y, Math.max(1, (s.larguraMm / 2) * vista.escala), 0, Math.PI * 2);
        } else {
          const anel = contornoEmPlanta({ ...s, pontos }).map(paraTela);
          if (anel.length > 0) {
            ctx.moveTo(anel[0].x, anel[0].y);
            for (const p of anel.slice(1)) ctx.lineTo(p.x, p.y);
            ctx.closePath();
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
    }

    // A CONEXÃO QUE PEGOU, por cima de tudo que é concreto.
    //
    // Sem marca, o bloco salta os últimos milímetros sozinho e o gesto vira
    // mistério: "por que ele pulou?" e, pior, "ele pulou para ONDE?". O alvo é
    // desenhado no ponto de encontro — os dois coincidem, então um anel só já
    // diz qual par grudou.
    if (conexaoArmada) {
      const t = paraTela(conexaoArmada.em);
      ctx.strokeStyle = COR_CONEXAO;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = COR_CONEXAO;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Prévia da peça em curso — o segundo clique da viga e o contorno da laje.
    // Sem ela, os gestos de duas etapas não dão retorno nenhum entre um clique e
    // o outro, e o usuário não sabe se o primeiro registrou.
    if (tool === 'estrutural' && cursor) {
      ctx.strokeStyle = COR_PREVIA;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      if (eixoEstrutural) {
        const a = paraTela(eixoEstrutural);
        const z = paraTela(cursor);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(z.x, z.y);
        ctx.stroke();
      }
      if (anelEstrutural.length > 0) {
        ctx.beginPath();
        const p0 = paraTela(anelEstrutural[0]);
        ctx.moveTo(p0.x, p0.y);
        for (const p of anelEstrutural.slice(1)) {
          const t = paraTela(p);
          ctx.lineTo(t.x, t.y);
        }
        const c = paraTela(cursor);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Prévia da ÁGUA em curso — o contorno fechando, como a laje.
    if (tool === 'telhado' && cursor && anelAgua.length > 0) {
      ctx.strokeStyle = COR_TELHADO;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      const p0 = paraTela(anelAgua[0]);
      ctx.moveTo(p0.x, p0.y);
      for (const p of anelAgua.slice(1)) {
        const t = paraTela(p);
        ctx.lineTo(t.x, t.y);
      }
      const c = paraTela(cursor);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Previa do EIXO da escada em curso: a polilinha ate o cursor.
    if (tool === 'escada' && cursor && caminhoEscada.length > 0) {
      ctx.strokeStyle = COR_ESCADA;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      const p0 = paraTela(caminhoEscada[0]);
      ctx.moveTo(p0.x, p0.y);
      for (const q of caminhoEscada.slice(1)) {
        const t = paraTela(q);
        ctx.lineTo(t.x, t.y);
      }
      const c = paraTela(cursor);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ── A MARCA DO CORTE ─────────────────────────────────────────────────────
    //
    // Por cima de tudo, e em AZUL: ela não é construção, é anotação sobre o
    // desenho — a mesma família da cota. Traço-e-ponto é a convenção de prancha
    // para linha de corte, e é o que a distingue de uma parede fina à distância.
    //
    // As SETAS são o que diz para que lado se olha, e sem elas a marca não
    // significa nada: a mesma linha produz dois desenhos opostos.
    // EIXOS DA MALHA (E1.4): traço-ponto fino, cinza-azulado, com a BOLHA e o
    // nome nas duas pontas — a convenção de prancha. Sem nome, só a linha
    // (linha de referência). Desenhados antes dos cortes, por baixo deles.
    // A PRÉVIA da gaveta "Eixos automáticos" (07/10/2026) usa o mesmo desenho, tracejada em `COR_PREVIA`.
    // A faixa das cotas com a folga dos tiques e das chamadas (4 px além da linha) e mais um respiro.
    // A BOLHA FORA DO DESENHO INTEIRO (10/10/2026, pendência 8): a faixa evitada é cotas ∪ desenho do pavimento —
    // paredes, divisas, blocos, sub-regiões, vagas, estrutura e ambientes —, para nenhum nome de ambiente, rótulo de
    // vaga ou de sub-região ficar sob a bolha.
    const faixaDoDesenho = faixaVazia();
    if (Number.isFinite(faixaDasCotas.minX)) crescerFaixa(faixaDoDesenho, { x: faixaDasCotas.minX, y: faixaDasCotas.minY }, { x: faixaDasCotas.maxX, y: faixaDasCotas.maxY });
    for (const p of [
      ...paredesDoNivel.flatMap((w) => [w.a, w.b]),
      ...limitesDoNivel.flatMap((b) => [b.a, b.b]),
      ...(model.blocos ?? []).filter((b) => !levelId || b.levelId === levelId).flatMap((b) => b.pontos),
      ...subRegioes.flatMap((s) => s.pontos),
      ...vagas.flatMap((v) => contornoDaVaga(v)),
      ...estruturasDoNivel.flatMap((e) => contornoEmPlanta(e)),
      ...ambientesDoNivel.flatMap((s) => s.ring),
    ])
      crescerFaixa(faixaDoDesenho, paraTela(p));
    const faixaDosEixos = Number.isFinite(faixaDoDesenho.minX)
      ? { minX: faixaDoDesenho.minX - 8, minY: faixaDoDesenho.minY - 8, maxX: faixaDoDesenho.maxX + 8, maxY: faixaDoDesenho.maxY + 8 }
      : null;
    const RAIO_DA_BOLHA = 10;
    // AS BOLHAS DE TODOS OS EIXOS DE UMA VEZ (08/10/2026): por fora das cotas e ESCALONADAS — a que encostaria na
    // vizinha vai para a fileira de fora. Os do modelo e os da prévia juntos (um não pode cair em cima do outro).
    const eixosNaTela = [...eixos, ...(eixosPrevistos ?? [])].map((e) => ({ a: paraTela(e.a), b: paraTela(e.b), nome: e.nome }));
    const bolhasNaTela = bolhasDosEixos(eixosNaTela, RAIO_DA_BOLHA, faixaDosEixos, 2);
    const desenharEixo = (e: { a: Point; b: Point; nome: string }, cor: string, largura: number, previa: boolean, bolhas: BolhasDoEixo | null) => {
      const raio = RAIO_DA_BOLHA;
      const ta = paraTela(e.a);
      const tb = paraTela(e.b);
      const ini = bolhas ? bolhas.linhaA : ta;
      const fim = bolhas ? bolhas.linhaB : tb;
      ctx.strokeStyle = cor;
      ctx.lineWidth = largura;
      ctx.setLineDash(previa ? [6, 4] : [14, 4, 2, 4]);
      ctx.beginPath();
      ctx.moveTo(ini.x, ini.y);
      ctx.lineTo(fim.x, fim.y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (bolhas) {
        for (const q of [bolhas.centroA, bolhas.centroB]) {
          ctx.beginPath();
          ctx.arc(q.x, q.y, raio, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = cor;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = cor;
          ctx.font = `600 ${Math.round(10 * fz)}px ui-sans-serif, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(e.nome, q.x, q.y);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
        }
      }
    };
    eixos.forEach((e, i) => {
      const selecionado = selecao.has(e.id);
      desenharEixo(e, selecionado ? COR_SELECIONADA : COR_EIXO, selecionado ? 2 : 1, false, bolhasNaTela[i]);
      const ta = paraTela(e.a);
      const tb = paraTela(e.b);
      if (selecionado && unicoSelecionado === e.id && !movendoSelecao) {
        for (const t of [ta, tb]) {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = COR_SELECIONADA;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.rect(t.x - 4, t.y - 4, 8, 8);
          ctx.fill();
          ctx.stroke();
        }
      }
    });
    (eixosPrevistos ?? []).forEach((e, i) => desenharEixo(e, COR_PREVIA, 1.5, true, bolhasNaTela[eixos.length + i]));
    // ── GUARDA-CORPOS (E7.3): guarda-corpo = linha dupla com balaústres a cada
    // 12 cm; corrimão = linha simples grossa. Sugerido tracejado. ──
    const desenharGuardaCorpo = (pontos: Point[], tipo: TipoDeGuardaCorpo, cor: string, tracejado: boolean, largura: number, espessuraMm?: number) => {
      // Com espessura (0.114.0 — o da varanda na linha da fachada leva a da parede): as duas linhas são as FACES, a meia
      // espessura do eixo para cada lado, como a parede ao lado. Sem ela, o desenho de sempre (linha + outra a 4 px).
      const meia = espessuraMm ? (espessuraMm / 2) * vista.escala : 0;
      const deslocada = (lado: number) =>
        pontos.map((p, i) => {
          const q = pontos[Math.min(i + 1, pontos.length - 1)];
          const r = pontos[Math.max(i - 1, 0)];
          const dx = i < pontos.length - 1 ? q.x - p.x : p.x - r.x;
          const dy = i < pontos.length - 1 ? q.y - p.y : p.y - r.y;
          const L = Math.hypot(dx, dy) || 1;
          const t = paraTela(p);
          const fim = paraTela({ x: p.x + dx / L, y: p.y + dy / L });
          const Lt = Math.hypot(fim.x - t.x, fim.y - t.y) || 1;
          return { x: t.x + (-(fim.y - t.y) / Lt) * meia * lado, y: t.y + ((fim.x - t.x) / Lt) * meia * lado };
        });
      const tela = meia > 0 && tipo === 'GUARDA_CORPO' ? deslocada(-1) : pontos.map(paraTela);
      ctx.strokeStyle = cor;
      ctx.setLineDash(tracejado ? [6, 4] : []);
      ctx.lineWidth = tipo === 'CORRIMAO' ? largura + 1.5 : largura;
      ctx.beginPath();
      ctx.moveTo(tela[0].x, tela[0].y);
      for (const q of tela.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.stroke();
      if (tipo === 'GUARDA_CORPO') {
        // segunda linha deslocada 4 px e balaústres perpendiculares
        for (let k = 1; k < tela.length; k++) {
          const a = tela[k - 1];
          const b = tela[k];
          const L = Math.hypot(b.x - a.x, b.y - a.y);
          if (L < 1) continue;
          const afastamento = meia > 0 ? Math.max(4, 2 * meia) : 4;
          const nx = (-(b.y - a.y) / L) * afastamento;
          const ny = ((b.x - a.x) / L) * afastamento;
          ctx.lineWidth = largura * 0.7;
          ctx.beginPath();
          ctx.moveTo(a.x + nx, a.y + ny);
          ctx.lineTo(b.x + nx, b.y + ny);
          ctx.stroke();
          const passo = Math.max(6, 120 * vista.escala);
          ctx.lineWidth = 1;
          for (let d = passo / 2; d < L; d += passo) {
            const px = a.x + ((b.x - a.x) * d) / L;
            const py = a.y + ((b.y - a.y) * d) / L;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + nx, py + ny);
            ctx.stroke();
          }
        }
      }
      ctx.setLineDash([]);
    };
    for (const g of guardaCorpos) {
      meioTom(atenuados.has(g.id));
      const selecionado = selecao.has(g.id);
      // A ponta presa no T da fachada para na face da parede atravessada, não no eixo dela (print de 08/12/2026).
      const pegadas = pegadasDosGuardaCorpos.get(g.id);
      // Com peças: cada peça vista de cima, na cor e hachura do material. Sem lista: o desenho de sempre.
      if (pegadas) pintarPegadasNaTela(ctx, pegadas, paraTela, { contorno: selecionado ? COR_SELECIONADA : COR_GUARDA_CORPO, tracejado: !!g.sugerido });
      else desenharGuardaCorpo(pontosDesenhadosDoGuardaCorpo(g.pontos, paredesDoNivel), g.tipo, selecionado ? COR_SELECIONADA : COR_GUARDA_CORPO, !!g.sugerido, selecionado ? 2.5 : 1.6, g.espessuraMm);
    }
    meioTom(false);
    if (tool === 'guardacorpo' && pontoGuardaCorpo && cursor) {
      desenharGuardaCorpo([pontoGuardaCorpo, cursor], tipoDeGuardaCorpo, COR_GUARDA_CORPO, true, 1.4);
    }
    if (tool === 'muro' && pontoMuro && cursor) {
      const a = paraTela(pontoMuro);
      const b = paraTela(cursor);
      ctx.strokeStyle = COR_MURO_DE_DIVISA;
      ctx.lineWidth = Math.max(2, 150 * vista.escala);
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // ── MUROS (0.104.0): a alvenaria como faixa hachurada na espessura; a grade como linha com montantes; o misto, os
    // dois juntos. O portão é o vão: a folha (pedestre em arco de giro, garagem em linha tracejada de correr). ──
    for (const m of muros) {
      meioTom(atenuados.has(m.id));
      const selecionado = selecao.has(m.id);
      const cor = selecionado ? COR_SELECIONADA : m.tipo === 'GRADE' ? COR_GRADE_DO_MURO : COR_MURO_DE_DIVISA;
      const meia = (m.espessuraMm / 2) * vista.escala;
      for (const t of trechosDoMuro(model, m)) {
        const a = paraTela(t.a);
        const b = paraTela(t.b);
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        if (L < 0.5) continue;
        const nx = (-(b.y - a.y) / L) * Math.max(meia, 1.5);
        const ny = ((b.x - a.x) / L) * Math.max(meia, 1.5);
        ctx.strokeStyle = cor;
        ctx.lineWidth = selecionado ? 2.2 : 1.2;
        if (m.tipo !== 'GRADE') {
          ctx.fillStyle = selecionado ? 'rgba(37, 99, 235, 0.18)' : 'rgba(120, 113, 108, 0.28)';
          ctx.beginPath();
          ctx.moveTo(a.x + nx, a.y + ny);
          ctx.lineTo(b.x + nx, b.y + ny);
          ctx.lineTo(b.x - nx, b.y - ny);
          ctx.lineTo(a.x - nx, a.y - ny);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        if (m.tipo !== 'ALVENARIA') {
          // a grade: o eixo e os montantes a cada 15 cm (no misto, por cima da mureta)
          ctx.strokeStyle = selecionado ? COR_SELECIONADA : COR_GRADE_DO_MURO;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          const passo = Math.max(5, 150 * vista.escala);
          ctx.lineWidth = 1;
          for (let d = passo / 2; d < L; d += passo) {
            const px = a.x + ((b.x - a.x) * d) / L;
            const py = a.y + ((b.y - a.y) * d) / L;
            ctx.beginPath();
            ctx.arc(px, py, 1.2, 0, Math.PI * 2);
            ctx.fillStyle = selecionado ? COR_SELECIONADA : COR_GRADE_DO_MURO;
            ctx.fill();
          }
        }
      }
      for (const v of vaosDosPortoes(model, m)) {
        const a = paraTela(v.a);
        const b = paraTela(v.b);
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        if (L < 0.5) continue;
        ctx.strokeStyle = selecionado ? COR_SELECIONADA : cor;
        ctx.lineWidth = 1;
        if (v.portao.tipo === 'PEDESTRE') {
          // a folha aberta a 90° para dentro do lote e o arco do giro
          const ux = (b.x - a.x) / L;
          const uy = (b.y - a.y) / L;
          const fx = a.x - uy * L;
          const fy = a.y + ux * L;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(fx, fy);
          ctx.stroke();
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          const ang0 = Math.atan2(b.y - a.y, b.x - a.x);
          const ang1 = Math.atan2(fy - a.y, fx - a.x);
          ctx.arc(a.x, a.y, L, Math.min(ang0, ang1), Math.max(ang0, ang1));
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.setLineDash([8, 4]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    meioTom(false);
    // TRECHOS DE REVESTIMENTO DE PAREDE (13/12/2026): faixa larga e translúcida ao longo da face, desenhada ANTES do
    // rodapé (que fica por cima); sugerido tracejado. Selecionado, mais grosso e na cor da seleção.
    for (const r of revestimentos) {
      if (r.pontos.length < 2) continue;
      meioTom(atenuados.has(r.id));
      const selecionado = selecao.has(r.id);
      ctx.save();
      ctx.globalAlpha *= selecionado ? 0.9 : 0.5;
      ctx.strokeStyle = selecionado ? COR_SELECIONADA : COR_REVESTIMENTO;
      ctx.lineWidth = selecionado ? 6 : 4;
      ctx.lineCap = 'butt';
      ctx.setLineDash(r.sugerido ? [6, 4] : []);
      const tela = r.pontos.map(paraTela);
      ctx.beginPath();
      ctx.moveTo(tela[0].x, tela[0].y);
      for (const q of tela.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.stroke();
      ctx.restore();
    }
    meioTom(false);
    // TRECHOS DE RODAPÉ (P2.21): linha fina castanha ao pé da parede; sugerido tracejado.
    const desenharRodape = (pontos: Point[], cor: string, tracejado: boolean, largura: number) => {
      if (pontos.length < 2) return;
      ctx.save();
      ctx.strokeStyle = cor;
      ctx.lineWidth = largura;
      ctx.setLineDash(tracejado ? [5, 4] : []);
      const tela = pontos.map(paraTela);
      ctx.beginPath();
      ctx.moveTo(tela[0].x, tela[0].y);
      for (const q of tela.slice(1)) ctx.lineTo(q.x, q.y);
      ctx.stroke();
      // Traços curtos transversais nas pontas: o símbolo de rodapé em planta.
      for (const p of [tela[0], tela[tela.length - 1]]) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    for (const r of rodapes) {
      meioTom(atenuados.has(r.id));
      const selecionado = selecao.has(r.id);
      ctx.fillStyle = selecionado ? COR_SELECIONADA : COR_RODAPE;
      desenharRodape(r.pontos, selecionado ? COR_SELECIONADA : COR_RODAPE, !!r.sugerido, selecionado ? 2.5 : 1.4);
    }
    meioTom(false);
    if (tool === 'rodape' && pontoRodape && cursor) {
      ctx.fillStyle = COR_RODAPE;
      desenharRodape([pontoRodape, cursor], COR_RODAPE, true, 1.2);
    }

    // ── ANOTAÇÕES (E8.1): texto, leader, linha, hachura, cota angular — a
    // mesma geometria do PDF/DXF (`blueprintAnotacoes.ts`). ──
    const desenharAnotacao = (a: Pick<Anotacao, 'tipo' | 'pontos' | 'texto' | 'alturaMm' | 'traco' | 'hachura' | 'rotacaoGraus' | 'cor'> & Partial<Pick<Anotacao, 'material' | 'fundo' | 'tracejadoMm'>>, selecionada: boolean, previa: boolean) => {
      const cor = selecionada ? COR_SELECIONADA : a.cor || COR_ANOTACAO;
      const tela = a.pontos.map(paraTela);
      const pxTexto = Math.max(9, a.alturaMm * vista.escala);
      ctx.save();
      ctx.strokeStyle = cor;
      ctx.fillStyle = cor;
      ctx.lineWidth = selecionada ? 2 : 1.2;
      ctx.setLineDash(previa ? [6, 4] : tracejadoMm(a.traco, a.alturaMm, a.tracejadoMm).map((d) => Math.max(2, d * vista.escala)));
      const linhaTela = (p: { x: number; y: number }, q: { x: number; y: number }) => {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      };
      const escreverEm = (p: { x: number; y: number }, texto: string, graus: number, alinhar: CanvasTextAlign = 'left') => {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((-graus * Math.PI) / 180);
        ctx.font = `${pxTexto}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = alinhar;
        ctx.textBaseline = 'alphabetic';
        ctx.setLineDash([]);
        texto.split('\n').forEach((linha, i) => ctx.fillText(linha, 0, i * pxTexto * 1.25));
        ctx.restore();
      };
      switch (a.tipo) {
        case 'TEXTO':
          escreverEm(tela[0], a.texto ?? '', a.rotacaoGraus);
          break;
        case 'LEADER': {
          for (let i = 1; i < tela.length; i++) linhaTela(tela[i - 1], tela[i]);
          if (a.pontos.length >= 2) {
            const [w1, w2] = pontaDaSeta(a.pontos[1], a.pontos[0], a.alturaMm).map(paraTela);
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(tela[0].x, tela[0].y);
            ctx.lineTo(w1.x, w1.y);
            ctx.lineTo(w2.x, w2.y);
            ctx.closePath();
            ctx.fill();
            const fim = tela[tela.length - 1];
            const antes = tela[tela.length - 2];
            const paraDireita = fim.x >= antes.x;
            escreverEm({ x: fim.x + (paraDireita ? 4 : -4), y: fim.y - 3 }, a.texto ?? '', 0, paraDireita ? 'left' : 'right');
          }
          break;
        }
        case 'LINHA':
          for (let i = 1; i < tela.length; i++) linhaTela(tela[i - 1], tela[i]);
          break;
        case 'HACHURA': {
          if (tela.length >= 3) {
            ctx.beginPath();
            ctx.moveTo(tela[0].x, tela[0].y);
            for (const q of tela.slice(1)) ctx.lineTo(q.x, q.y);
            ctx.closePath();
            // F7: FUNDO OPACO (o tapete branco) por baixo do padrão; o SOLIDA de antes segue translúcido.
            if (a.fundo) {
              ctx.fillStyle = a.fundo;
              ctx.fill();
              ctx.fillStyle = cor;
            }
            if (a.hachura === 'SOLIDA' && !a.material) {
              ctx.globalAlpha = 0.25;
              ctx.fill();
              ctx.globalAlpha = 1;
            }
            ctx.stroke();
            if (!previa) {
              ctx.lineWidth = 0.8;
              // F7: o MATERIAL (F6) quando declarado; senão o padrão simples.
              for (const [p, q] of linhasDaRegiao(a)) {
                const tp = paraTela(p);
                const tq = paraTela(q);
                if (a.hachura === 'PONTOS' && !a.material) {
                  ctx.beginPath();
                  ctx.arc(tp.x, tp.y, 1.2, 0, Math.PI * 2);
                  ctx.fill();
                } else linhaTela(tp, tq);
              }
            }
            if (a.texto) {
              const cx = tela.reduce((s, p) => s + p.x, 0) / tela.length;
              const cy = tela.reduce((s, p) => s + p.y, 0) / tela.length;
              escreverEm({ x: cx, y: cy }, a.texto, 0, 'center');
            }
          } else for (let i = 1; i < tela.length; i++) linhaTela(tela[i - 1], tela[i]);
          break;
        }
        // NUVEM DE REVISÃO (P2.15): contorno recortado em meias-luas + etiqueta "Δn" no topo.
        case 'NUVEM': {
          if (tela.length >= 3) {
            const nuvem = contornoDaNuvem(a.pontos, a.alturaMm).map(paraTela);
            ctx.setLineDash([]);
            ctx.lineWidth = previa ? 1.2 : 1.6;
            ctx.beginPath();
            ctx.moveTo(nuvem[0].x, nuvem[0].y);
            for (const q of nuvem.slice(1)) ctx.lineTo(q.x, q.y);
            ctx.closePath();
            ctx.stroke();
            if (!previa) {
              const e = paraTela(posicaoDaEtiquetaDaNuvem(a.pontos, a.alturaMm));
              const lado = Math.max(10, pxTexto * 1.4);
              ctx.beginPath();
              ctx.moveTo(e.x, e.y - lado * 0.6);
              ctx.lineTo(e.x - lado / 2, e.y + lado * 0.45);
              ctx.lineTo(e.x + lado / 2, e.y + lado * 0.45);
              ctx.closePath();
              ctx.stroke();
              ctx.font = `600 ${Math.max(9, pxTexto * 0.8)}px ui-sans-serif, system-ui, sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(String((a as Anotacao).revisao?.numero ?? ''), e.x, e.y + lado * 0.12);
              ctx.textAlign = 'left';
              ctx.textBaseline = 'alphabetic';
              if (a.texto) escreverEm({ x: e.x + lado * 0.7, y: e.y + lado * 0.3 }, a.texto, 0, 'left');
            }
          } else for (let i = 1; i < tela.length; i++) linhaTela(tela[i - 1], tela[i]);
          break;
        }
        case 'COTA_ANGULAR': {
          for (let i = 1; i < tela.length; i++) linhaTela(tela[0], tela[i]);
          const c = a.pontos.length >= 3 ? cotaAngularDesenhada({ ...(a as Anotacao), id: '', uid: '', vista: { tipo: 'PLANTA', levelId: '' } }) : null;
          if (c) {
            const arco = c.arco.map(paraTela);
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(arco[0].x, arco[0].y);
            for (const q of arco.slice(1)) ctx.lineTo(q.x, q.y);
            ctx.stroke();
            escreverEm(paraTela(c.posicaoDoRotulo), c.rotulo, 0, 'center');
          }
          break;
        }
        case 'COTA_LINEAR': {
          // F5: a MESMA geometria do PDF e do DXF. Na prévia o cursor é o ponto de
          // colocação — a linha acompanha o mouse enquanto se escolhe onde ela fica.
          const c = cotaLinearDesenhada(a);
          if (c) {
            ctx.setLineDash([]);
            for (const [p, q] of c.segmentos) linhaTela(paraTela(p), paraTela(q));
            for (const t of c.textos) escreverEm(paraTela(t.p), t.texto, (t.anguloRad * 180) / Math.PI, 'center');
          } else for (let i = 1; i < tela.length; i++) linhaTela(tela[i - 1], tela[i]);
          break;
        }
        default:
          break;
      }
      ctx.restore();
    };
    // F7: só as da FRENTE aqui, na ordem (as do FUNDO já saíram logo depois do piso).
    for (const a of anotacoesNaOrdem(anotacoes, 'FRENTE')) {
      if (ocultos.has(a.id)) continue;
      desenharAnotacao(a, selecao.has(a.id), false);
    }
    if (tool === 'anotacao' && cursor && (caminhoAnotacao.length > 0 || tipoDeAnotacao === 'TEXTO')) {
      // F7: no retângulo, a prévia é o retângulo inteiro do 1º clique ao cursor.
      const pontos =
        tipoDeAnotacao === 'HACHURA' && anotacaoRetangulo && caminhoAnotacao.length === 1
          ? cantosDoRetangulo(caminhoAnotacao[0], cursor) ?? [...caminhoAnotacao, cursor]
          : [...caminhoAnotacao, cursor];
      desenharAnotacao({ tipo: tipoDeAnotacao, pontos, texto: tipoDeAnotacao === 'TEXTO' || tipoDeAnotacao === 'LEADER' ? 'Texto' : null, alturaMm: 250, traco: 'CONTINUO', hachura: tipoDeAnotacao === 'HACHURA' ? 'DIAGONAL' : null, rotacaoGraus: 0, cor: null }, false, true);
    }

    // Prévia do eixo em curso.
    if (tool === 'eixo' && pontoEixo && cursor) {
      const a = paraTela(pontoEixo);
      const z = paraTela(cursor);
      ctx.strokeStyle = COR_EIXO;
      ctx.lineWidth = 1;
      ctx.setLineDash([14, 4, 2, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(z.x, z.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ── CÂMERAS (F12): o corpo no ponto do observador, o CONE da lente até o alvo e o nome. ──
    const desenharCamera = (pos: Point, alvo: Point, focalMm: number, cor: string, nome: string | null, tracejado: boolean) => {
      const cone = coneDaCamera({ posicao: pos, alvo, focalMm });
      const p = paraTela(pos);
      const e = paraTela(cone.esquerda);
      const d = paraTela(cone.direita);
      const a = paraTela(alvo);
      ctx.save();
      ctx.strokeStyle = cor;
      ctx.fillStyle = cor;
      ctx.globalAlpha = 0.12;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(e.x, e.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
      ctx.setLineDash(tracejado ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(p.x, p.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
      ctx.setLineDash([]);
      // O corpo: um retângulo de 14 × 10 px virado para o alvo, com a "lente" na frente.
      const ang = Math.atan2(a.y - p.y, a.x - p.x);
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-9, -5, 12, 10);
      ctx.strokeRect(-9, -5, 12, 10);
      ctx.beginPath();
      ctx.moveTo(3, -3);
      ctx.lineTo(8, -5);
      ctx.lineTo(8, 5);
      ctx.lineTo(3, 3);
      ctx.closePath();
      ctx.fillStyle = cor;
      ctx.fill();
      ctx.restore();
      if (nome) {
        ctx.font = `600 ${Math.round(10 * fz)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.fillStyle = cor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(nome, p.x, p.y + 9);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
    };
    for (const c of cameras) {
      meioTom(atenuados.has(c.id));
      desenharCamera(c.posicao, c.alvo, c.focalMm, selecao.has(c.id) ? COR_SELECIONADA : COR_CAMERA, c.nome, false);
    }
    meioTom(false);
    if (tool === 'camera' && pontoCamera && cursor && (cursor.x !== pontoCamera.x || cursor.y !== pontoCamera.y)) {
      desenharCamera(pontoCamera, cursor, FOCAL_PADRAO_MM, COR_CAMERA, null, true);
    }

    for (const c of cortes) {
      const selecionado = selecao.has(c.id);
      const cor = selecionado ? COR_SELECIONADA : COR_CORTE;
      const ta = paraTela(c.a);
      const tb = paraTela(c.b);

      ctx.strokeStyle = cor;
      ctx.lineWidth = selecionado ? 2.5 : 1.5;
      ctx.setLineDash([12, 4, 3, 4]);
      ctx.beginPath();
      ctx.moveTo(ta.x, ta.y);
      ctx.lineTo(tb.x, tb.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Direção de visão, em coordenada de TELA. O `d` do modelo tem o Y para
      // cima e a tela para baixo, então o componente vertical entra negado —
      // sem isso as setas apontam para o lado oposto ao que o corte mostra.
      const dx = c.b.x - c.a.x;
      const dy = c.b.y - c.a.y;
      const comp = Math.hypot(dx, dy) || 1;
      const tx = dx / comp;
      const ty = dy / comp;
      const dMundo =
        c.olharPara === 'ESQUERDA' ? { x: -ty, y: tx } : { x: ty, y: -tx };
      const vx = dMundo.x;
      const vy = -dMundo.y;

      ctx.fillStyle = cor;
      for (const t of [ta, tb]) {
        const p = { x: t.x + vx * 18, y: t.y + vy * 18 };
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(t.x, t.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        // Ponta da seta.
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - vx * 7 + vy * 4, p.y - vy * 7 - vx * 4);
        ctx.lineTo(p.x - vx * 7 - vy * 4, p.y - vy * 7 + vx * 4);
        ctx.closePath();
        ctx.fill();

        // A LETRA nas duas pontas, como na prancha: quem lê "CORTE AA" procura
        // o A dos dois lados da linha.
        const q = { x: t.x - vx * 12, y: t.y - vy * 12 };
        ctx.beginPath();
        ctx.arc(q.x, q.y, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = cor;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = cor;
        ctx.font = `600 ${Math.round(11 * fz)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.rotulo, q.x, q.y);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }

      // Alças, na convenção das demais famílias.
      if (selecionado && unicoSelecionado === c.id && !movendoCorte && !movendoSelecao) {
        for (const t of [ta, tb]) {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = COR_SELECIONADA;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.rect(t.x - 4, t.y - 4, 8, 8);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // Cortar trecho: o trecho que sai, em vermelho grosso sobre o eixo da parede, do 1º ponto ao cursor.
    if (tool === 'cortar-trecho' && pontoDoTrecho && cursor) {
      const a = paraTela(pontoDoTrecho);
      const z = paraTela(cursor);
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(z.x, z.y);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }

    // Prévia da linha de corte em curso, e da ponta em arraste.
    if (tool === 'corte' && pontoCorte && cursor) {
      const a = paraTela(pontoCorte);
      const z = paraTela(cursor);
      ctx.strokeStyle = COR_CORTE;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([12, 4, 3, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(z.x, z.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (movendoCorte && destinoPonta) {
      const c = cortes.find((x) => x.id === movendoCorte.corteId);
      if (c) {
        const fixa = paraTela(movendoCorte.end === 'a' ? c.b : c.a);
        const alvo = paraTela(destinoPonta);
        ctx.strokeStyle = COR_SELECIONADA;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(fixa.x, fixa.y);
        ctx.lineTo(alvo.x, alvo.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
    }

    // ── Envelope construtivo ─────────────────────────────────────────────────
    //
    // Hachurado, e não preenchido cheio: é uma RESTRIÇÃO, não uma construção.
    // Preenchido sólido, ele competiria visualmente com os ambientes derivados e
    // alguém acabaria lendo "o que pode ser construído" como "o que foi".
    for (const peca of envelopePecas?.length ? envelopePecas : envelope.length >= 3 ? [envelope] : []) {
      if (peca.length < 3 || !mostrarEnvelope) continue;
      const pts = peca.map(paraTela);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const t of pts.slice(1)) ctx.lineTo(t.x, t.y);
      ctx.closePath();
      ctx.clip();

      // Hachura a 45°, varrendo a área de desenho inteira e recortada pelo anel.
      ctx.strokeStyle = COR_ENVELOPE;
      ctx.lineWidth = 1;
      const passo = 14;
      for (let d = -tamanho.h; d < tamanho.w + tamanho.h; d += passo) {
        ctx.beginPath();
        ctx.moveTo(d, 0);
        ctx.lineTo(d + tamanho.h, tamanho.h);
        ctx.stroke();
      }
      ctx.restore();

      ctx.strokeStyle = COR_ENVELOPE;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const t of pts.slice(1)) ctx.lineTo(t.x, t.y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Prévia do arraste de ponta de LIMITE.
    if (movendoLimite && destinoPonta) {
      const b = limitesDoNivel.find((x) => x.id === movendoLimite.boundaryId);
      if (b) {
        const fixa = paraTela(movendoLimite.end === 'a' ? b.b : b.a);
        const solta = paraTela(destinoPonta);
        const ancora = movendoLimite.end === 'a' ? b.b : b.a;

        ctx.strokeStyle = COR_SELECIONADA;
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 5]);
        ctx.beginPath();
        ctx.moveTo(fixa.x, fixa.y);
        ctx.lineTo(solta.x, solta.y);
        ctx.stroke();
        ctx.setLineDash([]);

        const comp = Math.hypot(destinoPonta.x - ancora.x, destinoPonta.y - ancora.y);
        rotuloDoTraco(
          ctx,
          `${(comp / 1000).toFixed(2).replace('.', ',')} m`,
          fixa,
          solta,
          2,
          COR_SELECIONADA,
        );
      }
    }

    // Prévia da forma fechada em curso — a faixa de cada lado, já no eixo
    // mitrado, e a medida que interessa a cada ferramenta.
    if (ancoraDaForma && verticesPoligono.length >= 3) {
      const eixos = eixosDoPoligono(verticesPoligono);
      const espessuraPx = Math.max(1.5, espessuraMm * vista.escala);

      ctx.strokeStyle = COR_PREVIA;
      ctx.lineWidth = espessuraPx;
      ctx.setLineDash([6, 4]);
      for (const e of eixos) {
        const a = paraTela(e.a);
        const b = paraTela(e.b);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      const medida = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');
      const lado = (i: number, j: number) =>
        Math.round(
          Math.hypot(
            verticesPoligono[j].x - verticesPoligono[i].x,
            verticesPoligono[j].y - verticesPoligono[i].y,
          ),
        );

      if (tool === 'retangulo') {
        // AS DUAS MEDIDAS, uma em cada lado: é assim que se confere um cômodo
        // contra a planta, e uma só não diria nada sobre a outra.
        rotuloDoTraco(
          ctx,
          `${medida(lado(0, 1))} m`,
          paraTela(verticesPoligono[0]),
          paraTela(verticesPoligono[1]),
          espessuraPx,
          COR_PREVIA,
        );
        rotuloDoTraco(
          ctx,
          `${medida(lado(1, 2))} m`,
          paraTela(verticesPoligono[1]),
          paraTela(verticesPoligono[2]),
          espessuraPx,
          COR_PREVIA,
        );
      } else {
        // O raio pontilhado explica o gesto do polígono: sem ele, a forma
        // parece nascer do nada.
        const c = paraTela(ancoraDaForma);
        const v = paraTela(verticesPoligono[0]);
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(v.x, v.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // O LADO, não o raio: é a medida que a planta cota e que se confere
        // contra o projeto. O raio é meio de construção, não dimensão de obra.
        rotuloDoTraco(
          ctx,
          `${ladosPoligono} lados · ${medida(lado(0, 1))} m`,
          paraTela(verticesPoligono[0]),
          paraTela(verticesPoligono[1]),
          espessuraPx,
          COR_PREVIA,
        );
      }
    }

    // Prévia do contorno de TERRENO / DIVISA em curso.
    //
    // A diferença entre as duas ferramentas vive AQUI e em nenhum outro lugar:
    // o terreno mostra o lado de fechamento e a área se formando, para a pessoa
    // ver o lote nascer; a divisa mostra só o lado em curso, porque ela é um
    // traçado aberto e desenhar um fechamento prometeria algo que não vai
    // acontecer.
    // PERFIL em curso: a polilinha inteira tracejada em roxo até o cursor, com a
    // cota do trecho. É desenhada inteira (e não só o lado em curso, como o
    // terreno) porque nada dela existe ainda no modelo — só nasce ao terminar.
    if ((tool === 'perfil' || tool === 'drenagem' || tool === 'eixo-via' || tool === 'plato' || tool === 'contorno') && inicio && cursor) {
      const corDoGesto = tool === 'perfil' ? COR_PERFIL : tool === 'eixo-via' ? COR_EIXO_DE_VIA : tool === 'plato' ? COR_PLATO : tool === 'contorno' ? COR_PREVIA : COR_DRENAGEM;
      // O platô mostra também o lado de volta ao 1º canto: ele FECHA, e a pessoa vê o contorno nascer.
      const emTela = [...cadeia, cursor, ...((tool === 'plato' || tool === 'contorno') && cadeia.length >= 2 ? [cadeia[0]] : [])].map(paraTela);
      ctx.strokeStyle = corDoGesto;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      ctx.moveTo(emTela[0].x, emTela[0].y);
      for (const t of emTela.slice(1)) ctx.lineTo(t.x, t.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const mm = Math.round(Math.hypot(cursor.x - inicio.x, cursor.y - inicio.y));
      if (mm > 0) {
        rotuloDoTraco(ctx, `${(mm / 1000).toFixed(2).replace('.', ',')} m`, paraTela(inicio), paraTela(cursor), 2, corDoGesto);
      }
      // O último vértice fica marcado: é onde se clica para TERMINAR.
      const ultimo = paraTela(inicio);
      ctx.strokeStyle = corDoGesto;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ultimo.x, ultimo.y, 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    if ((tool === 'terreno' || ehDivisa) && inicio && cursor) {
      const pontos = [...cadeia, cursor];
      const emTela = pontos.map(paraTela);

      if (tool === 'terreno' && pontos.length >= 3 && mostrarPreenchimentoTerreno) {
        ctx.fillStyle = COR_TERRENO_FUNDO;
        ctx.beginPath();
        ctx.moveTo(emTela[0].x, emTela[0].y);
        for (const t of emTela.slice(1)) ctx.lineTo(t.x, t.y);
        ctx.closePath();
        ctx.fill();
      }

      // SÓ o que ainda não existe: o lado em curso e, no terreno, o de
      // fechamento. Redesenhar a cadeia inteira sobrepõe tracejado a tracejado
      // em fases diferentes, e o resultado na tela é uma linha CHEIA — os lados
      // já criados pareceriam de outro tipo, bem no meio do gesto.
      const emCurso: { de: Point; para: Point }[] = [{ de: inicio, para: cursor }];
      if (tool === 'terreno' && pontos.length >= 3) {
        emCurso.push({ de: cursor, para: cadeia[0] });
      }

      ctx.strokeStyle = COR_PREVIA;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([10, 5]);
      ctx.beginPath();
      for (const lado of emCurso) {
        const a = paraTela(lado.de);
        const b = paraTela(lado.para);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // A cota do lado em curso, em tempo real: é a medida que se confere contra
      // o memorial, e conferi-la depois de clicar seria tarde.
      const mm = Math.round(Math.hypot(cursor.x - inicio.x, cursor.y - inicio.y));
      if (mm > 0) {
        rotuloDoTraco(
          ctx,
          `${(mm / 1000).toFixed(2).replace('.', ',')} m`,
          paraTela(inicio),
          paraTela(cursor),
          2,
          COR_PREVIA,
        );
      }

      // O primeiro vértice fica marcado: é onde se clica para FECHAR.
      if (cadeia.length >= 2) {
        const zero = paraTela(cadeia[0]);
        ctx.strokeStyle = COR_PREVIA;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(zero.x, zero.y, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Prévia da parede em curso.
    //
    // A faixa é desenhada sobre o EIXO RESOLVIDO, não sobre o traçado: no
    // alinhamento por face, mostrar a faixa em cima da linha clicada faria a
    // parede "pular" meia espessura ao soltar o clique — e prévia que não bate
    // com o resultado é prévia em que ninguém confia. A linha fina contínua marca
    // o traçado em si, para o canto clicado continuar visível sob a faixa.
    // PRÉVIA DA COBERTURA POR EXTRUSÃO (P2.13): o eixo e a faixa do vão centrada nele.
    if (tool === 'cobertura-extrusao' && pontoExtrusao && cursor) {
      const a = paraTela(pontoExtrusao);
      const b = paraTela(cursor);
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      ctx.save();
      ctx.strokeStyle = COR_PREVIA;
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (L > 0.5 && vaoDaExtrusaoMm && vaoDaExtrusaoMm > 0) {
        const ux = (b.x - a.x) / L;
        const uy = (b.y - a.y) / L;
        const meia = (vaoDaExtrusaoMm * vista.escala) / 2;
        const nx = -uy * meia;
        const ny = ux * meia;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x + nx, a.y + ny);
        ctx.lineTo(b.x + nx, b.y + ny);
        ctx.lineTo(b.x - nx, b.y - ny);
        ctx.lineTo(a.x - nx, a.y - ny);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = COR_PREVIA;
        ctx.fillText(`${(L / vista.escala / 1000).toFixed(2)} m × vão ${(vaoDaExtrusaoMm / 1000).toFixed(2)} m`, b.x + 10, b.y - 8);
      }
      ctx.restore();
    }

    // PRÉVIA DA PAREDE CURVA (P2.12): corda tracejada após o 1º clique; após o
    // 2º, o arco pelas facetas que o kernel vai gravar — a prévia é o resultado.
    if (tool === 'parede-curva' && arcoEmCurso.length > 0 && cursor) {
      const [p0, p1] = arcoEmCurso;
      const espessuraPx = Math.max(1.5, espessuraMm * vista.escala);
      ctx.save();
      ctx.strokeStyle = COR_PREVIA;
      ctx.setLineDash([6, 4]);
      if (!p1) {
        const a = paraTela(p0);
        const b = paraTela(cursor);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      } else {
        const arco = discretizarArco(p0, p1, cursor);
        const a = paraTela(p0);
        const b = paraTela(p1);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        if (arco) {
          ctx.lineWidth = espessuraPx;
          ctx.beginPath();
          arco.vertices.forEach((v, i) => {
            const t = paraTela(v);
            if (i === 0) ctx.moveTo(t.x, t.y);
            else ctx.lineTo(t.x, t.y);
          });
          ctx.stroke();
          const c = paraTela(cursor);
          ctx.setLineDash([]);
          ctx.lineWidth = 1;
          ctx.font = '11px system-ui, sans-serif';
          ctx.fillStyle = COR_PREVIA;
          ctx.fillText(`R ${(arco.raioMm / 1000).toFixed(2)} m · ${arco.vertices.length - 1} facetas`, c.x + 10, c.y - 8);
        }
      }
      ctx.restore();
    }

    if (tool === 'parede' && inicio && cursor) {
      const eixoPrevia = eixoDaParede({ a: inicio, b: cursor }, espessuraMm, alinhamento, {
        antes: mesmoLado ? antesDoInicio : null,
        depois: fechandoContorno(cursor) && trechos[0]?.lado === alinhamento ? cadeia[1] : null,
      });
      const a = paraTela(eixoPrevia.a);
      const b = paraTela(eixoPrevia.b);
      const espessuraPx = Math.max(1.5, espessuraMm * vista.escala);

      ctx.strokeStyle = COR_PREVIA;
      ctx.lineWidth = espessuraPx;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const ta = paraTela(inicio);
      const tb = paraTela(cursor);
      if (alinhamento !== 'EIXO') {
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ta.x, ta.y);
        ctx.lineTo(tb.x, tb.y);
        ctx.stroke();
      }

      // A medida é a do TRAÇADO, não a do eixo. É a distância entre os dois
      // pontos clicados, que é a cota que se está conferindo contra a planta de
      // fundo; o eixo mitrado é mais curto ou mais longo por causa do canto.
      // Nada de "0,00 m": entre o clique e o primeiro movimento do mouse o cursor
      // ainda está sobre o ponto de partida, e um rótulo zerado no meio do desenho
      // só polui.
      const comprimento = Math.round(Math.hypot(cursor.x - inicio.x, cursor.y - inicio.y));
      if (comprimento > 0) {
        rotuloDoTraco(
          ctx,
          `${(comprimento / 1000).toFixed(2)} m`,
          ta,
          tb,
          espessuraPx,
          COR_PREVIA,
        );
      }
    }

    // ── Formas MEDIDAS ───────────────────────────────────────────────────────
    //
    // Desenhadas com traço TRACEJADO e preenchimento fraco, para não se
    // confundirem com a geometria derivada. A distinção não é estética: uma é
    // recalculável e a outra é a afirmação de uma pessoa, e quem olha a tela
    // precisa saber qual está vendo.
    for (const f of medicoesDoNivel) {
      const pts = f.pontos.map(paraTela);
      if (pts.length === 0) continue;

      const selecionada = selecao.has(f.id) || f.id === medicaoSelecionada;
      ctx.strokeStyle = f.cor;
      ctx.lineWidth = selecionada ? 2.5 : 1.5;
      ctx.setLineDash([6, 4]);

      if (f.tipo === 'PONTO') {
        for (const t of pts) {
          ctx.beginPath();
          ctx.arc(t.x, t.y, selecionada ? 7 : 5, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (const t of pts.slice(1)) ctx.lineTo(t.x, t.y);
        if (f.tipo === 'POLIGONO') {
          ctx.closePath();
          ctx.fillStyle = `${f.cor}22`;
          ctx.fill();
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // O valor medido, no próprio desenho: conferir na lista lateral obriga a
      // procurar qual forma é qual.
      const m = medir(f);
      const cx = pts.reduce((soma, t) => soma + t.x, 0) / pts.length;
      const cy = pts.reduce((soma, t) => soma + t.y, 0) / pts.length;
      const rotulo =
        DIMENSAO_POR_TIPO[f.tipo] === 'UN'
          ? `${m.valor} un`
          : `${m.valor.toFixed(2).replace('.', ',')} ${DIMENSAO_POR_TIPO[f.tipo] === 'M2' ? 'm²' : 'm'}`;
      escreverRotulo(
        ctx,
        f.nome ? `${f.nome}: ${rotulo}` : rotulo,
        cx,
        cy,
        f.cor,
        selecionada ? 12 : 11,
      );
    }

    // Forma medida em curso.
    if (medindo.length > 0) {
      const pts = medindo.map(paraTela);
      ctx.strokeStyle = COR_ALERTA;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const t of pts.slice(1)) ctx.lineTo(t.x, t.y);
      if (cursor) {
        const c = paraTela(cursor);
        ctx.lineTo(c.x, c.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // O primeiro vértice fica marcado: é onde se clica para FECHAR.
      ctx.fillStyle = COR_ALERTA;
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Alças da parede selecionada.
    //
    // Desenhá-las é o que torna o arraste DESCOBRÍVEL. Uma ponta arrastável sem
    // marca na tela é a mesma classe de defeito de um botão que não funciona: a
    // ação existe e ninguém encontra.
    // Só na parede que está SOZINHA na seleção: com um bloco selecionado, a
    // alça de uma ponta seria uma segunda ação disputando o mesmo pixel do
    // arraste do conjunto.
    const selecionadaParaAlca = paredesDoNivel.find((w) => w.id === unicoSelecionado);
    if (selecionadaParaAlca && !movendo && !movendoSelecao) {
      // Os CANTOS como pontos de conexão, na mesma linguagem do concreto:
      // círculo vazado conecta, quadrado cheio arrasta. Sem eles a parede
      // participava da conexão automática sem mostrar por onde — que foi
      // exatamente a queixa que trouxe a parede para a conta.
      for (const c of pontosDeConexaoDaParede(paredesDoNivel, selecionadaParaAlca).cantos) {
        const t = paraTela(c);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = COR_SELECIONADA;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      for (const extremo of [selecionadaParaAlca.a, selecionadaParaAlca.b]) {
        const t = paraTela(extremo);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = COR_SELECIONADA;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.rect(t.x - 4, t.y - 4, 8, 8);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Prévia do arraste: a parede como ficaria se soltasse agora.
    if (movendo && destinoPonta) {
      const w = paredePorId.get(movendo.wallId);
      if (w) {
        const fixa = paraTela(movendo.end === 'a' ? w.b : w.a);
        const solta = paraTela(destinoPonta);
        const espessuraPx = Math.max(1, w.thicknessMm * vista.escala);

        ctx.strokeStyle = COR_SELECIONADA;
        ctx.lineWidth = espessuraPx;
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.moveTo(fixa.x, fixa.y);
        ctx.lineTo(solta.x, solta.y);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Comprimento em tempo real: é a informação que decide o arraste, e
        // conferi-la depois de soltar seria tarde.
        const comp = Math.hypot(destinoPonta.x - (movendo.end === 'a' ? w.b.x : w.a.x),
                                destinoPonta.y - (movendo.end === 'a' ? w.b.y : w.a.y));
        rotuloDoTraco(
          ctx,
          `${(comp / 1000).toFixed(2)} m`,
          fixa,
          solta,
          espessuraPx,
          COR_SELECIONADA,
        );

        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = COR_SELECIONADA;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.rect(solta.x - 4, solta.y - 4, 8, 8);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Linha de aferição em curso.
    if (tool === 'calibrar' && calibP1) {
      const a = paraTela(calibP1);
      ctx.strokeStyle = COR_ALERTA;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      if (cursor) {
        const b = paraTela(cursor);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = COR_ALERTA;
      ctx.beginPath();
      ctx.arc(a.x, a.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pontas soltas e vãos candidatos.
    //
    // Desenhados por último, por cima de tudo: são o que impede o ambiente de
    // aparecer, e o usuário precisa achá-los sem procurar. Uma ponta solta de
    // 3 mm é invisível na planta e explica sozinha por que a área não saiu.
    if (pontasSoltas.length > 0) {
      for (const ponta of pontasSoltas) {
        const t = paraTela(ponta.p);
        const escolhida = !!pontaEmJuncao && mesmaPontaSolta(ponta, pontaEmJuncao);
        const sobOCursor = tool === 'juntar' && !!pontaSobCursor && mesmaPontaSolta(ponta, pontaSobCursor);

        // ESCOLHIDA fica PREENCHIDA, e não só de outra cor: sobre a planta de
        // fundo escaneada, um contorno de 1,5 px trocando de âmbar para vermelho
        // é mudança que se perde no meio das linhas do desenho. Preenchido, o
        // círculo vira uma bolinha sólida — dá para ver de longe qual das duas
        // pontas já foi apontada.
        ctx.strokeStyle = escolhida ? COR_SELECIONADA : COR_ALERTA;
        ctx.lineWidth = escolhida || sobOCursor ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.arc(t.x, t.y, escolhida || sobOCursor ? 7 : 5, 0, Math.PI * 2);
        if (escolhida) {
          ctx.fillStyle = COR_SELECIONADA;
          ctx.fill();
        }
        ctx.stroke();
      }
    }

    // A PONTA APONTADA NO PAINEL — de onde a medida digitada vai crescer.
    //
    // Desenhada a partir do modelo já deslocado (`paredesDoNivel`), como todo o
    // resto: durante um arraste a parede está em outro lugar, e um marcador na
    // posição antiga apontaria para o vazio.
    if (destaqueDePonta) {
      const alvo = paredesDoNivel.find((w) => w.id === destaqueDePonta.wallId);
      if (alvo) {
        const t = paraTela(alvo[destaqueDePonta.end]);
        ctx.save();
        ctx.fillStyle = COR_SELECIONADA;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // AS JUNÇÕES QUE ESTE ARRASTE VAI DESFAZER, enquanto o botão ainda está
    // apertado.
    //
    // Deslizar uma parede ao longo de si mesma solta o canto em L, e não há como
    // evitar: nenhuma resposta mantém o canto sem deformar a vizinha. O que dá
    // para evitar é a pessoa descobrir isso depois. Anel tracejado, não bolinha
    // cheia: é aviso de "vai acontecer", não de "aconteceu" — o vocabulário de
    // prévia que o resto do canvas já usa.
    if (desencostesDoArraste.length > 0) {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = COR_ALERTA;
      ctx.lineWidth = 2;
      for (const solta of desencostesDoArraste) {
        const t = paraTela(solta.p);
        ctx.beginPath();
        ctx.arc(t.x, t.y, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Prévia da JUNÇÃO: os dois trechos como ficam depois do segundo clique.
    //
    // O canto quase nunca está entre as duas pontas — uma passou dele, a outra
    // não chegou —, então mostrar só uma linha ligando ponta a ponta mentiria
    // sobre o resultado. Desenhando os dois trechos ATÉ o canto, o que se vê
    // antes do clique é exatamente o que fica depois dele; é a mesma regra que
    // vale para o arraste de ponta e para o traçado pela face.
    if (tool === 'juntar' && pontaEmJuncao) {
      const de = paraTela(pontaEmJuncao.p);
      const alvo = pontaSobCursor && !mesmaPontaSolta(pontaSobCursor, pontaEmJuncao)
        ? pontaSobCursor
        : null;
      const canto = alvo
        ? cantoEntreEixos(pontaEmJuncao.oposta, pontaEmJuncao.p, alvo.oposta, alvo.p)
        : null;
      // MESMA LINHA (08/12/2026): sem canto, a 1ª ponta anda no próprio eixo até a altura da 2ª — a mesma conta do clique.
      const continua = alvo && !canto ? continuacaoEmLinha(pontaEmJuncao, alvo) : null;

      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      if (canto && alvo) {
        // Verde-azulado da prévia: o gesto VAI dar certo.
        const c = paraTela(canto);
        const outra = paraTela(alvo.p);
        ctx.strokeStyle = COR_PREVIA;
        ctx.beginPath();
        ctx.moveTo(de.x, de.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(outra.x, outra.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = COR_PREVIA;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (continua) {
        const c = paraTela(continua);
        ctx.strokeStyle = COR_PREVIA;
        ctx.beginPath();
        ctx.moveTo(de.x, de.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = COR_PREVIA;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (alvo) {
        // Há uma ponta sob o cursor, mas ela NÃO forma canto com a escolhida.
        // Âmbar e sem marca de canto: a recusa aparece antes do clique, não
        // depois dele numa faixa de aviso.
        const outra = paraTela(alvo.p);
        ctx.strokeStyle = COR_ALERTA;
        ctx.beginPath();
        ctx.moveTo(de.x, de.y);
        ctx.lineTo(outra.x, outra.y);
        ctx.stroke();
      } else if (cursor) {
        const c = paraTela(cursor);
        ctx.strokeStyle = COR_ALERTA;
        ctx.beginPath();
        ctx.moveTo(de.x, de.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    vaos.forEach((v, i) => {
      const a = paraTela(v.a);
      const b = paraTela(v.b);
      const aceso = vaoEmDestaque === i;

      ctx.strokeStyle = COR_ALERTA;
      ctx.lineWidth = aceso ? 4 : 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // O NÚMERO, e não só a medida.
      //
      // A lista chama cada um de "Vão 1", "Vão 2"… e o desenho mostrava só o
      // comprimento. Numa planta com quatro vãos de 0,98 m não há como saber
      // qual linha da lista é qual vão na tela — o usuário teria de casar por
      // medida, e a medida se repete. O índice é o mesmo array nos dois lados.
      rotuloDoTraco(
        ctx,
        rotuloDaSugestaoDeVao(i, v.mm),
        a,
        b,
        aceso ? 4 : 2,
        COR_ALERTA,
      );
    });

    // Prévia da abertura sob o cursor
    if (previaAbertura) {
      const w = paredePorId.get(previaAbertura.wallId);
      if (w) {
        const comp = wallLength(w);
        const ux = (w.b.x - w.a.x) / comp;
        const uy = (w.b.y - w.a.y) / comp;
        const a = paraTela({
          x: w.a.x + ux * previaAbertura.offsetMm,
          y: w.a.y + uy * previaAbertura.offsetMm,
        } as Point);
        const b = paraTela({
          x: w.a.x + ux * (previaAbertura.offsetMm + larguraAberturaMm),
          y: w.a.y + uy * (previaAbertura.offsetMm + larguraAberturaMm),
        } as Point);
        ctx.strokeStyle = COR_PREVIA;
        ctx.lineWidth = Math.max(2, w.thicknessMm * vista.escala);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // ── Laço de seleção ──────────────────────────────────────────────────────
    //
    // Os dois modos precisam ser DISTINGUÍVEIS na tela. A convenção direcional
    // do CAD é invisível para quem não a conhece: sem o traço tracejado e sem o
    // rótulo, a pessoa descobre por acidente que arrastar para trás pega mais
    // coisa — e passa a evitar o laço.
    // Rótulo que segue o cursor tem de caber na tela. Laçar de baixo para cima
    // levava o texto para trás da faixa de ajuda do rodapé — e um rótulo que
    // não se lê é um rótulo que não existe.
    const dentroDaTela = (x: number, y: number) => ({
      x: Math.max(70, Math.min(tamanho.w - 70, x)),
      y: Math.max(14, Math.min(tamanho.h - 44, y)),
    });

    // REGIÃO já marcada — tracejada, para separar "está valendo" de "estou
    // VISTA DEPENDENTE (P2.17): fora do recorte, um véu; na borda, a moldura e
    // o nome com a escala. Dentro, tudo continua vivo.
    if (recorteDaVista) {
      const a = paraTela({ x: recorteDaVista.minX, y: recorteDaVista.minY } as Point);
      const b = paraTela({ x: recorteDaVista.maxX, y: recorteDaVista.maxY } as Point);
      const x0 = Math.min(a.x, b.x);
      const y0 = Math.min(a.y, b.y);
      const x1 = Math.max(a.x, b.x);
      const y1 = Math.max(a.y, b.y);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, tamanho.w, tamanho.h);
      ctx.rect(x0, y0, x1 - x0, y1 - y0);
      ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.fill('evenodd');
      ctx.restore();
      ctx.strokeStyle = COR_REGIAO;
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      const pos = dentroDaTela(x0 + 4, y0 - 8);
      escreverRotulo(ctx, `${recorteDaVista.nome} · 1:${recorteDaVista.denominador}`, pos.x, pos.y, COR_REGIAO, Math.round(11 * fz));
    } else if (vistasDependentesDoNivel.length > 0) {
      // LINHAS DE ENCONTRO: onde cada vista dependente recorta a planta-mãe.
      ctx.save();
      ctx.strokeStyle = COR_REGIAO;
      ctx.lineWidth = 1;
      ctx.setLineDash([10, 5, 2, 5]);
      for (const v of vistasDependentesDoNivel) {
        const a = paraTela({ x: v.recorte.minX, y: v.recorte.minY } as Point);
        const b = paraTela({ x: v.recorte.maxX, y: v.recorte.maxY } as Point);
        ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        escreverRotulo(ctx, `${v.nome} · 1:${v.denominador}`, Math.min(a.x, b.x) + 4, Math.min(a.y, b.y) - 8, COR_REGIAO, Math.round(10 * fz));
      }
      ctx.restore();
    }

    // marcando agora". Fica desenhada enquanto valer, porque uma região
    // invisível que muda o resultado é a pior combinação: a contagem de paredes
    // mudaria sem nada na tela explicando por quê.
    if (regiao) {
      const a = paraTela({ x: regiao.x0, y: regiao.y0 } as Point);
      const b = paraTela({ x: regiao.x1, y: regiao.y1 } as Point);
      ctx.strokeStyle = COR_REGIAO;
      ctx.fillStyle = `${COR_REGIAO}14`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      const posRegiao = dentroDaTela(Math.max(a.x, b.x), Math.min(a.y, b.y) - 14);
      escreverRotulo(ctx, 'Região da geração', posRegiao.x, posRegiao.y, COR_REGIAO, Math.round(11 * fz));
    }

    // Região em curso — sólida, para separar "estou marcando" de "está marcada".
    if (arrastoRegiao) {
      const a = paraTela(arrastoRegiao.origem);
      const b = paraTela(arrastoRegiao.atual);
      const larguraMm = Math.abs(arrastoRegiao.atual.x - arrastoRegiao.origem.x);
      const alturaMm = Math.abs(arrastoRegiao.atual.y - arrastoRegiao.origem.y);

      ctx.strokeStyle = COR_REGIAO;
      ctx.fillStyle = `${COR_REGIAO}18`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.fill();
      ctx.stroke();

      // A cota do recorte em metros: é o que diz se a janela pegou a planta
      // inteira ou parou no meio dela.
      const pos = dentroDaTela(b.x, b.y - 14);
      escreverRotulo(
        ctx,
        `${(larguraMm / 1000).toFixed(2).replace('.', ',')} × ${(alturaMm / 1000)
          .toFixed(2)
          .replace('.', ',')} m`,
        pos.x,
        pos.y,
        COR_REGIAO,
        11,
      );
    }

    if (laco) {
      const a = paraTela(laco.origem);
      const b = paraTela(laco.atual);
      const soDentro = laco.atual.x >= laco.origem.x;
      const cor = soDentro ? COR_PREVIA : COR_ALERTA;

      ctx.strokeStyle = cor;
      ctx.fillStyle = `${cor}18`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(soDentro ? [] : [6, 4]);
      ctx.beginPath();
      ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      const posLaco = dentroDaTela(b.x, b.y - 14);
      escreverRotulo(ctx, soDentro ? 'Inteiro dentro' : 'Tudo que tocar', posLaco.x, posLaco.y, cor, Math.round(11 * fz));
    }

    // Cota do deslocamento, durante o arraste da seleção.
    //
    // É a informação que decide o gesto — "andei 2 m para a direita?" — e
    // conferi-la depois de soltar seria tarde.
    if (movendoSelecao && (movendoSelecao.delta.x !== 0 || movendoSelecao.delta.y !== 0)) {
      const { delta } = movendoSelecao;
      const de = paraTela(movendoSelecao.origem);
      const para = paraTela({
        x: movendoSelecao.origem.x + delta.x,
        y: movendoSelecao.origem.y + delta.y,
      } as Point);

      ctx.strokeStyle = COR_SELECIONADA;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(de.x, de.y);
      ctx.lineTo(para.x, para.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Vírgula, não ponto: é a convenção do país e a mesma dos outros rótulos
      // desta tela. Duas grafias de decimal no mesmo desenho fazem parecer que
      // uma delas veio de outro sistema.
      const emMetros = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');
      const distancia = Math.hypot(delta.x, delta.y);
      const posCota = dentroDaTela(para.x, para.y - 14);
      escreverRotulo(
        ctx,
        `${emMetros(distancia)} m · Δx ${emMetros(delta.x)} · Δy ${emMetros(delta.y)}`,
        posCota.x,
        posCota.y,
        COR_SELECIONADA,
        11,
      );
    }

    // Marcador de captura
    if (
      cursor &&
      (tool === 'parede' ||
        tool === 'parede-curva' ||
        tool === 'cobertura-extrusao' ||
        tool === 'poligono' ||
        tool === 'retangulo' ||
        tool === 'terreno' ||
        ehDivisa ||
        tool === 'estrutural' ||
        tool === 'telhado' ||
        tool === 'corte' ||
        tool === 'cortar-trecho' ||
        tool === 'camera' ||
        tool === 'eixo' ||
        tool === 'guardacorpo' ||
        tool === 'muro' ||
        tool === 'rodape' ||
        tool === 'anotacao' ||
        tool === 'nucleo' ||
        tool === 'gerar-escada' ||
        tool === 'subregiao' ||
        tool === 'vaga' ||
        tool === 'componente')
    ) {
      const c = paraTela(cursor);
      ctx.strokeStyle = COR_PREVIA;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ── A MARCA DO ENCAIXE ───────────────────────────────────────────────────
    //
    // ⚠️ Ela existe porque o ímã era MUDO: o ponto pulava e nada dizia por quê.
    // Prender no canto certo e prender na grade a 1 mm dele parecem a mesma
    // coisa na tela e produzem plantas diferentes — uma fecha o ambiente, a
    // outra deixa um vão que só aparece quando a área não é calculada.
    //
    // A forma diz o TIPO, como em qualquer CAD, e o nome vai ao lado porque
    // ninguém é obrigado a decorar oito símbolos.
    // ── O TRECHO EM CURSO, e as peças que ele toca ─────────────────────────
    //
    // ⚠️ Nada disto existia: traçar um trecho eram dois cliques às cegas. Sem a
    // linha, o gesto não tem retorno nenhum entre um clique e outro; sem os
    // anéis, não se sabe em que peça o primeiro clique agarrou — e quem errou
    // só descobre com o trecho pronto.
    if (tool === 'rede') {
      const anelDe = (id: string | null, origem: boolean) => {
        if (!id) return;
        const t = terminaisDoNivel.find((x) => x.id === id);
        if (t) {
          const c = paraTela(t.at);
          desenharAnelDePeca(ctx, c.x, c.y, emTela(medidasDoTerminal(t).larguraMm / 2), origem);
          return;
        }
        const q = quadrosDoNivel.find((x) => x.id === id);
        if (q) {
          const c = paraTela(q.at);
          const m = medidasDoQuadro(q);
          // O raio que cobre a caixa girada é a metade da diagonal.
          const raio = emTela(Math.hypot(m.larguraMm, m.profundidadeMm) / 2);
          desenharAnelDePeca(ctx, c.x, c.y, raio, origem);
        }
      };
      anelDe(pecaOrigemRede, true);
      // ⚠️ O alvo não é redesenhado quando é a PRÓPRIA origem: dois anéis no
      // mesmo lugar viram um traço grosso que não diz nada, e a prumada — que
      // começa e termina na mesma peça — cairia exatamente nesse caso.
      if (pecaSobCursorRede.current !== pecaOrigemRede) {
        anelDe(pecaSobCursorRede.current, false);
      }

      if (pontoRede && cursor) {
        const a = paraTela(pontoRede);
        const b = paraTela(cursor);
        ctx.save();
        ctx.strokeStyle = COR_PREVIA;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        // A PRUMADA: os dois cliques no mesmo ponto em planta. Sem a marca, a
        // prévia some e o gesto parece não ter acontecido.
        if (a.x === b.x && a.y === b.y) {
          ctx.setLineDash([]);
          ctx.beginPath();
          // Raio fixo: a bitola do traço em curso é estado da BARRA, e o canvas
          // não a conhece. Aqui a marca é só "houve um clique", não medida.
          ctx.arc(a.x, a.y, 7, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    if (ultimoEncaixe.current) {
      const { ponto, tipo } = ultimoEncaixe.current;
      // Dois casos, e os dois precisam da marca:
      //
      //  · DESENHANDO — o ponto do ímã é o cursor. A comparação existe porque
      //    `capturar` também é chamado por caminhos que não desenham, e uma
      //    marca velha apontaria para um lugar onde o cursor não está;
      //  · ARRASTANDO — não há cursor de desenho, e a marca vai onde a PEÇA
      //    pousa. Sem este ramo, o gesto que mais usa o ímã seria o único sem
      //    sinal nenhum na tela: exatamente o que foi relatado em 09/09.
      const desenhando = cursor && ponto.x === cursor.x && ponto.y === cursor.y;
      if (desenhando || movendoSelecao) {
        const c = paraTela(ponto);
        desenharMarcaDeEncaixe(ctx, c.x, c.y, tipo as TipoDeEncaixe);
      }
    }

    // ── PAREDE GEMINADA (E2.2) ───────────────────────────────────────────────
    // Tracejado violeta sobre o EIXO da parede dividida por duas unidades — a
    // marca da NBR 12721 na prancha ("metade de cada"). É a ÚLTIMA coisa
    // pintada, com halo branco: desenhada junto das paredes ficava embaixo da
    // laje, do preenchimento e da elétrica e sumia (visto em 19/09/2026).
    // ── MOBILIÁRIO SUGERIDO (E6.3) ──────────────────────────────────────────
    // Retângulos tracejados com o rótulo, por cima do piso e abaixo das cotas:
    // é sugestão derivada do nome do ambiente, não peça do modelo.
    if (mobiliario && mobiliario.length > 0) {
      ctx.save();
      for (const p of mobiliario) {
        if (p.contorno.length < 3) continue;
        const q = p.contorno.map(paraTela);
        ctx.beginPath();
        q.forEach((v, i) => (i === 0 ? ctx.moveTo(v.x, v.y) : ctx.lineTo(v.x, v.y)));
        ctx.closePath();
        ctx.fillStyle = p.ok ? 'rgba(14,116,144,0.10)' : 'rgba(220,38,38,0.10)';
        ctx.fill();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = p.ok ? '#0e7490' : '#dc2626';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // O rótulo no centro, com o lado mais curto da peça na tela como medida de "cabe".
        const w = Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y);
        const h = Math.hypot(q[2].x - q[1].x, q[2].y - q[1].y);
        if (Math.max(w, h) > 28 && Math.min(w, h) > 12) {
          ctx.setLineDash([]);
          ctx.fillStyle = p.ok ? '#155e75' : '#991b1b';
          ctx.font = '10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const cx = q.reduce((a, v) => a + v.x, 0) / q.length;
          const cy = q.reduce((a, v) => a + v.y, 0) / q.length;
          ctx.fillText(p.rotulo.length > 14 ? `${p.rotulo.slice(0, 13)}…` : p.rotulo, cx, cy, Math.max(w, h) - 4);
        }
      }
      ctx.restore();
    }
    // Como o traço antigo, que andava pelas paredes À VISTA: sem parede à vista (fase/etapa escondendo), não desenha;
    // com a arquitetura atenuada (isolar outra disciplina), sai em meio-tom.
    if (contornoAVista && paredesDoNivel.length > 0) {
      meioTom(paredesDoNivel.some((w) => atenuados.has(w.id)));
      desenharContornoDasUnidades(ctx, contornoAVista, paraTela);
      meioTom(false);
    }
    // Por último: o contorno das unidades corre na mesma linha da fachada e cobriria o destaque.
    if (pecasDestacadas?.size) {
      ctx.save();
      ctx.fillStyle = 'rgba(37,99,235,0.6)';
      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 1.5;
      const faixa = (a: Point, b: Point, espessuraMm: number) => {
        ctx.beginPath();
        cantosDaParede(a, b, espessuraMm)
          .map(paraTela)
          .forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      };
      const porId = new Map(paredesDoNivel.map((w) => [w.id, w]));
      for (const w of paredesDoNivel) if (pecasDestacadas.has(w.id)) faixa(w.a, w.b, w.thicknessMm);
      for (const o of model.openings) {
        const w = pecasDestacadas.has(o.id) ? porId.get(o.wallId) : undefined;
        if (!w) continue;
        const L = wallLength(w) || 1;
        const em = (mm: number) => ({ x: w.a.x + ((w.b.x - w.a.x) * mm) / L, y: w.a.y + ((w.b.y - w.a.y) * mm) / L });
        faixa(em(o.offsetMm), em(o.offsetMm + o.widthMm), w.thicknessMm);
      }
      ctx.restore();
    }
    // ── Peças PROPOSTAS (lançamentos automáticos: pilares, vigas, lajes) ─────
    //
    // Tracejado na cor de prévia, por cima do concreto de verdade: é a
    // convenção de "ainda não é" em toda a planta (a prévia do traçado, a tomada
    // sugerida). O contorno é o MESMO cálculo da peça de verdade
    // (`pegadaDaPecaPrevista` → `contornoEmPlanta`) — o que se vê é o que se
    // grava ao clicar em "Lançar". A laje, que cobre um cômodo inteiro, leva
    // preenchimento mais leve para não apagar o que está embaixo.
    //
    // É a ÚLTIMA coisa pintada (18/12/2026): junto do concreto, num prédio com instalações, ela sumia embaixo da
    // elétrica e do contorno das unidades, que corre na mesma linha das vigas.
    if (pecasPrevistas.length > 0) {
      const temViga = pecasPrevistas.some((p) => p.kind === 'VIGA');
      const rotulos: { texto: string; x: number; y: number }[] = [];
      ctx.save();
      ctx.strokeStyle = COR_PREVIA;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      for (const p of pecasPrevistas) {
        ctx.fillStyle = p.kind === 'LAJE' ? 'rgba(37, 99, 235, 0.06)' : 'rgba(37, 99, 235, 0.10)';
        let abaixoDaPeca = 0;
        if (p.circular) {
          // Estaca: círculo de verdade, como o canvas desenha a peça circular.
          const c = paraTela(p.pontos[0]);
          ctx.beginPath();
          ctx.arc(c.x, c.y, Math.max(2, emTela(p.larguraMm / 2)), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          const anel = pegadaDaPecaPrevista(p).map(paraTela);
          if (anel.length < 3) continue;
          abaixoDaPeca = Math.max(...anel.map((k) => k.y));
          ctx.beginPath();
          ctx.moveTo(anel[0].x, anel[0].y);
          for (const k of anel.slice(1)) ctx.lineTo(k.x, k.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        const centroDoRotulo =
          p.kind === 'LAJE'
            ? interiorPoint(p.pontos)
            : p.kind === 'VIGA'
              ? { x: (p.pontos[0].x + p.pontos[1].x) / 2, y: (p.pontos[0].y + p.pontos[1].y) / 2 }
              : p.pontos[0];
        const cabe = p.kind === 'PILAR' ? p.larguraMm * vista.escala >= MIN_PX_COTA_PAREDE : true;
        if (p.rotulo && cabe) {
          const c = paraTela(centroDoRotulo);
          // Com vigas na mesma prévia, o nome do pilar vai para baixo dele: no centro, cairia em cima do nome da viga.
          const y = p.kind === 'PILAR' && temViga && abaixoDaPeca ? abaixoDaPeca + 8 * fz : c.y;
          rotulos.push({ texto: p.rotulo, x: c.x, y });
        }
      }
      // Os nomes depois de TODOS os contornos, com halo: a linha da peça seguinte riscava o nome da anterior.
      ctx.setLineDash([]);
      ctx.fillStyle = COR_PREVIA;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 3;
      ctx.font = `bold ${Math.round(10 * fz)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const r of rotulos) {
        ctx.strokeText(r.texto, r.x, r.y);
        ctx.fillText(r.texto, r.x, r.y);
      }
      ctx.restore();
    }
  }, [
    atenuados,
    parteDaOutraTorre,
    terrenoEmMeioTom,
    model,
    blocosComProblema,
    unidadesNaPlanta,
    arrastandoUnidade,
    simbolosConexoes2d,
    marcasDaRede2d,
    tamanho,
    vista,
    inicio,
    antesDoInicio,
    cadeia,
    trechos,
    mesmoLado,
    fechandoContorno,
    alinhamento,
    cursor,
    pontoRede,
    pecaOrigemRede,
    selecao,
    aberturasEmDestaque,
    unicoSelecionado,
    tool,
    espessuraMm,
    larguraAberturaMm,
    previaAbertura,
    vaos,
    vaoEmDestaque,
    pecasDestacadas,
    pontasSoltas,
    destaqueDePonta,
    desencostesDoArraste,
    pontaEmJuncao,
    pontaSobCursor,
    mostrarMedidasParedes,
    mostrarMedidasLoteMassa,
    fundo,
    referenciasEmPlanta,
    mapaDeFundo,
    ladrilhosCarregados,
    imagemDoLadrilho,
    calibP1,
    medicoesDoNivel,
    limitesDoNivel,
    movendoLimite,
    estruturasDoNivel,
    movendoEstrutura,
    movendoAgua,
    anelAgua,
    aguasDoNivel,
    escadasDoNivel,
    caminhoEscada,
    movendoEscada,
    cortes,
    pontoCorte,
    pontoDoTrecho,
    paredeDoCorteDeTrecho,
    cameras,
    pontoCamera,
    movendoCorte,
    guardaCorpos,
    pegadasDosGuardaCorpos,
    // A cor e a hachura das camadas vêm do material (13/12/2026).
    materiaisPorCodigo,
    muros,
    rodapes,
    revestimentos,
    pontoRodape,
    pontoGuardaCorpo,
    pontoMuro,
    tipoDeGuardaCorpo,
    anotacoes,
    caminhoAnotacao,
    tipoDeAnotacao,
    faixasRestritas,
    subRegioes,
    cotasSubRegioes,
    anelSubRegiao,
    materialDaSubRegiao,
    nucleos,
    pontoNucleo,
    vagas,
    tipoDeVaga,
    componentes,
    tipoDeComponente,
    conexaoArmada,
    eixoEstrutural,
    anelEstrutural,
    envelope,
    envelopePecas,
    mostrarEnvelope,
    medicaoSelecionada,
    medindo,
    movendo,
    destinoPonta,
    movendoAbertura,
    movendoSelecao,
    laco,
    regiao,
    recorteDaVista,
    vistasDependentesDoNivel,
    pecasPrevistas,
    eixosPrevistos,
    arrastoRegiao,
    mostrarCotas,
    mostrarCotaInterna,
    cotasDeAmbienteDoNivel,
    cadeiasDeCota,
    mostrarRotulosAmbiente,
    rotulosDeAmbiente,
    ambientesComForro,
    etiquetasDeAbertura,
    contornoAVista,
    mobiliario,
    ancoraDaForma,
    verticesPoligono,
    eixosDoPoligono,
    ladosPoligono,
    passoEfetivo,
    mostrarGrade,
    mostrarPreenchimentoAmbientes,
    mostrarPreenchimentoTerreno,
    curvasDeNivel,
    pontosCotados,
    feicoesDoLevantamento,
    declividade,
    terraplenagem,
    platoNaPlanta,
    hipsometria,
    corDaCurva,
    nosDaGrade,
    curvaEmDestaque,
    curvaSobOMouse,
    centroDeCargas,
    linhasDoPerfil,
    linhaDoPerfilAtiva,
    drenagem,
    eixosDeVia,
    coresPorAmbiente,
    coresDosAmbientes,
    humanizada,
    selecoesRemotas,
    fases,
    pisosHumanizados,
    tramasDosPisos,
    tramasDeMaterial,
    idsVazios,
    paraMundo,
    vegetacao,
    cotaAltoContraste,
    paraTela,
    paredesDoNivel,
    paredesParaApoio,
    ambientesDoNivel,
    ambienteRealcado,
    exibicaoEletrica,
    mostrarCircuitos,
  ]);

  // SINAL DE PRONTO (12/12/2026): declarado DEPOIS do efeito de desenho — efeitos rodam na ordem da declaração, então
  // quando este roda o 1º desenho já aconteceu. Uma vez por montagem: o editor desmonta o canvas ao recarregar.
  const primeiroDesenhoAvisado = useRef(false);
  useEffect(() => {
    if (primeiroDesenhoAvisado.current) return;
    primeiroDesenhoAvisado.current = true;
    onPrimeiroDesenho?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Interação ─────────────────────────────────────────────────────────────
  /**
   * Milímetros do modelo em PIXELS de tela, com piso de legibilidade.
   *
   * ⚠️ O piso é ESPESSURA DE TRAÇO, não medida — a mesma declaração do raio
   * mínimo do cilindro no 3D. Sem ele, afastar o zoom faria a peça virar meio
   * pixel e sumir, e "o quadro desapareceu" é pior que "o quadro está pequeno".
   * Acima do piso, o que se vê é o tamanho real.
   */
  function emTela(mm: number): number {
    return Math.max(mm * vista.escala, MIN_SIMBOLO_PX);
  }

  function posicao(e: React.PointerEvent | React.MouseEvent | WheelEvent) {
    const r = canvasRef.current!.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top };
  }

  /**
   * Orto em vigor. Shift INVERTE o modo, como em todo CAD: com orto ligado ele
   * libera o traço livre; com orto desligado ele trava. Ter um botão que só liga
   * e uma tecla que só liga seria duas formas de fazer a mesma coisa.
   */
  /**
   * Entrega o contorno do platô (ou do Contorno) com o anel LIMPO (`limparAnel`); em qualquer caso, encerra o gesto.
   * 15/12/2026: menos de 3 cantos diz por quê — antes o gesto sumia calado e parecia que o clique não pegou.
   */
  function fecharPlato(pontos: Point[]) {
    // Platô e Contorno são o MESMO gesto; só muda quem recebe.
    const [desenhado, recusado] = tool === 'contorno' ? [onContornoDesenhado, onContornoRecusado] : [onPlatoDesenhado, onPlatoRecusado];
    const anel = limparAnel(pontos);
    if (pontos.length > 0 && anel.length < 3) recusado?.('O contorno precisa de pelo menos 3 cantos — clique os cantos e feche no 1º ou com duplo clique.');
    // Um contorno que se cruza dá volumes sem sentido — e no 3D nenhum arraste o salvaria (revisão do branch).
    else if (anel.length >= 3 && anelValido(anel)) desenhado?.(anel);
    else if (anel.length >= 3) recusado?.('O contorno não pode se cruzar — desenhe de novo, sem cruzar os lados.');
    setCadeia([]);
    setTrechos([]);
    cruDoContorno.current = null;
    mouseDoPrimeiroCanto.current = null;
  }

  /**
   * O ponto do Contorno/Platô sob o mouse — o MESMO no clique e na prévia (15/12/2026, Garden):
   *  - perto do 1º canto (dentro do ímã, 12 px), com ≥ 3 cantos, É o 1º canto: fecha (`fecha`);
   *  - o ENCAIXE num ponto (ponta, canto…) VENCE A TRAVA, como na parede e no terreno — a trava depois do ímã tirava
   *    o canto de cima do canto apontado e a marca do ímã sumia;
   *  - no Contorno o ímã prefere o canto da FACE (o que a tela mostra) à ponta do eixo.
   */
  function pontoDoContorno(mundo: { x: number; y: number }, e: { shiftKey: boolean }): { ponto: Point; cru: Point; fecha: boolean } {
    const cru = capturar(mundo, tool === 'contorno');
    const zero = cadeia[0];
    const raio = SNAP_PX / vista.escala;
    // O 1º canto pode ter preso num alvo do ímã e o clique de fechar noutro a centímetros (face × ponta do eixo): vale
    // também o MOUSE de agora perto do mouse do 1º clique — é o mesmo canto que a pessoa está vendo.
    const mouseDoPrimeiro = mouseDoPrimeiroCanto.current;
    const perto = (q: { x: number; y: number }, r: { x: number; y: number }) => Math.hypot(q.x - r.x, q.y - r.y) < raio;
    if (zero && cadeia.length >= 3 && (perto(cru, zero) || perto(mundo, zero) || (mouseDoPrimeiro !== null && perto(mundo, mouseDoPrimeiro)))) {
      return { ponto: zero, cru, fecha: true };
    }
    const ponto = inicio && ortoAtivo(e) && !encaixouNumPonto() ? travarOrtogonal(inicio, cru) : cru;
    return { ponto, cru, fecha: false };
  }

  function ortoAtivo(e: { shiftKey: boolean }): boolean {
    return ortogonal !== e.shiftKey;
  }

  /**
   * O último `capturar` prendeu num PONTO (ponta, canto, interseção, centro, meio)? Então o ENCAIXE VENCE A TRAVA
   * ao arrastar uma ponta — a regra de todo CAD, a mesma do terreno e da divisa. Print de 08/12/2026: duas paredes
   * alinhadas pela face, de espessuras diferentes, têm os eixos deslocados; a trava, aplicada depois do ímã, tirava a
   * ponta de cima da outra (mantinha o x do próprio eixo), as pontas não se uniam e cada parede avançava meia
   * espessura sobre a outra, como num T. Encaixe de LINHA (sobre, perpendicular, extensão) continua travado: passar
   * perto de uma linha não pode entortar a parede.
   */
  function encaixouNumPonto(): boolean {
    const tipo = ultimoEncaixe.current?.tipo;
    return tipo === 'EXTREMIDADE' || tipo === 'CANTO' || tipo === 'INTERSECAO' || tipo === 'CENTRO' || tipo === 'MEIO';
  }

  /**
   * Onde a abertura arrastada pode parar, em mm a partir de `a`.
   *
   * Grampeia entre as VIZINHAS da mesma parede, e não só nas pontas dela. O
   * kernel recusaria a sobreposição de qualquer jeito (`assertModelInvariants`),
   * mas recusar no fim do arraste faria a porta saltar de volta ao soltar — e
   * arraste que reverte sozinho é arraste em que ninguém confia. Grampeado, o
   * gesto simplesmente para onde tem de parar.
   */
  function faixaDoArraste(o: Opening, w: Wall): { min: number; max: number } {
    const comp = wallLength(w);
    let min = 0;
    let max = comp - o.widthMm;

    for (const outra of model.openings) {
      if (outra.id === o.id || outra.wallId !== o.wallId) continue;
      const fimDaOutra = outra.offsetMm + outra.widthMm;
      // Vizinha ATRÁS: o arraste não pode começar antes do fim dela.
      if (fimDaOutra <= o.offsetMm) min = Math.max(min, fimDaOutra);
      // Vizinha À FRENTE: o arraste tem de terminar antes do começo dela.
      if (outra.offsetMm >= o.offsetMm + o.widthMm) {
        max = Math.min(max, outra.offsetMm - o.widthMm);
      }
    }
    return { min, max: Math.max(min, max) };
  }

  /** Ponta OPOSTA à que está sendo arrastada — é dela que a trava se mede. */
  function ancoraDoArraste(): Point | null {
    if (!movendo) return null;
    const w = model.walls.find((x) => x.id === movendo.wallId);
    if (!w) return null;
    return movendo.end === 'a' ? w.b : w.a;
  }

  /**
   * O deslocamento do arraste, já encaixado e travado.
   *
   * O encaixe é no DESLOCAMENTO, não na posição de destino: arredondar cada
   * entidade para a grade destruiria as relações internas do conjunto — duas
   * paredes a 1350 mm uma da outra ficariam a 1300 ou 1400 sem ninguém pedir.
   * Deslocando todo mundo pelo mesmo vetor, o bloco anda inteiro.
   *
   * A trava ortogonal entra DEPOIS do encaixe e sobre o próprio vetor: zerar uma
   * componente de um vetor que já é múltiplo do passo o mantém na grade.
   *
   * ─── E A CONEXÃO ENTRA DEPOIS DAS DUAS (31/08/2026) ─────────────────────────
   *
   * Pedido: *"quando um circulo se aproximar de outro, Fazer conexão
   * automatica"*. O par de pontos de conexão mais próximo, se houver um dentro
   * do raio, corrige o vetor para que os dois COINCIDAM.
   *
   * Ela vem por último, e ganha da grade e da trava ortogonal, porque é a mais
   * específica das três: grade e orto são palpites sobre onde o usuário quer
   * parar; um ponto de conexão a 3 px de outro é uma intenção declarada. É a
   * ordem que o CAD usa — o osnap prevalece sobre o ortho —, e sem ela a grade
   * de 100 mm ficaria mandando num encontro que precisa ser exato.
   *
   * Devolve o par junto com o vetor: quem chama precisa dele para MARCAR na tela
   * qual conexão pegou. Um bloco que salta 40 mm sem dizer por quê parece
   * defeito, não encaixe.
   */
  /**
   * As ÂNCORAS das peças de instalação que estão sendo arrastadas.
   *
   * São elas que o ímã tenta pousar num ponto notável — o ponto que define a
   * peça, e não o cursor: quem pega o quadro pela borda quer o QUADRO encostado
   * na parede, não o cursor.
   */
  const ancorasArrastadas = useMemo(() => {
    const p: Point[] = [];
    for (const t of trechosReais) if (selecao.has(t.id)) p.push(t.a, t.b);
    for (const t of terminaisReais) if (selecao.has(t.id)) p.push(t.at);
    for (const q of quadrosReais) if (selecao.has(q.id)) p.push(q.at);
    return p;
  }, [trechosReais, terminaisReais, quadrosReais, selecao]);

  /**
   * Correção do arraste para a peça POUSAR num ponto notável, ou nulo.
   *
   * ─── ⚠️ O BURACO QUE ISTO FECHA (09/09/2026, achado no uso) ────────────────
   *
   * Usuário, com print: *"estou com o quadro e com os snaps todos selecionados
   * e não está ativo aparentemente"*. E não estava mesmo: `deltaDoArraste`
   * arredondava pelo passo de mover e consultava `encaixarConexao`, que é o
   * encaixe de PONTA DE PAREDE com ponta de parede — ele não conhece quadro nem
   * ponto de instalação. Arrastar uma tomada até a parede parava a 50 mm dela,
   * ou dentro dela, conforme o passo caísse.
   *
   * O ímã que eu tinha acabado de publicar agia só ao DESENHAR. Metade do
   * gesto — posicionar depois — continuava sem ele, e é a metade que se usa
   * mais: desenha-se uma vez e ajusta-se dez.
   *
   * ⚠️ A peça arrastada é EXCLUÍDA dos alvos: um trecho selecionado encaixaria
   * em si mesmo, e o arraste ficaria preso no lugar sem explicação.
   */
  function ajusteDoArrasteNoEncaixe(delta: Point): Point | null {
    if (ancorasArrastadas.length === 0) return null;
    const alvos = segmentosParaEncaixe.filter((s) => !selecao.has(s.id));
    const limite = SNAP_PX / vista.escala;
    let melhor: { correcao: Point; d: number; tipo: string; ponto: Point } | null = null;

    for (const ancora of ancorasArrastadas) {
      const destino = { x: ancora.x + delta.x, y: ancora.y + delta.y };
      const achado = encaixeGeometrico(alvos, circulosParaEncaixe, destino, {
        limite,
        ativos: encaixesAtivos,
      });
      if (!achado) continue;
      const correcao = { x: achado.ponto.x - destino.x, y: achado.ponto.y - destino.y };
      const d = Math.hypot(correcao.x, correcao.y);
      if (!melhor || d < melhor.d) {
        melhor = {
          correcao: point(Math.round(correcao.x), Math.round(correcao.y)),
          d,
          tipo: achado.tipo,
          ponto: point(Math.round(achado.ponto.x), Math.round(achado.ponto.y)),
        };
      }
    }
    if (!melhor) return null;
    // A marca aparece no ponto em que a peça POUSA, e não sob o cursor: é ali
    // que a decisão acontece, e é ali que se confere se encostou no lugar certo.
    ultimoEncaixe.current = { ponto: melhor.ponto, tipo: melhor.tipo };
    return melhor.correcao;
  }

  function deltaDoArraste(
    origem: Point,
    mundo: { x: number; y: number },
    e: { shiftKey: boolean },
  ): { delta: Point; conexao: ConexaoEncaixada | null } {
    const limitar = (v: number) => Math.max(-LIMITE_MM, Math.min(LIMITE_MM, v));
    const passo = passoDeMover;
    let dx = limitar(Math.round((mundo.x - origem.x) / passo) * passo);
    let dy = limitar(Math.round((mundo.y - origem.y) / passo) * passo);
    if (ortoAtivo(e)) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
    }

    const conexao = encaixarConexao(
      conexoesDoNivel.andam,
      { x: dx, y: dy },
      conexoesDoNivel.ficam,
      SNAP_PX / vista.escala,
    );
    if (!conexao) {
      // Sem conexão de ponta a ponta, ainda há o ÍMÃ: é ele que encosta um
      // quadro na parede. Depois da conexão, e não antes, porque a conexão une
      // duas paredes de verdade — ela vence um ponto notável qualquer.
      const ajuste = ajusteDoArrasteNoEncaixe({ x: dx, y: dy });
      if (ajuste) return { delta: { x: dx + ajuste.x, y: dy + ajuste.y }, conexao: null };
      ultimoEncaixe.current = null;
      return { delta: { x: dx, y: dy }, conexao: null };
    }

    return {
      delta: {
        x: limitar(dx + conexao.correcao.x),
        y: limitar(dy + conexao.correcao.y),
      },
      conexao,
    };
  }

  /**
   * O hover da curva: o rótulo anda com o cursor já (transform, sem estado) e o
   * `curvaSob` roda no máximo uma vez por quadro, com o último ponteiro — o
   * estado só muda quando a curva sob o mouse é OUTRA.
   */
  function acompanharCurva(px: number, py: number) {
    const el = rotuloDaCurvaRef.current;
    if (el) el.style.transform = `translate(${Math.round(px + 12)}px, ${Math.round(py - 28)}px)`;
    if (hoverDaCurvaRaf.current !== null) return;
    hoverDaCurvaRaf.current = requestAnimationFrame(() => {
      hoverDaCurvaRaf.current = null;
      const p = ponteiro.current;
      const i = p ? curvaSob(curvasDeNivel, p, HIT_PX / vista.escala) : null;
      setCurvaSobOMouse((atual) => (atual === i ? atual : i));
    });
  }

  function esquecerCurvaSobOMouse() {
    if (hoverDaCurvaRaf.current !== null) {
      cancelAnimationFrame(hoverDaCurvaRaf.current);
      hoverDaCurvaRaf.current = null;
    }
    setCurvaSobOMouse(null);
  }

  function aoMover(e: React.PointerEvent) {
    const { px, py } = posicao(e);
    // ANTES de qualquer `return`: os ramos abaixo saem cedo conforme a
    // ferramenta, e registrar o ponteiro depois deixaria "colar no cursor" sem
    // destino justamente nas ferramentas em que se cola — Selecionar inclusive.
    ponteiro.current = paraMundo(px, py);

    if (arrastando) {
      setVista((v) => ({ ...v, dx: v.dx + e.movementX, dy: v.dy + e.movementY }));
      return;
    }

    if (arrastandoUnidade) {
      const moveu = arrastandoUnidade.moveu || Math.hypot(px - arrastandoUnidade.inicio.px, py - arrastandoUnidade.inicio.py) > FOLGA_CLIQUE_PX;
      const sob = unidadeSob(paraMundo(px, py), arrastandoUnidade.blocoId);
      setArrastandoUnidade({ ...arrastandoUnidade, moveu, sobre: sob?.chave ?? null, ponteiro: { px, py } });
      return;
    }

    if (movendoSelecao) {
      const mundo = paraMundo(px, py);
      // Calculado FORA do updater: `deltaDoArraste` agora devolve duas coisas, e
      // a segunda vai para outro estado. Disparar um `setState` de dentro do
      // updater de outro é efeito colateral em função que o React pode chamar
      // duas vezes — em modo estrito, chama.
      const { delta, conexao } = deltaDoArraste(movendoSelecao.origem, mundo, e);
      setMovendoSelecao({ ...movendoSelecao, delta });
      setConexaoArmada(conexao);
      return;
    }

    if (arrastoRegiao) {
      setArrastoRegiao((atual) =>
        atual ? { ...atual, atual: arredondar(paraMundo(px, py)) } : atual,
      );
      return;
    }

    if (laco) {
      setLaco((atual) => (atual ? { ...atual, atual: arredondar(paraMundo(px, py)) } : atual));
      return;
    }

    if (movendo) {
      const ancora = ancoraDoArraste();
      // `false` explícito no `preferirCanto` porque o 3º argumento é o passo: é
      // um arraste de MOVER, então encaixa na precisão do mover, não na da grade.
      let alvo = capturar(paraMundo(px, py), false, passoDeMover);
      if (ancora && ortoAtivo(e) && !encaixouNumPonto()) alvo = travarOrtogonal(ancora, alvo);
      setDestinoPonta(alvo);
      return;
    }

    if (movendoLimite) {
      const b = limitesDoNivel.find((x) => x.id === movendoLimite.boundaryId);
      const ancora = b ? (movendoLimite.end === 'a' ? b.b : b.a) : null;
      let alvo = capturar(paraMundo(px, py), false, passoDeMover);
      if (ancora && ortoAtivo(e) && !encaixouNumPonto()) alvo = travarOrtogonal(ancora, alvo);
      setDestinoPonta(alvo);
      return;
    }

    if (movendoAgua) {
      // Vértice de água encaixa como o de estrutura: grade e cantos existentes.
      setDestinoPonta(capturarTracado(paraMundo(px, py)));
      return;
    }

    if (movendoEscada) {
      setDestinoPonta(capturarTracado(paraMundo(px, py)));
      return;
    }

    if (movendoCorte) {
      const c = cortes.find((x) => x.id === movendoCorte.corteId);
      const ancora = c ? (movendoCorte.end === 'a' ? c.b : c.a) : null;
      let alvo = capturarTracado(paraMundo(px, py));
      if (ancora && ortoAtivo(e)) alvo = travarOrtogonal(ancora, alvo);
      setDestinoPonta(alvo);
      return;
    }

    if (movendoEstrutura) {
      // Sem trava ortogonal contra um vizinho: o vértice de uma estrutura não
      // tem "a outra ponta" que valha como âncora em toda forma — na laje ele
      // tem duas vizinhas, no pilar nenhuma. Encaixa na precisão do mover, que
      // é a mesma disciplina das outras alças.
      // ─── PILAR ARRASTADO PELA ALÇA É TRANSLAÇÃO (01/09/2026) ────────────────
      //
      // Achado ao reproduzir o relato do usuário ("o snap só funcionou num
      // canto"): arrastar um PILAR pelo meio é pegá-lo pela ALÇA — o centro dele
      // É o vértice —, então o gesto nunca foi `movendoSelecao` e nunca passou
      // pela conexão. Quem agia era só o ímã do cursor, e ele encaixa o CENTRO
      // da peça: o pilar ia parar CENTRADO no canto da parede, meia seção
      // dentro do concreto dela. Parecia "o snap não pegou".
      //
      // Numa peça de PONTO o vértice é a peça inteira, então mover o vértice é
      // translação RÍGIDA e a conexão vale igual ao arraste do conjunto. Em viga
      // e laje não: ali o vértice REMODELA a peça (a seção gira), e é a razão
      // documentada em `blueprintConexao` para a conexão ficar de fora.
      //
      // A conexão SUBSTITUI o ímã do cursor aqui, não se soma a ele. Somados, o
      // ímã pousaria o centro no primeiro ponto que achasse, esse par ficaria a
      // distância zero e a correção seria sempre zero — o canto nunca teria
      // chance de ganhar. Separados, o centro continua concorrendo (ele também é
      // ponto de conexão) e vence quando for mesmo o mais próximo.
      const peca = estruturasDoNivel.find((x) => x.id === movendoEstrutura.structuralId);
      if (peca && FORMA_ESTRUTURAL[peca.kind] === 'PONTO') {
        const centro = peca.pontos[0];
        const bruto = paraMundo(px, py);
        const passo = passoDeMover;
        let dx = Math.round((bruto.x - centro.x) / passo) * passo;
        let dy = Math.round((bruto.y - centro.y) / passo) * passo;
        const c = encaixarConexao(
          conexoesDoNivel.andam,
          { x: dx, y: dy },
          conexoesDoNivel.ficam,
          SNAP_PX / vista.escala,
        );
        if (c) {
          dx += c.correcao.x;
          dy += c.correcao.y;
        }
        setConexaoArmada(c);
        setDestinoPonta(point(centro.x + dx, centro.y + dy));
        return;
      }

      setDestinoPonta(capturar(paraMundo(px, py), false, passoDeMover));
      return;
    }

    if (movendoAbertura) {
      const o = model.openings.find((x) => x.id === movendoAbertura.openingId);
      const w = o ? model.walls.find((x) => x.id === o.wallId) : null;
      if (o && w) {
        // SEM encaixe na grade, porque a inserção também não encaixa: duas
        // regras diferentes para posicionar a mesma abertura seriam piores do
        // que nenhuma.
        const bruto = offsetNaParede(w, paraMundo(px, py), o.widthMm);
        const faixa = faixaDoArraste(o, w);
        setMovendoAbertura({
          openingId: o.id,
          offsetMm: Math.max(faixa.min, Math.min(faixa.max, bruto)),
        });
      }
      return;
    }
    if (tool === 'abertura') {
      const mundo = paraMundo(px, py);
      const w = paredeSob(mundo);
      setPreviaAbertura(
        w ? { wallId: w.id, offsetMm: offsetNaParede(w, mundo, larguraAberturaMm) } : null,
      );
      setCursor(null);
      return;
    }
    setPreviaAbertura(null);

    if (
      tool === 'calibrar' ||
      // F2: sem encaixe — o cursor só aponta o ambiente, não constrói nada.
      tool === 'ambiente'
    ) {
      setCursor(paraMundo(px, py) as Point);
      return;
    }

    if (tool === 'medir-area' || tool === 'medir-linha' || tool === 'contar') {
      // A prévia usa a MESMA captura do clique: ímã nas peças, sem grade.
      setCursor(capturar(paraMundo(px, py), false, null));
      return;
    }

    if (tool === 'estrutural') {
      // Mesma captura do traçado de parede: o ponto encaixa na grade e nos
      // cantos que já existem, para o pilar poder nascer colado na quina e a
      // viga terminar no eixo de outra.
      let alvo = capturarTracado(paraMundo(px, py));
      const anterior = eixoEstrutural ?? anelEstrutural[anelEstrutural.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) alvo = travarOrtogonal(anterior, alvo);
      setCursor(alvo);
      return;
    }

    if (tool === 'telhado') {
      // A mesma captura da laje: grade e cantos que já existem, para o beiral
      // poder nascer alinhado com a face da parede.
      let alvo = capturarTracado(paraMundo(px, py));
      const anterior = anelAgua[anelAgua.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) alvo = travarOrtogonal(anterior, alvo);
      setCursor(alvo);
      return;
    }

    if (tool === 'escada') {
      let alvo = capturarTracado(paraMundo(px, py));
      const anterior = caminhoEscada[caminhoEscada.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) alvo = travarOrtogonal(anterior, alvo);
      setCursor(alvo);
      return;
    }

    if (tool === 'cortar-trecho') {
      setCursor(noEixoDoCorte(capturarTracado(paraMundo(px, py))));
      return;
    }
    if (tool === 'corte') {
      let alvo = capturarTracado(paraMundo(px, py));
      if (pontoCorte && ortoAtivo(e)) alvo = travarOrtogonal(pontoCorte, alvo);
      setCursor(alvo);
      return;
    }
    if (tool === 'camera') {
      let alvo = capturarTracado(paraMundo(px, py));
      if (pontoCamera && ortoAtivo(e)) alvo = travarOrtogonal(pontoCamera, alvo);
      setCursor(alvo);
      return;
    }

    if (tool === 'eixo') {
      let alvo = capturarTracado(paraMundo(px, py));
      if (pontoEixo && ortoAtivo(e)) alvo = travarOrtogonal(pontoEixo, alvo);
      setCursor(alvo);
      return;
    }
    if (tool === 'guardacorpo') {
      let alvo = capturarTracado(paraMundo(px, py));
      if (pontoGuardaCorpo && ortoAtivo(e)) alvo = travarOrtogonal(pontoGuardaCorpo, alvo);
      setCursor(alvo);
      return;
    }
    if (tool === 'muro') {
      let alvo = capturarTracado(paraMundo(px, py));
      if (pontoMuro && ortoAtivo(e)) alvo = travarOrtogonal(pontoMuro, alvo);
      setCursor(alvo);
      return;
    }
    if (tool === 'rodape') {
      let alvo = capturarTracado(paraMundo(px, py));
      if (pontoRodape && ortoAtivo(e)) alvo = travarOrtogonal(pontoRodape, alvo);
      setCursor(alvo);
      return;
    }
    if (tool === 'cobertura-extrusao') {
      let alvo = capturarTracado(paraMundo(px, py));
      if (pontoExtrusao && ortoAtivo(e)) alvo = travarOrtogonal(pontoExtrusao, alvo);
      setCursor(alvo);
      return;
    }
    if (tool === 'parede-curva') {
      // Mesmo ímã da parede reta: as pontas do arco encostam em cantos e eixos.
      let alvo = capturarTracado(paraMundo(px, py));
      if (arcoEmCurso.length === 1 && ortoAtivo(e)) alvo = travarOrtogonal(arcoEmCurso[0], alvo);
      setCursor(alvo);
      return;
    }
    if (tool === 'anotacao') {
      let alvo = capturarTracado(paraMundo(px, py));
      // O orto da COTA ANGULAR é em relação ao VÉRTICE (as duas pontas saem dele); nas demais, ao vértice anterior.
      // COTA ANGULAR e COTA LINEAR travam pelo 1º ponto (vértice / início da cadeia) — ver o clique.
      const referencia = tipoDeAnotacao === 'COTA_ANGULAR' || tipoDeAnotacao === 'COTA_LINEAR' ? caminhoAnotacao[0] : caminhoAnotacao[caminhoAnotacao.length - 1];
      if (referencia && ortoAtivo(e) && !(tipoDeAnotacao === 'HACHURA' && anotacaoRetangulo)) alvo = travarOrtogonal(referencia, alvo);
      setCursor(alvo);
      return;
    }

    if (tool === 'nucleo' || tool === 'gerar-escada' || tool === 'vaga' || tool === 'componente') {
      setCursor(capturarTracado(paraMundo(px, py)));
      return;
    }
    if (tool === 'subregiao') {
      let alvo = capturarTracado(paraMundo(px, py));
      const anterior = anelSubRegiao[anelSubRegiao.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) alvo = travarOrtogonal(anterior, alvo);
      setCursor(alvo);
      return;
    }

    // LOTEAMENTO (B1): quadra, lote e area publica seguem o gesto da sub-regiao. O bloco de massa (M1) também.
    if (tool === 'quadra' || tool === 'lote' || tool === 'area-publica' || tool === 'area-operacao' || tool === 'bloco') {
      let alvo = capturarTracado(paraMundo(px, py));
      const anterior = anelDoLoteamento[anelDoLoteamento.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) alvo = travarOrtogonal(anterior, alvo);
      setCursor(alvo);
      return;
    }
    if (tool === 'via') {
      let alvo = capturarTracado(paraMundo(px, py));
      const anterior = eixoEmCurso[eixoEmCurso.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) alvo = travarOrtogonal(anterior, alvo);
      setCursor(alvo);
      return;
    }

    if (tool === 'rede') {
      let alvo = capturarRede(paraMundo(px, py));
      if (pontoRede && ortoAtivo(e)) alvo = travarOrtogonal(pontoRede, alvo);
      setCursor(alvo);
      return;
    }

    if (tool === 'terminal' || tool === 'quadro') {
      setCursor(capturarTracado(paraMundo(px, py)));
      return;
    }

    if (tool === 'poligono' || tool === 'retangulo') {
      // Mesma captura da parede: o ponto encaixa na grade e nos cantos já
      // desenhados, para a forma poder encostar no que existe.
      let alvo = capturar(paraMundo(px, py), alinhamento !== 'EIXO');
      // A trava ortogonal vale só para o POLÍGONO, onde ela alinha o giro. No
      // retângulo ela colapsaria o gesto: prender o segundo canto no eixo do
      // primeiro zera um dos lados, e não sobra retângulo nenhum.
      if (tool === 'poligono' && ancoraDaForma && ortoAtivo(e)) {
        alvo = travarOrtogonal(ancoraDaForma, alvo);
      }
      setCursor(alvo);
      return;
    }

    if (tool === 'terreno' || ehDivisa) {
      // A prévia tem de aplicar a MESMA trava do clique, senão a linha "pula"
      // ao soltar e o usuário aprende a não confiar nela.
      let alvo = capturarTracado(paraMundo(px, py));
      if (inicio && ortoAtivo(e) && !fechandoContorno(alvo)) {
        alvo = travarOrtogonal(inicio, alvo);
      }
      setCursor(alvo);
      return;
    }

    if (tool === 'plato' || tool === 'contorno') {
      setCursor(pontoDoContorno(paraMundo(px, py), e).ponto);
      return;
    }

    if (tool === 'perfil' || tool === 'drenagem' || tool === 'eixo-via') {
      // Encaixa na grade e nas pontas como o resto; a trava ortogonal vale
      // porque perfil reto é o caso comum (uma seção da rua ao fundo).
      let alvo = capturar(paraMundo(px, py));
      if (inicio && ortoAtivo(e)) alvo = travarOrtogonal(inicio, alvo);
      setCursor(alvo);
      return;
    }

    if (tool === 'juntar') {
      // SEM `capturar`, pela mesma razão do clique: o alvo é uma ponta que já
      // existe no modelo, não um ponto qualquer. Encaixar na grade antes de
      // procurar a ponta mais próxima faria a mira errar justamente nas plantas
      // vindas de PDF, que não nascem na grade.
      setCursor(paraMundo(px, py) as Point);
      return;
    }

    if (tool !== 'parede') {
      setCursor(null);
      if (tool === 'selecionar' && onClicarCurva && curvasDeNivel.length > 0) acompanharCurva(px, py);
      else if (curvaSobOMouse !== null) setCurvaSobOMouse(null);
      return;
    }
    // A PRÉVIA TEM QUE APLICAR A MESMA TRAVA DO CLIQUE. Se ela mostrasse o traço
    // livre e o clique gravasse o travado, a linha "pularia" ao soltar — e o
    // usuário aprenderia a não confiar na prévia. Pela mesma razão ela usa o
    // MESMO `capturarTracado` do clique, com fechamento e tudo.
    let alvo = capturarTracado(paraMundo(px, py));
    if (inicio && ortoAtivo(e) && !fechandoContorno(alvo)) {
      alvo = travarOrtogonal(inicio, alvo);
    }
    setCursor(alvo);
  }

  function aoApertar(e: React.PointerEvent) {
    // Botão do meio ou direito: panorâmica, em qualquer ferramenta. Na
    // ferramenta MOVER, o esquerdo também — é o que ela existe para fazer.
    if (e.button === 1 || e.button === 2 || (tool === 'mover' && e.button === 0)) {
      setArrastando(true);
      canvasRef.current?.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;

    const { px, py } = posicao(e);
    const mundo = paraMundo(px, py);

    // REGIÃO DE GERAÇÃO — antes de qualquer ferramenta.
    //
    // Interceptar aqui, e não dentro de um `tool`, é o que mantém a região
    // ortogonal: ela pode ser marcada com parede, medir ou selecionar ativos,
    // sem que nenhum desses caminhos precise saber que ela existe.
    // CLIQUE ARMADO — também antes de tudo, pelo mesmo motivo da região.
    if (onPontoArmado) {
      const ima = capturarTracado(mundo);
      onPontoArmado({ x: Math.round(mundo.x), y: Math.round(mundo.y) }, { x: Math.round(ima.x), y: Math.round(ima.y) });
      return;
    }
    if (regiaoArmada) {
      setArrastoRegiao({ origem: arredondar(mundo), atual: arredondar(mundo) });
      canvasRef.current?.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'ambiente') {
      // F2: o clique nomeia o ambiente sob o ponto — o mesmo teste do realce,
      // para o que se clica ser o que estava aceso. Fora de ambiente, nada.
      const s = ambienteNoPonto(ambientesDoNivel, mundo as Point);
      if (!s) return;
      // O 2º apertão de um duplo clique não conta de novo: na tela Ambientes o
      // clique ALTERNA a marcação, e o duplo clique marcava e desmarcava (M7).
      // ⚠️ Não dá para usar `e.detail`: no `pointerdown` ele é SEMPRE 0 (Pointer
      // Events) — só `click`/`dblclick` contam. Vale o mesmo cômodo apertado de
      // novo dentro da janela de um duplo clique.
      const agora = Date.now();
      const ultimo = ultimoApertoNoAmbienteRef.current;
      ultimoApertoNoAmbienteRef.current = { id: s.id, em: agora };
      if (ultimo && ultimo.id === s.id && agora - ultimo.em < JANELA_DO_DUPLO_CLIQUE_MS) return;
      onClicarAmbiente?.(s.id);
      return;
    }

    if (tool === 'medir-area' || tool === 'medir-linha' || tool === 'contar') {
      // SEM encaixe na GRADE: a pessoa está apontando um canto no DESENHO de
      // fundo, não construindo geometria. Encaixar deslocaria o vértice para o
      // ponto mais próximo da grade e a área medida sairia errada.
      //
      // COM o ímã das PEÇAS (14/10/2026, decisão do usuário): a regra acima
      // tirava também o encaixe no canto e na face da parede, e medir de canto a
      // canto dependia de acertar o pixel. Fora das peças, o ponto é o cru.
      const p = capturar(mundo, false, null);

      if (tool === 'contar') {
        // Contagem fecha a cada clique: cada ponto é uma unidade.
        onMedicaoPronta?.('PONTO', [p]);
        return;
      }

      const tipo: TipoMedida = tool === 'medir-area' ? 'POLIGONO' : 'LINHA';
      const novos = [...medindo, p];

      // Clicar de novo no primeiro vértice FECHA a forma — é como se fecha
      // polilinha em qualquer CAD, e evita depender de um botão fora do desenho.
      const fechou =
        medindo.length >= pontosMinimos(tipo) &&
        Math.hypot(medindo[0].x - p.x, medindo[0].y - p.y) < SNAP_PX / vista.escala;

      if (fechou) {
        onMedicaoPronta?.(tipo, medindo);
        setMedindo([]);
        return;
      }
      setMedindo(novos);
      return;
    }

    if (tool === 'calibrar') {
      // SEM encaixe na grade, de propósito: aqui o usuário está apontando um
      // pixel da imagem, não desenhando. Encaixar deslocaria o ponto da cota e
      // a aferição sairia errada — justamente o número que tudo depois usa.
      if (!fundo) return;
      const p = { x: mundo.x, y: mundo.y };

      if (!calibP1) {
        setCalibP1(p);
        return;
      }
      onCalibrar?.(
        modeloParaPixel(fundo.underlay, calibP1.x, calibP1.y),
        modeloParaPixel(fundo.underlay, p.x, p.y),
      );
      setCalibP1(null);
      return;
    }

    if (tool === 'poligono' || tool === 'retangulo') {
      if (!ancoraDaForma) {
        setAncoraDaForma(capturar(mundo, alinhamento !== 'EIXO'));
        return;
      }
      // `verticesPoligono` sai vazio no gesto degenerado — raio pequeno demais
      // para o número de lados, ou os dois cantos do retângulo na mesma linha.
      // Nesse caso o clique não fecha nada e o gesto continua, o que é melhor
      // que gravar uma forma que o kernel recusaria em seguida.
      if (verticesPoligono.length >= 3) {
        onAddPoligono?.(eixosDoPoligono(verticesPoligono));
        setAncoraDaForma(null);
      }
      return;
    }

    if (tool === 'abertura') {
      const w = paredeSob(mundo);
      if (w) onAddOpening(w.id, offsetNaParede(w, mundo, larguraAberturaMm));
      return;
    }

    // ── ESTRUTURA ────────────────────────────────────────────────────────────
    //
    // O GESTO SAI DA FORMA, não do tipo: um clique no `PONTO`, dois na `LINHA`,
    // contorno que fecha na `AREA`. `FORMA_ESTRUTURAL` é fonte única, então um
    // sétimo tipo não precisa aparecer aqui — só declarar a forma dele.
    if (tool === 'estrutural') {
      const forma = FORMA_ESTRUTURAL[estruturalKind];

      if (forma === 'PONTO') {
        onAddEstrutural?.(estruturalKind, [capturarTracado(mundo)]);
        return;
      }

      if (forma === 'LINHA') {
        const ponto = capturarTracado(mundo);
        if (!eixoEstrutural) {
          setEixoEstrutural(ponto);
          return;
        }
        // Orto pelo mesmo caminho da parede: uma viga que não trava em 90° não
        // serve para nada numa planta que travou.
        const fim = ortoAtivo(e) ? travarOrtogonal(eixoEstrutural, ponto) : ponto;
        if (fim.x === eixoEstrutural.x && fim.y === eixoEstrutural.y) return;
        onAddEstrutural?.(estruturalKind, [eixoEstrutural, fim]);
        setEixoEstrutural(null);
        return;
      }

      // AREA — o contorno da laje. Fecha voltando ao primeiro vértice, como o
      // terreno e a medição de área: é o gesto de fechar polilinha em qualquer
      // CAD, e não depende de um botão fora do desenho.
      //
      // ENCAIXE VENCE A TRAVA, pela lição do terreno: com o orto ligado,
      // travar o ponto que já grudou no primeiro vértice o arrancaria de lá e o
      // contorno NUNCA fecharia.
      let ponto = capturarTracado(mundo);
      const fecha =
        anelEstrutural.length >= 3 &&
        Math.hypot(anelEstrutural[0].x - ponto.x, anelEstrutural[0].y - ponto.y) <
          SNAP_PX / vista.escala;
      if (fecha) {
        onAddEstrutural?.(estruturalKind, anelEstrutural);
        setAnelEstrutural([]);
        return;
      }
      const anterior = anelEstrutural[anelEstrutural.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) ponto = travarOrtogonal(anterior, ponto);
      if (anterior && ponto.x === anterior.x && ponto.y === anterior.y) return;
      setAnelEstrutural((c) => [...c, ponto]);
      return;
    }

    // ── TELHADO ──────────────────────────────────────────────────────────────
    //
    // O MESMO gesto da laje: contorno que fecha voltando ao primeiro vértice. E
    // a mesma lição do terreno — o encaixe vence a trava ortogonal, senão o
    // ponto que já grudou no primeiro vértice é arrancado e nunca fecha.
    if (tool === 'telhado') {
      let ponto = capturarTracado(mundo);
      const fecha =
        anelAgua.length >= 3 &&
        Math.hypot(anelAgua[0].x - ponto.x, anelAgua[0].y - ponto.y) < SNAP_PX / vista.escala;
      if (fecha) {
        onAddAgua?.(anelAgua);
        setAnelAgua([]);
        return;
      }
      const anterior = anelAgua[anelAgua.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) ponto = travarOrtogonal(anterior, ponto);
      if (anterior && ponto.x === anterior.x && ponto.y === anterior.y) return;
      setAnelAgua((c) => [...c, ponto]);
      return;
    }

    // ── ESCADA E RAMPA ──────────────────────────────────────────────────────
    //
    // Polilinha ABERTA do eixo: cada clique e um vertice, o duplo clique
    // encerra (ver `aoDuploClique`). Nao fecha voltando ao primeiro ponto como
    // a laje, porque o eixo de uma escada nao e um anel, e clicar perto do
    // inicio e legitimo num "U" que volta para onde comecou.
    if (tool === 'escada') {
      let ponto = capturarTracado(mundo);
      const anterior = caminhoEscada[caminhoEscada.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) ponto = travarOrtogonal(anterior, ponto);
      if (anterior && ponto.x === anterior.x && ponto.y === anterior.y) return;
      setCaminhoEscada((c) => [...c, ponto]);
      return;
    }

    // ── CORTE ────────────────────────────────────────────────────────────────
    //
    // Dois cliques, como a viga — e com o orto pelo mesmo caminho: um corte que
    // não trava em 90° não serve numa planta que travou.
    if (tool === 'eixo') {
      const ponto = capturarTracado(mundo);
      if (!pontoEixo) {
        setPontoEixo(ponto);
        return;
      }
      const fim = ortoAtivo(e) ? travarOrtogonal(pontoEixo, ponto) : ponto;
      if (fim.x === pontoEixo.x && fim.y === pontoEixo.y) return;
      onAddEixo?.(pontoEixo, fim);
      setPontoEixo(null);
      return;
    }

    // ANOTAÇÃO (E8.1): texto fecha no 1º clique, leader no 2º, cota angular no 3º;
    // linha e hachura acumulam e fecham no duplo clique.
    if (tool === 'anotacao') {
      let ponto = capturarTracado(mundo);
      const anterior = caminhoAnotacao[caminhoAnotacao.length - 1] ?? null;
      // COTA LINEAR (F5) trava pelo 1º ponto, como a angular pelo vértice: os medidos
      // ficam na MESMA reta, e o clique de colocação (o do duplo clique, fora da reta)
      // trava na perpendicular — guardando o afastamento. Travando pelo ANTERIOR, o
      // clique de colocação caía sobre a reta dos medidos e o 2º clique do duplo virava
      // um ponto a mais (pego no app real, 11/10/2026: total de 0,88 m numa sala de 15,85).
      const referencia = tipoDeAnotacao === 'COTA_ANGULAR' || tipoDeAnotacao === 'COTA_LINEAR' ? caminhoAnotacao[0] ?? null : anterior;
      // F7: no retângulo o orto prenderia o canto oposto na reta do primeiro — retângulo sem largura.
      const retangulo = tipoDeAnotacao === 'HACHURA' && anotacaoRetangulo;
      if (referencia && ortoAtivo(e) && !retangulo) ponto = travarOrtogonal(referencia, ponto);
      // Vértice repetido — inclusive o 2º clique do duplo, que o orto pode ter
      // deslocado uns mm do anterior: a tolerância é a do clique, em mm do modelo.
      if (caminhoAnotacao.some((q) => Math.hypot(q.x - ponto.x, q.y - ponto.y) <= HIT_PX / vista.escala)) return;
      // F7: RETÂNGULO hachurado — fecha no 2º clique, com os 4 cantos; degenerado (sem largura ou
      // altura) não grava.
      if (tipoDeAnotacao === 'HACHURA' && anotacaoRetangulo && caminhoAnotacao.length === 1) {
        const c = cantosDoRetangulo(caminhoAnotacao[0], ponto);
        if (c) onAddAnotacao?.(tipoDeAnotacao, c);
        setCaminhoAnotacao([]);
        return;
      }
      const pontos = [...caminhoAnotacao, ponto];
      const fecha = tipoDeAnotacao === 'TEXTO' ? 1 : tipoDeAnotacao === 'LEADER' ? 2 : tipoDeAnotacao === 'COTA_ANGULAR' ? 3 : Infinity;
      if (pontos.length >= fecha) {
        onAddAnotacao?.(tipoDeAnotacao, pontos);
        setCaminhoAnotacao([]);
      } else setCaminhoAnotacao(pontos);
      return;
    }

    // COBERTURA POR EXTRUSÃO (P2.13): dois cliques no eixo.
    if (tool === 'cobertura-extrusao') {
      const ponto = capturarTracado(mundo);
      if (!pontoExtrusao) {
        setPontoExtrusao(ponto);
        return;
      }
      const fim = ortoAtivo(e) ? travarOrtogonal(pontoExtrusao, ponto) : ponto;
      if (fim.x === pontoExtrusao.x && fim.y === pontoExtrusao.y) return;
      onAddCoberturaExtrusao?.(pontoExtrusao, fim);
      setPontoExtrusao(null);
      return;
    }

    // PAREDE CURVA (P2.12): três cliques — início, fim, ponto por onde passa.
    if (tool === 'parede-curva') {
      const ponto = capturarTracado(mundo);
      if (arcoEmCurso.length === 0) {
        setArcoEmCurso([ponto]);
        return;
      }
      if (arcoEmCurso.length === 1) {
        const fim = ortoAtivo(e) ? travarOrtogonal(arcoEmCurso[0], ponto) : ponto;
        if (fim.x === arcoEmCurso[0].x && fim.y === arcoEmCurso[0].y) return;
        setArcoEmCurso([arcoEmCurso[0], fim]);
        return;
      }
      // Terceiro clique colinear não fecha nada: o gesto continua até haver arco.
      if (!discretizarArco(arcoEmCurso[0], arcoEmCurso[1], ponto)) return;
      onAddParedeCurva?.(arcoEmCurso[0], arcoEmCurso[1], ponto);
      setArcoEmCurso([]);
      return;
    }

    // RODAPÉ (P2.21): dois cliques, como o guarda-corpo.
    if (tool === 'rodape') {
      const ponto = capturarTracado(mundo);
      if (!pontoRodape) {
        setPontoRodape(ponto);
        return;
      }
      const fim = ortoAtivo(e) ? travarOrtogonal(pontoRodape, ponto) : ponto;
      if (fim.x === pontoRodape.x && fim.y === pontoRodape.y) return;
      onAddRodape?.(pontoRodape, fim);
      setPontoRodape(null);
      return;
    }

    // GUARDA-CORPO (E7.3): dois cliques, como o eixo.
    if (tool === 'guardacorpo') {
      const ponto = capturarTracado(mundo);
      if (!pontoGuardaCorpo) {
        setPontoGuardaCorpo(ponto);
        return;
      }
      const fim = ortoAtivo(e) ? travarOrtogonal(pontoGuardaCorpo, ponto) : ponto;
      if (fim.x === pontoGuardaCorpo.x && fim.y === pontoGuardaCorpo.y) return;
      onAddGuardaCorpo?.(pontoGuardaCorpo, fim);
      setPontoGuardaCorpo(null);
      return;
    }

    // MURO (0.104.0): dois cliques, como o guarda-corpo.
    if (tool === 'muro') {
      const ponto = capturarTracado(mundo);
      if (!pontoMuro) {
        setPontoMuro(ponto);
        return;
      }
      const fim = ortoAtivo(e) ? travarOrtogonal(pontoMuro, ponto) : ponto;
      if (fim.x === pontoMuro.x && fim.y === pontoMuro.y) return;
      onAddMuro?.(pontoMuro, fim);
      setPontoMuro(null);
      return;
    }

    // COMPONENTE (E7.1): um clique no centro.
    if (tool === 'componente') {
      onAddComponente?.(capturarTracado(mundo));
      return;
    }
    // VAGA (E2.5): um clique no centro.
    if (tool === 'vaga') {
      onAddVaga?.(capturarTracado(mundo));
      return;
    }

    // NÚCLEO VERTICAL (E2.4): dois cantos opostos, como o retângulo de paredes.
    // SUB-REGIÃO (P2.19): polígono livre, fecha no primeiro vértice (como a laje).
    if (tool === 'subregiao') {
      let ponto = capturarTracado(mundo);
      const fecha = anelSubRegiao.length >= 3 && Math.hypot(anelSubRegiao[0].x - ponto.x, anelSubRegiao[0].y - ponto.y) < SNAP_PX / vista.escala;
      if (fecha) {
        onAddSubRegiao?.(anelSubRegiao);
        setAnelSubRegiao([]);
        return;
      }
      const anterior = anelSubRegiao[anelSubRegiao.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) ponto = travarOrtogonal(anterior, ponto);
      if (anterior && ponto.x === anterior.x && ponto.y === anterior.y) return;
      setAnelSubRegiao((c) => [...c, ponto]);
      return;
    }

    // LOTEAMENTO (B1). Quadra, lote e area publica fecham no primeiro vertice,
    // como a sub-regiao. A VIA nao: ela e polilinha aberta, e termina no duplo
    // clique ou ao clicar de novo no ultimo vertice -- fechar um eixo de rua no
    // primeiro ponto faria uma rua que volta em si mesma.
    if (tool === 'quadra' || tool === 'lote' || tool === 'area-publica' || tool === 'area-operacao' || tool === 'bloco') {
      let ponto = capturarTracado(mundo);
      const fecha = anelDoLoteamento.length >= 3 && Math.hypot(anelDoLoteamento[0].x - ponto.x, anelDoLoteamento[0].y - ponto.y) < SNAP_PX / vista.escala;
      if (fecha) {
        if (tool === 'quadra') onAddQuadra?.(anelDoLoteamento);
        else if (tool === 'lote') onAddLote?.(anelDoLoteamento);
        else if (tool === 'area-operacao') onAddAreaDeOperacao?.(anelDoLoteamento);
        else if (tool === 'bloco') onAddBloco?.(anelDoLoteamento);
        else onAddAreaPublica?.(anelDoLoteamento);
        setAnelDoLoteamento([]);
        return;
      }
      const anterior = anelDoLoteamento[anelDoLoteamento.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) ponto = travarOrtogonal(anterior, ponto);
      if (anterior && ponto.x === anterior.x && ponto.y === anterior.y) return;
      setAnelDoLoteamento((c) => [...c, ponto]);
      return;
    }

    if (tool === 'via') {
      let ponto = capturarTracado(mundo);
      const anterior = eixoEmCurso[eixoEmCurso.length - 1] ?? null;
      if (anterior && ortoAtivo(e)) ponto = travarOrtogonal(anterior, ponto);
      // Clicar de novo no ultimo vertice termina a via, como o Perfil.
      if (anterior && ponto.x === anterior.x && ponto.y === anterior.y) {
        if (eixoEmCurso.length >= 2) onAddVia?.(eixoEmCurso);
        setEixoEmCurso([]);
        return;
      }
      setEixoEmCurso((c) => [...c, ponto]);
      return;
    }

    if (tool === 'nucleo') {
      const ponto = capturarTracado(mundo);
      if (!pontoNucleo) {
        setPontoNucleo(ponto);
        return;
      }
      if (ponto.x === pontoNucleo.x || ponto.y === pontoNucleo.y) return;
      const x0 = Math.min(pontoNucleo.x, ponto.x);
      const x1 = Math.max(pontoNucleo.x, ponto.x);
      const y0 = Math.min(pontoNucleo.y, ponto.y);
      const y1 = Math.max(pontoNucleo.y, ponto.y);
      onAddNucleo?.([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]);
      setPontoNucleo(null);
      return;
    }

    // GERAR ESCADA: o primeiro canto mora no mesmo estado do núcleo (o Esc e a troca de ferramenta já o zeram).
    if (tool === 'gerar-escada') {
      const ponto = capturarTracado(mundo);
      if (!pontoNucleo) {
        setPontoNucleo(ponto);
        return;
      }
      if (ponto.x === pontoNucleo.x && ponto.y === pontoNucleo.y) {
        setPontoNucleo(null);
        onCaixaDaEscada?.({ ponto });
        return;
      }
      // Caixa sem área (mesmo x ou mesmo y): espera o outro canto, como o núcleo.
      if (ponto.x === pontoNucleo.x || ponto.y === pontoNucleo.y) return;
      setPontoNucleo(null);
      onCaixaDaEscada?.({ cantos: [pontoNucleo, ponto] });
      return;
    }

    if (tool === 'camera') {
      const ponto = capturarTracado(mundo);
      if (!pontoCamera) {
        setPontoCamera(ponto);
        return;
      }
      const alvo = ortoAtivo(e) ? travarOrtogonal(pontoCamera, ponto) : ponto;
      if (alvo.x === pontoCamera.x && alvo.y === pontoCamera.y) return;
      onAddCamera?.(pontoCamera, alvo);
      setPontoCamera(null);
      return;
    }

    if (tool === 'cortar-trecho') {
      const ponto = noEixoDoCorte(capturarTracado(mundo));
      if (!ponto) return;
      if (!pontoDoTrecho) {
        setPontoDoTrecho(ponto);
        return;
      }
      if (ponto.x === pontoDoTrecho.x && ponto.y === pontoDoTrecho.y) return;
      onCortarTrecho?.(pontoDoTrecho, ponto);
      setPontoDoTrecho(null);
      return;
    }

    if (tool === 'corte') {
      const ponto = capturarTracado(mundo);
      if (!pontoCorte) {
        setPontoCorte(ponto);
        return;
      }
      const fim = ortoAtivo(e) ? travarOrtogonal(pontoCorte, ponto) : ponto;
      if (fim.x === pontoCorte.x && fim.y === pontoCorte.y) return;
      onAddCorte?.(pontoCorte, fim);
      setPontoCorte(null);
      return;
    }

    if (tool === 'rede') {
      const ponto = capturarRede(mundo);
      // Prumada num clique: as duas pontas no mesmo ponto — o kernel distingue
      // pelas cotas (que vêm da barra) se é prumada ou degenerado.
      if (redeEmUmClique) {
        onAddTrecho?.(ponto, ponto);
        return;
      }
      if (!pontoRede) {
        setPontoRede(ponto);
        setPecaOrigemRede(pecaSobCursorRede.current);
        return;
      }
      const fim = ortoAtivo(e) ? travarOrtogonal(pontoRede, ponto) : ponto;
      // ⚠️ SEM a recusa de ponto repetido que o corte tem: dois cliques no mesmo
      // lugar são uma PRUMADA, o trecho que sobe pela parede — o mais comum de
      // uma instalação. Quem decide se ela é degenerada é o kernel, olhando
      // também as cotas.
      onAddTrecho?.(pontoRede, fim);
      setPontoRede(null);
      setPecaOrigemRede(null);
      return;
    }

    if (tool === 'terminal') {
      onAddTerminal?.(capturarTracado(mundo));
      return;
    }

    if (tool === 'quadro') {
      onAddQuadro?.(capturarTracado(mundo));
      return;
    }

    if (tool === 'juntar') {
      // SEM encaixe na grade e sem `capturar`: o alvo não é um ponto qualquer do
      // desenho, é uma ponta que já existe. Quem clica está apontando um vértice
      // do modelo, e encaixá-lo na grade antes de reconhecê-lo faria a mira errar
      // justamente nas plantas vindas de PDF, que não nascem na grade.
      const alcance = ALCA_PX / vista.escala;
      let alvo: PontaSoltaCanvas | null = null;
      let menor = Infinity;
      for (const ponta of pontasSoltas) {
        const d = Math.hypot(ponta.p.x - mundo.x, ponta.p.y - mundo.y);
        if (d <= alcance && d < menor) {
          menor = d;
          alvo = ponta;
        }
      }

      // Clique no vazio desiste da escolha em curso, como em toda ferramenta
      // daqui. Sem isso, a única saída seria Esc — e quem não sabe do Esc fica
      // com uma ponta escolhida sem entender por que o próximo clique moveu
      // parede.
      if (!alvo) {
        if (pontaEmJuncao) onEscolherPontaJuncao?.(null);
        return;
      }

      if (!pontaEmJuncao) {
        onEscolherPontaJuncao?.(alvo);
        return;
      }
      // Clicar de novo na MESMA ponta desmarca — o clique que escolheu é o mesmo
      // que desescolhe, sem precisar aprender outra tecla.
      if (mesmaPontaSolta(alvo, pontaEmJuncao)) {
        onEscolherPontaJuncao?.(null);
        return;
      }
      onJuntarPontas?.(pontaEmJuncao, alvo);
      return;
    }

    if (tool === 'selecionar') {
      // ALÇA ANTES DE SELEÇÃO. As alças só existem na parede JÁ selecionada —
      // é a convenção de CAD (selecionar, depois pegar o grip) e evita que um
      // clique para selecionar vire um arraste acidental de geometria.
      const selecionada = model.walls.find((w) => w.id === unicoSelecionado);
      if (selecionada) {
        const limite = ALCA_PX / vista.escala;
        for (const end of ['a', 'b'] as const) {
          const p = selecionada[end];
          if (Math.hypot(p.x - mundo.x, p.y - mundo.y) <= limite) {
            setMovendo({ wallId: selecionada.id, end });
            setDestinoPonta(p);
            canvasRef.current?.setPointerCapture(e.pointerId);
            return;
          }
        }
      }

      // Alça do LIMITE selecionado, pela mesma convenção da parede logo acima.
      const limiteSelecionado = limitesDoNivel.find((b) => b.id === unicoSelecionado);
      if (limiteSelecionado) {
        const alcance = ALCA_PX / vista.escala;
        for (const end of ['a', 'b'] as const) {
          const p = limiteSelecionado[end];
          if (Math.hypot(p.x - mundo.x, p.y - mundo.y) <= alcance) {
            setMovendoLimite({ boundaryId: limiteSelecionado.id, end });
            setDestinoPonta(p);
            canvasRef.current?.setPointerCapture(e.pointerId);
            return;
          }
        }
      }

      // Alça da ESTRUTURA selecionada, pela mesma convenção das duas de cima.
      const estruturaSelecionada = estruturasDoNivel.find((s) => s.id === unicoSelecionado);
      if (estruturaSelecionada) {
        const alcance = ALCA_PX / vista.escala;
        for (let i = 0; i < estruturaSelecionada.pontos.length; i++) {
          const p = estruturaSelecionada.pontos[i];
          if (Math.hypot(p.x - mundo.x, p.y - mundo.y) <= alcance) {
            setMovendoEstrutura({ structuralId: estruturaSelecionada.id, index: i });
            setDestinoPonta(p);
            canvasRef.current?.setPointerCapture(e.pointerId);
            return;
          }
        }
      }

      // Alça do CORTE selecionado, pela mesma convenção.
      const corteSelecionado = cortes.find((c) => c.id === unicoSelecionado);
      if (corteSelecionado) {
        const alcance = ALCA_PX / vista.escala;
        for (const end of ['a', 'b'] as const) {
          const p = corteSelecionado[end];
          if (Math.hypot(p.x - mundo.x, p.y - mundo.y) <= alcance) {
            setMovendoCorte({ corteId: corteSelecionado.id, end });
            setDestinoPonta(p);
            canvasRef.current?.setPointerCapture(e.pointerId);
            return;
          }
        }
      }

      // Alca da ESCADA selecionada: os vertices do eixo.
      const escadaSelecionada = escadasDoNivel.find((x) => x.id === unicoSelecionado);
      if (escadaSelecionada) {
        const alcance = ALCA_PX / vista.escala;
        for (let i = 0; i < escadaSelecionada.pontos.length; i++) {
          const q = escadaSelecionada.pontos[i];
          if (Math.hypot(q.x - mundo.x, q.y - mundo.y) <= alcance) {
            setMovendoEscada({ escadaId: escadaSelecionada.id, index: i });
            setDestinoPonta(q);
            canvasRef.current?.setPointerCapture(e.pointerId);
            return;
          }
        }
      }

      // Alça da ÁGUA selecionada, pela mesma convenção.
      const aguaSelecionada = aguasDoNivel.find((r) => r.id === unicoSelecionado);
      if (aguaSelecionada) {
        const alcance = ALCA_PX / vista.escala;
        for (let i = 0; i < aguaSelecionada.pontos.length; i++) {
          const p = aguaSelecionada.pontos[i];
          if (Math.hypot(p.x - mundo.x, p.y - mundo.y) <= alcance) {
            setMovendoAgua({ aguaId: aguaSelecionada.id, index: i });
            setDestinoPonta(p);
            canvasRef.current?.setPointerCapture(e.pointerId);
            return;
          }
        }
      }

      // Abertura antes de parede: ela esta POR CIMA e e menor, entao se o
      // clique cair nas duas o usuario quis a de cima.
      const w = paredeSob(mundo);
      const aberturaClicada = w ? aberturaSob(w, mundo) : null;

      // ARRASTAR A ABERTURA JÁ SELECIONADA — mesma convenção da alça de parede
      // logo acima: seleciona, depois pega. Sem o "já selecionada", todo clique
      // para escolher a parede perto de uma porta viraria um empurrão nela.
      if (aberturaClicada && aberturaClicada.id === unicoSelecionado && w) {
        setMovendoAbertura({ openingId: aberturaClicada.id, offsetMm: aberturaClicada.offsetMm });
        canvasRef.current?.setPointerCapture(e.pointerId);
        return;
      }

      // Limite antes de parede: ele é uma LINHA sobre a planta e costuma cair
      // por cima de uma parede encostada nele. Quem clica numa divisa quer a
      // divisa — a parede continua alcançável a meia espessura de distância.
      const limiteClicado = limiteSob(mundo);
      const f = medicaoSob(mundo);
      // ESTRUTURA ANTES DE PAREDE, e depois do limite: um pilar embutido cai
      // por cima da parede quase sempre, e quem clica no pilar quer o pilar. A
      // parede continua alcançável em qualquer ponto fora da seção dele.
      const estruturaSobOCursor = estruturaSob(mundo);
      // ESCADA ANTES DA PAREDE, pela razao da estrutura: e pequena, solida e
      // costuma encostar numa parede. Quem clica na escada quer a escada.
      const escadaClicada = escadaSob(mundo);
      // NÚCLEO logo depois da escada: caixa sólida, pequena, encostada em parede.
      const nucleoClicado = nucleoSob(mundo);
      // COMPONENTE antes da vaga: é menor e fica por cima do piso.
      const componenteClicado = componenteSob(mundo);
      // VAGA depois do núcleo e antes do trecho: é demarcação de piso, grande e sem parede em cima.
      const vagaClicada = vagaSob(mundo);
      // ⚠️ A LAJE cobre o ambiente inteiro e se pega pelo miolo: com ela na frente,
      // o sofá, a vaga e o shaft desenhados SOBRE ela nunca eram clicáveis — e
      // por isso nunca se arrastavam (P2.4, 20/09/2026). Havendo peça de piso
      // sob o cursor, a laje cede; pilar e viga continuam na frente, porque são
      // pequenos e quem clica neles quer eles.
      const estruturaClicada =
        estruturaSobOCursor?.kind === 'LAJE' && (componenteClicado || vagaClicada || nucleoClicado) ? null : estruturaSobOCursor;
      // ÁGUA DEPOIS DA PAREDE: ela cobre a casa e só se pega pela borda (ver
      // `aguaSob`); tudo o que está debaixo dela continua clicável.
      const aguaClicada = aguaSob(mundo);
      // O CORTE é o ÚLTIMO de todos: a marca dele atravessa a planta inteira e
      // cruza por cima de quase tudo. Vindo antes, clicar em qualquer parede
      // que a linha cruzasse pegaria o corte.
      const corteClicado = corteSob(mundo);
      // O EIXO vem junto com o corte, no fim: também atravessa a planta inteira.
      const eixoClicado = eixoSob(mundo);
      // QUADRO e TERMINAL logo depois da abertura: são símbolos PEQUENOS, de
      // tamanho fixo na tela, e ninguém acerta um por acidente — clicar em cima
      // de um é sempre intenção. Vindo depois da parede, a tomada na parede
      // seria inalcançável, que é onde toda tomada fica.
      const quadroClicado = quadroSob(mundo);
      const terminalClicado = terminalSob(mundo);
      // TRECHO antes da PAREDE, pela mesma razão do limite: é uma linha sobre a
      // planta, e o caso normal de um eletroduto é correr DENTRO de uma parede.
      // Depois dela, o cano embutido nunca seria pego. E depois das peças de
      // corpo (estrutura, escada), porque ali quem clicou mirou o corpo.
      const trechoClicado = trechoSob(mundo);
      // GUARDA-CORPO (E7.3): linha sobre a borda da laje — antes da estrutura e da parede.
      const guardaCorpoClicado = guardaCorpoSob(mundo);
      // ANOTAÇÃO (E8.1): está por cima de tudo — é a última camada desenhada.
      const anotacaoClicada = anotacaoSob(mundo);
      const clicado =
        anotacaoClicada?.id ??
        cameraSob(mundo)?.id ??
        aberturaClicada?.id ??
        guardaCorpoClicado?.id ??
        rodapeSob(mundo)?.id ??
        revestimentoSob(mundo)?.id ??
        // MURO (0.104.0): a linha da divisa — depois do que fica sobre ela e antes das peças de corpo.
        muroSob(mundo)?.id ??
        quadroClicado?.id ??
        terminalClicado?.id ??
        limiteClicado?.id ??
        estruturaClicada?.id ??
        escadaClicada?.id ??
        nucleoClicado?.id ??
        trechoClicado?.id ??
        componenteClicado?.id ??
        vagaClicada?.id ??
        w?.id ??
        // BLOCO DE MASSA (M1) depois da parede: é grande e fica no chão do estudo.
        blocoSob(mundo)?.id ??
        subRegiaoSob(mundo)?.id ??
        aguaClicada?.id ??
        f?.id ??
        corteClicado?.id ??
        eixoClicado?.id ??
        null;
      const acumular = e.ctrlKey || e.metaKey || e.shiftKey;

      // ARRASTAR UMA UNIDADE (28/10/2026): apertar sobre a fatia de uma unidade do bloco pega a UNIDADE — soltar
      // sobre outra troca as duas de lugar; clicar sem arrastar seleciona o bloco e a unidade. Para mover o bloco
      // inteiro, desligue "Unidades na planta" no Exibir.
      if (!acumular && e.button === 0 && clicado && unidadesNaPlanta) {
        const sob = unidadeSob(mundo);
        if (sob && sob.blocoId === clicado) {
          setArrastandoUnidade({ blocoId: sob.blocoId, de: sob.chave, nome: sob.nome, sobre: sob.chave, inicio: { px, py }, ponteiro: { px, py }, moveu: false });
          canvasRef.current?.setPointerCapture(e.pointerId);
          return;
        }
      }

      // ARRASTAR O QUE JÁ ESTÁ SELECIONADO. Apertar sobre um item do conjunto
      // pega o conjunto INTEIRO — é o MOVE do CAD. Vem depois dos dois testes
      // de alça acima, e antes da seleção: sem essa ordem, pegar o bloco
      // primeiro reduziria a seleção ao item apertado e o gesto viraria "mover
      // uma parede só", calado.
      if (clicado && selecao.has(clicado) && !acumular) {
        setMovendoSelecao({ origem: arredondar(mundo), delta: { x: 0, y: 0 } });
        canvasRef.current?.setPointerCapture(e.pointerId);
        return;
      }

      if (clicado) {
        onSelecionar(
          acumular
            ? selecao.has(clicado)
              ? selectedIds.filter((id) => id !== clicado)
              : [...selectedIds, clicado]
            : [clicado],
        );
        // 11/10/2026 (teste do usuário no app real: "não consigo mover a condensadora e/ou o
        // split"): a PEÇA — equipamento/ponto, quadro, louça/móvel — se arrasta já no primeiro
        // aperto, sem selecionar antes. A geometria (parede, laje, limite…) segue a convenção
        // do CAD acima. O arraste pega a seleção nova (o pai já a trocou quando o ponteiro
        // anda); um clique sem andar continua sendo só seleção (delta zero não grava nada).
        const ehPeca = clicado === terminalClicado?.id || clicado === quadroClicado?.id || clicado === componenteClicado?.id;
        if (ehPeca && !acumular) {
          setMovendoSelecao({ origem: arredondar(mundo), delta: { x: 0, y: 0 } });
          canvasRef.current?.setPointerCapture(e.pointerId);
        }
        return;
      }

      // CURVA DE NÍVEL, por ÚLTIMO de tudo: ela é o chão, e qualquer peça por
      // cima dela ganha. Clicar numa curva mostra a cota — não é seleção de
      // kernel (a curva não é elemento), então não passa por `onSelecionar`.
      if (onClicarCurva && curvasDeNivel.length > 0) {
        const i = curvaSob(curvasDeNivel, mundo, HIT_PX / vista.escala);
        if (i !== null) {
          onClicarCurva(i, arredondar(mundo));
          return;
        }
        onClicarCurva(null, arredondar(mundo));
      }

      // Vazio: começa o LAÇO. Só vira seleção de fato ao soltar — um clique sem
      // arrastar continua limpando a seleção, como sempre limpou.
      setLaco({ origem: arredondar(mundo), atual: arredondar(mundo) });
      canvasRef.current?.setPointerCapture(e.pointerId);
      return;
    }

    // ── TERRENO e DIVISA ─────────────────────────────────────────────────────
    //
    // Mesmo motor de encadeamento do traçado de parede — `cadeia`, captura,
    // fechamento pelo primeiro vértice — emitindo `AddBoundary` em vez de
    // `AddWall`, e SEM MITRA: limite não tem espessura, logo não tem canto para
    // mitrar. O vértice clicado é o vértice.
    // ── PERFIL (fase 4) ──────────────────────────────────────────────────────
    //
    // Cliques encadeados como o terreno, sem criar nada no kernel. TERMINA
    // clicando no último vértice (ou com duplo clique, que cai aqui duas vezes:
    // o segundo clique cai em cima do primeiro e termina). A polilinha inteira
    // vai para o editor de uma vez — meio perfil não serve para nada.
    // ── PLATÔ DESENHADO (25/11/2026) ───────────────────────────────────────
    // Como o perfil, mas FECHA: clicar no 1º canto (com ≥ 3) entrega o contorno;
    // clicar de novo no último canto não acrescenta nada (o duplo clique cai aqui
    // antes de terminar no `aoDuploClique`).
    if (tool === 'plato' || tool === 'contorno') {
      const { ponto, cru, fecha } = pontoDoContorno(mundo, e);
      if (!inicio) {
        setCadeia([cru]);
        setTrechos([]);
        cruDoContorno.current = cru;
        mouseDoPrimeiroCanto.current = { x: mundo.x, y: mundo.y };
        return;
      }
      if (fecha) {
        fecharPlato(cadeia);
        return;
      }
      const tol = HIT_PX / vista.escala;
      // O 2º apertão do DUPLO CLIQUE cai onde o 1º caiu: compara o ponto CRU (antes da trava). Travado a partir do
      // canto que o 1º acabou de criar, ele saía noutro lugar e virava um canto a mais na mesma reta (15/12/2026).
      const anterior = cruDoContorno.current;
      if (anterior && Math.hypot(cru.x - anterior.x, cru.y - anterior.y) < tol) return;
      if (Math.hypot(ponto.x - inicio.x, ponto.y - inicio.y) < tol) return;
      cruDoContorno.current = cru;
      setCadeia((c) => [...c, ponto]);
      return;
    }

    if (tool === 'perfil' || tool === 'drenagem' || tool === 'eixo-via') {
      let ponto = capturar(mundo);
      if (!inicio) {
        setCadeia([ponto]);
        setTrechos([]);
        return;
      }
      if (ortoAtivo(e)) ponto = travarOrtogonal(inicio, ponto);
      const noUltimo = Math.hypot(ponto.x - inicio.x, ponto.y - inicio.y) < HIT_PX / vista.escala;
      if (noUltimo) {
        if (cadeia.length >= 2) (tool === 'perfil' ? onPerfilTracado : tool === 'eixo-via' ? onEixoDeViaTracado : onDrenagemTracada)?.(cadeia);
        setCadeia([]);
        setTrechos([]);
        return;
      }
      setCadeia((c) => [...c, ponto]);
      return;
    }

    if (tool === 'terreno' || ehDivisa) {
      let ponto = capturarTracado(mundo);
      if (!inicio) {
        setCadeia([ponto]);
        setTrechos([]);
        return;
      }
      // ENCAIXE VENCE A TRAVA — a regra de todo CAD, e aqui ela é o que torna a
      // trava utilizável no terreno. `capturarTracado` já grudou o ponto no
      // primeiro vértice quando o cursor voltou até ele; travar depois o
      // arrancaria de lá, `fechandoContorno` sairia falso e o lote NUNCA
      // FECHARIA com orto ligado — quem quisesse um lote de lados retos teria de
      // desligar a trava justamente para desenhá-lo.
      if (ortoAtivo(e) && !fechandoContorno(ponto)) ponto = travarOrtogonal(inicio, ponto);
      if (ponto.x === inicio.x && ponto.y === inicio.y) return;

      const kind: BoundaryKind = tool === 'terreno' ? 'TERRENO' : tool === 'separador' ? 'DIVISA' : kindDaDivisa;
      onAddLimite?.(inicio, ponto, kind);

      // Voltar ao primeiro vértice FECHA o contorno e encerra a polilinha — o
      // lado que acabou de nascer é o de fechamento. É como se fecha contorno em
      // qualquer CAD, e evita depender de um botão fora do desenho.
      if (fechandoContorno(ponto)) {
        setCadeia([]);
        setTrechos([]);
        return;
      }
      setCadeia((c) => [...c, ponto]);
      return;
    }

    let capturado = capturarTracado(mundo);
    if (!inicio) {
      setCadeia([capturado]);
      setTrechos([]);
      return;
    }
    // Encaixe vence a trava, pelo mesmo motivo do terreno: o clique que fecha o
    // contorno já está grudado no primeiro vértice, e travá-lo o tiraria de lá —
    // deixando o canto de fechamento aberto por meia espessura, que é
    // exatamente o que apaga o ambiente da lista.
    if (ortoAtivo(e) && !fechandoContorno(capturado)) {
      capturado = travarOrtogonal(inicio, capturado);
    }
    if (capturado.x === inicio.x && capturado.y === inicio.y) return;

    // O EIXO sai do traçado pelo kernel, com os vizinhos da polilinha — é o que
    // mitra o canto. No alinhamento `EIXO` isso devolve o próprio traçado, então
    // o caminho antigo continua idêntico, sem ajuste nenhum.
    const fecha = fechandoContorno(capturado);
    // Mitrar o fechamento exige que o PRIMEIRO trecho tenha sido traçado do mesmo
    // lado — senão a correção da ponta dele o deixaria torto.
    const fechaMitrado = fecha && trechos[0]?.lado === alinhamento;
    const eixo = eixoDaParede({ a: inicio, b: capturado }, espessuraMm, alinhamento, {
      antes: mesmoLado ? antesDoInicio : null,
      depois: fechaMitrado ? cadeia[1] : null,
    });

    // As paredes já criadas terminam onde a ponta foi deslocada em RETA, porque na
    // hora em que nasceram o trecho seguinte não existia. Agora existe: corrigir a
    // ponta é o que faz as duas se encontrarem no mesmo vértice em vez de ficarem
    // a meia espessura uma da outra.
    const ajustes: AjustePonta[] = [];
    const empurrar = (wallId: string | undefined, end: 'a' | 'b', to: Point) => {
      if (!wallId) return;
      const w = model.walls.find((x) => x.id === wallId);
      if (!w || (w[end].x === to.x && w[end].y === to.y)) return;
      ajustes.push({ wallId, end, to });
    };
    if (mesmoLado) empurrar(ultimoTrecho?.wallId, 'b', eixo.a);
    if (fechaMitrado) empurrar(trechos[0]?.wallId, 'a', eixo.b);

    const criada = onAddWall(eixo.a, eixo.b, ajustes.length > 0 ? ajustes : undefined);
    const idCriado = typeof criada === 'string' ? criada : null;

    if (fecha) {
      // Contorno fechado encerra a polilinha: o clique seguinte começa outra, e
      // não um trecho pendurado no vértice de fechamento.
      setCadeia([]);
      setTrechos([]);
      return;
    }
    // Encadeia: a ponta vira o início da próxima, que é como se desenha
    // um contorno sem reclicar no mesmo vértice.
    setCadeia((c) => [...c, capturado]);
    // Entra sempre, mesmo sem id — a lista tem que ficar em passo com `cadeia`.
    // Pular a posição faria o trecho seguinte corrigir a ponta de uma parede que
    // não é sua vizinha, mexendo em geometria que ninguém pediu para mexer.
    setTrechos((t) => [...t, { wallId: idCriado ?? '', lado: alinhamento }]);
  }

  /** Duplo clique encerra a forma em curso — a saída para quem não quer fechar. */
  function aoDuploClique(e: React.MouseEvent<HTMLCanvasElement>) {
    // SELECIONAR: a peça sozinha, dentro do grupo de fundação. A mesma ordem
    // de acerto do clique (estrutura antes de parede); só estrutura entra em
    // grupo hoje, então só ela é consultada.
    if (tool === 'selecionar' && onSelecionarPeca) {
      const { px, py } = posicao(e);
      const peca = estruturaSob(paraMundo(px, py));
      if (peca && idsDoGrupo(model, peca.id)) {
        onSelecionarPeca(peca.id);
        return;
      }
    }
    // CÔMODO → TELA AMBIENTES. Só no miolo: parede, abertura e as peças pequenas que se clicam por
    // intenção (ponto, quadro, móvel, vaga, escada, núcleo, anotação, guarda-corpo, trecho, câmera,
    // pilar/viga, muro, rodapé) continuam com o duplo clique de sempre. Laje, bloco, sub-região, água, medição, corte e eixo NÃO
    // bloqueiam: são fundo ou atravessam a planta inteira — com eles na frente, o cômodo nunca abriria.
    if (tool === 'selecionar' && onAbrirAmbiente) {
      const { px, py } = posicao(e);
      const mundo = paraMundo(px, py);
      const s = ambienteNoPonto(ambientesDoNivel, mundo as Point);
      const parede = s ? paredeSob(mundo) : null;
      const temPecaPorCima =
        !!parede ||
        !!terminalSob(mundo) ||
        !!quadroSob(mundo) ||
        !!componenteSob(mundo) ||
        !!vagaSob(mundo) ||
        !!escadaSob(mundo) ||
        !!nucleoSob(mundo) ||
        !!anotacaoSob(mundo) ||
        !!guardaCorpoSob(mundo) ||
        !!trechoSob(mundo) ||
        !!cameraSob(mundo) ||
        (estruturaSob(mundo)?.kind ?? 'LAJE') !== 'LAJE' ||
        !!muroSob(mundo) ||
        !!rodapeSob(mundo) ||
        !!revestimentoSob(mundo);
      if (s && !temPecaPorCima) {
        onAbrirAmbiente(s.id);
        return;
      }
    }
    // ESCADA encerra no duplo clique com o que ja tem. O segundo clique do par
    // JA entrou como vertice pelo `click`, entao ele sai daqui: senao o ultimo
    // ponto ficaria duplicado e o percurso ganharia um trecho de comprimento
    // zero. Se ele coincidiu com o anterior, o `click` ja o recusou e nada ha
    // a tirar.
    if (tool === 'escada') {
      const n = caminhoEscada.length;
      const ultimo = caminhoEscada[n - 1];
      const penultimo = caminhoEscada[n - 2];
      const duplicado = !!(ultimo && penultimo && ultimo.x === penultimo.x && ultimo.y === penultimo.y);
      const pontos = duplicado ? caminhoEscada.slice(0, -1) : caminhoEscada;
      if (pontos.length >= 2) onAddEscada?.(pontos);
      setCaminhoEscada([]);
      return;
    }
    // ANOTAÇÃO linha/hachura termina no duplo clique com o que tem (o segundo
    // clique do par já entrou pelo `click`; se coincidiu, foi recusado lá).
    if (tool === 'anotacao') {
      const n = caminhoAnotacao.length;
      const ultimo = caminhoAnotacao[n - 1];
      const penultimo = caminhoAnotacao[n - 2];
      const duplicado = !!(ultimo && penultimo && ultimo.x === penultimo.x && ultimo.y === penultimo.y);
      const pontos = duplicado ? caminhoAnotacao.slice(0, -1) : caminhoAnotacao;
      if (pontos.length >= PONTOS_MINIMOS_DA_ANOTACAO[tipoDeAnotacao]) onAddAnotacao?.(tipoDeAnotacao, pontos);
      setCaminhoAnotacao([]);
      return;
    }
    // PERFIL termina no duplo clique com o que tem (o segundo clique do par já
    // terminou pelo `click` quando caiu no último vértice; se não caiu, é aqui).
    if (tool === 'perfil' || tool === 'drenagem' || tool === 'eixo-via') {
      if (cadeia.length >= 2) (tool === 'perfil' ? onPerfilTracado : tool === 'eixo-via' ? onEixoDeViaTracado : onDrenagemTracada)?.(cadeia);
      setCadeia([]);
      setTrechos([]);
      return;
    }
    if (tool === 'plato' || tool === 'contorno') {
      fecharPlato(cadeia);
      return;
    }
    // TERRENO fecha sozinho no duplo clique: o lado de volta ao primeiro vértice
    // é gerado sem precisar acertar o clique em cima dele. É a saída para quem
    // desenhou o contorno e não quer mirar no ponto de partida.
    if (tool === 'terreno' && cadeia.length >= 3 && inicio) {
      const primeiro = cadeia[0];
      if (inicio.x !== primeiro.x || inicio.y !== primeiro.y) {
        onAddLimite?.(inicio, primeiro, 'TERRENO');
      }
      setCadeia([]);
      setTrechos([]);
      return;
    }
    // DIVISA não fecha sozinha — ela é um traçado aberto por natureza, e fechar
    // por conta própria inventaria um lado que ninguém desenhou.
    if (ehDivisa) {
      setCadeia([]);
      setTrechos([]);
      return;
    }

    if (medindo.length === 0) return;
    const tipo: TipoMedida = tool === 'medir-area' ? 'POLIGONO' : 'LINHA';
    if (medindo.length >= pontosMinimos(tipo)) onMedicaoPronta?.(tipo, medindo);
    setMedindo([]);
  }

  /** Grava o deslocamento da seleção. Vale para o arraste e para as setas. */
  function comitarDeslocamento(delta: Point) {
    if (delta.x === 0 && delta.y === 0) return;
    const rede = {
      trechoIds: idsDeTrechosSelecionados,
      terminalIds: idsDeTerminaisSelecionados,
      quadroIds: idsDeQuadrosSelecionados,
    };
    const pecas = {
      nucleoIds: idsDeNucleosSelecionados,
      vagaIds: idsDeVagasSelecionadas,
      componenteIds: idsDeComponentesSelecionados,
      blocoIds: (model.blocos ?? []).filter((b) => selecao.has(b.id)).map((b) => b.id),
      // F12: a câmera anda com a seleção (posição e alvo juntos).
      cameraIds: (model.cameras ?? []).filter((c) => selecao.has(c.id)).map((c) => c.id),
    };
    if (
      idsDeParedesSelecionadas.length > 0 ||
      idsDeLimitesSelecionados.length > 0 ||
      idsDeEstruturasSelecionadas.length > 0 ||
      idsDeAguasSelecionadas.length > 0 ||
      rede.trechoIds.length > 0 ||
      rede.terminalIds.length > 0 ||
      rede.quadroIds.length > 0 ||
      pecas.nucleoIds.length > 0 ||
      pecas.vagaIds.length > 0 ||
      pecas.componenteIds.length > 0 ||
      pecas.blocoIds.length > 0 ||
      pecas.cameraIds.length > 0
    ) {
      onMoverSelecao?.(
        idsDeParedesSelecionadas,
        idsDeLimitesSelecionados,
        idsDeEstruturasSelecionadas,
        idsDeAguasSelecionadas,
        delta,
        rede,
        pecas,
      );
    }
    if (idsDeMedicoesSelecionadas.length > 0) {
      onMoverMedicoes?.(idsDeMedicoesSelecionadas, delta);
    }
  }

  /** A fatia de unidade sob o ponto (no bloco `blocoId`, se dado) — ver `unidadesNaPlanta`. */
  function unidadeSob(mundo: Point, blocoId?: string): { blocoId: string; chave: string; nome: string } | null {
    for (const g of unidadesNaPlanta ?? []) {
      if ((blocoId && g.blocoId !== blocoId) || ocultos.has(g.blocoId) || (levelId && g.levelId !== levelId)) continue;
      for (const f of g.fatias) if (f.anel.length >= 3 && pointInPolygon(f.anel, mundo)) return { blocoId: g.blocoId, chave: f.chave, nome: f.nome };
    }
    return null;
  }

  function aoSoltar(e: React.PointerEvent) {
    if (arrastandoUnidade) {
      const a = arrastandoUnidade;
      setArrastandoUnidade(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
      if (a.moveu && a.sobre && a.sobre !== a.de) onArrastarUnidade?.(a.blocoId, a.de, a.sobre);
      else if (!a.moveu) {
        onSelecionar([a.blocoId]);
        onClicarUnidade?.(a.blocoId, a.de);
      }
      return;
    }
    if (arrastando) {
      setArrastando(false);
      canvasRef.current?.releasePointerCapture(e.pointerId);
    }

    if (movendoSelecao) {
      // Delta zero não emite nada: um clique sem arrastar cai aqui, e gravar
      // isso encheria o histórico de passos que não mudam nada — cada um deles
      // um "desfazer" que parece travado.
      comitarDeslocamento(movendoSelecao.delta);
      setMovendoSelecao(null);
      // A marca da conexão morre com o gesto: parada na tela depois de soltar,
      // ela viraria um enfeite que ninguém sabe apagar.
      setConexaoArmada(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
    }

    if (arrastoRegiao) {
      const { origem, atual } = arrastoRegiao;
      // Mesma folga do laço: um clique sem arrastar é desistência, não uma
      // região de área zero — que geraria zero parede e pareceria defeito.
      const arrastou =
        Math.abs(atual.x - origem.x) * vista.escala > FOLGA_CLIQUE_PX ||
        Math.abs(atual.y - origem.y) * vista.escala > FOLGA_CLIQUE_PX;
      onRegiaoDefinida?.(
        arrastou
          ? {
              x0: Math.min(origem.x, atual.x),
              y0: Math.min(origem.y, atual.y),
              x1: Math.max(origem.x, atual.x),
              y1: Math.max(origem.y, atual.y),
            }
          : null,
      );
      setArrastoRegiao(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
      return;
    }

    if (laco) {
      const { origem, atual } = laco;
      // Arraste menor que a folga de clique É clique: sem isto, todo clique no
      // vazio viraria um laço de área zero e a seleção nunca se limparia.
      const arrastou =
        Math.abs(atual.x - origem.x) * vista.escala > FOLGA_CLIQUE_PX ||
        Math.abs(atual.y - origem.y) * vista.escala > FOLGA_CLIQUE_PX;
      const pegos = arrastou ? idsNoLaco(origem, atual) : [];
      const acumular = e.ctrlKey || e.metaKey || e.shiftKey;
      onSelecionar(acumular ? [...new Set([...selectedIds, ...pegos])] : pegos);
      setLaco(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
    }

    if (movendo) {
      const w = model.walls.find((x) => x.id === movendo.wallId);
      const outra = w ? (movendo.end === 'a' ? w.b : w.a) : null;
      // Soltar em cima da outra ponta faria uma parede de comprimento zero, que
      // o kernel recusa com erro. Descartar em silêncio é o certo: o usuário
      // desistiu do arraste, não pediu uma parede degenerada.
      if (
        destinoPonta &&
        outra &&
        (destinoPonta.x !== outra.x || destinoPonta.y !== outra.y)
      ) {
        onMoveVertex?.(movendo.wallId, movendo.end, destinoPonta);
      }
      setMovendo(null);
      setDestinoPonta(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
    }

    if (movendoLimite) {
      const b = limitesDoNivel.find((x) => x.id === movendoLimite.boundaryId);
      const outra = b ? (movendoLimite.end === 'a' ? b.b : b.a) : null;
      // Soltar em cima da outra ponta faria um limite de comprimento zero, que o
      // kernel recusa. Descartar em silêncio: o usuário desistiu do arraste.
      if (destinoPonta && outra && (destinoPonta.x !== outra.x || destinoPonta.y !== outra.y)) {
        onMoveBoundaryVertex?.(movendoLimite.boundaryId, movendoLimite.end, destinoPonta);
      }
      setMovendoLimite(null);
      setDestinoPonta(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
    }

    if (movendoEstrutura) {
      const s = estruturasDoNivel.find((x) => x.id === movendoEstrutura.structuralId);
      const antigo = s?.pontos[movendoEstrutura.index] ?? null;
      // Só emite se o vértice de fato andou — um clique sem arrastar cai aqui
      // com o mesmo ponto, e gravar isso encheria o histórico de passos vazios.
      // O kernel ainda recusa o que colapsaria uma viga; largar em silêncio o
      // gesto que não mudou nada é diferente de mascarar o que ele recusa.
      if (
        destinoPonta &&
        antigo &&
        (destinoPonta.x !== antigo.x || destinoPonta.y !== antigo.y)
      ) {
        onMoveStructuralVertex?.(
          movendoEstrutura.structuralId,
          movendoEstrutura.index,
          destinoPonta,
        );
      }
      setMovendoEstrutura(null);
      setDestinoPonta(null);
      setConexaoArmada(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
    }

    if (movendoCorte) {
      const c = cortes.find((x) => x.id === movendoCorte.corteId);
      const antigo = c ? c[movendoCorte.end] : null;
      if (destinoPonta && antigo && (destinoPonta.x !== antigo.x || destinoPonta.y !== antigo.y)) {
        onMoveCorteVertex?.(movendoCorte.corteId, movendoCorte.end, destinoPonta);
      }
      setMovendoCorte(null);
      setDestinoPonta(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
    }

    if (movendoEscada) {
      const esc = escadasDoNivel.find((x) => x.id === movendoEscada.escadaId);
      const antigo = esc?.pontos[movendoEscada.index] ?? null;
      if (destinoPonta && antigo && (destinoPonta.x !== antigo.x || destinoPonta.y !== antigo.y)) {
        onMoveEscadaVertex?.(movendoEscada.escadaId, movendoEscada.index, destinoPonta);
      }
      setMovendoEscada(null);
      setDestinoPonta(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
    }

    if (movendoAgua) {
      const r = aguasDoNivel.find((x) => x.id === movendoAgua.aguaId);
      const antigo = r?.pontos[movendoAgua.index] ?? null;
      // Só emite se o vértice de fato andou — mesma razão da estrutura.
      if (destinoPonta && antigo && (destinoPonta.x !== antigo.x || destinoPonta.y !== antigo.y)) {
        onMoveAguaVertex?.(movendoAgua.aguaId, movendoAgua.index, destinoPonta);
      }
      setMovendoAgua(null);
      setDestinoPonta(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
    }

    if (movendoAbertura) {
      const o = model.openings.find((x) => x.id === movendoAbertura.openingId);
      // Só emite se a abertura de fato andou. Um clique sem arrastar cai aqui
      // com o mesmo offset, e gravar isso encheria o histórico de passos que não
      // mudam nada — cada um deles um "desfazer" que parece travado.
      if (o && o.offsetMm !== movendoAbertura.offsetMm) {
        onMoveOpening?.(movendoAbertura.openingId, movendoAbertura.offsetMm);
      }
      setMovendoAbertura(null);
      canvasRef.current?.releasePointerCapture(e.pointerId);
    }
  }

  /**
   * Zoom pela roda — e SÓ zoom.
   *
   * ⚠️ Registrado por `useRodaNaoPassiva`, e não por `onWheel`: o `onWheel` do
   * React é passivo, o navegador ignora o `preventDefault` dentro dele, e a
   * página rolava junto com o zoom. Ver o cabeçalho do hook.
   */
  function aoRolar(e: WheelEvent) {
    const { px, py } = posicao(e);
    const antes = paraMundo(px, py);
    const fator = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const escala = Math.max(ESCALA_MINIMA, Math.min(ESCALA_MAXIMA, vista.escala * fator));

    // Mantém sob o cursor o mesmo ponto do mundo — zoom "para onde se olha".
    // O sinal do Y acompanha `paraTela`: resolver `-antes.y * escala + dy = py`.
    setVista({
      escala,
      dx: px - antes.x * escala,
      dy: py + antes.y * escala,
    });
  }

  function aoTeclar(e: React.KeyboardEvent) {
    // Espaço INVERTE o lado, e vale no meio do gesto: a prévia troca de lado na
    // hora, sem soltar o traçado em curso. `preventDefault` porque espaço rola a
    // página por padrão — a planta sairia de vista a cada inversão.
    if ((e.key === ' ' || e.code === 'Space') && tool === 'parede' && onInverterLado) {
      e.preventDefault();
      onInverterLado();
      return;
    }
    // Ctrl+A seleciona o nível inteiro — as famílias do laço. É o caminho para "mover a planta toda" sem laçar de canto
    // a canto com o zoom afastado; a rede e a varanda entram para não ficarem para trás sem ninguém perceber.
    if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      // O que está em meio-tom (camada atenuada, a outra torre no pavimento de uma torre só) não entra — como no laço.
      onSelecionar(idsDeTodasAsPecas(pecasDoLaco).filter((id) => !atenuados.has(id)));
      return;
    }

    // Ctrl+C / Ctrl+V — copiar e colar. Só chegam aqui com o canvas em foco, o
    // que é o que preserva o Ctrl+C dos campos de texto dos painéis.
    if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
      e.preventDefault();
      onCopiar?.();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
      e.preventDefault();
      const alvo = ponteiro.current;
      if (!alvo) return;
      // O ponto de destino ENCAIXA na grade — colar é criar geometria, e
      // geometria nova nasce na grade como a desenhada nasce. A parede sob o
      // cursor vai medida do jeito CRU (sem encaixe): ela é o hospedeiro de uma
      // abertura avulsa, e arredondar o ponto antes de projetar deslocaria a
      // porta do lugar apontado.
      const w = paredeSob(alvo);
      onColar?.({
        ponto: capturar(alvo),
        parede: w
          ? { id: w.id, comprimentoMm: wallLength(w), distanciaNoEixoMm: distanciaNoEixo(w, alvo) }
          : null,
      });
      return;
    }

    // Setas deslocam a seleção um passo do MOVER (Shift = 10 passos). É o único
    // jeito de mover com precisão sem mira: o arraste depende da mão.
    const passos: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    };
    const direcao = passos[e.key];
    if (direcao && selectedIds.length > 0 && !movendoSelecao) {
      e.preventDefault();
      const fator = passoDeMover * (e.shiftKey ? 10 : 1);
      comitarDeslocamento({ x: direcao[0] * fator, y: direcao[1] * fator } as Point);
      return;
    }

    if (e.key === 'Escape') {
      onPontoArmado?.(null);
      setCadeia([]);
      setTrechos([]);
      // Desistir do arraste em curso: a abertura fica onde estava, porque o
      // modelo só muda ao soltar. Vale igual para o arraste da seleção e para o
      // laço — os dois só produzem efeito no `pointerup`.
      setMovendoAbertura(null);
      setMovendo(null);
      setMovendoLimite(null);
      setMovendoEstrutura(null);
      setDestinoPonta(null);
      setMovendoSelecao(null);
      setArrastandoUnidade(null);
      setLaco(null);
      // Desiste da peça estrutural em curso — a viga com um clique só e o
      // contorno de laje ainda aberto. Sem isto, Escape limparia o traçado de
      // parede e deixaria a laje pela metade, esperando um clique que o usuário
      // já desistiu de dar.
      setEixoEstrutural(null);
      setAnelEstrutural([]);
      setAnelAgua([]);
      setCaminhoEscada([]);
      setPontoCorte(null);
      setPontoDoTrecho(null);
      setPontoCamera(null);
      setPontoEixo(null);
      setPontoGuardaCorpo(null);
      setPontoMuro(null);
      setPontoRodape(null);
      setArcoEmCurso([]);
      setPontoExtrusao(null);
      setAnelSubRegiao([]);
      setAnelDoLoteamento([]);
      setEixoEmCurso([]);
      setCaminhoAnotacao([]);
      setPontoNucleo(null);
      // ⚠️ E o TRECHO em curso, que o Escape não cancelava: o primeiro clique
      // ficava pendurado, e o clique seguinte — dado noutro lugar, já sem
      // lembrança do gesto — fechava um trecho que ninguém quis.
      setPontoRede(null);
      setPecaOrigemRede(null);
      // Desistir da região em curso NÃO limpa a região já marcada: Escape
      // cancela o gesto, e apagar o recorte que o usuário confirmou seria
      // perder trabalho por um atalho de cancelamento.
      setArrastoRegiao(null);
      onRegiaoDefinida?.(null);
      setAncoraDaForma(null);
      setCalibP1(null);
      setMedindo([]);
      // Desiste da junção: a ponta escolhida deixa de estar acesa e o próximo
      // clique volta a ser o PRIMEIRO de um par, não o segundo de um esquecido.
      if (pontaEmJuncao) onEscolherPontaJuncao?.(null);
      onSelecionar([]);
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
      e.preventDefault();
      onDelete();
    }
  }

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-white">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-label="Área de desenho da planta. Use a lista de ambientes ao lado para navegar por teclado."
        className="block h-full w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        style={{
          cursor: arrastando ||
            movendo ||
            movendoLimite ||
            movendoEstrutura ||
            movendoAbertura ||
            movendoSelecao ||
            arrastandoUnidade?.moveu
            ? 'grabbing'
            : onPontoArmado
              ? 'crosshair'
              : tool === 'mover'
              ? 'grab'
              : laco
                ? 'crosshair'
                : tool !== 'selecionar' && tool !== 'abertura'
                  ? 'crosshair'
                  : 'default',
        }}
        onPointerMove={toque.onPointerMove}
        onPointerLeave={esquecerCurvaSobOMouse}
        onPointerDown={toque.onPointerDown}
        onDoubleClick={toque.onDoubleClick}
        onPointerUp={toque.onPointerUp}
        onPointerCancel={toque.onPointerCancel}
        onKeyDown={aoTeclar}
        // F9: a miniatura da biblioteca. Só o NOSSO tipo de arraste é aceito (texto solto de
        // outra janela não vira peça); `preventDefault` no dragover é o que libera o drop.
        onDragOver={(e) => {
          if (!onSoltarComponente || !Array.from(e.dataTransfer.types).includes(MIME_DO_COMPONENTE)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }}
        onDrop={(e) => {
          const tipoId = tipoDoArraste(e.dataTransfer.getData(MIME_DO_COMPONENTE));
          if (!onSoltarComponente || !tipoId || !canvasRef.current) return;
          e.preventDefault();
          onSoltarComponente(tipoId, pontoDoSoltar(e, canvasRef.current.getBoundingClientRect(), vista));
          canvasRef.current.focus();
        }}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* A cota da curva sob o mouse (25/11/2026). Sempre montado — o `transform` vem do
          `acompanharCurva` a cada movimento; só a visibilidade depende do estado. */}
      <div
        ref={rotuloDaCurvaRef}
        data-testid="rotulo-curva-sob-o-mouse"
        aria-hidden={curvaSobOMouse === null}
        className={`pointer-events-none absolute left-0 top-0 rounded-[4px] border border-amber-900/40 bg-white/95 px-1.5 py-0.5 text-[11px] tabular-nums text-amber-950 shadow-sm ${
          curvaSobOMouse !== null && curvasDeNivel[curvaSobOMouse] ? '' : 'hidden'
        }`}
      >
        {curvaSobOMouse !== null && curvasDeNivel[curvaSobOMouse] ? formatarCotaM(curvasDeNivel[curvaSobOMouse].cotaM) : ''}
      </div>

      {/* Atribuição exigida pela licença dos mapas, só enquanto um deles está à vista. No
          canto de CIMA: embaixo a barra de dicas do canvas ocupa a largura e a cobria. */}
      {mapaDeFundo && mapaDeFundo.fontes.length > 0 && (
        <div className="pointer-events-none absolute right-2 top-2 rounded-[6px] bg-white/85 px-1.5 py-0.5 text-[10px] text-slate-500" data-testid="atribuicao-do-mapa">
          {mapaDeFundo.fontes.map((f) => FONTE_DO_MAPA[f.fonte].atribuicaoTexto).join(' · ')}
        </div>
      )}
      {/* Dica VAZIA = sem rodapé (15/12/2026, tela Ambientes parada: "nada de dica fixa"). */}
      {dica !== '' && (
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-white/90 px-2 py-1 text-xs text-slate-500 shadow-sm">
        {dica != null
          ? dica
          : tool === 'cortar-trecho'
          ? pontoDoTrecho
            ? 'Clique onde o trecho termina — ele sai da parede · Esc cancela'
            : 'Clique onde o trecho a cortar começa, ao longo da parede'
          : tool === 'terreno' || ehDivisa
          ? inicio
            ? cadeia.length >= 2
              ? tool === 'terreno'
                ? 'Clique no 1º vértice para FECHAR o lote · duplo clique fecha sozinho · Esc cancela'
                : 'Clique para o próximo trecho · volte ao 1º vértice para fechar · Esc cancela'
              : 'Clique para o próximo vértice · Esc cancela'
            : tool === 'terreno'
              ? 'Clique no 1º vértice do terreno'
              : 'Clique onde a divisa começa'
          : tool === 'perfil'
          ? inicio
            ? 'Clique para o próximo vértice · clique no último vértice (ou duplo clique) termina · Esc cancela'
            : 'Clique onde o perfil começa — a linha pode atravessar o lote e sair dele'
          : tool === 'drenagem'
          ? inicio
            ? 'Clique para o próximo vértice, seguindo a água · clique no último vértice (ou duplo clique) termina no deságue · Esc cancela'
            : 'Clique onde a água ENTRA na canaleta — trace no sentido do escoamento, até o deságue'
          : tool === 'eixo-via'
          ? inicio
            ? 'Clique para o próximo vértice do eixo · clique no último vértice (ou duplo clique) termina · Esc cancela'
            : 'Clique onde a via COMEÇA (estaca 0) — o estaqueamento segue o sentido do traçado'
          : tool === 'contorno'
          ? inicio
            ? cadeia.length >= 3
              ? 'Clique no 1º canto (ou duplo clique) para FECHAR o ambiente · Esc cancela'
              : 'Clique o próximo canto do ambiente · Esc cancela'
            : 'Clique o 1º canto do ambiente novo'
          : tool === 'plato'
          ? inicio
            ? cadeia.length >= 3
              ? 'Clique no 1º canto (ou duplo clique) para FECHAR o platô · Esc cancela'
              : 'Clique o próximo canto do platô · Esc cancela'
            : 'Clique o 1º canto do platô — depois ajuste cantos e cota no 3D'
          : tool === 'juntar'
          ? pontasSoltas.length === 0
            ? 'Nenhuma ponta solta nesta planta — não há canto aberto para juntar'
            : pontaEmJuncao
              ? 'Clique na 2ª ponta · em canto, as duas andam até o cruzamento dos eixos; na mesma linha, a 1ª vai até a 2ª · Esc cancela'
              : 'Clique numa ponta solta (círculo âmbar)'
          : tool === 'retangulo'
          ? ancoraDaForma
            ? 'Arraste até o canto OPOSTO · clique fecha o ambiente · Esc cancela'
            : 'Clique num CANTO do ambiente'
          : tool === 'poligono'
          ? ancoraDaForma
            ? `Arraste para dar o tamanho e o giro · clique fecha o polígono de ${ladosPoligono} lados · Esc cancela`
            : 'Clique no CENTRO do polígono'
          : tool === 'rodape'
            ? pontoRodape
              ? 'Clique no FIM do trecho de rodapé · Esc cancela'
              : 'Clique no INÍCIO do trecho de rodapé, ao pé da parede'
          : tool === 'quadra' || tool === 'lote' || tool === 'area-publica' || tool === 'area-operacao' || tool === 'bloco'
            ? anelDoLoteamento.length >= 3
              ? `Clique no pr\u00f3ximo v\u00e9rtice \u00b7 volte ao 1\u00ba para fechar ${tool === 'quadra' ? 'a quadra' : tool === 'lote' ? 'o lote' : tool === 'area-operacao' ? 'a \u00e1rea de opera\u00e7\u00e3o' : tool === 'bloco' ? 'o bloco' : 'a \u00e1rea p\u00fablica'} \u00b7 Esc cancela`
              : anelDoLoteamento.length > 0
                ? 'Clique nos v\u00e9rtices \u00b7 Esc cancela'
                : tool === 'quadra'
                  ? 'Clique no 1\u00ba v\u00e9rtice da QUADRA (nome na barra)'
                  : tool === 'lote'
                    ? 'Clique no 1\u00ba v\u00e9rtice do LOTE (quadra e n\u00famero na barra)'
                    : tool === 'bloco'
                      ? 'Clique no 1º vértice do BLOCO de massa (pavimentos e uso na barra; Orto = retângulo)'
                    : tool === 'area-operacao'
                      ? 'Clique no 1\u00ba v\u00e9rtice da \u00c1REA DE OPERA\u00c7\u00c3O dos sprinklers (lados em 90\u00b0 = ret\u00e2ngulo)'
                      : 'Clique no 1\u00ba v\u00e9rtice da \u00c1REA P\u00daBLICA (tipo na barra)'
          : tool === 'via'
            ? eixoEmCurso.length >= 1
              ? 'Clique no pr\u00f3ximo v\u00e9rtice do EIXO \u00b7 clique de novo no \u00faltimo para terminar \u00b7 Esc cancela'
              : 'Clique no 1\u00ba v\u00e9rtice do EIXO da via (largura na barra)'
          : tool === 'subregiao'
            ? anelSubRegiao.length >= 3
              ? 'Clique no próximo vértice · volte ao 1º para fechar a sub-região · Esc cancela'
              : anelSubRegiao.length > 0
                ? 'Clique nos vértices da sub-região · Esc cancela'
                : 'Clique no 1º vértice da sub-região do terreno (material na barra)'
          : tool === 'cobertura-extrusao'
            ? pontoExtrusao
              ? 'Clique no FIM do eixo · a faixa do vão fica centrada nele · Esc cancela'
              : 'Clique no INÍCIO do eixo da cobertura (perfil e alturas na barra)'
          : tool === 'parede-curva'
            ? arcoEmCurso.length === 0
              ? 'Clique no INÍCIO da parede curva'
              : arcoEmCurso.length === 1
                ? 'Clique no FIM do arco · Esc cancela'
                : 'Clique num ponto por onde o arco PASSA · Esc cancela'
          : tool === 'parede'
            ? inicio
              ? cadeia.length >= 3
                ? 'Clique para fechar o trecho · volte ao 1º ponto para fechar o contorno · Esc cancela'
                : 'Clique para fechar o trecho · Esc cancela'
              : 'Clique para iniciar a parede'
            : tool === 'selecionar'
              ? trechoPresoNasDuasPontas
                ? 'Este trecho está ligado a peças nas duas pontas e não se solta delas · para mudar o caminho, mova o ponto ou o quadro'
                : selectedIds.length > 1
                ? `${selectedIds.length} selecionados · arraste para mover · setas ajustam · Delete remove`
                : 'Clique para selecionar · arraste no vazio para laçar (← pega o que tocar) · Ctrl+A tudo'
              : tool === 'mover'
                ? 'Arraste para mover a vista · roda dá zoom · Selecionar (seta) volta a editar'
                : tool === 'ambiente'
                  ? 'Clique num ambiente para escolhê-lo · roda dá zoom'
                  : 'Clique numa parede para selecionar · Delete remove'}
        <span className="ml-2 text-slate-400">
          · grade {rotuloPasso(passoEfetivo)}
          {/* O passo do mover só aparece quando é MANUAL — igual à grade, ele
              repetiria o número que está do lado. */}
          {passoMoverMm != null ? ` · mover ${rotuloPasso(passoMoverMm)}` : ''}
          {tool === 'parede'
            ? alinhamento === 'EIXO'
              ? ' · clique no eixo (espaço desenha pela face)'
              : ` · clique na face, parede ${alinhamento === 'DIREITA' ? 'à direita' : 'à esquerda'} (espaço inverte)`
            : ''}
          {ortogonal ? ' · orto (Shift libera)' : ' · Shift trava em 90°'} · botão direito arrasta · roda dá zoom
        </span>
      </div>
      )}
    </div>
  );
}
