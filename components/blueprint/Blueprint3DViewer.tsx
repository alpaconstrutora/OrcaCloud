// @ts-nocheck — mesmo motivo do components/planta_ai/Building3DViewer.tsx: os
// elementos three intrínsecos (<mesh>, <group>, <ambientLight>…) só existem via a
// augmentation global de JSX do @react-three/fiber, que foi tirada do programa
// TS (types/react-three-stubs.d.ts) por quebrar o className em todo o codebase.
// Sem os tipos intrínsecos o tsc não valida este JSX — validação é em runtime,
// e o harness docs/spikes/blueprint-3d falha o exit em qualquer erro de console.
//
// ⚠️ E O HARNESS SÓ VALE SE RODAR CONTRA CÓDIGO NOVO. Editar com o `npm run dev`
// já de pé pode deixá-lo servindo a versão anterior: em 05/09/2026 duas
// execuções passaram "verdes" sobre um defeito que derrubava a aba, e só
// reiniciando o servidor (e apagando `node_modules/.vite`) ele apareceu.
//   npm run dev  # servidor NOVO
//   PLAYWRIGHT_CORE=/c/tmp/pwtest/node_modules/playwright-core \
//     node docs/spikes/blueprint-3d/passeio.mjs http://localhost:3100
import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PointerLockControls, Grid, Edges, PivotControls, useGLTF, Line } from '@react-three/drei';
import { RotateCcw, Maximize, Minimize, Footprints, BoxSelect } from 'lucide-react';
import type { Agua, BlueprintModel, FuncaoCamada, Structural } from '../../utils/blueprintKernel';
import { SinalDo3d, registrarSinalDo3d, sinalDo3dDoCanvas } from '../../utils/blueprintSinaisDePronto';
import {
  ehConjunto,
  contornoDaAguaEm3d,
  contornoExternoDoNivel,
  vaosDaEscadaNoPiso,
  cotasDeLigacao,
  DEFAULT_TOLERANCE_MM,
  FORMA_ESTRUTURAL,
  baseDaEscadaMm,
  trechosDoMuro,
  furosDaEscada,
  furosDoNucleo,
  furosDosAmbientesSemPiso,
  vaosDosAmbientesSemPisoNoPiso,
  medirAgua,
  pavimentosDoNucleo,
  pointInPolygon,
  normalDaAgua,
  poligonoDaJuncao,
} from '../../utils/blueprintKernel';
import {
  COR_DA_DISCIPLINA,
  caixaDaPeca,
  cilindroDoTrecho,
  cilindrosDoTrecho,
  giroDaPeca,
  medidasDoQuadro,
  medidasDoTerminal,
  rotacaoY3D,
  ESCALA_3D,
} from '../../utils/blueprintRede';

/**
 * A linha do eletroduto flexível (`caminhosDosEletrodutos`) como curva do three: percorrida pelo COMPRIMENTO, para o
 * `TubeGeometry` espaçar os anéis por igual (a curva do canto tem os pontos mais juntos que as retas).
 */
class CurvaDoEletroduto extends THREE.Curve {
  constructor(pontos) {
    super();
    this.pontos = pontos;
    this.acumulado = [0];
    for (let i = 1; i < pontos.length; i++) this.acumulado.push(this.acumulado[i - 1] + pontos[i].distanceTo(pontos[i - 1]));
  }
  getPoint(t, alvo = new THREE.Vector3()) {
    const total = this.acumulado[this.acumulado.length - 1];
    const d = Math.min(Math.max(t, 0), 1) * total;
    let i = 1;
    while (i < this.acumulado.length - 1 && this.acumulado[i] < d) i++;
    const ini = this.acumulado[i - 1];
    const trecho = this.acumulado[i] - ini || 1;
    return alvo.copy(this.pontos[i - 1]).lerp(this.pontos[i], (d - ini) / trecho);
  }
}
import { perfilDaParedeComVaos } from '../../utils/blueprintElevation';
import { embutimentoEletrico } from '../../utils/blueprintEletricaEmbutida';
import { CAIXA_OCTOGONAL_MM, caminhosDosEletrodutos } from '../../utils/blueprintEletrodutoFlexivel3D';
import { rotulosDaMassa } from '../../utils/blueprintRotulosDaMassa';
import { blocosDaConcepcao, chamadasDaConcepcao, COR_DO_LOTE_NA_CONCEPCAO, CONTORNO_DO_LOTE_NA_CONCEPCAO } from '../../utils/blueprintConcepcao';
import { apoioDaCaixaDagua, centroDoTerminal3D, corpoDaCaixa3D, pecasDasConexoes3D, rotulosDaRede3D } from '../../utils/blueprintIsometrico';
import { contornoDaSecaoT, secaoTValida } from '../../utils/blueprintKernel/secaoT';
import { medirTerreno } from '../../utils/blueprintTerreno';
import { caixaInicial, deltaDoMundoParaModelo, deltaVerticalMm, deslocamentoDoArrasteNoPiso, ehClique, limitarCaixa, planosDaCaixaDeCorte, pontoNoPlanoHorizontal, selecaoDoClique, type CaixaDeCorte } from '../../utils/blueprint3dSelecao';
import { pontoDaAlca } from '../../utils/blueprintSelecao';
import { prismasDoNucleo } from '../../utils/blueprintNucleo3d';
import {
  SEM_TECLAS,
  alturaDoOlho,
  direcaoDaTecla,
  passo,
  type TeclasDeAndar,
} from '../../utils/blueprint3dWalk';
import {
  DIRECAO_DA_CAMERA,
  distanciaParaCaber,
  enquadramentoDoModelo,
  gradeDaCena,
  saiuDoQuadro,
  sombraDaCena,
} from '../../utils/blueprint3dEnquadramento';
import { blocoDoTerreno, espessuraDoBloco, type MalhaDoTerreno } from '../../utils/blueprintTopografia';
import { COR_CURVA_3D, nivelMaisProximo, type ExtrasDoRelevo3d } from '../../utils/blueprintTopografia3dExtras';
import { cotaDaSeta, inserirCanto, moverCanto, moverLado, removerCanto } from '../../utils/blueprintPlato3d';
import { PlatoNo3d, type PainelDoPlatoNo3d } from './PainelDoPlato3d';
import { travarOrtogonal } from '../../utils/blueprintKernel';
import { formatarCotaM } from '../../utils/blueprintTopografia';
import { FONTE_DO_MAPA, ladrilhoAcima, NIVEIS_DE_RECUO, urlDoLadrilho, uvNaCaixa, type PlanoDaTexturaDoMapa } from '../../utils/blueprintMapaDeFundo';
import { doDesenhoParaMundo, ESCALA_DO_DESENHO_NO_MUNDO, planoNoMundo } from '../../utils/blueprint3dEspelho';
import type { ArmaduraDaPeca, HipotesesDeArmadura } from '../../utils/blueprintArmadura';
import { ehTransversal, segmentosDaArmaduraDoModelo } from '../../utils/blueprintArmaduraGeometria';
import { caixasDaPecaNoMundo, paineisDaPolilinha, paineisDoMuro, pecaNoMundo } from '../../utils/blueprint3dPecas';
import { aparenciaDaPeca, desenhaPorPecas, solidosDoGuardaCorpo } from '../../utils/blueprintGuardaCorpoPecas';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { comFolhasParaO3d, pecas3dDasFolhas, type MaterialDaPecaDaEsquadria } from '../../utils/blueprintFolhas';
import { aparenciaDaCamada, aparenciaDaParte, corDaPeca3d } from '../../utils/blueprintAparenciaDaParte';
import { coresDaEscada, geometriasDaEscada, pinturaDoGltf } from '../../utils/blueprint3dPartes';
import { aparenciaDoMaterial } from '../../utils/blueprintPartesDoComponente';
import type { Material } from '../../utils/blueprintMateriais';
import { encaixeDoModelo, modeloDoTipo, temModeloProcedural } from '../../utils/blueprintModelos3d';
import { montarModeloProcedural } from '../../utils/blueprint3dProcedural';
import { fovVerticalGraus } from '../../utils/blueprintCamera';
import { dimensoesDaCaptura, fracaoComConteudo, inverterLinhas } from '../../utils/blueprintCaptura';

interface Props {
  /**
   * F13 (12/10/2026): onde o viewer PUBLICA a função de captura — `(largura, altura, focalMm?) → PNG`.
   * Quem segura a ref (a aba) chama; o viewer desenha a cena num alvo fora da tela. Ver `blueprintCaptura`.
   */
  capturaRef?: React.MutableRefObject<((largura: number, altura: number, focalMm?: number) => Promise<Blob>) | null>;
  /**
   * F12 (12/10/2026): o PONTO DE VISTA de uma câmera salva — olho e alvo no mundo do 3D (metros) e a
   * focal. Presente, a câmera do 3D vai para lá (a órbita gira em torno do alvo); `chave` muda quando a
   * câmera muda (posição, alvo, lente). Ausente = navegação livre de sempre.
   */
  pontoDeVista?: { chave: string; posicao: [number, number, number]; alvo: [number, number, number]; focalMm: number } | null;
  model: BlueprintModel;
  /** Níveis a mostrar. Omitido = todos. */
  levelIds?: string[];
  mostrarLaje?: boolean;
  mostrarArestas?: boolean;
  /** RÓTULOS "ø100 mm" das redes hidráulicas (27/09/2026). Ausente = ligado. */
  mostrarRotulosDeRede?: boolean;
  /** ESTILO (E8.2): sombreado (padrão), linha oculta (branco + arestas) ou transparente (paredes/lajes a 35 %). */
  /** CONCEPÇÃO (29/10/2026): o 3D para mostrar ao cliente — ver `utils/blueprintConcepcao`. */
  estilo?: 'SOMBREADO' | 'LINHA_OCULTA' | 'TRANSPARENTE' | 'CONCEPCAO' | 'MAQUETE';
  /** O polígono do lote (divisas `TERRENO`) como um plano de chão. */
  mostrarTerreno?: boolean;
  /** ENVELOPE 3D (E3.3): um prisma translúcido por pavimento — âmbar; vermelho acima do gabarito. */
  envelope?: { levelId: string; nome: string; anel: { x: number; y: number }[]; pecas?: { x: number; y: number }[][]; baseMm: number; topoMm: number; acimaDoGabarito: boolean }[];
  /**
   * ESTUDO DE MASSA (M1): um prisma SÓLIDO por pavimento de cada bloco, na cor
   * do uso; vermelho quando o pavimento sai do envelope ou passa do gabarito.
   * Sólido (não translúcido como o envelope): é a massa, não a referência.
   * Clicar seleciona o bloco (`id`), como as demais peças.
   */
  massa?: { id: string; chave: string; nome: string; anel: { x: number; y: number }[]; baseMm: number; topoMm: number; cor: string; problema: boolean; indice?: number; piso?: string; unidade?: string; bloco?: string; rotuloDaUnidade?: string; uso?: string; contornoDoBloco?: { x: number; y: number }[] }[];
  /**
   * NOMES NO 3D (28/10/2026): a etiqueta de cada bloco (`bloco`, acima dele) e de cada unidade (`rotuloDaUnidade`, no
   * meio da fatia) — ligadas no Exibir. Ausente = nenhuma.
   */
  rotulosDaMassa?: { blocos: boolean; unidades: boolean };
  /**
   * PAVIMENTO DA MASSA CLICADO (27/10/2026): *"permitir clicar em cada pavimento e identificar em propriedades"*.
   * A `chave` do piso em destaque, e o aviso de qual piso o clique acertou (além de selecionar o bloco).
   * UNIDADE (27/10/2026, *"… também de cada unidade em cada pavimento"*): com a massa dividida nas unidades do
   * Empreendimento, cada fatia traz `piso` (a chave do pavimento) e `unidade`; o clique diz qual foi.
   */
  pisoDaMassa?: string | null;
  unidadeDaMassa?: string | null;
  onPisoDaMassa?: (blocoId: string, indice: number, unidade?: string) => void;
  /**
   * SOL (E5.1): direção unitária PARA o sol no espaço do desenho (x, y em
   * planta, z para cima) — a luz principal aponta de lá e as sombras seguem a
   * data/hora escolhidas. Ausente = a luz fixa de sempre.
   */
  sol?: { x: number; y: number; z: number } | null;
  /** ENTORNO (E5.1): vizinhos como prismas cinza que fazem sombra. */
  entorno?: { id: string; rotulo: string; anel: { x: number; y: number }[]; alturaMm: number }[];
  /**
   * A malha do relevo (topografia gerada), já em metros de mundo — ver
   * `malhaDaGrade`. Com ela o terreno deixa de ser o plano chato. Vem de fora do
   * modelo porque a topografia não vive no payload; `relevoChave` (o hash da
   * versão) é a dependência dos memos, para a geometria não remontar a cada
   * render.
   */
  relevo?: MalhaDoTerreno | null;
  relevoChave?: string;
  /**
   * A cota do CHÃO em metros de mundo, em (x, z) — para andar acompanhando o
   * relevo. `null` onde não há dado (fora da grade): aí o chão é o zero.
   */
  alturaDoChao?: (x: number, z: number) => number | null;
  /** Drenagem traçada e muros de arrimo sobre o relevo (fase 8), em números crus. */
  extrasDoRelevo?: ExtrasDoRelevo3d | null;
  /**
   * 12/10/2026: o MAPA (ruas/relevo das camadas do Terreno) colado sobre a malha
   * do relevo — o plano da textura vem pronto de `planoDaTexturaDoMapa` (puro e
   * testado); aqui só se baixam os ladrilhos e se monta o canvas. `chave`
   * muda quando o plano muda (outra versão, outra fonte, outra opacidade).
   */
  mapaNoRelevo?: { plano: PlanoDaTexturaDoMapa; chave: string } | null;
  /**
   * PLATÔ (25/11/2026, P2): corte, aterro e saldo da terraplenagem (os números do painel) para o selo do 3D, e o
   * botão que volta a cota à de equilíbrio. `null` = sem terreno de projeto à vista.
   */
  saldoDoPlato?: { corteM3: number; aterroM3: number; saldoM3: number; equilibrio: boolean; foraDoRelevo: boolean } | null;
  onEquilibrio?: () => void;
  /**
   * PLATÔ EDITÁVEL NO 3D (25/11/2026, P3 — reel "Terrain Modification Tool"): o platô desenhado em azul, com alça em
   * cada canto (arrasta no plano da cota; trava 90° por padrão, Shift libera) e a seta da cota (passo 5 cm). Durante o
   * gesto, `onPrevia` (no máximo 1 por quadro) — o editor refaz terreno, curvas e saldo com ela; ao soltar,
   * `onConfirmar` (um save). Esc → `onPrevia(null)`. `cotaEm`: a cota do platô (m) num ponto do desenho (inclinado).
   */
  platoEditavel?: {
    anel: { x: number; y: number }[];
    cotaM: number;
    cotaZeroM: number;
    equilibrio: boolean;
    cotaEm: (p: { x: number; y: number }) => number;
    onPrevia: (p: { anel: { x: number; y: number }[]; cotaM: number } | null) => void;
    onConfirmar: (p: { anel: { x: number; y: number }[]; cotaM: number | null }) => void;
  } | null;
  /** Aviso do platô (contorno recusado), mostrado no selo do saldo. */
  avisoDoPlato?: string | null;
  /**
   * O PAINEL DO PLATÔ (25/11/2026, reel da Hektar): com `modo` COMPLETO, o card à esquerda no lugar do selo do rodapé;
   * COMPACTO, o selo com o botão "Painel". Ausente: só o selo, como antes.
   */
  painelDoPlato?: PainelDoPlatoNo3d | null;
  /** Interno (25/11/2026): o mouse está sobre o platô editável ou uma alça dele — o hover das curvas sai do caminho. */
  sobreOPlato?: React.MutableRefObject<{ mesh: boolean; alca: boolean }>;
  /**
   * DESENHAR O PLATÔ NO 3D (25/11/2026, pedido: o usuário clicou os cantos no 3D com Topografia › Platô e "não
   * funcionou"): com a ferramenta Platô ativa, cada clique no TERRENO do 3D marca um canto; clicar no 1º canto (ou
   * duplo clique) fecha e entrega o contorno; Esc cancela. Shift libera a trava de 90°.
   */
  desenharPlato3d?: { onAnel: (anel: { x: number; y: number }[]) => void } | null;
  /**
   * MAQUETE (25/11/2026): o entorno real — prédios do OpenStreetMap e árvores do ESA WorldCover —,
   * já no desenho (mm) com a base em Y de mundo (cota − zero). Só é desenhado no estilo Maquete.
   */
  entornoDaMaquete?: {
    predios: { id: string; anel: { x: number; y: number }[]; baseY: number; alturaM: number }[];
    arvores: { x: number; y: number; baseY: number; alturaM: number; copaM: number }[];
    chave: string;
  } | null;
  /** Créditos das fontes e avisos (por que algo não veio), no canto do 3D da Maquete. */
  notasDaMaquete?: string[];
  /**
   * PRÉDIOS DO MAPA CLICÁVEIS (13/12/2026, fase 3 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md): o clique
   * num prédio do mapa — o da Maquete, ou o prisma `mapa:<chave>` do entorno do sol — devolve a CHAVE da peça. Sem
   * isto (ou desenhando o platô), o prédio da Maquete não recebe o mouse, que vai ao relevo.
   */
  onPredioDoMapa?: ((chave: string) => void) | null;
  /** As chaves das peças do prédio do mapa em foco (o cartão aberto): pintadas de âmbar. */
  prediosDoMapaEmFoco?: ReadonlySet<string> | null;
  extrasChave?: string;
  /**
   * Ids de peça escondidos pela lista de Componentes (pedido de 01/09/2026).
   *
   * Filtra o DESENHO e nada mais: não é comando de kernel, não entra no
   * histórico, não muda quantitativo. Aceita id de parede, de abertura e de peça
   * estrutural — a lista não separa as três famílias e o viewer não deveria
   * obrigá-la a separar.
   */
  ocultos?: Set<string>;
  /** CAMADAS EM MEIO-TOM (04/10/2026): peças translúcidas e sem clique — ver `Fantasma`. */
  atenuados?: Set<string>;
  /** O TERRENO em meio-tom: relevo, envelope e massa vão para a passada translúcida. */
  terrenoEmMeioTom?: boolean;
  /**
   * Cor por `uid` de elemento — o 4D (simulação temporal).
   *
   * Vem de fora porque a cor depende de uma DATA e do cronograma da obra, que
   * este componente não conhece nem deveria: ele desenha o modelo. Ausente, ou
   * sem entrada para a peça, cada uma mantém a cor de sempre.
   */
  coresPorUid?: Map<string, string>;
  /** Ids do kernel já selecionados — para destacar a peça na cena. */
  selecionados?: Set<string>;
  /**
   * Clique numa peça. Recebe o id do KERNEL (não o uid): é a moeda da seleção
   * no editor, a mesma que o canvas 2D usa.
   *
   * Ausente = a cena não é clicável, e é o padrão. O harness e qualquer uso de
   * leitura não deveriam pagar por raycast que ninguém vai consumir.
   */
  onSelecionar?: (ids: string[]) => void;
  /**
   * ARMADURA DESENHADA (16/09/2026: *"implementar exibição gráfica das
   * armaduras"*): as barras do esquema de cada peça, como linhas, e o
   * concreto fica translúcido para elas aparecerem. Ausente = cena de sempre.
   * `pecas` é o esquema já calculado (`armaduraDoModelo`); `hipoteses` dá o
   * cobrimento. É o desenho do pré-quantitativo — sem dobras nem ancoragem.
   */
  armadura?: { pecas: readonly ArmaduraDaPeca[]; hipoteses: HipotesesDeArmadura };
  /**
   * E10.3 (climatização): MOVER no 3D — com seleção, a alça de setas (só em planta) aparece; ao
   * soltar, o deslocamento em mm do modelo chega aqui para virar UM `TranslateEntities` (um Ctrl+Z).
   * Ausente = sem alça.
   */
  onMover?: (delta: { x: number; y: number }) => void;
  /**
   * Subir/descer a seleção pela seta VERDE da alça (10/10/2026): o deslocamento
   * vertical em mm chega aqui para virar a nova cota (um lote = um Ctrl+Z).
   * Ausente = a alça só anda em planta.
   */
  onElevar?: (dzMm: number) => void;
  /**
   * A TRAVA DE 90° do 2D (13/10/2026) — o mesmo estado do botão "Trava 90°"/F8. Vale no
   * arraste da peça pelo piso; Shift inverte durante o gesto, como no 2D. Ausente = ligada.
   */
  ortogonal?: boolean;
  /**
   * Interno: o aperto na peça que inicia o arraste pelo piso (o viewer passa à `Cena`
   * principal). Recebe o ponto agarrado no MUNDO (metro).
   */
  onAgarrar?: (pontoNoMundo: [number, number, number]) => void;
  /** E10.3: a caixa de corte ligada desde o início (METRO, Y para cima) — o harness e a vista que a pede. */
  caixaDeCorteInicial?: import('../../utils/blueprint3dSelecao').CaixaDeCorte | null;
  /**
   * SÓ O DESENHO (F9 do Espelho de Vendas 3D, 10/11/2026): sem a barra de botões, o painel e o contorno da caixa de
   * corte e a dica de navegação — a prévia do corte da unidade mostra o que vai para a imagem. A órbita continua.
   */
  semControles?: boolean;
  /**
   * Frente 3a, aparência (10/12/2026): a biblioteca de materiais (org dona do estudo), por código — cada peça da
   * esquadria toma a cor e a opacidade do material da sua parte. Ausente = as cores fixas por parte de sempre.
   */
  materiaisPorCodigo?: ReadonlyMap<string, Material>;
  /**
   * VER O CORTE NO 3D (13/10/2026): o plano de um corte do desenho (espaço do DESENHO,
   * mantém `normal·p + constante ≥ 0` — `corteNo3d`). Recorta junto com a caixa de corte;
   * um selo "Corte A no 3D · Ver tudo" chama `onSairDoCorte`.
   */
  planoDeCorte?: { normal: [number, number, number]; constante: number } | null;
  rotuloDoCorte?: string;
  onSairDoCorte?: () => void;
  /**
   * E10.4b: modelos IFC EXTERNOS desenhados como referência — só para olhar. Não são
   * peça do modelo: não se clicam, não entram no enquadramento nem no hash; a caixa
   * de corte os recorta junto. `matriz` vem de `matrizDaReferencia`.
   */
  referencias?: readonly ReferenciaNo3D[];
}

/** Cores das barras: longitudinal em ferro-oxidado, transversal (estribo/espiral/malha) em vermelho. */
const COR_BARRA_LONGITUDINAL = '#7c2d12';
const COR_BARRA_TRANSVERSAL = '#dc2626';

/** mm → m: o resto do viewer (câmera, grade, luzes) trabalha em metros. */
const S = 0.001;
const EPS = 0.001; // 1 mm — afasta o furo da borda para o ExtrudeGeometry não bugar.

/**
 * Cotas do chão, em metros. A ORDEM importa e a FOLGA também.
 *
 * grade < terreno < 0 (piso do térreo). A folga entre as duas é de 12 cm, e não
 * de 1 cm, porque a planta real vive a dezenas de metros da origem: a câmera
 * recua junto, e a essa distância o depth buffer não separa um centímetro — o
 * lote sumia atrás da grade. Perto da origem o mesmo código desenhava certo,
 * que é exatamente por que o defeito passou pelo harness sintético.
 */
const COTA_GRADE_Y = -0.14;
const COTA_TERRENO_Y = -0.02;

/**
 * Tolerância para reconhecer um vértice como sendo DO PLANO DA PONTA, em metros.
 *
 * Mil vezes menor que o `EPS` que afasta os furos da borda: o furo mais próximo
 * possível fica a 1 mm da ponta, e um vértice de furo empurrado junto com a
 * ponta rasgaria a malha.
 */
const TOL_PONTA = 1e-6;

/**
 * Empurra para `alvo(z)` todo vértice que está no plano `x = xBase`.
 *
 * É assim que a ponta reta vira bisel sem geometria nova: os vértices da tampa
 * e das duas faces já existem no lugar certo, só estão todos no mesmo `x`.
 * Depois de mexer, as normais têm de ser refeitas — a tampa deixou de ser
 * perpendicular ao eixo, e sem isso ela reflete luz como se ainda fosse.
 */
function biselarPonta(
  geom: THREE.BufferGeometry,
  xBase: number,
  alvo: (z: number) => number,
) {
  const pos = geom.attributes.position as THREE.BufferAttribute;
  let mexeu = false;
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getX(i) - xBase) > TOL_PONTA) continue;
    pos.setX(i, alvo(pos.getZ(i)));
    mexeu = true;
  }
  if (!mexeu) return;
  pos.needsUpdate = true;
  geom.computeVertexNormals();
}

/**
 * Geometria de UMA parede: o perfil frontal (retângulo + furos das aberturas)
 * extrudado pela espessura. Sem CSG — `THREE.Shape` com `THREE.Path` de furo já
 * abre porta e janela na malha.
 *
 * ─── O CANTO, E POR QUE ELE É UM BISEL E NÃO UM AVANÇO ──────────────────────
 *
 * O retângulo NÃO vai de 0 a `comprimento`: a ponta avança além do vértice do
 * eixo, senão num canto em L sobra um entalhe de meia espessura na face externa
 * (o buraco fotografado em 30/08/2026).
 *
 * Mas avançar IGUAL nas duas faces — que foi a primeira correção — faz as duas
 * paredes do canto cobrirem o quadrado da junção INTEIRO, cada uma. No 2D isso
 * não aparece (o preenchimento é uma união); aqui são dois sólidos, e o que se
 * vê é face contra face e ponta de parede saindo do outro lado da vizinha: o
 * print de 03/09/2026, medido em 0,88 m² de planta desenhada duas vezes numa das
 * plantas reais.
 *
 * Por isso a ponta vem do kernel com um avanço POR FACE (`mitraDaPonta`), e o
 * corte é em BISEL. A malha sai em dois passos:
 *
 *   1. o perfil é extrudado com a ponta reta no avanço MENOR das duas faces —
 *      recuada, portanto, e com os furos intactos onde sempre estiveram;
 *   2. os vértices que caem no plano dessa ponta são empurrados para fora
 *      conforme o `z` LOCAL de cada um, que é onde ele está na espessura.
 *
 * Empurrar vértice em vez de colar uma cunha separada é o que mantém a malha
 * fechada, sem costura nova para o `<Edges>` desenhar no meio da face, e vale
 * igual para parede em camadas — cada faixa tem seu `z`, e a conta é a mesma.
 *
 * ⚠️ Vértice de 3+ pontas deixa um MIOLO que parede nenhuma cobre depois do
 * bisel; quem o desenha é `geometriasDasJuncoes`. Mitrar sem ele abre buraco
 * onde hoje há massa demais — o remédio seria pior que a doença.
 *
 * A origem local continua em `wall.a`, e é por isso que `position` e os furos
 * (medidos a partir de `a`) não mudam com a mitra.
 */
/**
 * MODELO glTF DE UM COMPONENTE (F10, 11/10/2026): o móvel encaixado na caixa da peça
 * (`encaixeDoModelo` — escala por eixo, centro na origem do grupo da peça). A cena do
 * `useGLTF` é COMPARTILHADA entre as instâncias do mesmo arquivo: cada peça usa um clone.
 */
function ModeloGltf({ url, giroGraus, larguraM, alturaM, profundidadeM, tipoId, materiais, porCodigo }: { url: string; giroGraus: number; larguraM: number; alturaM: number; profundidadeM: number; tipoId?: string; materiais?: Record<string, string>; porCodigo?: ReadonlyMap<string, Material> }) {
  const { scene } = useGLTF(url);
  // Entrega 2 (3c): a chave dos materiais — o objeto da peça muda a cada comando, o conteúdo raramente.
  const chaveDosMateriais = materiais ? JSON.stringify(materiais) : '';
  const { objeto, encaixe, pintados } = useMemo(() => {
    const objeto = scene.clone(true);
    // As fatias que são parte com material ganham a cor dele — por CLONE do material: a cena do cache é compartilhada.
    const pintados = tipoId ? pinturaDoGltf(objeto, tipoId, materiais, porCodigo) : [];
    objeto.rotation.y = (giroGraus * Math.PI) / 180;
    objeto.updateMatrixWorld(true);
    const caixa = new THREE.Box3().setFromObject(objeto);
    objeto.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return { objeto, pintados, encaixe: encaixeDoModelo({ min: caixa.min.toArray(), max: caixa.max.toArray() }, { larguraM, alturaM, profundidadeM }) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, giroGraus, larguraM, alturaM, profundidadeM, tipoId, chaveDosMateriais, porCodigo]);
  // Os materiais clonados para pintar são desta peça: ao repintar (ou sair da cena) a GPU os libera. Os originais e as
  // texturas são do cache do `useGLTF` e ficam.
  useEffect(() => () => pintados.forEach((m) => m.dispose()), [pintados]);
  return (
    <group scale={encaixe.escala} position={encaixe.deslocamento}>
      <primitive object={objeto} />
    </group>
  );
}

/**
 * MODELO PROCEDURAL DE UM COMPONENTE (0.122.0, `docs/planos/2026-12-12-tipos-novos-de-componente.md`): o tipo sem `.glb`
 * montado em código (banheira, bidê, cuba de apoio, churrasqueira) — já encaixado na caixa da peça e pintado pelos
 * materiais das partes (`montarModeloProcedural`). A cena é DESTA peça: ao remontar ou sair, `liberar` devolve
 * geometrias e materiais à GPU.
 */
function ModeloProcedural({ tipoId, larguraM, alturaM, profundidadeM, materiais, porCodigo }: { tipoId: string; larguraM: number; alturaM: number; profundidadeM: number; materiais?: Record<string, string>; porCodigo?: ReadonlyMap<string, Material> }) {
  const chaveDosMateriais = materiais ? JSON.stringify(materiais) : '';
  const montado = useMemo(
    () => montarModeloProcedural(tipoId, { larguraMm: Math.round(larguraM * 1000), profundidadeMm: Math.round(profundidadeM * 1000), alturaMm: Math.round(alturaM * 1000) }, materiais, porCodigo),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tipoId, larguraM, alturaM, profundidadeM, chaveDosMateriais, porCodigo],
  );
  useEffect(() => () => montado?.liberar(), [montado]);
  return montado ? <primitive object={montado.objeto} /> : null;
}

/**
 * SINAIS DE PRONTO (12/12/2026) — para os roteiros de conferência esperarem "o 3D desenhou a cena atual" em vez de
 * dormir. `ContadorDeQuadros` fica DENTRO do `<Canvas>`: registra o sinal pelo `<canvas>` (para o fallback do
 * Suspense achá-lo lá no fundo da `Cena`) e conta quadros até o pronto — direto no DOM, sem estado de React. Prioridade
 * 0 no `useFrame`: não toma o render para si. Ver `utils/blueprintSinaisDePronto.ts`.
 */
function ContadorDeQuadros({ sinal }: { sinal: SinalDo3d }) {
  const canvas = useThree((s) => s.gl.domElement);
  // Layout effect: roda antes dos efeitos passivos do MESMO commit — inclusive o `PecaPendente` de um .glb que já
  // suspendeu na montagem, que precisa achar o sinal registrado.
  useLayoutEffect(() => registrarSinalDo3d(canvas, sinal), [canvas, sinal]);
  useFrame(() => sinal.quadro());
  return null;
}

/** Montado junto com o fallback do Suspense de um .glb: enquanto ele existe, o 3D não está pronto. */
function PecaPendente() {
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => {
    const sinal = sinalDo3dDoCanvas(canvas);
    sinal?.suspender();
    return () => sinal?.retomar();
  }, [canvas]);
  return null;
}

/** Modelo que não carrega (rede, arquivo ruim) vira a CAIXA da peça — nunca um buraco na cena. */
class FalhaDoModelo extends React.Component<{ reserva: React.ReactNode; children: React.ReactNode }, { falhou: boolean }> {
  state = { falhou: false };
  static getDerivedStateFromError() {
    return { falhou: true };
  }
  componentDidCatch(e: unknown) {
    console.warn('[planta 3D] modelo do componente não carregou — segue a caixa:', e);
  }
  render() {
    return this.state.falhou ? this.props.reserva : this.props.children;
  }
}

export function geometriaDaParede(
  model: BlueprintModel,
  wall: BlueprintModel['walls'][number],
  ocultos?: Set<string>,
) {
  const perfil = perfilDaParedeComVaos(model, wall);
  const L = perfil.comprimentoMm * S;
  const A = perfil.alturaMm * S;
  if (L <= 0 || A <= 0) return [];

  // Avanço de cada face, em metros. `esquerda` é o lado `+n` do modelo, que é o
  // `+z` LOCAL desta malha: `nrm = cross(dir, up)` dá exatamente `rot90(a→b)`
  // (ver o `makeBasis` abaixo). Trocar os dois espelharia o bisel — o canto
  // fecharia pelo lado errado, e num canto de 90° o erro tem o tamanho da
  // espessura inteira.
  const t = perfil.espessuraMm * S;
  const avancoA = (z: number) =>
    t > 0
      ? (perfil.mitraA.direitaMm +
          (perfil.mitraA.esquerdaMm - perfil.mitraA.direitaMm) * ((z + t / 2) / t)) *
        S
      : 0;
  const avancoB = (z: number) =>
    t > 0
      ? (perfil.mitraB.direitaMm +
          (perfil.mitraB.esquerdaMm - perfil.mitraB.direitaMm) * ((z + t / 2) / t)) *
        S
      : 0;

  // O corpo nasce no avanço MENOR (o mais recuado) e o bisel empurra para fora.
  // Fazer o contrário — nascer no maior e puxar para dentro — arrastaria a borda
  // para cima de um furo que estivesse a menos de uma mitra da ponta.
  let xIni = -Math.min(perfil.mitraA.esquerdaMm, perfil.mitraA.direitaMm) * S;
  let xFim = L + Math.min(perfil.mitraB.esquerdaMm, perfil.mitraB.direitaMm) * S;
  // Parede mais curta que os próprios recuos (fragmento entre duas paredes
  // grossas): o corpo colapsaria e ela sumiria da tela. Melhor o eixo cru.
  const semMitra = xFim - xIni <= EPS;
  if (semMitra) {
    xIni = 0;
    xFim = L;
  }
  // Até onde a mitra EMPURRA a ponta (a face mais avançada). É o alcance real
  // da parede no canto — o corpo nasce recuado, mas o bisel chega até aqui.
  const xIniExt = semMitra ? xIni : -Math.max(perfil.mitraA.esquerdaMm, perfil.mitraA.direitaMm) * S;
  const xFimExt = semMitra ? xFim : L + Math.max(perfil.mitraB.esquerdaMm, perfil.mitraB.direitaMm) * S;

  // ─── ESCONDER UMA ESQUADRIA FECHA O VÃO ────────────────────────────────────
  //
  // A esquadria É o vazio: tirá-la do desenho devolve alvenaria inteira, que é
  // o que "ocultar Janela 3" promete ao ser lido.
  //
  // ⚠️ E é por isso que `furosEstruturais` NÃO entra nesta conta. Esconder um
  // pilar some com a malha DELE e só; o rasgo que ele abriu na parede fica.
  // O rasgo não é consequência de o pilar estar desenhado — é consequência de
  // `cedeSobreposicao`, que é decisão de QUANTITATIVO. Refechar a parede junto
  // faria o 3D mostrar alvenaria que a medição diz não existir: exatamente a
  // divergência que `perfilDaParedeComVaos` já documenta ter sido reportada com
  // print em 01/09/2026, só que ao contrário. Esconder é ver menos, não medir
  // diferente.
  const furosVisiveis = ocultos?.size
    ? perfil.furos.filter((f) => !ocultos.has(f.openingId))
    : perfil.furos;

  // ─── O CONCRETO NÃO É FURO: ELE ENCURTA A PAREDE ───────────────────────────
  //
  // A primeira versão tratava o vão do pilar como mais um `THREE.Path` em
  // `shape.holes`, junto com porta e janela. Funcionou no harness e NÃO funcionou
  // na planta do usuário, e a diferença era onde o pilar estava: no meio da
  // parede o vão é interno e o furo vale; na PONTA — que é onde quase todo pilar
  // fica — o furo encosta na borda do retângulo, e furo que toca a borda não é
  // furo, é entalhe. A triangulação do `ExtrudeGeometry` não sabe representar
  // isso e simplesmente IGNORA o furo: a parede sai inteira, atravessando o
  // concreto. Foi o "não interrompe nada" relatado em 01/09/2026.
  //
  // Agora a parede é montada pelos TRECHOS QUE SOBRAM. Isso resolve os três
  // casos com a mesma conta: pilar no meio → dois trechos; na ponta → um trecho
  // mais curto; cobrindo tudo → nenhum, e a parede some do desenho, que é o que
  // ela é.
  // ⚠️ SÓ o que atravessa a parede DE CIMA A BAIXO vira trecho removido. Uma
  // peça mais baixa que a parede deixa alvenaria em cima dela, e apagar a faixa
  // inteira comeria o que continua lá — a informação de altura não pode ser
  // jogada fora só porque a de comprimento é mais fácil de usar. O que sobra
  // (peça mais baixa) continua sendo FURO, como porta e janela.
  const atravessaTudo = (f: { y0: number; y1: number }) =>
    f.y0 * S <= EPS && f.y1 * S >= A - EPS;

  // ⚠️ Recortado ao ALCANCE da mitra (`xIniExt`/`xFimExt`), não ao corpo
  // recuado (`xIni`/`xFim`). Num canto de paredes de 15 cm o corpo nasce em
  // +75 mm e o bisel o empurra até −75 mm; o pilar de canto 14 × 40 ocupa
  // [−70, +70] — recortado ao corpo virava [75, 70], vazio, e sumia da lista:
  // a parede saía inteira, era biselada até −75 e atravessava o pilar. Foi o
  // *"nos quatro cantos a alvenaria e o pilar ainda estão se sobrepondo"* de
  // 16/09/2026, medido na planta do usuário: 0,021 m² em comum em cada canto,
  // enquanto o pilar de T da mesma parede (longe da mitra) era recortado certo.
  const removidos = perfil.furosEstruturais
    .filter(atravessaTudo)
    .map((f) => ({ x0: Math.max(xIniExt, f.x0 * S), x1: Math.min(xFimExt, f.x1 * S) }))
    .filter((r) => r.x1 > r.x0)
    .sort((a, b) => a.x0 - b.x0);

  // ⚠️ LASCA não é parede. Um pilar 14 × 40 num canto de paredes de 15 cm
  // (16/09/2026, print do 3D do usuário: *"ainda existe sobreposição de pilar
  // com alvenaria"*) deixava um trecho de 5 mm entre a face do pilar e o
  // avanço da mitra da parede vizinha — medido na planta dele: trechos de
  // 0,005 m nas duas paredes do canto. Extrudado e biselado, esse filete
  // aparecia como um serrilhado colado ao pilar. Trecho mais curto que 2 cm
  // sai do desenho: obra nenhuma assenta 5 mm de bloco ao lado de um pilar.
  const LASCA_M = 0.02;
  const trechos: { x0: number; x1: number }[] = [];
  // ─── CONCRETO NA PONTA COME A MITRA ────────────────────────────────────────
  //
  // Quando o pilar ocupa a ponta, a parede não chega ao canto: ela morre na
  // FACE do pilar, em corte reto — o bisel é encontro de alvenaria com
  // alvenaria, e ali não há outra alvenaria, há concreto. Por isso o primeiro
  // trecho nasce em `r.x1` (a face do pilar), mesmo que isso fique AQUÉM do
  // corpo recuado, e a ponta correspondente perde o bisel (`biselarA`/`B`).
  // Sem isso o trecho nascia em `xIni` e era empurrado de volta ao canto.
  let cursor = xIni;
  let biselarA = !semMitra;
  let biselarB = !semMitra;
  for (const r of removidos) {
    if (r.x0 - cursor > LASCA_M) {
      trechos.push({ x0: cursor, x1: r.x0 });
      cursor = Math.max(cursor, r.x1);
    } else if (trechos.length === 0) {
      // Encosta na ponta A: a primeira peça leva o cursor à SUA face, ainda que
      // fique aquém de `xIni`; as seguintes só avançam.
      cursor = biselarA ? r.x1 : Math.max(cursor, r.x1);
      biselarA = false;
    } else {
      cursor = Math.max(cursor, r.x1);
    }
    if (r.x1 >= xFim - LASCA_M) biselarB = false;
  }
  if (xFim - cursor > LASCA_M) trechos.push({ x0: cursor, x1: xFim });

  // Orientação: local X → direção do eixo (no plano XZ do mundo three, com
  // model.y → three.z); local Y → altura (three +Y); local Z → normal horizontal.
  const dir = new THREE.Vector3(wall.b.x - wall.a.x, 0, wall.b.y - wall.a.y).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const nrm = new THREE.Vector3().crossVectors(dir, up).normalize();
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(dir, up, nrm),
  );
  const position = new THREE.Vector3(wall.a.x * S, perfil.elevacaoBaseMm * S, wall.a.y * S);

  const pecas: { geom: THREE.BufferGeometry; quaternion: THREE.Quaternion; position: THREE.Vector3; funcao?: string | null; itemCode?: string }[] =
    [];

  // ─── PEÇA MAIS BAIXA QUE A PAREDE ENCOSTADA NO TOPO: É ENTALHE, NÃO FURO ─────
  //
  // A viga embutida no topo da alvenaria (16/09/2026, print do 3D do usuário:
  // *"ainda existe sobreposição alvenaria × viga"*) caía aqui como FURO com o
  // topo a 1 mm da borda — e o `ExtrudeGeometry` não abre furo que encosta na
  // borda: a parede saía inteira, a face dela ficava coplanar com a face da
  // viga e o que se via era o serrilhado do z-fighting. É a mesma armadilha do
  // pilar de ponta (acima), só que na vertical.
  //
  // O remédio é o mesmo: em vez de furo, o PERFIL muda. O trecho é fatiado nas
  // abscissas em que uma peça encostada no topo ou na base começa e termina, e
  // cada fatia é um retângulo da altura que SOBRA (de 0 até a base da viga, por
  // exemplo). Porta e janela continuam furos dentro da fatia que as contém.
  const montarFatia = (
    sx0: number,
    sx1: number,
    ya: number,
    yb: number,
    furosDaFatia: readonly { x0: number; x1: number; y0: number; y1: number }[],
  ) => {
    const shape = new THREE.Shape();
    shape.moveTo(sx0, ya);
    shape.lineTo(sx1, ya);
    shape.lineTo(sx1, yb);
    shape.lineTo(sx0, yb);
    shape.lineTo(sx0, ya);

    // A abertura vai para a fatia que a contém — e continua sendo FURO, porque
    // porta e janela são interiores por natureza: elas não encostam na borda.
    for (const f of furosDaFatia) {
      const x0 = Math.max(sx0 + EPS, f.x0);
      const x1 = Math.min(sx1 - EPS, f.x1);
      const y0 = Math.max(ya + EPS, f.y0);
      const y1 = Math.min(yb - EPS, f.y1);
      if (x1 <= x0 || y1 <= y0) continue;
      const furo = new THREE.Path();
      furo.moveTo(x0, y0);
      furo.lineTo(x1, y0);
      furo.lineTo(x1, y1);
      furo.lineTo(x0, y1);
      furo.lineTo(x0, y0);
      shape.holes.push(furo);
    }

    // ─── UMA PEÇA POR CAMADA ────────────────────────────────────────────────
    //
    // O perfil, os furos e o recorte do concreto são os MESMOS: o que muda de
    // uma camada para a outra é só a profundidade da extrusão e onde ela fica
    // dentro da espessura. Reaproveitar o `shape` inteiro é o que garante que a
    // porta abre nas três camadas no mesmo lugar — remontar o perfil por camada
    // seria a segunda cópia da regra de furo, e a primeira a divergir.
    //
    // Parede sem composição continua saindo como UMA peça da espessura cheia:
    // o caminho de sempre, intocado.
    // `c.espessuraMm * S` direto, e não uma fração de `t`: a soma das camadas É
    // `thicknessMm` por invariante do kernel, então as faixas fecham a espessura
    // exatamente. Uma regra de três a partir de `t` daria o mesmo número e
    // acrescentaria um ponto onde arredondamento pode abrir fresta entre camadas.
    const faixas: { esp: number; funcao: string | null; itemCode?: string }[] = wall.camadas?.length
      ? wall.camadas.map((c) => ({ esp: c.espessuraMm * S, funcao: c.funcao, itemCode: c.itemCode }))
      : [{ esp: t, funcao: null }];

    // Começa na face de local Z negativo e avança. A ORDEM da lista é da face
    // esquerda para a direita do sentido `a → b` (ver `Wall.camadas`); qual das
    // duas faces do 3D corresponde a "esquerda" depende do referencial montado
    // em `makeBasis` acima, e por isso a conferência é VISUAL, com uma
    // composição assimétrica — numa parede de reboco simétrico um sinal trocado
    // não apareceria.
    let base = -t / 2;
    for (const faixa of faixas) {
      if (faixa.esp <= EPS) continue;
      const geom = new THREE.ExtrudeGeometry(shape, { depth: faixa.esp, bevelEnabled: false });
      geom.translate(0, 0, base);
      base += faixa.esp;
      // O BISEL, depois do `translate`: é ele que põe cada vértice na cota `z`
      // real dentro da espessura, e o avanço da mitra é função dessa cota.
      // Só a ponta da PAREDE entra — a borda de um trecho interrompido pelo
      // concreto é corte reto e continua reto.
      if (biselarA && Math.abs(sx0 - xIni) < TOL_PONTA) biselarPonta(geom, xIni, (z) => -avancoA(z));
      if (biselarB && Math.abs(sx1 - xFim) < TOL_PONTA) biselarPonta(geom, xFim, (z) => L + avancoB(z));
      pecas.push({ geom, quaternion, position, funcao: faixa.funcao, itemCode: faixa.itemCode });
    }
  };

  for (const tr of trechos) {
    if (tr.x1 - tr.x0 <= EPS) continue;

    // As peças que NÃO atravessam tudo, recortadas ao trecho, em metros.
    const parciais = perfil.furosEstruturais
      .filter((f) => !atravessaTudo(f))
      .map((f) => ({ x0: Math.max(tr.x0, f.x0 * S), x1: Math.min(tr.x1, f.x1 * S), y0: f.y0 * S, y1: f.y1 * S }))
      .filter((f) => f.x1 - f.x0 > EPS && f.y1 - f.y0 > EPS);
    const encostaNaBorda = (f: { y0: number; y1: number }) => f.y0 <= EPS || f.y1 >= A - EPS;
    const entalhes = parciais.filter(encostaNaBorda);
    const furosDoTrecho = [
      ...furosVisiveis.map((f) => ({ x0: f.x0 * S, x1: f.x1 * S, y0: f.y0 * S, y1: f.y1 * S })),
      ...parciais.filter((f) => !encostaNaBorda(f)),
    ];

    const cortes = [...new Set([tr.x0, tr.x1, ...entalhes.flatMap((e) => [e.x0, e.x1])])].sort((p, q) => p - q);
    for (let i = 0; i + 1 < cortes.length; i++) {
      const sx0 = cortes[i];
      const sx1 = cortes[i + 1];
      // A mesma régua da lasca: a viga de 15 cm que atravessa a parede é 5 mm
      // mais larga que o pilar de 14 embutido nela, e o entalhe sobrava 5 mm de
      // fatia rebaixada de cada lado do corte do pilar (medido na planta do
      // usuário, 16/09/2026). Fatia mais estreita que 2 cm não é parede.
      if (sx1 - sx0 <= LASCA_M) continue;
      const meio = (sx0 + sx1) / 2;
      // O que sobra da altura nesta fatia: [0, A] menos os entalhes que a cobrem.
      let faixasY: { ya: number; yb: number }[] = [{ ya: 0, yb: A }];
      for (const e of entalhes) {
        if (!(e.x0 <= meio && e.x1 >= meio)) continue;
        const y0 = e.y0 <= EPS ? 0 : e.y0;
        const y1 = e.y1 >= A - EPS ? A : e.y1;
        faixasY = faixasY.flatMap(({ ya, yb }) => {
          const sobra: { ya: number; yb: number }[] = [];
          if (y0 > ya) sobra.push({ ya, yb: Math.min(yb, y0) });
          if (y1 < yb) sobra.push({ ya: Math.max(ya, y1), yb });
          return sobra.filter((f) => f.yb - f.ya > EPS);
        });
      }
      for (const { ya, yb } of faixasY) montarFatia(sx0, sx1, ya, yb, furosDoTrecho);
    }
  }

  return pecas;
}

/**
 * Cor de cada camada no 3D — a MESMA leitura do canvas 2D.
 *
 * `null` é a parede sem composição, que mantém o cinza de sempre. Duas paletas
 * para a mesma informação fariam a mesma parede parecer duas coisas conforme a
 * vista, que é o tipo de divergência que ninguém reporta como bug e todo mundo
 * estranha.
 */
// A paleta por função mora em `COR_DA_FUNCAO_DE_CAMADA` (`blueprintAparenciaDaParte`), a mesma da planta.

/**
 * O anel do modelo como `THREE.Shape` deitado no chão.
 *
 * ⚠️ O `y` do modelo entra NEGADO, e isso não é gosto: o `rotateX(-π/2)` que
 * deita o plano XY no XZ leva `y → −z`. Sem negar antes, o polígono nasce
 * ESPELHADO em relação às paredes (que usam `wall.a.y` direto como z), e vai
 * parar do lado oposto do mundo. Numa planta centrada na origem os dois quase
 * se sobrepõem e o erro não aparece; numa planta real, que vive a dezenas de
 * metros da origem, o chão simplesmente some da tela. Negar aqui e girar depois
 * devolve `z = y`, alinhado com a parede.
 */
function shapeDoAnel(anel: { x: number; y: number }[]) {
  const shape = new THREE.Shape();
  shape.moveTo(anel[0].x * S, -anel[0].y * S);
  for (let i = 1; i < anel.length; i++) shape.lineTo(anel[i].x * S, -anel[i].y * S);
  shape.lineTo(anel[0].x * S, -anel[0].y * S);
  return shape;
}

/** Laje fina no contorno externo do nível, com os `furos` (o vão das escadas — 16/12/2026). */
function geometriaDaLaje(anel: { x: number; y: number }[], furos: { x: number; y: number }[][] = []) {
  if (anel.length < 3) return null;
  const shape = shapeDoAnel(anel);
  for (const f of furos) shape.holes.push(shapeDoAnel(f));
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.12,
    bevelEnabled: false,
  });
  // Deita no XZ do mundo. A extrusão, que era +Z local, passa a subir em +Y.
  geom.rotateX(-Math.PI / 2);
  return geom;
}

/**
 * O MIOLO das junções de 3+ pontas — a massa que nenhuma parede cobre.
 *
 * Com duas paredes, a mitra parte o quadrado do canto em duas metades e cada uma
 * é de uma parede: não sobra nada e esta função não devolve nada. Com três ou
 * mais, cada ponta recua até a reta do seu setor e o centro fica vazio — num "T"
 * de vértice partilhado o buraco tem a largura do ramo pela espessura da
 * hospedeira, e apareceria como falta de massa onde antes havia massa DEMAIS.
 * Trocar um defeito por outro não é conserto.
 *
 * A altura é a MENOR das paredes que chegam ali: um miolo mais alto que a parede
 * mais baixa apareceria como dente por cima dela.
 */
function geometriasDasJuncoes(
  model: BlueprintModel,
  niveis: BlueprintModel['levels'],
  ocultos?: Set<string>,
) {
  const out: { geom: THREE.BufferGeometry; y: number }[] = [];
  for (const level of niveis) {
    // Recorte por nível, como em `perfilDaParedeComVaos`: coordenada não carrega
    // pavimento, e uma parede do 2º em cima de uma do térreo partilha o vértice.
    const doNivel = model.walls.filter((w) => w.levelId === level.id);

    // ⚠️ NÃO agrupar por coordenada exata e NÃO exigir "3+ pontas neste ponto".
    //
    // Quem decide se há miolo é `poligonoDaJuncao`, e ele conta as pontas por
    // TOLERÂNCIA (a mesma com que o arranjo solda vértices) e ainda soma as
    // paredes que chegam pela quina. Uma junção fechada com 5 mm de folga tem
    // duas chaves distintas de uma ponta cada — filtrar por `>= 3` aqui a
    // descartaria, e as paredes já teriam recuado: buraco na tela.
    //
    // O que sobra para o viewer é não desenhar o MESMO miolo duas vezes, quando
    // dois vértices quase coincidentes descrevem a mesma junção. Daí a varredura
    // em ordem determinística com a mesma folga.
    const candidatos: { x: number; y: number }[] = [];
    const pontos = doNivel
      .flatMap((w) => [w.a, w.b])
      .sort((a, b) => a.x - b.x || a.y - b.y);
    for (const p of pontos) {
      if (candidatos.some((q) => Math.hypot(q.x - p.x, q.y - p.y) <= DEFAULT_TOLERANCE_MM)) continue;
      candidatos.push(p);
    }

    for (const p of candidatos) {
      const naJuncao = doNivel.filter((w) =>
        (['a', 'b'] as const).some(
          (e) => Math.hypot(w[e].x - p.x, w[e].y - p.y) <= DEFAULT_TOLERANCE_MM,
        ),
      );
      // Junção cujas paredes estão TODAS escondidas não deixa miolo flutuando.
      // Escondida em parte, o miolo fica: ele é massa da junção, não da peça —
      // a mesma leitura que faz esconder um pilar não refechar a parede.
      if (ocultos?.size && naJuncao.length && naJuncao.every((w) => ocultos.has(w.id))) continue;
      const anel = poligonoDaJuncao(doNivel, p);
      if (!anel) continue;
      const altura = Math.min(...naJuncao.map((w) => w.heightMm)) * S;
      if (altura <= 0) continue;
      const geom = new THREE.ExtrudeGeometry(shapeDoAnel(anel), {
        depth: altura,
        bevelEnabled: false,
      });
      geom.rotateX(-Math.PI / 2);
      out.push({ geom, y: level.elevationMm * S });
    }
  }
  return out;
}

/** Plano de chão do lote — face chata do polígono do terreno, sem espessura. */
function geometriaDoTerreno(anel: { x: number; y: number }[]) {
  if (anel.length < 3) return null;
  const geom = new THREE.ShapeGeometry(shapeDoAnel(anel));
  geom.rotateX(-Math.PI / 2);
  return geom;
}

/**
 * Malha de UMA peça estrutural, já na cota dela.
 *
 * Três casos, um por forma geométrica:
 *
 *   PONTO redondo   → `CylinderGeometry`. Cilindro DE VERDADE, e não a caixa que
 *                     `contornoEmPlanta` devolveria: uma estaca ⌀30 desenhada
 *                     como quadrado não parece estaca nenhuma, e o 3D existe
 *                     justamente para se olhar.
 *   PONTO retangular→ `BoxGeometry` girada de `rotacaoDeg`.
 *   LINHA           → `BoxGeometry` do comprimento do eixo, girada para ele.
 *   AREA            → extrusão do anel, como a laje do contorno externo.
 *
 * A cota Y é `elevaçãoDoNível + baseMm`, e a peça sobe a partir dali — por isso
 * o centro da caixa fica em `base + altura/2`. Com `baseMm` negativo (estaca,
 * bloco, baldrame) a peça nasce abaixo do piso sozinha, sem nenhum caso especial.
 */
function geometriaDaEstrutura(
  s: Structural,
  elevacaoDoNivelMm: number,
  furos: { x: number; y: number }[][] = [],
) {
  const alturaM = s.alturaMm * S;
  if (alturaM <= 0) return null;

  const baseY = (elevacaoDoNivelMm + s.baseMm) * S;
  const forma = FORMA_ESTRUTURAL[s.kind];

  if (forma === 'AREA') {
    if (s.pontos.length < 3) return null;
    const shape = shapeDoAnel(s.pontos);
    // O FURO DA ESCADA na laje. Só entra quando cai INTEIRO no interior do
    // anel: furo que encosta na borda não é furo, é entalhe, e a triangulação
    // do `ExtrudeGeometry` não sabe representá-lo (a mesma limitação já
    // documentada para o vão da parede). O quantitativo desconta certo nos
    // dois casos; é só o desenho que simplifica.
    for (const furo of furos) {
      if (furo.length < 3) continue;
      if (!furo.every((q) => pointInPolygon(s.pontos, q))) continue;
      const caminho = new THREE.Path();
      caminho.moveTo(furo[0].x * S, -furo[0].y * S);
      for (let i = 1; i < furo.length; i++) caminho.lineTo(furo[i].x * S, -furo[i].y * S);
      caminho.lineTo(furo[0].x * S, -furo[0].y * S);
      shape.holes.push(caminho);
    }
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: alturaM,
      bevelEnabled: false,
    });
    geom.rotateX(-Math.PI / 2);
    // O anel já carrega X e Z; só a altura entra na posição.
    return { geom, position: new THREE.Vector3(0, baseY, 0), quaternion: null };
  }

  if (forma === 'LINHA') {
    const [a, b] = s.pontos;
    const comp = Math.hypot(b.x - a.x, b.y - a.y) * S;
    if (comp <= 0) return null;
    // SEÇÃO T: o perfil é extrudado ao longo do eixo, em vez de uma caixa.
    // Sem isto a viga faixa apareceria maciça — e o 3D mostraria três vezes o
    // concreto que o quantitativo cobra, que é a pior forma de discordar.
    const t = secaoTValida(s);
    const geom = t
      ? (() => {
          const perfil = new THREE.Shape();
          const c = contornoDaSecaoT(s.larguraMm, s.alturaMm, t);
          // O contorno vem em (largura, altura) e é extrudado no comprimento.
          // No espaço local da peça, X é o eixo — então o perfil desenha em
          // (z, y) e a extrusão anda em X depois da rotação.
          perfil.moveTo(c[0].x * S, c[0].y * S);
          for (let i = 1; i < c.length; i++) perfil.lineTo(c[i].x * S, c[i].y * S);
          perfil.closePath();
          const g = new THREE.ExtrudeGeometry(perfil, { depth: comp, bevelEnabled: false });
          // O `ExtrudeGeometry` sobe em +Z; a viga anda em +X, e o perfil fica
          // no plano (z, y). Girar em Y leva a profundidade para o eixo, e a
          // translação recentra o que o extrude deixou começando em 0.
          g.rotateY(Math.PI / 2);
          g.translate(-comp / 2, 0, 0);
          return g;
        })()
      : new THREE.BoxGeometry(comp, alturaM, s.larguraMm * S);
    // `y → z` como nas paredes; a direção do eixo vira o X local.
    const dir = new THREE.Vector3(b.x - a.x, 0, b.y - a.y).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const nrm = new THREE.Vector3().crossVectors(dir, up).normalize();
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(dir, up, nrm),
    );
    const position = new THREE.Vector3(
      ((a.x + b.x) / 2) * S,
      baseY + alturaM / 2,
      ((a.y + b.y) / 2) * S,
    );
    return { geom, position, quaternion };
  }

  const c = s.pontos[0];
  const geom = s.circular
    ? new THREE.CylinderGeometry((s.larguraMm / 2) * S, (s.larguraMm / 2) * S, alturaM, 24)
    : new THREE.BoxGeometry(s.larguraMm * S, alturaM, s.profundidadeMm * S);
  // O giro da seção é em torno do eixo VERTICAL (Y do mundo). O sinal é negativo
  // pela mesma razão de `shapeDoAnel` negar o y: o modelo é XY com Y para cima,
  // o mundo é XZ com Z para o sul, e um giro positivo em planta é negativo aqui.
  const quaternion = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(0, (-s.rotacaoDeg * Math.PI) / 180, 0),
  );
  return {
    geom,
    position: new THREE.Vector3(c.x * S, baseY + alturaM / 2, c.y * S),
    quaternion,
  };
}

/**
 * Malha de UMA água de telhado, já na cota dela — um PRISMA INCLINADO.
 *
 * ─── POR QUE NÃO `ExtrudeGeometry` + rotação, como a laje ──────────────────
 *
 * O mapeamento modelo → mundo deste viewer (`x → X`, `y → Z`, cota → `Y`) é uma
 * REFLEXÃO: troca a mão do sistema. A laje escapa disso com o `-y` de
 * `shapeDoAnel` seguido de `rotateX`, que é um truque de plano horizontal. Num
 * plano INCLINADO o truque vira uma base de três vetores que sai canhota, e a
 * extrusão cresce para o lado errado do telhado — o defeito só aparece a olho,
 * no 3D de outra pessoa.
 *
 * Então a malha é montada DIRETO em coordenadas de mundo: a face de cima é o
 * contorno da água com a cota de cada vértice (`contornoDaAguaEm3d`), a de
 * baixo é a mesma face deslocada `espessuraMm` ao longo da normal do plano
 * (`normalDaAgua`), e as laterais fecham o prisma. Nenhuma matriz, nenhum
 * sinal para acertar. A triangulação é feita em PLANTA, o que é legítimo porque
 * o plano projeta bijetivamente sobre ela — vale para "L" e para qualquer
 * polígono simples.
 *
 * `side: DoubleSide` no material, como o resto do viewer: a orientação das
 * faces após a reflexão não importa para o que se vê.
 */
function geometriaDaAgua(agua: Agua, elevacaoDoNivelMm: number): THREE.BufferGeometry | null {
  if (agua.pontos.length < 3) return null;

  const topo3d = contornoDaAguaEm3d(agua);
  const n = normalDaAgua(agua);
  // Modelo (x, y, z↑) → mundo (X = x, Y = z, Z = y). O `y → Z` SEM sinal é o
  // mesmo das paredes; `shapeDoAnel` só nega o y porque passa por um `rotateX`.
  const topo = topo3d.map(
    (p) => new THREE.Vector3(p.x * S, (elevacaoDoNivelMm + p.z) * S, p.y * S),
  );
  const desl = new THREE.Vector3(n.x, n.z, n.y).multiplyScalar(-agua.espessuraMm * S);
  const base = topo.map((v) => v.clone().add(desl));

  const tri = THREE.ShapeUtils.triangulateShape(
    agua.pontos.map((p) => new THREE.Vector2(p.x, p.y)),
    [],
  );

  const pos: number[] = [];
  const push = (v: THREE.Vector3) => pos.push(v.x, v.y, v.z);
  for (const [a, b, c] of tri) {
    push(topo[a]); push(topo[b]); push(topo[c]);
    push(base[c]); push(base[b]); push(base[a]);
  }
  const m = topo.length;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    push(topo[i]); push(topo[j]); push(base[j]);
    push(topo[i]); push(base[j]); push(base[i]);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.computeVertexNormals();
  return geom;
}

// A escada (piso × espelho e lados) mora em `utils/blueprint3dPartes.ts` (`geometriasDaEscada`), pura e testada —
// pela razão de `geometriaDaAgua`: montada DIRETO em coordenadas de mundo, sem matriz (a reflexão modelo → mundo).

/** Destaque da peça selecionada. Vence a cor do 4D — retorno de ação primeiro. */
const COR_SELECIONADA = '#2563eb';

/**
 * O clique que SELECIONA, sem confundir com ORBITAR.
 *
 * ─── O PROBLEMA ────────────────────────────────────────────────────────────
 *
 * Numa cena 3D o mesmo botão do mouse faz as duas coisas: arrastar gira a
 * câmera, clicar escolhe a peça. O `onClick` do R3F dispara no `pointerup`
 * mesmo depois de um arraste — então girar a cena e soltar o botão em cima de
 * uma parede a selecionaria, e a pessoa veria o painel trocar sem ter pedido.
 *
 * A decisão é pela DISTÂNCIA percorrida entre apertar e soltar, e mora em
 * `utils/blueprint3dSelecao.ts` — puro e testado, porque aqui dentro, sob
 * `@ts-nocheck`, nem compilador nem teste alcançam.
 *
 * `stopPropagation` só no clique de verdade: sem ele o raycast atinge também as
 * peças ATRÁS da clicada, e a última a responder ganharia — selecionando algo
 * que a pessoa nem vê.
 */
/** O objeto está dentro da alça de mover (as setas)? — o aperto ali é dela, não da peça. */
function ehDaAlca(o: THREE.Object3D | null): boolean {
  for (let x = o; x; x = x.parent) if (x.userData?.alca) return true;
  return false;
}

/**
 * ARRASTAR COMO NO 2D (13/10/2026): apertar SEM Shift/Ctrl sobre uma peça já
 * selecionada pega o conjunto e arrasta pelo piso; a PEÇA (`peca` — móvel,
 * ponto, quadro) arrasta já no primeiro aperto, como no `BlueprintCanvas`. Só
 * a peça da FRENTE decide (`intersections[0]`): apertar uma parede diante da
 * selecionada não arrasta a escondida. Apertar a alça continua sendo a alça.
 */
function usarCliqueDePeca(onSelecionar?: (ids: string[]) => void, selecionados?: Set<string>, onAgarrar?: (p: [number, number, number]) => void) {
  const inicio = useRef<{ x: number; y: number } | null>(null);
  const podeAgarrar = (id: string, peca: boolean) => !!onAgarrar && (peca || !!selecionados?.has(id));
  return (id: string, peca = false, aoClicar?: () => void) =>
    onSelecionar
      ? {
          onPointerDown: (e: {
            clientX: number;
            clientY: number;
            button?: number;
            shiftKey?: boolean;
            ctrlKey?: boolean;
            metaKey?: boolean;
            point: THREE.Vector3;
            object: THREE.Object3D;
            intersections: { object: THREE.Object3D }[];
            stopPropagation: () => void;
          }) => {
            inicio.current = { x: e.clientX, y: e.clientY };
            const acumular = e.shiftKey || e.ctrlKey || e.metaKey;
            if (acumular || (e.button ?? 0) !== 0 || !podeAgarrar(id, peca)) return;
            if (e.intersections[0]?.object !== e.object || e.intersections.some((i) => ehDaAlca(i.object))) return;
            e.stopPropagation();
            if (!selecionados?.has(id)) onSelecionar([id]);
            onAgarrar?.([e.point.x, e.point.y, e.point.z]);
          },
          onPointerUp: (e: {
            clientX: number;
            clientY: number;
            shiftKey?: boolean;
            ctrlKey?: boolean;
            metaKey?: boolean;
            stopPropagation: () => void;
          }) => {
            const i = inicio.current;
            inicio.current = null;
            if (!ehClique(i, { x: e.clientX, y: e.clientY })) return;
            e.stopPropagation();
            // E10.3: Shift, Ctrl ou ⌘ ACUMULAM (a mesma regra do 2D) — `selecaoDoClique`.
            onSelecionar(selecaoDoClique(selecionados ?? [], id, e));
            aoClicar?.();
          },
          onPointerOver: (e: { stopPropagation: () => void }) => {
            e.stopPropagation();
            // O cursor é o que ANUNCIA que a cena é clicável. Sem ele ninguém
            // descobre o recurso — foi o que aconteceu com "Inverter o lado".
            // O que se arrasta anuncia o arraste.
            document.body.style.cursor = podeAgarrar(id, peca) ? 'move' : 'pointer';
          },
          onPointerOut: () => {
            document.body.style.cursor = '';
          },
        }
      : {};
}

/**
 * O RÓTULO "ø100 mm" de um trecho (27/09/2026): sprite com textura de canvas
 * própria — sem fonte externa (troika baixaria uma da rede, e o PWA roda offline).
 * Sem `getContext` (jsdom, navegador sem canvas 2D) não desenha nada. Respeita a
 * profundidade como o tubo: com `depthTest` desligado o rótulo aparecia SOBRE a
 * parede que esconde o cano (visto no harness `docs/spikes/esgoto-isometrico`) —
 * texto sem o tubo que ele descreve. Para ler a rede, esconde-se a parede ou usa
 * o estilo transparente, como no print de referência.
 */
/** A cor do chão do relevo — também o fundo da textura do mapa (onde nenhum ladrilho chegou ainda). */
const COR_DO_CHAO = '#d9cfbd';
/**
 * O estilo MAQUETE (25/11/2026, o reel da Hektar): topo do terreno claro e quente, laterais do bloco
 * em bege (o "volume em corte"), fundo da cena claro, curvas em cinza-pedra. A curva acesa pelo
 * mouse continua quase preta (`#1c1917`) em qualquer estilo.
 */
const COR_TOPO_DA_MAQUETE = '#f1eee8';
const COR_LATERAL_DA_MAQUETE = '#d6cbb8';
const COR_FUNDO_DA_MAQUETE = '#eeece7';
const COR_CURVA_DA_MAQUETE = '#57534e';
/** Sem relevo, o lote vira uma placa desta espessura (m). */
const ESPESSURA_DA_PLACA_DA_MAQUETE = 1.5;

/**
 * A TEXTURA DO MAPA SOBRE O RELEVO (12/10/2026): um canvas do tamanho do plano,
 * pintado com a cor do chão e, por cima, cada ladrilho na matriz que o plano
 * calculou (ruas embaixo, relevo em cima, cada camada na sua opacidade). Os
 * ladrilhos chegam aos poucos: cada um agenda UM redesenho no próximo quadro
 * (dezenas chegam juntos — redesenhar a cada um repintaria o canvas 2048 px
 * dezenas de vezes). `crossOrigin` anônimo: OSM e OpenTopoMap mandam CORS `*`.
 */
function useTexturaDoMapa(m: { plano: PlanoDaTexturaDoMapa; chave: string } | null | undefined): THREE.CanvasTexture | null {
  const [textura, setTextura] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    if (!m) {
      setTextura(null);
      return;
    }
    const { plano } = m;
    const canvas = document.createElement('canvas');
    canvas.width = plano.larguraPx;
    canvas.height = plano.alturaPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setTextura(null);
      return;
    }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    const imagens = new Map<string, HTMLImageElement | 'erro'>();
    let vivo = true;
    let agendado = 0;
    /** Carrega (uma vez) e devolve a imagem pronta, `'erro'`, ou `null` enquanto carrega. */
    const imagem = (url: string): HTMLImageElement | 'erro' | null => {
      const ja = imagens.get(url);
      if (ja === 'erro') return 'erro';
      if (ja) return ja.complete && ja.naturalWidth ? ja : null;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => agendar();
      // 26/11/2026: o erro (o satélite sem imagem nesse zoom, fora das cidades) redesenha — e o recuo pede o pai.
      img.onerror = () => {
        imagens.set(url, 'erro');
        agendar();
      };
      img.src = url;
      imagens.set(url, img);
      return null;
    };
    const redesenhar = () => {
      agendado = 0;
      if (!vivo) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = COR_DO_CHAO;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const c of plano.camadas) {
        ctx.globalAlpha = c.opacidade;
        for (const l of c.ladrilhos) {
          // O ladrilho, ou — se ele falhou — o recorte do pai (até NIVEIS_DE_RECUO acima). Carregando: espera.
          let img: HTMLImageElement | null = null;
          let recorte = { sx: 0, sy: 0, lado: 256 };
          for (let n = 0; n <= NIVEIS_DE_RECUO && l.ladrilho.z - n >= 0; n++) {
            const r = ladrilhoAcima(l.ladrilho, n);
            const e = imagem(n === 0 ? l.url : urlDoLadrilho(c.fonte, r.pai));
            if (e === 'erro') continue;
            if (e) {
              img = e;
              recorte = r.recorte;
            }
            break;
          }
          if (!img) continue;
          ctx.setTransform(...l.matriz);
          // Meio pixel a mais de cada lado: sem ele a junta entre ladrilhos vira fio claro.
          ctx.drawImage(img, recorte.sx, recorte.sy, recorte.lado, recorte.lado, -0.25, -0.25, 256.5, 256.5);
        }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      t.needsUpdate = true;
    };
    const agendar = () => {
      if (!agendado) agendado = requestAnimationFrame(redesenhar);
    };
    // Os ladrilhos começam a carregar no primeiro desenho (o `imagem` de cada um).
    redesenhar();
    setTextura(t);
    return () => {
      vivo = false;
      if (agendado) cancelAnimationFrame(agendado);
      t.dispose();
    };
    // A chave resume o plano: outra versão, outra fonte ou outra opacidade.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m?.chave]);
  return textura;
}

/**
 * Etiqueta de texto que sempre olha para a câmera. `alturaM` é a altura no mundo, em metros; `porCima` desenha sem
 * teste de profundidade — a etiqueta da unidade mora DENTRO do prisma dela e sumiria atrás da própria face.
 * `fracaoDaTela` (29/10/2026): em vez de metros, a altura como fração da TELA — na Concepção a câmera fica longe (lente
 * de 10°) e a etiqueta de 0,55 m da unidade sumia ("a cor da identificação das unidades está clara e não aparece").
 */
function RotuloDeRede({
  texto,
  cor,
  posicao,
  alturaM = 0.11,
  porCima = false,
  peso = 600,
  fracaoDaTela,
  posicaoViva,
  centro,
}: {
  texto: string;
  cor: string;
  posicao: [number, number, number];
  alturaM?: number;
  porCima?: boolean;
  peso?: number;
  fracaoDaTela?: number;
  /** A posição lida a cada quadro (o rótulo do hover da curva segue o mouse sem re-render). */
  posicaoViva?: React.MutableRefObject<THREE.Vector3>;
  /** O ponto do sprite que fica na posição (0,5/0,5 = centro); o hover desloca para o lado do cursor. */
  centro?: [number, number];
}) {
  const textura = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return null;
    const px = 44;
    const fonte = `${peso} ${px}px system-ui, sans-serif`;
    ctx.font = fonte;
    const largura = Math.ceil(ctx.measureText(texto).width) + 24;
    const altura = px + 16;
    canvas.width = largura;
    canvas.height = altura;
    ctx.font = fonte; // redimensionar o canvas apaga o estado do contexto
    ctx.fillStyle = fracaoDaTela ? '#ffffff' : 'rgba(255,255,255,0.88)';
    ctx.fillRect(0, 0, largura, altura);
    ctx.fillStyle = cor;
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, 12, altura / 2 + 2);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return { t, aspecto: largura / altura };
  }, [texto, cor, peso, fracaoDaTela]);
  useEffect(() => () => textura?.t.dispose(), [textura]);
  // Na tela: a escala acompanha a lente a cada quadro (ver `EtiquetaDeChamada`).
  const ref = useRef<THREE.Sprite>(null);
  useFrame(({ camera }) => {
    const s = ref.current;
    if (s && posicaoViva) s.position.copy(posicaoViva.current);
    if (!s || !textura || !fracaoDaTela) return;
    const k = 2 * Math.tan((((camera as THREE.PerspectiveCamera).fov ?? 45) * Math.PI) / 360);
    s.scale.set(fracaoDaTela * k * textura.aspecto, fracaoDaTela * k, 1);
  });
  if (!textura) return null;
  return (
    // Sem raycast: a etiqueta não rouba o clique da peça que está atrás dela.
    <sprite
      ref={ref}
      position={posicao}
      scale={fracaoDaTela ? undefined : [alturaM * textura.aspecto, alturaM, 1]}
      center={centro ?? [0.5, 0.5]}
      renderOrder={porCima ? 30 : 20}
      raycast={() => null}
    >
      <spriteMaterial map={textura.t} transparent depthTest={!porCima} depthWrite={false} sizeAttenuation={!fracaoDaTela} />
    </sprite>
  );
}

/**
 * A CHAMADA DA CONCEPÇÃO: caixa na cor do uso com o nome do bloco e "uso · N pav", sempre virada para a câmera e do
 * mesmo tamanho na tela (`sizeAttenuation` desligado) — no zoom de apresentação, a caixa não some nem cobre a massa.
 */
function EtiquetaDeChamada({ titulo, subtitulo, cor, posicao }: { titulo: string; subtitulo: string; cor: string; posicao: [number, number, number] }) {
  const textura = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return null;
    const fonteTitulo = '700 40px system-ui, sans-serif';
    const fonteSub = '500 28px system-ui, sans-serif';
    ctx.font = fonteTitulo;
    const lt = ctx.measureText(titulo).width;
    ctx.font = fonteSub;
    const ls = subtitulo ? ctx.measureText(subtitulo).width : 0;
    const largura = Math.ceil(Math.max(lt, ls)) + 48;
    const altura = subtitulo ? 112 : 72;
    canvas.width = largura;
    canvas.height = altura;
    ctx.fillStyle = cor;
    const r = 14;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(largura, 0, largura, altura, r);
    ctx.arcTo(largura, altura, 0, altura, r);
    ctx.arcTo(0, altura, 0, 0, r);
    ctx.arcTo(0, 0, largura, 0, r);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = fonteTitulo;
    ctx.fillText(titulo, largura / 2, subtitulo ? 40 : altura / 2 + 2);
    if (subtitulo) {
      ctx.font = fonteSub;
      ctx.fillText(subtitulo, largura / 2, 80);
    }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return { t, aspecto: largura / altura };
  }, [titulo, subtitulo, cor]);
  useEffect(() => () => textura?.t.dispose(), [textura]);
  // Sem `sizeAttenuation`, a escala do sprite vale em "tangente da lente": a fração da altura da tela é
  // escala / (2·tan(fov/2)). A lente muda (10° na Concepção, 45° nos outros): a escala acompanha a cada quadro.
  const ref = useRef<THREE.Sprite>(null);
  const fracao = subtitulo ? 0.06 : 0.04;
  useFrame(({ camera }) => {
    const s = ref.current;
    if (!s || !textura) return;
    const k = 2 * Math.tan((((camera as THREE.PerspectiveCamera).fov ?? 45) * Math.PI) / 360);
    s.scale.set(fracao * k * textura.aspecto, fracao * k, 1);
  });
  if (!textura) return null;
  return (
    <sprite ref={ref} position={posicao} renderOrder={40} raycast={() => null}>
      <spriteMaterial map={textura.t} transparent depthTest={false} depthWrite={false} sizeAttenuation={false} />
    </sprite>
  );
}

/**
 * AS ÁRVORES DA MAQUETE (25/11/2026): copa (icosaedro verde-claro) e tronco, cada um um
 * `InstancedMesh` — milhares de árvores em dois draw calls. Sem raycast: o mouse atravessa a mata
 * e chega ao relevo (o hover das curvas continua valendo).
 */
function ArvoresDaMaquete({ arvores }: { arvores: { x: number; y: number; baseY: number; alturaM: number; copaM: number }[] }) {
  const copa = useRef<THREE.InstancedMesh>(null);
  const tronco = useRef<THREE.InstancedMesh>(null);
  const geoCopa = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  const geoTronco = useMemo(() => new THREE.CylinderGeometry(0.1, 0.16, 1, 6), []);
  useEffect(
    () => () => {
      geoCopa.dispose();
      geoTronco.dispose();
    },
    [geoCopa, geoTronco],
  );
  useLayoutEffect(() => {
    const c = copa.current;
    const t = tronco.current;
    if (!c || !t) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const esc = new THREE.Vector3();
    arvores.forEach((a, i) => {
      const alturaDoTronco = Math.max(0.8, a.alturaM - a.copaM * 1.7);
      m.compose(pos.set(a.x * S, a.baseY + alturaDoTronco + a.copaM * 0.75, a.y * S), q, esc.set(a.copaM, a.copaM * 0.9, a.copaM));
      c.setMatrixAt(i, m);
      m.compose(pos.set(a.x * S, a.baseY + alturaDoTronco / 2, a.y * S), q, esc.set(1, alturaDoTronco + 0.3, 1));
      t.setMatrixAt(i, m);
    });
    c.instanceMatrix.needsUpdate = true;
    t.instanceMatrix.needsUpdate = true;
    c.computeBoundingSphere();
    t.computeBoundingSphere();
  }, [arvores]);
  if (arvores.length === 0) return null;
  return (
    <>
      <instancedMesh ref={copa} args={[geoCopa, undefined, arvores.length]} castShadow receiveShadow raycast={() => null}>
        <meshStandardMaterial color="#b5cfa8" roughness={1} flatShading />
      </instancedMesh>
      <instancedMesh ref={tronco} args={[geoTronco, undefined, arvores.length]} castShadow raycast={() => null}>
        <meshStandardMaterial color="#a8a29e" roughness={1} />
      </instancedMesh>
    </>
  );
}

function Cena({ model, levelIds, mostrarLaje, mostrarArestas, mostrarRotulosDeRede = true, mostrarTerreno, envelope, massa, rotulosDaMassa: mostrarRotulosDaMassa, pisoDaMassa, unidadeDaMassa, onPisoDaMassa, entorno, relevo, relevoChave, extrasDoRelevo, extrasChave, mapaNoRelevo, entornoDaMaquete, ocultos, coresPorUid, selecionados, onSelecionar, onAgarrar, armadura, estilo = 'SOMBREADO', sobreOPlato, materiaisPorCodigo, onPredioDoMapa, prediosDoMapaEmFoco, desenharPlato3d }: Props) {
  const niveis = model.levels.filter((l) => !levelIds || levelIds.includes(l.id));
  const idsVisiveis = new Set(niveis.map((l) => l.id));
  // CONCEPÇÃO (29/10/2026): as peças do modelo saem brancas com aresta, como na Linha oculta; a massa ganha o tom e o
  // contorno forte do uso, as chamadas e o lote em cor sólida (mais abaixo).
  const concepcao = estilo === 'CONCEPCAO';
  const linhaOculta = estilo === 'LINHA_OCULTA' || concepcao;
  const maquete = estilo === 'MAQUETE';
  /** Paredes, estrutura e massa em branco: linha oculta, concepção e maquete. */
  const branco = linhaOculta || maquete;

  // `Set` tem identidade nova a cada alternância, então a dep é o CONTEÚDO — o
  // mesmo idioma do `levelIds?.join(',')` que os memos daqui já usam.
  const chaveOcultos = ocultos ? [...ocultos].sort().join(',') : '';
  const escondida = (id: string) => !!ocultos?.has(id);

  const cliqueDe = usarCliqueDePeca(onSelecionar, selecionados, onAgarrar);
  /** Fase 3: o clique (não o arrasto de girar) num prédio do mapa, só se ele é o primeiro debaixo do ponteiro. */
  const inicioNoPredio = useRef<{ x: number; y: number } | null>(null);
  const cliqueDoPredio = (chave: string) =>
    onPredioDoMapa && !desenharPlato3d
      ? {
          onPointerDown: (e: { clientX: number; clientY: number }) => {
            inicioNoPredio.current = { x: e.clientX, y: e.clientY };
          },
          onPointerUp: (e: { clientX: number; clientY: number; object: THREE.Object3D; intersections: { object: THREE.Object3D }[]; stopPropagation: () => void }) => {
            const i = inicioNoPredio.current;
            inicioNoPredio.current = null;
            if (!ehClique(i, { x: e.clientX, y: e.clientY }) || e.intersections[0]?.object !== e.object) return;
            e.stopPropagation();
            onPredioDoMapa(chave);
          },
        }
      : null;

  const paredes = useMemo(
    () =>
      model.walls
        .filter((w) => idsVisiveis.has(w.levelId) && !escondida(w.id))
        // `flatMap`: uma parede pode virar VÁRIOS pedaços quando o concreto a
        // interrompe (ver `geometriaDaParede`).
        // O `uid` acompanha cada pedaço para o 4D poder colorir por elemento.
        // Uma parede vira VÁRIOS pedaços quando o concreto a interrompe, e todos
        // são a mesma parede — logo, a mesma cor.
        .flatMap((w) =>
          geometriaDaParede(model, w, ocultos).map((g) => ({ ...g, uid: w.uid, id: w.id, cortina: !!w.cortina })),
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, levelIds?.join(','), chaveOcultos],
  );

  const juncoes = useMemo(
    () => geometriasDasJuncoes(model, niveis, ocultos),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, levelIds?.join(','), chaveOcultos],
  );

  const lajes = useMemo(() => {
    if (!mostrarLaje) return [];
    const out: { geom: THREE.BufferGeometry; y: number }[] = [];
    for (const level of niveis) {
      for (const anel of contornoExternoDoNivel(model, level)) {
        const geom = geometriaDaLaje(anel, [...vaosDaEscadaNoPiso(model, level.id, anel), ...vaosDosAmbientesSemPisoNoPiso(model, level.id, anel)]);
        if (geom) out.push({ geom, y: level.elevationMm * S });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, levelIds?.join(','), mostrarLaje]);

  // ⚠️ ANTES de `estruturas`, que o consome. Em 05/09/2026 este bloco nasceu
  // DEPOIS dela e derrubou a vista 3D inteira: `useMemo` roda na hora, então o
  // `.map` das peças tocava uma `const` ainda na zona morta temporal —
  // "Cannot access 'furosPorLaje' before initialization", e a aba não abria.
  //
  // O compilador teria pego (TS2448), mas este arquivo está sob `@ts-nocheck`
  // pela augmentation de JSX do R3F. Quem pega é o harness — ver o cabeçalho.
  const furosPorLaje = useMemo(() => {
    const porLaje = new Map<string, { x: number; y: number }[][]>();
    for (const f of furosDaEscada(model)) {
      const lista = porLaje.get(f.structuralId) ?? [];
      lista.push(f.contorno);
      porLaje.set(f.structuralId, lista);
    }
    // NÚCLEO VERTICAL (E2.4): shaft e elevador furam a laje como a escada.
    for (const f of furosDoNucleo(model)) {
      const lista = porLaje.get(f.structuralId) ?? [];
      lista.push(f.contorno);
      porLaje.set(f.structuralId, lista);
    }
    // AMBIENTE VAZIO (0.132.0): o buraco não tem a laje do piso dele.
    for (const f of furosDosAmbientesSemPiso(model)) {
      const lista = porLaje.get(f.structuralId) ?? [];
      lista.push(f.contorno);
      porLaje.set(f.structuralId, lista);
    }
    return porLaje;
  }, [model]);

  const estruturas = useMemo(
    () =>
      (model.structures ?? [])
        // "Pisos e lajes" desligado esconde a LAJE ESTRUTURAL também (27/09/2026:
        // "botão exibir / ocultar piso e lajes nao esta funcionando" — ele só
        // mexia na laje fina do piso, e a L1 continuava lá). Só com `false`
        // explícito: quem não passa nada (harness) vê a laje.
        .filter((s) => idsVisiveis.has(s.levelId) && !escondida(s.id) && !(mostrarLaje === false && s.kind === 'LAJE'))
        .map((s) => {
          const nivel = model.levels.find((l) => l.id === s.levelId);
          const g = geometriaDaEstrutura(s, nivel?.elevationMm ?? 0, furosPorLaje.get(s.id) ?? []);
          return g ? { ...g, enterrada: s.baseMm < 0, uid: s.uid, id: s.id } : null;
        })
        .filter(Boolean),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, levelIds?.join(','), chaveOcultos, mostrarLaje],
  );

  // ─── AS BARRAS ───────────────────────────────────────────────────────────
  //
  // Duas geometrias de segmentos (longitudinal e transversal), uma cor cada,
  // montadas de uma vez: milhares de segmentos num `LineSegments` só custam
  // um draw call por cor; um `<Line>` por barra travaria a cena numa planta
  // com dezesseis pilares e quatro lajes. Peças ocultas e de pavimentos fora
  // da vista não entram — o mesmo recorte das malhas de concreto.
  const barras = useMemo(() => {
    if (!armadura) return null;
    const segs = segmentosDaArmaduraDoModelo(
      model,
      armadura.pecas,
      armadura.hipoteses,
      (s) => idsVisiveis.has(s.levelId) && !escondida(s.id),
    );
    const montar = (filtro: (papel: string) => boolean) => {
      const pos: number[] = [];
      for (const g of segs) {
        if (!filtro(g.papel)) continue;
        pos.push(g.a.x * S, g.a.z * S, g.a.y * S, g.b.x * S, g.b.z * S, g.b.y * S);
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      return geom;
    };
    return { longitudinais: montar((p) => !ehTransversal(p) && p !== 'malha'), transversais: montar((p) => ehTransversal(p) || p === 'malha') };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, armadura, levelIds?.join(','), chaveOcultos]);

  // Os furos que as escadas abrem, por laje — derivados a cada leitura, como
  // o desconto do quantitativo. Escada escondida NÃO refecha a laje: a
  // decisão de esconder é do olho, não do modelo (mesma regra do pilar que não
  // refecha a parede).
  const escadas = useMemo(
    () =>
      (model.stairs ?? [])
        .filter((e) => idsVisiveis.has(e.levelId) && !escondida(e.id))
        .map((e) => {
          const nivel = model.levels.find((l) => l.id === e.levelId);
          // A escada de acesso (0.103.0) começa na calçada, abaixo do piso quando ela está abaixo.
          const g = geometriasDaEscada(model, e, (nivel?.elevationMm ?? 0) + baseDaEscadaMm(model, e));
          // Entrega 2 (3c): o piso na cor do material do DEGRAU, espelho e lados na do ESPELHO (a rampa o ignora).
          return g ? { ...g, cores: coresDaEscada(e, materiaisPorCodigo) } : null;
        })
        .filter((g): g is NonNullable<typeof g> => g !== null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, levelIds?.join(','), chaveOcultos, materiaisPorCodigo],
  );

  const telhados = useMemo(
    () =>
      (model.roofs ?? [])
        .filter((r) => idsVisiveis.has(r.levelId) && !escondida(r.id))
        .map((r) => {
          const nivel = model.levels.find((l) => l.id === r.levelId);
          return geometriaDaAgua(r, nivel?.elevationMm ?? 0);
        })
        .filter((g): g is THREE.BufferGeometry => g !== null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, levelIds?.join(','), chaveOcultos],
  );

  /**
   * As INSTALAÇÕES — um cilindro por trecho, uma esfera por terminal.
   *
   * ⚠️ Toda a geometria sai de `utils/blueprintRede.ts`, e nada dela é
   * calculado aqui. Este arquivo está sob `@ts-nocheck`: um sinal trocado
   * nesta linha não seria acusado por nada, e o sintoma — um cano deitado ou
   * num andar errado — é plausível demais para alguém notar. Lá o compilador
   * olha e o teste alcança.
   */
  // A elétrica EMBUTIDA (25/10/2026, "Conduites descem embutidos na parede. as caixas de tomadas e interrrptores
  // tambem"): a caixa com a frente na face e a descida na face dentro da parede — `blueprintEletricaEmbutida`.
  const embutido = useMemo(() => embutimentoEletrico(model), [model]);
  // O ELETRODUTO FLEXÍVEL (25/10/2026, "o conduite e flexivel e nao deve fazer curva em 90 graus… refaça com curva
  // continuada e sem corte"): a elétrica vira um tubo por trecho, ao longo da sua parte da linha curva de caixa a caixa
  // (`blueprintEletrodutoFlexivel3D`); os que correm juntos, lado a lado. As outras redes seguem em cilindros retos.
  const caminhosEletricos = useMemo(() => {
    const ligacaoDaPeca = cotasDeLigacao(model);
    const caixas = new Set<string>();
    for (const x of model.terminais ?? []) {
      if (x.disciplina !== 'ELETRICA') continue;
      caixas.add(`${x.levelId}|${x.at.x},${x.at.y},${x.cotaMm}`);
      caixas.add(`${x.levelId}|${x.at.x},${x.at.y},${ligacaoDaPeca(x)}`);
    }
    for (const q of model.quadros ?? []) caixas.add(`${q.levelId}|${q.at.x},${q.at.y},${q.cotaMm}`);
    const elevacao = new Map(model.levels.map((l) => [l.id, l.elevationMm]));
    const eletricos = (model.trechos ?? []).filter((t) => t.disciplina === 'ELETRICA' && idsVisiveis.has(t.levelId) && !escondida(t.id));
    return caminhosDosEletrodutos(
      eletricos.map((t) => ({ id: t.id, levelId: t.levelId, a: t.a, b: t.b, cotaAMm: t.cotaAMm, cotaBMm: t.cotaBMm, bitolaMm: t.bitolaMm, circuitoIds: t.circuitoIds, segmentos: embutido.segmentos(t), elevacaoMm: elevacao.get(t.levelId) ?? 0 })),
      (levelId, x, y, cota) => caixas.has(`${levelId}|${x},${y},${cota}`),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, levelIds?.join(','), chaveOcultos, embutido]);
  const redes = useMemo(
    () =>
      (model.trechos ?? [])
        .filter((t) => idsVisiveis.has(t.levelId) && !escondida(t.id))
        // ⚠️ Um trecho vira UM OU DOIS cilindros: o eletroduto embutido não anda
        // em diagonal — sobe pela parede e corre pelo teto (ou pelo piso). O
        // "L" sai de `segmentosDoEletroduto`, que decide em qual ponta fica a
        // horizontal; aqui só se desenha o que ela devolve. Pedido de
        // 10/09/2026: "na planta 3D o eletroduto deve ser representado
        // seguindo a parede, teto ou piso".
        .flatMap((t) => {
          const nivel = model.levels.find((l) => l.id === t.levelId);
          const tubo = t.disciplina === 'ELETRICA' ? caminhosEletricos.get(t.id) : undefined;
          if (tubo && tubo.length >= 2) return [{ t, k: 'tubo', c: null, tubo }];
          // C11 (10/10/2026): a linha frigorígena em par vira DOIS cilindros (líquido e sucção) — `cilindrosDoTrecho`.
          return embutido.segmentos(t).flatMap((seg, k) =>
            cilindrosDoTrecho({ ...t, ...seg }, nivel?.elevationMm ?? 0).map((c, j) => ({ t, k: `${k}-${j}`, c, tubo: null })),
          );
        })
        .map(({ t, k, c, tubo }) => {
          if (tubo) {
            // mm do mundo [x, y, z] → o 3D [x, z, y], em metros.
            const pts = tubo.map((p) => new THREE.Vector3(p[0] * ESCALA_3D, p[2] * ESCALA_3D, p[1] * ESCALA_3D));
            // SEM CORTE: a borda aberta de um tubo encostada na do vizinho deixa um fio de luz entre os anéis (eles giram
            // diferente). Cada ponta avança 4 mm na própria direção, por dentro do vizinho — mesma cor, a emenda some.
            const avanco = 0.004;
            pts[0] = pts[0].clone().addScaledVector(pts[0].clone().sub(pts[1]).normalize(), avanco);
            const ult = pts.length - 1;
            pts[ult] = pts[ult].clone().addScaledVector(pts[ult].clone().sub(pts[ult - 1]).normalize(), avanco);
            const curva = new CurvaDoEletroduto(pts);
            return {
              chave: `${t.id}-${k}`,
              id: t.id,
              uid: t.uid,
              cor: COR_DA_DISCIPLINA[t.disciplina],
              // O mesmo piso de 15 mm de raio dos cilindros (espessura de traço, não medida).
              geom: new THREE.TubeGeometry(curva, Math.max(8, tubo.length * 2), Math.max((t.bitolaMm / 2) * ESCALA_3D, 0.015), 10, false),
              position: new THREE.Vector3(0, 0, 0),
              quaternion: new THREE.Quaternion(),
            };
          }
          // O `CylinderGeometry` nasce alinhado ao Y — daí a prumada ser o caso
          // trivial e a rotação sair de um `setFromUnitVectors` só.
          // E7.1 (05/10/2026): o duto RETANGULAR gira pela base completa (largura deitada, altura em
          // pé) — `setFromUnitVectors` deixaria o giro em torno do eixo ao acaso.
          const quaternion = c.retangular
            ? new THREE.Quaternion().setFromRotationMatrix(
                new THREE.Matrix4().makeBasis(
                  new THREE.Vector3(...c.retangular.base.x),
                  new THREE.Vector3(...c.retangular.base.y),
                  new THREE.Vector3(...c.retangular.base.z),
                ),
              )
            : new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                new THREE.Vector3(c.eixo[0], c.eixo[1], c.eixo[2]),
              );
          return {
            // A chave do React precisa distinguir os dois pedaços; o id de
            // seleção continua sendo o do TRECHO — clicar em qualquer pedaço
            // seleciona a peça inteira.
            chave: `${t.id}-${k}`,
            id: t.id,
            uid: t.uid,
            cor: COR_DA_DISCIPLINA[t.disciplina],
            // Raio mínimo de 15 mm no desenho: um eletroduto de 25 mm tem 12 mm
            // de raio e some na tela cheia. Isto é ESPESSURA DE TRAÇO, não
            // medida — o quantitativo usa a bitola de verdade.
            geom: c.retangular
              ? new THREE.BoxGeometry(c.retangular.larguraM, c.comprimentoM, c.retangular.alturaM)
              : new THREE.CylinderGeometry(
                  Math.max(c.raioM, 0.015),
                  Math.max(c.raioM, 0.015),
                  c.comprimentoM,
                  10,
                ),
            position: new THREE.Vector3(c.centro[0], c.centro[1], c.centro[2]),
            quaternion,
          };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, levelIds?.join(','), chaveOcultos, caminhosEletricos],
  );

  /**
   * Os TERMINAIS — uma CAIXA nas medidas declaradas, não mais uma esfera fixa.
   *
   * ⚠️ Caixa, e não esfera, porque é o que o IFC emite: duas formas para a mesma
   * peça fariam o 3D e o arquivo entregue discordarem sobre o que existe.
   */
  // A caixa da luz de teto NA REDE (25/10/2026, "a caixa tem 6 entradas e é por onde cada conduite chega"): desenhada na
  // cota em que a luz se liga — o nó onde os eletrodutos chegam —, e não na luminária, na face do forro.
  const ligacao = useMemo(() => cotasDeLigacao(model), [model]);
  const terminais3d = useMemo(
    () =>
      (model.terminais ?? [])
        .filter((t) => idsVisiveis.has(t.levelId) && !escondida(t.id))
        .map((t) => {
          const nivel = model.levels.find((l) => l.id === t.levelId);
          const md = medidasDoTerminal(t);
          // O ponto elétrico de parede: a caixa embutida (frente rente à face), e não centrada na face.
          const at = embutido.caixa(t) ?? t.at;
          // A luz de teto com a caixa na rede: na cota em que ela se liga (o nó da rede), e não na luminária.
          const cota = ligacao(t);
          const c = caixaDaPeca(at, cota, nivel?.elevationMm ?? 0, md);
          // A CAIXA D'ÁGUA apoia na cota (o fundo, pela ficha), sobre a laje —
          // com a cota no centro ela nascia meio enfiada na parede (print de 27/09/2026).
          const centro = centroDoTerminal3D(
            { ...t, at, cotaMm: cota },
            nivel?.elevationMm ?? 0,
            md.alturaMm,
            t.tipoHidraulico === 'RESERVATORIO' ? apoioDaCaixaDagua(model, t) : undefined,
          );
          return {
            id: t.id,
            uid: t.uid,
            cor: COR_DA_DISCIPLINA[t.disciplina],
            // CAIXA DE ESGOTO (27/09/2026): corpo e tampa na cota CERTA (fundo na
            // CI/CG, grelha na CS/ralo) — ver `blueprintIsometrico.corpoDaCaixa3D`.
            corpo: corpoDaCaixa3D(t, nivel?.elevationMm ?? 0),
            tamanho: c.tamanho,
            // E4.2: a caixa d'água cilíndrica sai cilindro (diâmetro = largura).
            cilindro: t.tipoHidraulico === 'RESERVATORIO' && t.formaReservatorio === 'CILINDRO',
            // 25/10/2026: a luz de teto é a CAIXA OCTOGONAL (os eletrodutos entram pelas laterais; a aba para o ambiente).
            octogonal: t.disciplina === 'ELETRICA' && t.tipoEletrico === 'ILUMINACAO_TETO',
            // ⚠️ O sinal do giro vem de `rotacaoY3D`, no módulo puro: aqui é
            // `@ts-nocheck` e um sinal trocado passaria sem acusação, com o
            // sintoma de uma peça virada para o lado errado — plausível demais.
            giroY: rotacaoY3D(giroDaPeca(t)),
            position: new THREE.Vector3(centro[0], centro[1], centro[2]),
          };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, levelIds?.join(','), chaveOcultos],
  );

  /**
   * As CONEXÕES e os RÓTULOS ø (27/09/2026, pedido com print de isométrico:
   * "os tubos e conexoes devem ser detalhados"). A geometria sai de
   * `utils/blueprintIsometrico.ts`; aqui só vira mesh e sprite.
   */
  const conexoes3d = useMemo(
    () =>
      // Os ocultos (camada desligada) entram: a conexão de um tubo escondido some com ele.
      pecasDasConexoes3D(model, idsVisiveis, ocultos).map((p) => ({
        ...p,
        bolsas: p.bolsas.map((b) => ({
          ...b,
          // E10.3: a bolsa do duto RETANGULAR gira pela base completa (a mesma do duto) — ver `pecasDasConexoes3D`.
          quaternion: b.retangular
            ? new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...b.retangular.base.x), new THREE.Vector3(...b.retangular.base.y), new THREE.Vector3(...b.retangular.base.z)))
            : new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(b.eixo[0], b.eixo[1], b.eixo[2])),
        })),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, levelIds?.join(','), chaveOcultos],
  );
  const rotulos3d = useMemo(
    () =>
      mostrarRotulosDeRede
        ? rotulosDaRede3D(
            model,
            idsVisiveis,
            // Parede à vista e opaca esconde o tubo embutido — e o rótulo dele junto.
            estilo === 'TRANSPARENTE' ? [] : model.walls.filter((w) => idsVisiveis.has(w.levelId) && !escondida(w.id)),
          ).filter((r) => !escondida(r.chave))
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, levelIds?.join(','), chaveOcultos, mostrarRotulosDeRede, estilo],
  );

  /**
   * Os QUADROS de distribuição.
   *
   * ⚠️ Eles simplesmente NÃO EXISTIAM no 3D — nem como marca de lugar. Quem
   * desenhava um quadro e abria a vista 3D via a instalação inteira menos a
   * peça de onde ela sai, e nada na tela dizia que faltava algo.
   */
  const quadros3d = useMemo(
    () =>
      (model.quadros ?? [])
        .filter((q) => idsVisiveis.has(q.levelId) && !escondida(q.id))
        .map((q) => {
          const nivel = model.levels.find((l) => l.id === q.levelId);
          const c = caixaDaPeca(q.at, q.cotaMm, nivel?.elevationMm ?? 0, medidasDoQuadro(q));
          return {
            id: q.id,
            uid: q.uid,
            tamanho: c.tamanho,
            giroY: rotacaoY3D(giroDaPeca(q)),
            position: new THREE.Vector3(c.centro[0], c.centro[1], c.centro[2]),
          };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, levelIds?.join(','), chaveOcultos],
  );

  /**
   * O chão: a MALHA do relevo quando há topografia, o plano chato do lote
   * quando não há.
   *
   * A malha vem pronta em números crus (`malhaDaGrade`, puro e testado fora
   * deste arquivo sem checagem): aqui é só `BufferGeometry` + índices, o mesmo
   * caminho do `ifcViewerService`. Coordenadas de mundo diretas, SEM negar `y`
   * — a rota `shapeDoAnel` + `rotateX` só vale para plano horizontal.
   */
  const usaRelevo = !!(mostrarTerreno && relevo && relevo.triangulos > 0);
  const terreno = useMemo(() => {
    if (!mostrarTerreno) return null;
    if (relevo && relevo.triangulos > 0) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(relevo.posicoes, 3));
      geom.setIndex(new THREE.BufferAttribute(relevo.indices, 1));
      geom.computeVertexNormals();
      return geom;
    }
    const t = medirTerreno(model.boundaries);
    if (!t || t.anel.length < 3) return null;
    return geometriaDoTerreno(t.anel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, mostrarTerreno, relevoChave]);

  /**
   * O MAPA SOBRE O RELEVO (12/10/2026): a coordenada de textura de cada vértice
   * da malha é a posição dele na caixa do plano (`uvNaCaixa`, testada contra a
   * matriz dos ladrilhos). No memo, e não num efeito, para o primeiro quadro já
   * sair com a UV — a geometria é deste componente.
   */
  const comMapa = useMemo(() => {
    if (!usaRelevo || !terreno || !mapaNoRelevo) return false;
    const pos = terreno.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const [u, v] = uvNaCaixa(mapaNoRelevo.plano.caixa, pos.getX(i) / S, pos.getZ(i) / S);
      uv[i * 2] = u;
      uv[i * 2 + 1] = v;
    }
    terreno.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terreno, usaRelevo, mapaNoRelevo?.chave]);
  const texturaDoMapa = useTexturaDoMapa(comMapa ? mapaNoRelevo : null);

  /**
   * O VOLUME EM CORTE da Maquete (25/11/2026): com relevo, as laterais e o fundo
   * que fecham a malha (`blocoDoTerreno`, puro e testado); sem relevo, o lote
   * vira uma placa. O topo continua sendo a malha/o lote de sempre.
   */
  const blocoDaMaquete = useMemo(() => {
    if (!maquete || !mostrarTerreno) return null;
    if (usaRelevo && relevo) {
      const b = blocoDoTerreno(relevo);
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(b.posicoes, 3));
      geom.setIndex(new THREE.BufferAttribute(b.indices, 1));
      geom.computeVertexNormals();
      return { geom, y: 0 };
    }
    const t = medirTerreno(model.boundaries);
    if (!t || t.anel.length < 3) return null;
    const geom = new THREE.ExtrudeGeometry(shapeDoAnel(t.anel), { depth: ESPESSURA_DA_PLACA_DA_MAQUETE, bevelEnabled: false });
    // A extrusão sobe em +z; girada, sobe em +y. Desce a espessura (e um fio) para o topo ficar sob o lote.
    geom.rotateX(-Math.PI / 2);
    geom.translate(0, -ESPESSURA_DA_PLACA_DA_MAQUETE - 0.005, 0);
    geom.computeVertexNormals();
    return { geom, y: COTA_TERRENO_Y };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maquete, mostrarTerreno, usaRelevo, relevoChave, model.boundaries]);
  useEffect(() => () => blocoDaMaquete?.geom.dispose(), [blocoDaMaquete]);

  /**
   * Drenagem e muros sobre o relevo (fase 8): as linhas viram `Line` (uma cor
   * para o que escoa, vermelho para o que não escoa); a face do muro vira uma
   * tira de triângulos. Tudo já em metros de mundo, vindo de
   * `blueprintTopografia3dExtras` — aqui só se monta a geometria.
   */
  const extras3d = useMemo(() => {
    if (!mostrarTerreno || !extrasDoRelevo) return null;
    const linhas = extrasDoRelevo.drenagem.map((d) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(d.posicoes, 3));
      return { id: d.id, atende: d.atende, geometria: g };
    });
    const muros = extrasDoRelevo.muros.map((m) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(m.posicoes, 3));
      g.setIndex(new THREE.BufferAttribute(m.indices, 1));
      g.computeVertexNormals();
      return { aresta: m.aresta, geometria: g };
    });
    // As curvas de nível, um LineSegments por COTA (25/11/2026, ver `curvasDeNivel3d`).
    const curvas = (extrasDoRelevo.curvas ?? []).map((c, i) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(c.posicoes, 3));
      return { chave: `${c.cotaM}-${i}`, cor: c.cor, mestra: c.mestra, geometria: g };
    });
    return { linhas, muros, curvas };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mostrarTerreno, extrasChave]);

  /**
   * HOVER DAS CURVAS (25/11/2026, o reel da Hektar: *"ao passar o mouse mostre
   * o valor de cada linha"*). O ponto do relevo sob o mouse dá a altura (Y
   * local da malha = cota − zero); a curva de cota mais próxima acende grossa
   * e escura — todas as partes da mesma cota — e o rótulo com a cota segue o
   * cursor. Estado só quando a CURVA muda; o rótulo anda por ref.
   */
  const niveisDasCurvas3d = useMemo(() => {
    const zero = extrasDoRelevo?.cotaZeroM ?? 0;
    return (extrasDoRelevo?.curvas ?? []).map((c) => c.cotaM - zero);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extrasChave]);
  const hoverDasCurvas = usaRelevo && niveisDasCurvas3d.length > 0;
  const [curvaSobOMouse, setCurvaSobOMouse] = useState<number | null>(null);
  useEffect(() => setCurvaSobOMouse(null), [extrasChave, hoverDasCurvas]);
  const posicaoDoRotuloDaCurva = useRef(new THREE.Vector3());
  const pontosDaCurvaSobOMouse = useMemo(() => {
    const c = curvaSobOMouse !== null ? extrasDoRelevo?.curvas?.[curvaSobOMouse] : undefined;
    if (!c) return null;
    const pts: [number, number, number][] = [];
    // Um pouco acima da linha fina, para a grossa não brigar com ela na profundidade.
    for (let i = 0; i + 2 < c.posicoes.length; i += 3) pts.push([c.posicoes[i], c.posicoes[i + 1] + 0.02, c.posicoes[i + 2]]);
    return pts.length >= 2 ? { pontos: pts, texto: formatarCotaM(c.cotaM) } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curvaSobOMouse, extrasChave]);
  const aoMoverNoRelevo = (e: any) => {
    // Sobre o platô ou uma alça dele, o rótulo da curva sai do caminho (25/11/2026: ele cobria as bolinhas).
    // (O evento do terreno não traz o platô nas interseções: a marca vem do próprio editor, pelo pointerover/out.)
    if (sobreOPlato?.current.mesh || sobreOPlato?.current.alca) {
      setCurvaSobOMouse(null);
      return;
    }
    // A altura no referencial da MALHA (o grupo do mundo espelha z, não y).
    const local = e.object.worldToLocal(e.point.clone());
    const n = niveisDasCurvas3d;
    const passo = n.length > 1 ? (n[n.length - 1] - n[0]) / (n.length - 1) : 1;
    const fora = local.y < n[0] - passo || local.y > n[n.length - 1] + passo;
    const i = fora ? null : nivelMaisProximo(n, local.y);
    // O rótulo mora ao lado da malha (mesmo pai): a posição vai no referencial dele.
    posicaoDoRotuloDaCurva.current.copy(e.object.parent ? e.object.parent.worldToLocal(e.point.clone()) : e.point);
    setCurvaSobOMouse((atual) => (atual === i ? atual : i));
  };
  const aoSairDoRelevo = () => setCurvaSobOMouse(null);

  /** Os prismas do envelope edificável (E3.3), já na cota de cada pavimento. */
  const prismasDoEnvelope = useMemo(() => {
    if (!envelope) return [];
    // P2.11: um prisma por PEÇA (a servidão no meio divide o envelope).
    return envelope
      .filter((p) => p.anel.length >= 3 && p.topoMm > p.baseMm)
      .flatMap((p) => (p.pecas?.length ? p.pecas : [p.anel]).map((anel, i) => {
        const geom = new THREE.ExtrudeGeometry(shapeDoAnel(anel), { depth: (p.topoMm - p.baseMm) * S, bevelEnabled: false });
        geom.rotateX(-Math.PI / 2);
        return { levelId: `${p.levelId}${i > 0 ? `-${i}` : ''}`, nome: p.nome, geom, y: p.baseMm * S, acimaDoGabarito: p.acimaDoGabarito };
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envelope]);

  /** BLOCOS DE MASSA (M1): um prisma por pavimento, na cota absoluta dele. */
  const prismasDaMassa = useMemo(() => {
    if (!massa) return [];
    return massa
      .filter((p) => p.anel.length >= 3 && p.topoMm > p.baseMm)
      .map((p) => {
        const geom = new THREE.ExtrudeGeometry(shapeDoAnel(p.anel), { depth: (p.topoMm - p.baseMm) * S, bevelEnabled: false });
        geom.rotateX(-Math.PI / 2);
        // DIVISÃO DOS PAVIMENTOS (27/10/2026): *"faça uma divisão dos pavimentos"* — a torre saía um bloco liso,
        // sem linha entre um piso e outro (o `<Edges>` não aparecia na massa). Linha comum do WebGL, como as
        // curvas de nível: o contorno de cada pavimento, e a junção de dois é a linha do piso.
        return { ...p, geom, arestas: new THREE.EdgesGeometry(geom), y: p.baseMm * S };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [massa]);
  /** NOMES DOS BLOCOS E DAS UNIDADES (28/10/2026), cada um ligado no Exibir. */
  const etiquetasDaMassa = useMemo(
    () => (massa && mostrarRotulosDaMassa ? rotulosDaMassa(massa, concepcao ? { blocos: false, unidades: mostrarRotulosDaMassa.unidades } : mostrarRotulosDaMassa) : []),
    [massa, mostrarRotulosDaMassa?.blocos, mostrarRotulosDaMassa?.unidades, concepcao],
  );
  /**
   * CONCEPÇÃO: um volume por bloco (o contorno forte é do BLOCO, não de cada pavimento), as arestas dele em pares de
   * pontos para a linha grossa, e as chamadas (caixa na cor do uso + linha tracejada) quando "Nomes dos blocos" está
   * ligado.
   */
  const blocosNaConcepcao = useMemo(() => (concepcao && massa ? blocosDaConcepcao(massa) : []), [concepcao, massa]);
  const tomDoBloco = useMemo(() => new Map(blocosNaConcepcao.map((b) => [b.id, b.corClara])), [blocosNaConcepcao]);
  const arestasDaConcepcao = useMemo(
    () =>
      blocosNaConcepcao.map((b) => {
        const geom = new THREE.ExtrudeGeometry(shapeDoAnel(b.contorno), { depth: (b.topoMm - b.baseMm) * S, bevelEnabled: false });
        geom.rotateX(-Math.PI / 2);
        geom.translate(0, b.baseMm * S, 0);
        const arestas = new THREE.EdgesGeometry(geom, 20);
        const pos = arestas.getAttribute('position');
        const pontos: [number, number, number][] = [];
        for (let i = 0; i < pos.count; i++) pontos.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
        geom.dispose();
        arestas.dispose();
        return { id: b.id, cor: b.cor, pontos };
      }),
    [blocosNaConcepcao],
  );
  const chamadas = useMemo(() => (concepcao && mostrarRotulosDaMassa?.blocos ? chamadasDaConcepcao(blocosNaConcepcao) : []), [concepcao, mostrarRotulosDaMassa?.blocos, blocosNaConcepcao]);
  const contornoDoLote = useMemo(() => {
    if (!concepcao || !mostrarTerreno) return null;
    const t = medirTerreno(model.boundaries);
    if (!t || t.anel.length < 3) return null;
    return [...t.anel, t.anel[0]].map((p) => [p.x * S, COTA_TERRENO_Y + 0.03, p.y * S] as [number, number, number]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [concepcao, mostrarTerreno, model.boundaries]);

  /** COMPONENTES (E7.1): caixas no piso do pavimento — mobiliário cinza-quente, louça branca. */
  const caixasDeComponentes = useMemo(() => {
    const out: { id: string; geom: THREE.BufferGeometry; pos: [number, number, number]; rot: number; cor: string; sugerido: boolean; modelo: ReturnType<typeof modeloDoTipo>; m: { larguraM: number; alturaM: number; profundidadeM: number } }[] = [];
    for (const c of model.componentes ?? []) {
      if (!idsVisiveis.has(c.levelId)) continue;
      if (ocultos?.has(c.id)) continue;
      // FAMÍLIAS ANINHADAS (P2.18): o conjunto é agrupamento; as caixas são as dos filhos.
      if (ehConjunto(c.tipoId)) continue;
      const nivel = model.levels.find((l) => l.id === c.levelId);
      if (!nivel) continue;
      const geom = new THREE.BoxGeometry(c.larguraMm * S, c.alturaMm * S, c.profundidadeMm * S);
      const corDaFamilia = c.familia === 'LOUCA' ? '#f8fafc' : c.familia === 'EQUIPAMENTO' ? '#cbd5e1' : c.familia === 'ARMARIO' ? '#b08968' : c.familia === 'CLIMATIZACAO' ? '#5eead4' : '#a3b18a';
      // Entrega 2 (3c): a caixa (sem modelo 3D, ou sugerida) na cor do material do CORPO, a parte principal.
      const cor = aparenciaDoMaterial(c.materiais?.CORPO, materiaisPorCodigo)?.cor ?? corDaFamilia;
      // E11.1: a base pode estar acima do piso (evaporadora, exaustor).
      // A convenção mora em `blueprint3dPecas` (Z = y do modelo, giro invertido) — a mesma das paredes.
      const { pos, rot } = pecaNoMundo(c.at, c.rotacaoGraus, c.alturaMm, c.cotaMm ?? 0, nivel.elevationMm);
      // F10: o MODELO glTF do tipo, quando há; a peça SUGERIDA (mobiliário automático) segue caixa
      // translúcida — é proposta, e o móvel "de verdade" a faria parecer decidida.
      // 0.122.0: sem `.glb`, o modelo PROCEDURAL do tipo (montado em código); sem nenhum dos dois, a caixa.
      out.push({ id: c.id, geom, pos, rot, cor, sugerido: !!c.sugerido, modelo: c.sugerido ? null : modeloDoTipo(c.tipoId), procedural: !c.sugerido && temModeloProcedural(c.tipoId), m: { larguraM: c.larguraMm * S, alturaM: c.alturaMm * S, profundidadeM: c.profundidadeMm * S }, tipoId: c.tipoId, materiais: c.materiais });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.componentes, model.levels, levelIds, ocultos, materiaisPorCodigo]);

  /** GUARDA-CORPOS (E7.3): um painel fino por trecho, na altura declarada; vidro translúcido, sugerido mais ainda. */
  const paineisDeGuardaCorpo = useMemo(() => {
    const out: { id: string; chave: string; geom: THREE.BufferGeometry; pos: [number, number, number]; rot: number; material: string; sugerido: boolean }[] = [];
    for (const g of model.guardaCorpos ?? []) {
      // Com peças (ao menos uma com tamanho), quem desenha é `pecasDeGuardaCorpo`.
      if (desenhaPorPecas(g)) continue;
      if (!idsVisiveis.has(g.levelId)) continue;
      if (ocultos?.has(g.id)) continue;
      const nivel = model.levels.find((l) => l.id === g.levelId);
      if (!nivel) continue;
      for (const painel of paineisDaPolilinha(g.pontos, g.alturaMm, nivel.elevationMm)) {
        const geom = new THREE.BoxGeometry(painel.comprimentoM, g.alturaMm * S, (g.espessuraMm ?? 50) * S);
        out.push({ id: g.id, chave: `${g.id}-${painel.trecho}`, geom, pos: painel.pos, rot: painel.rot, material: g.material, sugerido: !!g.sugerido });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.guardaCorpos, model.levels, levelIds, ocultos]);

  /**
   * GUARDA-CORPO POR PEÇAS (10/12/2026): o guarda-corpo COM lista vira uma malha por (guarda-corpo, peça) — as caixas
   * da peça unidas numa geometria só (o gradil tem centenas de balaústres) —, na cor e opacidade do material da peça.
   */
  const pecasDeGuardaCorpo = useMemo(() => {
    const out: { id: string; chave: string; geom: THREE.BufferGeometry; cor: string; opacidade: number }[] = [];
    for (const g of model.guardaCorpos ?? []) {
      if (!g.pecas || !desenhaPorPecas(g)) continue;
      if (!idsVisiveis.has(g.levelId)) continue;
      if (ocultos?.has(g.id)) continue;
      const nivel = model.levels.find((l) => l.id === g.levelId);
      if (!nivel) continue;
      const solidos = solidosDoGuardaCorpo(g, model.walls.filter((w) => w.levelId === g.levelId));
      for (const p of g.pecas) {
        const caixas = caixasDaPecaNoMundo(solidos.filter((s) => s.pecaId === p.id), nivel.elevationMm);
        if (caixas.length === 0) continue;
        const partes = caixas.map((c) => {
          const geo = new THREE.BoxGeometry(...c.dims);
          geo.rotateY(c.rot);
          geo.translate(...c.pos);
          return geo;
        });
        const geom = partes.length === 1 ? partes[0] : mergeGeometries(partes, false);
        if (partes.length > 1) partes.forEach((x) => x.dispose());
        if (!geom) continue;
        const ap = aparenciaDaPeca(p, g.material, materiaisPorCodigo);
        out.push({ id: g.id, chave: `${g.id}-${p.id}`, geom, cor: ap.cor, opacidade: g.sugerido ? Math.min(ap.opacidade, 0.45) : ap.opacidade });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.guardaCorpos, model.walls, model.levels, levelIds, ocultos, materiaisPorCodigo]);

  // MURO (0.104.0): a alvenaria e a grade por trecho cheio, a base no terreno (os portões são vãos).
  const paineisDeMuro = useMemo(() => {
    const out: { id: string; chave: string; geom: THREE.BufferGeometry; pos: [number, number, number]; rot: number; parte: 'ALVENARIA' | 'GRADE' }[] = [];
    for (const m of model.muros ?? []) {
      if (!idsVisiveis.has(m.levelId)) continue;
      if (ocultos?.has(m.id)) continue;
      for (const p of paineisDoMuro(trechosDoMuro(model, m), m)) {
        out.push({ id: m.id, chave: `${m.id}-${p.trecho}-${p.parte}`, geom: new THREE.BoxGeometry(p.comprimentoM, p.alturaM, p.espessuraM), pos: p.pos, rot: p.rot, parte: p.parte });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.muros, model.levels, levelIds, ocultos]);

  /**
   * ESQUADRIA CONFIGURÁVEL (F8, 0.98.0): o caixilho, os montantes, a travessa da bandeira e o pano de cada
   * folha (vidro; na porta, folha opaca) — `pecas3dDasFolhas`. Janela e porta de abrir sem folhas declaradas saem
   * no padrão (`comFolhasParaO3d`, 18/12/2026). Uma malha por material em cada abertura, não uma por peça: num
   * prédio são centenas de esquadrias.
   */
  const pecasDeEsquadria = useMemo(() => {
    const out: { id: string; chave: string; geom: THREE.BufferGeometry; pos: [number, number, number]; material: MaterialDaPecaDaEsquadria; cor: string; opacidade: number }[] = [];
    const paredePorId = new Map(model.walls.map((w) => [w.id, w]));
    const nivelPorId = new Map(model.levels.map((l) => [l.id, l]));
    for (const o of model.openings) {
      if (ocultos?.has(o.id) || ocultos?.has(o.wallId)) continue;
      const w = paredePorId.get(o.wallId);
      if (!w || !idsVisiveis.has(w.levelId)) continue;
      const nivel = nivelPorId.get(w.levelId);
      if (!nivel) continue;
      const pecas = pecas3dDasFolhas(comFolhasParaO3d(o), w);
      if (pecas.length === 0) continue;
      const origem = pecas[0].centro;
      const porMaterial = new Map<MaterialDaPecaDaEsquadria, THREE.BufferGeometry[]>();
      for (const p of pecas) {
        const g = new THREE.BoxGeometry(p.comprimentoMm * S, p.alturaMm * S, p.espessuraMm * S);
        g.rotateY(p.giro);
        g.translate((p.centro.x - origem.x) * S, p.centroAlturaMm * S, (p.centro.y - origem.y) * S);
        porMaterial.set(p.material, [...(porMaterial.get(p.material) ?? []), g]);
      }
      for (const [material, partes] of porMaterial) {
        const geom = partes.length === 1 ? partes[0] : mergeGeometries(partes, false);
        if (partes.length > 1) partes.forEach((x) => x.dispose());
        out.push({
          id: o.id,
          chave: `${o.id}-${material}`,
          geom,
          pos: [origem.x * S, nivel.elevationMm * S, origem.y * S],
          material,
          // Frente 3a: a aparência do material da parte; o que ele não declara, a cor fixa de sempre.
          ...corDaPeca3d(material, aparenciaDaParte(material, o.esquadria?.materiais?.[material], materiaisPorCodigo)),
        });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.openings, model.walls, model.levels, levelIds, ocultos, materiaisPorCodigo]);

  /**
   * NÚCLEOS VERTICAIS NO 3D (20/09/2026, backlog P2 — P2.6): até aqui só o furo
   * na laje aparecia. Agora o SHAFT é um prisma translúcido do piso de partida
   * ao teto do último pavimento (na cor da disciplina — verde-azulado se
   * mecânico, cinza se geral) e o ELEVADOR é a caixa translúcida + o POÇO
   * abaixo do piso de partida + a CASA DE MÁQUINAS acima do último teto (as
   * medidas da ficha) + a CABINE opaca no pavimento de partida. Translúcido e
   * com arestas: é vazio de projeto, não massa — a planta continua legível.
   */
  const prismasDeNucleo = useMemo(() => {
    const out: { id: string; chave: string; geom: THREE.BufferGeometry; y: number; cor: string; opacidade: number; arestas: string }[] = [];
    for (const n of model.nucleos ?? []) {
      const pavimentos = pavimentosDoNucleo(model, n);
      if (levelIds && !pavimentos.some((p) => levelIds.includes(p.id))) continue;
      if (ocultos?.has(n.id)) continue;
      // Os números vêm do módulo puro (`blueprintNucleo3d`); aqui só a geometria.
      for (const p of prismasDoNucleo(model, n)) {
        const geom = new THREE.ExtrudeGeometry(shapeDoAnel(p.anel), { depth: p.alturaMm * S, bevelEnabled: false });
        geom.rotateX(-Math.PI / 2);
        out.push({ id: n.id, chave: `${n.id}-${p.parte}`, geom, y: p.baseMm * S, cor: p.cor, opacidade: p.opacidade, arestas: p.arestas });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.nucleos, model.levels, levelIds, ocultos]);

  /** Os vizinhos do entorno (E5.1): prismas opacos que projetam sombra. */
  const prismasDoEntorno = useMemo(() => {
    if (!entorno) return [];
    return entorno
      .filter((p) => p.anel.length >= 3 && p.alturaMm > 0)
      .map((p) => {
        const geom = new THREE.ExtrudeGeometry(shapeDoAnel(p.anel), { depth: p.alturaMm * S, bevelEnabled: false });
        geom.rotateX(-Math.PI / 2);
        return { id: p.id, geom };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entorno]);

  /** MAQUETE (F3): os prédios do OpenStreetMap, brancos, da base no relevo até a altura deles. */
  const prismasDosPrediosDaMaquete = useMemo(() => {
    if (!maquete || !mostrarTerreno || !entornoDaMaquete) return [];
    return entornoDaMaquete.predios
      .filter((p) => p.anel.length >= 3 && p.alturaM > 0)
      .map((p) => {
        const geom = new THREE.ExtrudeGeometry(shapeDoAnel(p.anel), { depth: p.alturaM, bevelEnabled: false });
        geom.rotateX(-Math.PI / 2);
        geom.translate(0, p.baseY, 0);
        return { id: p.id, geom };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maquete, mostrarTerreno, entornoDaMaquete?.chave]);
  useEffect(() => () => prismasDosPrediosDaMaquete.forEach((p) => p.geom.dispose()), [prismasDosPrediosDaMaquete]);

  return (
    <group>
      {caixasDeComponentes.map((c) => {
        const sel = selecionados?.has(c.id) ?? false;
        const caixa = (
          <mesh geometry={c.geom} castShadow receiveShadow>
            <meshStandardMaterial color={sel ? '#2563eb' : c.cor} transparent={c.sugerido} opacity={c.sugerido ? 0.55 : 1} roughness={0.85} />
          </mesh>
        );
        return (
          <group key={`componente-${c.id}`} position={c.pos} rotation={[0, c.rot, 0]} {...cliqueDe(c.id, true)}>
            {c.modelo ? (
              <FalhaDoModelo reserva={caixa}>
                {/* Enquanto o arquivo chega, a caixa — a cena nunca fica com o buraco da peça. */}
                <Suspense fallback={<><PecaPendente />{caixa}</>}>
                  <ModeloGltf url={c.modelo.url} giroGraus={c.modelo.giroGraus} {...c.m} tipoId={c.tipoId} materiais={c.materiais} porCodigo={materiaisPorCodigo} />
                </Suspense>
                {/* Selecionado: a caixa da peça em azul translúcido por cima do móvel. */}
                {sel && (
                  <mesh geometry={c.geom}>
                    <meshBasicMaterial color="#2563eb" transparent opacity={0.28} depthWrite={false} />
                  </mesh>
                )}
              </FalhaDoModelo>
            ) : c.procedural ? (
              <FalhaDoModelo reserva={caixa}>
                <ModeloProcedural tipoId={c.tipoId} {...c.m} materiais={c.materiais} porCodigo={materiaisPorCodigo} />
                {sel && (
                  <mesh geometry={c.geom}>
                    <meshBasicMaterial color="#2563eb" transparent opacity={0.28} depthWrite={false} />
                  </mesh>
                )}
              </FalhaDoModelo>
            ) : (
              caixa
            )}
          </group>
        );
      })}
      {paineisDeGuardaCorpo.map((g) => (
        <mesh key={`guarda-corpo-${g.chave}`} geometry={g.geom} position={g.pos} rotation={[0, g.rot, 0]} castShadow receiveShadow {...cliqueDe(g.id)}>
          <meshStandardMaterial color={selecionados?.has(g.id) ? '#2563eb' : g.material === 'VIDRO' ? '#bae6fd' : g.material === 'MADEIRA' ? '#a16207' : g.material === 'ALVENARIA' ? '#e7e5e4' : '#334155'} transparent={g.material === 'VIDRO' || g.sugerido} opacity={g.sugerido ? 0.45 : g.material === 'VIDRO' ? 0.4 : 1} roughness={g.material === 'INOX' ? 0.2 : 0.7} metalness={g.material === 'INOX' || g.material === 'METALICO' ? 0.6 : 0} />
        </mesh>
      ))}
      {pecasDeGuardaCorpo.map((p) => (
        <mesh key={`guarda-corpo-peca-${p.chave}`} geometry={p.geom} castShadow={p.opacidade >= 1} receiveShadow {...cliqueDe(p.id)}>
          <meshStandardMaterial
            // A chave troca o material quando a peça passa de opaca a translúcida (o three compila `transparent`).
            key={p.opacidade < 1 ? 'translucida' : 'opaca'}
            color={selecionados?.has(p.id) ? '#2563eb' : p.cor}
            transparent={p.opacidade < 1}
            opacity={p.opacidade}
            depthWrite={p.opacidade >= 1}
            roughness={0.6}
            metalness={0.3}
          />
        </mesh>
      ))}
      {paineisDeMuro.map((m) => (
        <mesh key={`muro-${m.chave}`} geometry={m.geom} position={m.pos} rotation={[0, m.rot, 0]} castShadow receiveShadow {...cliqueDe(m.id)}>
          <meshStandardMaterial color={selecionados?.has(m.id) ? '#2563eb' : m.parte === 'GRADE' ? '#334155' : '#d6d3d1'} transparent={m.parte === 'GRADE'} opacity={m.parte === 'GRADE' ? 0.55 : 1} roughness={0.8} metalness={m.parte === 'GRADE' ? 0.5 : 0} />
        </mesh>
      ))}
      {pecasDeEsquadria.map((p) => (
        <mesh key={`esquadria-${p.chave}`} geometry={p.geom} position={p.pos} castShadow={p.material !== 'VIDRO'} receiveShadow {...cliqueDe(p.id)}>
          <meshStandardMaterial
            // A chave troca o material quando a peça passa de opaca a translúcida: o three compila `transparent` no
            // programa e o r3f não marca `needsUpdate` — sem isto, a opacidade nova do material era ignorada.
            key={p.opacidade < 1 ? 'translucida' : 'opaca'}
            color={selecionados?.has(p.id) ? (p.material === 'TRAVESSA' ? '#1e3a8a' : '#2563eb') : p.cor}
            transparent={p.opacidade < 1}
            opacity={p.opacidade}
            depthWrite={p.opacidade >= 1}
            roughness={p.material === 'CAIXILHO' || p.material === 'TRAVESSA' ? 0.4 : 0.7}
            metalness={p.material === 'CAIXILHO' || p.material === 'TRAVESSA' ? 0.5 : 0}
          />
        </mesh>
      ))}
      {prismasDeNucleo.map((p) => (
        <mesh key={`nucleo-${p.chave}`} geometry={p.geom} position={[0, p.y, 0]} {...cliqueDe(p.id)}>
          <meshStandardMaterial color={selecionados?.has(p.id) ? '#2563eb' : p.cor} transparent={p.opacidade < 1} opacity={selecionados?.has(p.id) ? Math.max(0.35, p.opacidade) : p.opacidade} depthWrite={p.opacidade >= 1} side={THREE.DoubleSide} roughness={0.8} />
          <Edges color={p.arestas} />
        </mesh>
      ))}
      {prismasDoEntorno.map((p) => {
        // Os prédios do mapa entram no entorno do sol como `mapa:<chave>` (fase 2); os declarados por divisa, não.
        const chave = p.id?.startsWith('mapa:') ? p.id.slice('mapa:'.length) : null;
        const emFoco = !!chave && !!prediosDoMapaEmFoco?.has(chave);
        return (
          <mesh key={`entorno-${p.id}`} geometry={p.geom} castShadow receiveShadow {...(chave ? cliqueDoPredio(chave) : null)}>
            <meshStandardMaterial color={emFoco ? '#f59e0b' : maquete ? '#ffffff' : '#cbd5e1'} roughness={0.9} />
            <Edges color={emFoco ? '#b45309' : maquete ? '#d6d3d1' : '#94a3b8'} />
          </mesh>
        );
      })}
      {prismasDosPrediosDaMaquete.map((p) => {
        const clique = cliqueDoPredio(p.id);
        const emFoco = !!prediosDoMapaEmFoco?.has(p.id);
        return (
          // Sem clique (ou desenhando o platô): sem raycast — o prédio do entorno não é peça do estudo, e o mouse
          // tem de chegar ao relevo.
          <mesh key={`predio-osm-${p.id}`} geometry={p.geom} castShadow receiveShadow {...(clique ?? { raycast: () => null })}>
            <meshStandardMaterial color={emFoco ? '#f59e0b' : '#ffffff'} emissive={emFoco ? '#000000' : '#ffffff'} emissiveIntensity={emFoco ? 0 : 0.2} roughness={1} />
            <Edges color={emFoco ? '#b45309' : '#d6d3d1'} />
          </mesh>
        );
      })}
      {maquete && mostrarTerreno && entornoDaMaquete && entornoDaMaquete.arvores.length > 0 && (
        <ArvoresDaMaquete key={entornoDaMaquete.chave} arvores={entornoDaMaquete.arvores} />
      )}
      {prismasDaMassa.map((p) => {
        const sel = selecionados?.has(p.id) ?? false;
        const pisoSel = sel && !!pisoDaMassa && pisoDaMassa === (p.piso ?? p.chave);
        const unidadeSel = pisoSel && !!unidadeDaMassa && unidadeDaMassa === p.unidade;
        return (
          <mesh
            key={`massa-${p.chave}`}
            geometry={p.geom}
            position={[0, p.y, 0]}
            castShadow
            receiveShadow
            {...cliqueDe(p.id, false, p.indice !== undefined && onPisoDaMassa ? () => onPisoDaMassa(p.id, p.indice!, p.unidade) : undefined)}
          >
            {/* A face recua um pouco na profundidade para a linha do piso, no mesmo plano, ganhar. */}
            {/* Na Concepção, o tom quase branco do uso e as linhas dos pavimentos mais leves; o vermelho do problema
                fica para os outros estilos (é aviso de projeto, não do cliente). */}
            <meshStandardMaterial
              color={unidadeSel ? '#f59e0b' : pisoSel ? '#1d4ed8' : sel ? '#60a5fa' : concepcao ? (tomDoBloco.get(p.id) ?? '#ffffff') : maquete ? '#ffffff' : p.problema ? '#f87171' : p.cor}
              roughness={concepcao || maquete ? 1 : 0.85}
              // Na Concepção, o volume quase branco das referências: com só a luz, o tom claro saía cinza.
              // Na Maquete, o branco do papel com um pouco de luz própria (a sombra ainda dá o volume).
              emissive={concepcao && !sel ? (tomDoBloco.get(p.id) ?? '#ffffff') : maquete && !sel ? '#ffffff' : '#000000'}
              emissiveIntensity={concepcao && !sel ? 0.55 : maquete && !sel ? 0.25 : 0}
              polygonOffset
              polygonOffsetFactor={1}
              polygonOffsetUnits={1}
            />
            <lineSegments geometry={p.arestas} raycast={() => null}>
              <lineBasicMaterial color={unidadeSel ? '#78350f' : pisoSel ? '#172554' : sel ? '#1d4ed8' : concepcao ? '#64748b' : maquete ? '#a8a29e' : p.problema ? '#b91c1c' : '#1e293b'} />
            </lineSegments>
          </mesh>
        );
      })}
      {prismasDoEnvelope.map((p) => (
        <mesh key={`env-${p.levelId}`} geometry={p.geom} position={[0, p.y, 0]} renderOrder={-1}>
          {/* Translúcido e sem escrever profundidade: é referência, não massa —
              a edificação continua legível por dentro dele. */}
          <meshStandardMaterial color={p.acimaDoGabarito ? '#dc2626' : '#d97706'} transparent opacity={p.acimaDoGabarito ? 0.12 : 0.09} depthWrite={false} side={THREE.DoubleSide} />
          <Edges color={p.acimaDoGabarito ? '#b91c1c' : '#b45309'} />
        </mesh>
      ))}
      {extras3d?.linhas.map((l) => (
        <line key={`dren-${l.id}`} geometry={l.geometria}>
          <lineBasicMaterial color={l.atende ? '#0284c7' : '#dc2626'} linewidth={2} />
        </line>
      ))}
      {/* Curvas de nível sobre o relevo: mestra opaca, as demais mais leves — o
          mesmo peso relativo da planta (a largura de linha do WebGL é 1 px). */}
      {extras3d?.curvas.map((c) => (
        <lineSegments key={`curva-${c.chave}`} geometry={c.geometria}>
          {/* Na Maquete, a cor única vira cinza-pedra; o arco-íris (curvas pela cota) fica. */}
          <lineBasicMaterial
            color={maquete && c.cor === COR_CURVA_3D ? COR_CURVA_DA_MAQUETE : c.cor}
            transparent
            opacity={maquete ? (c.mestra ? 0.9 : 0.45) : c.mestra ? 1 : 0.6}
          />
        </lineSegments>
      ))}
      {/* A curva sob o mouse: drei `Line` (Line2), porque a linha do WebGL é sempre 1 px.
          `DoubleSide` como nas outras `Line` grossas: o mundo é espelhado (scale z −1) e a face
          dos quadrinhos do Line2 vira — sem ele a linha some inteira. */}
      {hoverDasCurvas && pontosDaCurvaSobOMouse && (
        <>
          <Line
            segments
            points={pontosDaCurvaSobOMouse.pontos}
            color="#1c1917"
            lineWidth={3}
            side={THREE.DoubleSide}
            renderOrder={22}
            raycast={() => null}
          />
          <RotuloDeRede
            texto={pontosDaCurvaSobOMouse.texto}
            cor="#1c1917"
            posicao={[0, 0, 0]}
            posicaoViva={posicaoDoRotuloDaCurva}
            centro={[-0.12, -0.35]}
            porCima
            fracaoDaTela={0.03}
          />
        </>
      )}
      {extras3d?.muros.map((m) => (
        <mesh key={`muro-${m.aresta}`} geometry={m.geometria} castShadow receiveShadow>
          <meshStandardMaterial color="#6b7280" roughness={0.9} side={THREE.DoubleSide} />
          <Edges color="#1f2937" />
        </mesh>
      ))}
      {terreno && (
        // ACIMA da grade, e com folga de verdade (ver COTA_GRADE_Y).
        //
        // A primeira versão punha o lote 1 cm ABAIXO da grade, e ele
        // simplesmente não aparecia num estudo real: as coordenadas ficam a
        // dezenas de metros da origem, a câmera recua junto, e a essa distância
        // 1 cm não distingue nada no depth buffer — a grade ganhava. Num lote
        // sintético perto da origem o mesmo código desenhava certo, que é o
        // que fazia o defeito passar despercebido.
        //
        // Com RELEVO a malha já carrega a cota em Y: nada de deslocar.
        <mesh
          geometry={terreno}
          position={[0, usaRelevo ? 0 : COTA_TERRENO_Y, 0]}
          receiveShadow
          castShadow={usaRelevo}
          // Marca para o desenho do platô no 3D achar o chão sob o mouse (e só ele).
          userData={{ terrenoDoPlato: true }}
          // Sem `stopPropagation`: o hover não rouba a órbita nem o clique das peças.
          onPointerMove={hoverDasCurvas ? aoMoverNoRelevo : undefined}
          onPointerOut={hoverDasCurvas ? aoSairDoRelevo : undefined}
        >
          <meshStandardMaterial
            // Com o mapa, a textura dá a cor (branco não tinge); o `key` recria o
            // material ao ligar/desligar o mapa — trocar `map` de nulo para
            // textura num material já compilado não refaz o shader.
            key={texturaDoMapa ? 'com-mapa' : 'sem-mapa'}
            color={texturaDoMapa ? '#ffffff' : maquete ? COR_TOPO_DA_MAQUETE : concepcao ? COR_DO_LOTE_NA_CONCEPCAO : COR_DO_CHAO}
            // Na Maquete, o papel claro do vídeo: sem luz própria a encosta virada para longe do sol saía cinza.
            emissive={maquete && !texturaDoMapa ? COR_TOPO_DA_MAQUETE : '#000000'}
            emissiveIntensity={maquete && !texturaDoMapa ? 0.35 : 0}
            map={texturaDoMapa ?? null}
            roughness={1}
            side={THREE.DoubleSide}
            // Empurra o polígono para trás na resolução de profundidade sem
            // movê-lo no mundo: segura a briga com a laje do térreo, que fica
            // na cota 0 logo acima.
            polygonOffset
            polygonOffsetFactor={1}
            polygonOffsetUnits={1}
          />
          {/* Na Maquete o relevo é liso: a aresta de cada triângulo riscaria o papel. */}
          {!maquete && <Edges color="#a8a29e" />}
        </mesh>
      )}
      {blocoDaMaquete && (
        <mesh geometry={blocoDaMaquete.geom} position={[0, blocoDaMaquete.y, 0]} receiveShadow castShadow>
          <meshStandardMaterial color={COR_LATERAL_DA_MAQUETE} emissive={COR_LATERAL_DA_MAQUETE} emissiveIntensity={0.2} roughness={1} side={THREE.DoubleSide} />
        </mesh>
      )}
      {paredes.map((p, i) => (
        <mesh
          key={i}
          geometry={p.geom}
          position={p.position}
          quaternion={p.quaternion}
          castShadow
          receiveShadow
          {...cliqueDe(p.id)}
        >
          {/* Sem composição, o cinza de sempre. Com ela, a cor da função —
              a mesma paleta do canvas 2D. */}
          <meshStandardMaterial
            color={
              selecionados?.has(p.id)
                ? COR_SELECIONADA
                : branco
                  ? '#ffffff'
                  : p.cortina
                    ? '#7dd3fc'
                    : (coresPorUid?.get(p.uid) ?? ((p.funcao && aparenciaDaCamada({ itemCode: p.itemCode ?? '', funcao: p.funcao as FuncaoCamada }, materiaisPorCodigo).cor) || '#e2e8f0'))
            }
            roughness={branco ? 1 : p.cortina ? 0.15 : 0.85}
            side={THREE.DoubleSide}
            // CORTINA DE VIDRO (P2.20): translúcida em qualquer estilo — é vidro.
            transparent={estilo === 'TRANSPARENTE' || p.cortina}
            opacity={estilo === 'TRANSPARENTE' ? 0.35 : p.cortina ? 0.45 : 1}
            depthWrite={estilo !== 'TRANSPARENTE' && !p.cortina}
          />
          {(mostrarArestas || linhaOculta) && <Edges color={linhaOculta ? '#0f172a' : '#475569'} threshold={20} />}
        </mesh>
      ))}
      {/* O miolo da junção usa a MESMA cor e o mesmo material da parede sem
          composição: ele é alvenaria, não peça à parte. Sem `<Edges>`, porque
          as arestas dele coincidem com as pontas das paredes que o cercam e
          sairiam como risco duplo no canto. */}
      {juncoes.map((j, i) => (
        <mesh key={`juncao-${i}`} geometry={j.geom} position={[0, j.y, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={maquete ? '#ffffff' : '#e2e8f0'} roughness={0.85} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {lajes.map((l, i) => (
        <mesh key={`laje-${i}`} geometry={l.geom} position={[0, l.y, 0]} receiveShadow>
          <meshStandardMaterial color={maquete ? '#f5f5f4' : '#cbd5e1'} roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {/* ESTRUTURA por último: ela fica DENTRO da alvenaria quase sempre, e
          desenhada antes seria comida pela parede na resolução de profundidade.
          Cinza-concreto, mais escuro que a parede — a mesma hierarquia da planta
          baixa. A peça de fundação vem em tom terroso, porque está enterrada e
          precisa se ler como outra coisa. */}
      {estruturas.map((s, i) => (
        <mesh
          key={`estrutura-${i}`}
          geometry={s.geom}
          position={s.position}
          {...(s.quaternion ? { quaternion: s.quaternion } : {})}
          castShadow
          receiveShadow
          {...cliqueDe(s.id)}
        >
          <meshStandardMaterial
            color={
              selecionados?.has(s.id)
                ? COR_SELECIONADA
                : branco
                  ? '#ffffff'
                  : (coresPorUid?.get(s.uid) ?? (s.enterrada ? '#a8a29e' : '#94a3b8'))
            }
            roughness={0.9}
            side={THREE.DoubleSide}
            // Com a armadura ligada o concreto vira vidro fosco: as barras
            // estão DENTRO dele, e opaco ninguém as veria. `depthWrite` falso
            // para as barras de trás não sumirem atrás da face da frente.
            // O estilo TRANSPARENTE (E8.2) faz o mesmo, mais claro.
            transparent={!!armadura || estilo === 'TRANSPARENTE'}
            opacity={armadura ? 0.28 : estilo === 'TRANSPARENTE' ? 0.35 : 1}
            depthWrite={!armadura && estilo !== 'TRANSPARENTE'}
          />
          {(mostrarArestas || linhaOculta) && <Edges color={linhaOculta ? '#0f172a' : '#334155'} threshold={20} />}
        </mesh>
      ))}
      {barras && (
        <>
          <lineSegments geometry={barras.longitudinais} renderOrder={2}>
            <lineBasicMaterial color={COR_BARRA_LONGITUDINAL} />
          </lineSegments>
          <lineSegments geometry={barras.transversais} renderOrder={2}>
            <lineBasicMaterial color={COR_BARRA_TRANSVERSAL} />
          </lineSegments>
        </>
      )}
      {/* TELHADO por cima de tudo, na cor de telha cerâmica: é o que o olho
          procura primeiro numa casa vista de fora, e a cor o separa da laje
          (cinza) que às vezes fica logo abaixo dele. A malha já vem em
          coordenadas de mundo — sem `position`. */}
      {/* ESCADA E RAMPA em cinza de pedra — entre a alvenaria e o concreto, e
          distinto dos dois. A malha já vem em coordenadas de mundo. */}
      {escadas.flatMap((g, i) => [
        <mesh key={`escada-${i}-pisos`} geometry={g.pisos} castShadow receiveShadow>
          <meshStandardMaterial color={g.cores.pisos.cor} transparent={g.cores.pisos.opacidade < 1} opacity={g.cores.pisos.opacidade} roughness={0.85} side={THREE.DoubleSide} />
          {mostrarArestas && <Edges color="#334155" threshold={20} />}
        </mesh>,
        <mesh key={`escada-${i}-laterais`} geometry={g.laterais} castShadow receiveShadow>
          <meshStandardMaterial color={g.cores.laterais.cor} transparent={g.cores.laterais.opacidade < 1} opacity={g.cores.laterais.opacidade} roughness={0.85} side={THREE.DoubleSide} />
          {mostrarArestas && <Edges color="#334155" threshold={20} />}
        </mesh>,
      ])}
      {/* INSTALAÇÕES por último de todas: elas atravessam parede, laje e forro,
          e desenhadas antes seriam comidas pela alvenaria no teste de
          profundidade. A cor é a da disciplina — é o único jeito de distinguir
          quatro redes num emaranhado. */}
      {redes.map((r) => (
        <mesh
          key={`rede-${r.chave}`}
          geometry={r.geom}
          position={r.position}
          quaternion={r.quaternion}
          castShadow
          {...cliqueDe(r.id)}
        >
          <meshStandardMaterial
            color={selecionados?.has(r.id) ? COR_SELECIONADA : (coresPorUid?.get(r.uid) ?? r.cor)}
            roughness={0.5}
            metalness={0.1}
          />
        </mesh>
      ))}
      {terminais3d.map((t) =>
        t.corpo ? (
          // O grupo nasce NO CENTRO da caixa e gira em torno dele; corpo e tampa
          // vão em coordenadas relativas — girar um grupo na origem do mundo
          // levaria a caixa para longe do lugar.
          <group key={`terminal-${t.id}`} position={t.corpo.centro} rotation={[0, t.giroY, 0]} {...cliqueDe(t.id, true)}>
            <mesh castShadow>
              {t.corpo.forma === 'CILINDRO' ? (
                <cylinderGeometry args={[t.corpo.tamanho[0] / 2, t.corpo.tamanho[0] / 2, t.corpo.tamanho[1], 24]} />
              ) : (
                <boxGeometry args={t.corpo.tamanho} />
              )}
              <meshStandardMaterial
                color={selecionados?.has(t.id) ? COR_SELECIONADA : (coresPorUid?.get(t.uid) ?? '#9ca3af')}
                roughness={0.7}
              />
            </mesh>
            <mesh position={[0, t.corpo.tampa.centro[1] - t.corpo.centro[1], 0]} castShadow>
              {t.corpo.forma === 'CILINDRO' ? (
                <cylinderGeometry args={[t.corpo.tampa.tamanho[0] / 2, t.corpo.tampa.tamanho[0] / 2, t.corpo.tampa.tamanho[1], 24]} />
              ) : (
                <boxGeometry args={t.corpo.tampa.tamanho} />
              )}
              <meshStandardMaterial color="#374151" roughness={0.6} metalness={0.2} />
            </mesh>
          </group>
        ) : t.octogonal ? (
          <group key={`terminal-${t.id}`} position={t.position} rotation={[0, t.giroY, 0]} {...cliqueDe(t.id, true)}>
            <mesh castShadow>
              <cylinderGeometry args={[(CAIXA_OCTOGONAL_MM.larguraMm / 2) * ESCALA_3D, (CAIXA_OCTOGONAL_MM.larguraMm / 2) * ESCALA_3D, CAIXA_OCTOGONAL_MM.alturaMm * ESCALA_3D, 8]} />
              <meshStandardMaterial color={selecionados?.has(t.id) ? COR_SELECIONADA : (coresPorUid?.get(t.uid) ?? '#e5e7eb')} roughness={0.6} />
            </mesh>
            <mesh position={[0, (-(CAIXA_OCTOGONAL_MM.alturaMm + CAIXA_OCTOGONAL_MM.espessuraDaAbaMm) / 2) * ESCALA_3D, 0]} castShadow>
              <cylinderGeometry args={[(CAIXA_OCTOGONAL_MM.abaMm / 2) * ESCALA_3D, (CAIXA_OCTOGONAL_MM.abaMm / 2) * ESCALA_3D, CAIXA_OCTOGONAL_MM.espessuraDaAbaMm * ESCALA_3D, 8]} />
              <meshStandardMaterial color={selecionados?.has(t.id) ? COR_SELECIONADA : '#9ca3af'} roughness={0.6} />
            </mesh>
          </group>
        ) : (
          <mesh
            key={`terminal-${t.id}`}
            position={t.position}
            rotation={[0, t.giroY, 0]}
            castShadow
            {...cliqueDe(t.id, true)}
          >
            {t.cilindro ? <cylinderGeometry args={[t.tamanho[0] / 2, t.tamanho[0] / 2, t.tamanho[1], 32]} /> : <boxGeometry args={t.tamanho} />}
            <meshStandardMaterial
              color={selecionados?.has(t.id) ? COR_SELECIONADA : (coresPorUid?.get(t.uid) ?? t.cor)}
              roughness={0.4}
            />
          </mesh>
        ),
      )}
      {conexoes3d.map((p) => (
        <group key={`conexao-${p.chave}`}>
          {p.corpo && (
            <mesh position={p.corpo.centro} castShadow>
              <sphereGeometry args={[p.corpo.raioM, 16, 12]} />
              <meshStandardMaterial color={p.cor} roughness={0.45} metalness={0.1} />
            </mesh>
          )}
          {p.bolsas.map((b, i) => (
            <mesh key={i} position={b.centro} quaternion={b.quaternion} castShadow>
              {b.retangular ? <boxGeometry args={[b.retangular.larguraM, b.comprimentoM, b.retangular.alturaM]} /> : <cylinderGeometry args={[b.raioM, b.raioM, b.comprimentoM, 16]} />}
              <meshStandardMaterial color={p.cor} roughness={0.45} metalness={0.1} />
            </mesh>
          ))}
        </group>
      ))}
      {rotulos3d.map((r) => (
        <RotuloDeRede key={`rotulo-${r.chave}`} texto={r.texto} cor={r.cor} posicao={r.posicao} />
      ))}
      {etiquetasDaMassa.map((r) =>
        r.tipo === 'BLOCO' ? (
          <RotuloDeRede key={r.chave} texto={r.texto} cor="#0f172a" posicao={r.posicao} alturaM={1.1} porCima peso={700} />
        ) : (
          // Na Concepção, do tamanho da TELA e escura: de longe, a de 0,55 m em azul claro não aparecia.
          concepcao ? (
            <RotuloDeRede key={r.chave} texto={r.texto} cor="#0f172a" posicao={r.posicao} porCima peso={700} fracaoDaTela={0.024} />
          ) : (
            <RotuloDeRede key={r.chave} texto={r.texto} cor="#1e3a8a" posicao={r.posicao} alturaM={0.55} porCima />
          )
        ),
      )}
      {arestasDaConcepcao.map((a) => (
        <Line key={`contorno-${a.id}`} points={a.pontos} segments color={a.cor} lineWidth={3.2} side={THREE.DoubleSide} raycast={() => null} />
      ))}
      {chamadas.map((c) => (
        <group key={c.chave}>
          <Line points={[c.ancora, c.rotulo]} color={c.cor} lineWidth={1.4} dashed dashSize={0.6} gapSize={0.35} side={THREE.DoubleSide} raycast={() => null} />
          <EtiquetaDeChamada titulo={c.titulo} subtitulo={c.subtitulo} cor={c.cor} posicao={c.rotulo} />
        </group>
      ))}
      {contornoDoLote && <Line points={contornoDoLote} color={CONTORNO_DO_LOTE_NA_CONCEPCAO} lineWidth={2} side={THREE.DoubleSide} raycast={() => null} />}
      {quadros3d.map((q) => (
        <mesh
          key={`quadro-${q.id}`}
          position={q.position}
          rotation={[0, q.giroY, 0]}
          castShadow
          {...cliqueDe(q.id, true)}
        >
          <boxGeometry args={q.tamanho} />
          <meshStandardMaterial
            color={
              selecionados?.has(q.id)
                ? COR_SELECIONADA
                : (coresPorUid?.get(q.uid) ?? COR_DA_DISCIPLINA.ELETRICA)
            }
            roughness={0.45}
            metalness={0.15}
          />
          {mostrarArestas && <Edges color="#1e293b" threshold={20} />}
        </mesh>
      ))}
      {telhados.map((g, i) => (
        <mesh key={`telhado-${i}`} geometry={g} castShadow receiveShadow>
          <meshStandardMaterial color="#b45f3c" roughness={0.9} side={THREE.DoubleSide} />
          {mostrarArestas && <Edges color="#7c2d12" threshold={20} />}
        </mesh>
      ))}
    </group>
  );
}

/**
 * Põe a câmera onde dá para ver o que existe.
 *
 * ─── POR QUE UM COMPONENTE, E NÃO A PROP `camera` DO CANVAS ─────────────────
 *
 * `<Canvas camera={{ position }}>` só vale na MONTAGEM. Depois disso, mudar o
 * objeto não move nada — e foi por isso que importar um IFC num estudo já aberto
 * deixava a câmera parada olhando para o vazio. O botão "Centralizar" não
 * salvava: ele chamava `controls.reset()`, que devolve exatamente o
 * enquadramento inicial, o errado.
 *
 * ─── QUANDO REENQUADRA SOZINHO ──────────────────────────────────────────────
 *
 * Só quando o conteúdo SAIU do quadro (ver `saiuDoQuadro`). Reenquadrar a cada
 * mudança brigaria com quem está navegando: desenhar uma parede puxaria a
 * câmera de volta a cada clique.
 */
function Enquadrar({
  centro,
  raio,
  spread,
  alturaTopo,
  token,
  controlsRef,
}: {
  centro: [number, number, number];
  raio: [number, number, number];
  spread: number;
  alturaTopo: number;
  token: number;
  controlsRef: React.MutableRefObject<{ target?: THREE.Vector3; update?: () => void } | null>;
}) {
  const camera = useThree((e) => e.camera);
  const tamanho = useThree((e) => e.size);
  const ultima = useRef<{ centro: [number, number, number]; spread: number } | null>(null);
  const ultimoToken = useRef(-1);

  useEffect(() => {
    const pedido = token !== ultimoToken.current;
    const fugiu = saiuDoQuadro(ultima.current, {
      centro,
      raio,
      spread,
      alturaTopo,
      temConteudo: true,
    });
    if (!pedido && !fugiu) return;

    ultimoToken.current = token;
    ultima.current = { centro: [centro[0], centro[1], centro[2]], spread };

    // A distância sai da LENTE e do formato da tela, não de um múltiplo da
    // maior dimensão: numa tela larga e baixa a altura é que aperta, e o
    // palpite fixo antigo deixava o desenho ocupando pouco mais da metade da
    // largura. `size` vem do R3F e já reflete o tamanho real do canvas.
    const c = camera as THREE.PerspectiveCamera;
    const aspecto = tamanho.height > 0 ? tamanho.width / tamanho.height : 1.6;
    const d = distanciaParaCaber(raio, c.fov ?? 50, aspecto);
    camera.position.set(
      centro[0] + DIRECAO_DA_CAMERA[0] * d,
      centro[1] + DIRECAO_DA_CAMERA[1] * d,
      centro[2] + DIRECAO_DA_CAMERA[2] * d,
    );
    c.near = Math.max(0.01, d / 1000);
    c.far = d * 8 + spread * 4;
    c.updateProjectionMatrix();
    controlsRef.current?.target?.set(centro[0], centro[1], centro[2]);
    controlsRef.current?.update?.();
  }, [centro, raio, spread, alturaTopo, token, camera, tamanho, controlsRef]);

  return null;
}

/** A lente quase paralela da Concepção (vista axonométrica) e a lente de sempre. */
const FOV_DA_CONCEPCAO = 10;
const FOV_PADRAO = 45;
/** A diagonal isométrica: 45° em planta, ~35° acima do chão. */
const DIRECAO_ISOMETRICA: [number, number, number] = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)];

/**
 * A VISTA DA CONCEPÇÃO (29/10/2026): ao entrar no estilo, a lente fecha para 10° e a câmera vai para longe, na
 * diagonal isométrica — de perto da perspectiva para quase a axonometria das referências, sem trocar de câmera (o
 * Enquadrar, o ponto de vista e o Exportar imagem continuam com a mesma). Ao sair, volta para 45° na direção de
 * sempre. A órbita continua livre.
 */
function CameraDaConcepcao({
  ativo,
  centro,
  raio,
  controlsRef,
}: {
  ativo: boolean;
  centro: [number, number, number];
  raio: [number, number, number];
  controlsRef: React.MutableRefObject<{ target?: THREE.Vector3; update?: () => void } | null>;
}) {
  const camera = useThree((e) => e.camera);
  const tamanho = useThree((e) => e.size);
  const antes = useRef<boolean | null>(null);
  useEffect(() => {
    const primeira = antes.current === null;
    if (antes.current === ativo) return;
    antes.current = ativo;
    if (primeira && !ativo) return;
    const c = camera as THREE.PerspectiveCamera;
    const aspecto = tamanho.height > 0 ? tamanho.width / tamanho.height : 1.6;
    c.fov = ativo ? FOV_DA_CONCEPCAO : FOV_PADRAO;
    const dir = ativo ? DIRECAO_ISOMETRICA : DIRECAO_DA_CAMERA;
    // Na Concepção, folga para as chamadas, que ficam do lado de fora dos blocos.
    const d = distanciaParaCaber(raio, c.fov, aspecto) * (ativo ? 1.3 : 1);
    c.position.set(centro[0] + dir[0] * d, centro[1] + dir[1] * d, centro[2] + dir[2] * d);
    c.near = Math.max(0.01, d / 1000);
    c.far = d * 8;
    c.updateProjectionMatrix();
    controlsRef.current?.target?.set(centro[0], centro[1], centro[2]);
    controlsRef.current?.update?.();
  }, [ativo, centro, raio, camera, tamanho, controlsRef]);
  return null;
}

/**
 * PONTO DE VISTA (F12): leva a câmera do 3D ao olho de uma câmera SALVA, com a órbita em torno do alvo e
 * o ângulo da lente (vertical, para o formato desta tela — o horizontal é o da lente). Volta à lente
 * padrão (45°) quando a câmera salva sai. Como `Enquadrar`, é componente porque a prop `camera` do
 * Canvas só vale na montagem.
 */
function PontoDeVista({
  vista,
  controlsRef,
  fovPadrao = FOV_PADRAO,
}: {
  vista: { chave: string; posicao: [number, number, number]; alvo: [number, number, number]; focalMm: number } | null;
  controlsRef: React.MutableRefObject<{ target?: THREE.Vector3; update?: () => void } | null>;
  /** A lente sem câmera salva: 45°, ou a da Concepção — sem isso, redimensionar a tela desfazia a vista isométrica. */
  fovPadrao?: number;
}) {
  const camera = useThree((e) => e.camera);
  const tamanho = useThree((e) => e.size);
  const chave = vista?.chave ?? null;
  useEffect(() => {
    const c = camera as THREE.PerspectiveCamera;
    if (!vista) {
      if (c.fov !== fovPadrao) {
        c.fov = fovPadrao;
        c.updateProjectionMatrix();
      }
      return;
    }
    const aspecto = tamanho.height > 0 ? tamanho.width / tamanho.height : 1.6;
    // `cameraNoMundo3d` devolve o espaço do DESENHO; a câmera vive no mundo (ver `blueprint3dEspelho`).
    const olho = doDesenhoParaMundo(vista.posicao);
    const alvo = doDesenhoParaMundo(vista.alvo);
    c.position.set(olho[0], olho[1], olho[2]);
    c.fov = fovVerticalGraus(vista.focalMm, aspecto);
    c.near = 0.05;
    c.updateProjectionMatrix();
    controlsRef.current?.target?.set(alvo[0], alvo[1], alvo[2]);
    controlsRef.current?.update?.();
    // A CHAVE (e não o objeto) decide: o objeto é recriado a cada render do editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, camera, tamanho.width, tamanho.height, controlsRef, fovPadrao]);
  return null;
}

/**
 * CAPTURA (F13): publica em `alvo` a função que desenha a cena num `WebGLRenderTarget` do tamanho pedido
 * (MSAA, sRGB) com a câmera da tela — ou a lente da câmera salva, no formato da imagem — e devolve o PNG.
 * Os ajudantes (grade do chão, alça de mover, contorno da caixa de corte) saem da imagem: são marcados com
 * `userData.naoCapturar` e escondidos só durante o desenho. Imagem vazia é RECUSADA com o motivo.
 */
function Captura({ alvo }: { alvo?: React.MutableRefObject<((largura: number, altura: number, focalMm?: number) => Promise<Blob>) | null> }) {
  const gl = useThree((e) => e.gl);
  const scene = useThree((e) => e.scene);
  const camera = useThree((e) => e.camera);
  useEffect(() => {
    if (!alvo) return;
    alvo.current = async (largura: number, altura: number, focalMm?: number) => {
      const ctx = gl.getContext();
      const maximo = Math.min(gl.capabilities.maxTextureSize, ctx.getParameter(ctx.MAX_RENDERBUFFER_SIZE) as number);
      const d = dimensoesDaCaptura(largura, altura, maximo);
      const cam = (camera as THREE.PerspectiveCamera).clone();
      cam.aspect = d.largura / d.altura;
      if (focalMm) cam.fov = fovVerticalGraus(focalMm, cam.aspect);
      cam.updateProjectionMatrix();
      const escondidos: THREE.Object3D[] = [];
      scene.traverse((o) => {
        if (o.userData?.naoCapturar && o.visible) {
          o.visible = false;
          escondidos.push(o);
        }
      });
      const rt = new THREE.WebGLRenderTarget(d.largura, d.altura, { samples: 4 });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      const px = new Uint8Array(d.largura * d.altura * 4);
      try {
        gl.setRenderTarget(rt);
        gl.render(scene, cam);
        gl.readRenderTargetPixels(rt, 0, 0, d.largura, d.altura, px);
      } finally {
        gl.setRenderTarget(null);
        rt.dispose();
        for (const o of escondidos) o.visible = true;
      }
      if (fracaoComConteudo(px) < 0.01) throw new Error('A captura saiu vazia (a placa de vídeo não desenhou a cena) — tente uma resolução menor.');
      const tela = document.createElement('canvas');
      tela.width = d.largura;
      tela.height = d.altura;
      tela.getContext('2d')!.putImageData(new ImageData(inverterLinhas(px, d.largura, d.altura), d.largura, d.altura), 0, 0);
      return await new Promise<Blob>((ok, falha) => tela.toBlob((b) => (b ? ok(b) : falha(new Error('O navegador não gerou o PNG.'))), 'image/png'));
    };
    return () => {
      if (alvo) alvo.current = null;
    };
  }, [alvo, gl, scene, camera]);
  return null;
}

/**
 * ANDAR dentro do desenho — o modo walk.
 *
 * ─── POR QUE PRIMEIRA PESSOA, E NÃO SÓ "ZOOM MAIS PERTO" ────────────────────
 *
 * Orbitar responde "como é o prédio"; andar responde "como é ESTAR nele" — se o
 * corredor é estreito, se a viga passa na altura da cabeça, se a porta abre
 * contra a parede. São perguntas que o modelo já responde e a órbita não deixa
 * fazer, porque de fora nunca se está à altura do olho.
 *
 * ─── A CONTA NÃO MORA AQUI ──────────────────────────────────────────────────
 *
 * Só o gesto: teclas, quadro a quadro e a trava do ponteiro. A matemática do
 * passo está em `utils/blueprint3dWalk.ts`, porque este arquivo é `@ts-nocheck`
 * e já produziu três defeitos invisíveis nesta frente.
 *
 * ─── A ALTURA É FIXA, DE PROPÓSITO ──────────────────────────────────────────
 *
 * A câmera fica em `ALTURA_DO_OLHO_M` e o passo é sempre no plano. Olhar para
 * cima e andar não decola; olhar para o chão não enterra. É o que separa andar
 * de voar — e voar não responde nenhuma das perguntas acima.
 */
/** Ao entrar a pé, o olhar desce 15°: vê o chão perto sem perder o horizonte. */
const INCLINACAO_AO_ENTRAR_RAD = (15 * Math.PI) / 180;

function Percorrer({
  ativo,
  centro,
  alturaDoChao,
  onSair,
}: {
  ativo: boolean;
  centro: [number, number, number];
  /** Cota do chão em (x, z) de mundo; ausente = chão no zero. */
  alturaDoChao?: (x: number, z: number) => number | null;
  /**
   * O navegador destravou o ponteiro (Esc, troca de aba, clique fora).
   *
   * Sem isto o botão continuaria aceso dizendo "andando" com o mouse livre —
   * estado que mente, e o pior tipo: a pessoa vê "está no modo" e o modo não
   * responde. Quem manda aqui é o NAVEGADOR, não o nosso `useState`.
   */
  onSair: () => void;
}) {
  const camera = useThree((e) => e.camera);
  const teclas = useRef<TeclasDeAndar>({ ...SEM_TECLAS });
  const entrou = useRef(false);

  useEffect(() => {
    if (!ativo) {
      entrou.current = false;
      teclas.current = { ...SEM_TECLAS };
      return;
    }
    // Ao ENTRAR, põe a pessoa no meio do desenho, à altura do olho. Sem isto
    // ela começaria de onde a órbita estava — de fora e do alto, olhando o
    // próprio desenho de longe, que é o oposto do que o modo serve.
    if (!entrou.current) {
      entrou.current = true;
      camera.position.set(
        centro[0],
        alturaDoOlho(alturaDoChao?.(centro[0], centro[2]) ?? null),
        centro[2],
      );
      // E ajeita o olhar (fase 14): a órbita vinha olhando para BAIXO, para o
      // centro do desenho — a pé, isso é olhar para os próprios pés. Mantém a
      // direção no plano e inclina só um pouco para baixo, como quem anda num
      // terreno: com o olhar no horizonte e a lente de 45°, num lote de 7,5 m
      // a pessoa no meio não via chão nenhum (a borda fica 23° abaixo). O
      // mouse muda depois.
      const olhar = new THREE.Vector3();
      camera.getWorldDirection(olhar);
      olhar.y = 0;
      if (olhar.lengthSq() < 1e-6) olhar.set(0, 0, -1);
      olhar.normalize();
      olhar.y = -Math.tan(INCLINACAO_AO_ENTRAR_RAD);
      camera.lookAt(camera.position.clone().add(olhar));
    }

    const aoApertar = (e: KeyboardEvent) => {
      const d = direcaoDaTecla(e.code);
      if (!d) return;
      teclas.current[d] = true;
      // Evita a página rolar com as setas enquanto se anda.
      e.preventDefault();
    };
    const aoSoltar = (e: KeyboardEvent) => {
      const d = direcaoDaTecla(e.code);
      if (d) teclas.current[d] = false;
    };
    window.addEventListener('keydown', aoApertar);
    window.addEventListener('keyup', aoSoltar);
    return () => {
      window.removeEventListener('keydown', aoApertar);
      window.removeEventListener('keyup', aoSoltar);
    };
  }, [ativo, camera, centro]);

  useFrame((_, dt) => {
    if (!ativo) return;
    const olhar = new THREE.Vector3();
    camera.getWorldDirection(olhar);
    const { dx, dz } = passo(teclas.current, olhar.x, olhar.z, Math.min(dt, 0.1));
    if (dx === 0 && dz === 0) return;
    camera.position.x += dx;
    camera.position.z += dz;
    // A altura não vem do passo: vem do CHÃO sob a pessoa (1,6 m acima dele).
    // Sem relevo o chão é o zero, como sempre; com relevo, acompanha o morro.
    camera.position.y = alturaDoOlho(
      alturaDoChao?.(camera.position.x, camera.position.z) ?? null,
    );
  });

  return ativo ? <PointerLockControls onUnlock={onSair} /> : null;
}

/** Opacidade da passada em MEIO-TOM (multiplica a do material). */
const OPACIDADE_DO_MEIO_TOM = 0.18;

/**
 * CAMADAS EM MEIO-TOM (04/10/2026): o que está dentro deste grupo aparece
 * translúcido e NÃO pega clique. A cena principal esconde as peças atenuadas e
 * uma segunda `Cena` desenha só elas aqui dentro — assim nenhuma das ~20
 * famílias de malha precisa saber de meio-tom.
 *
 * Material CLONADO (nunca o original: módulo pode compartilhar material entre
 * as duas passadas), marcado em `userData` para não clonar de novo; o
 * `raycast` vazio tira a malha do clique — sem ele, o `stopPropagation` do
 * `onClick` da peça fantasma roubaria o clique da peça de trás. Confere a cada
 * quadro porque o R3F troca malha e material quando a geometria muda.
 */
/**
 * ARRASTAR A PEÇA PELO PISO (13/10/2026) — o gesto do 2D no 3D. Com `agarre`, segue
 * o ponteiro na janela: o raio da câmera corta o plano horizontal na altura do ponto
 * agarrado, e a conta (passo, trava de 90° com Shift invertendo, mundo → modelo) é
 * `deslocamentoDoArrasteNoPiso`. Soltar entrega o deslocamento do modelo; Esc cancela.
 */
function ArrastarNoPiso({
  agarre,
  ortogonal,
  onMudar,
  onSoltar,
}: {
  agarre: [number, number, number] | null;
  ortogonal: boolean;
  onMudar: (desenho: [number, number, number]) => void;
  onSoltar: (modelo: { x: number; y: number }) => void;
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  // Os callbacks mudam a cada render do pai: em ref, para o efeito não se refazer no meio do gesto.
  const cb = useRef({ onMudar, onSoltar });
  cb.current = { onMudar, onSoltar };
  useEffect(() => {
    if (!agarre) return;
    const raio = new THREE.Raycaster();
    let ultimo = { x: 0, y: 0 };
    const seguir = (e: PointerEvent) => {
      const r = gl.domElement.getBoundingClientRect();
      raio.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const p = pontoNoPlanoHorizontal(raio.ray.origin.toArray(), raio.ray.direction.toArray(), agarre[1]);
      if (!p) return;
      const d = deslocamentoDoArrasteNoPiso(agarre, p, ortogonal !== e.shiftKey);
      ultimo = d.modelo;
      cb.current.onMudar(d.desenho);
    };
    const soltar = (e: PointerEvent) => {
      seguir(e);
      cb.current.onSoltar(ultimo);
    };
    const cancelar = () => cb.current.onSoltar({ x: 0, y: 0 });
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelar();
    };
    window.addEventListener('pointermove', seguir);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', cancelar);
    window.addEventListener('keydown', tecla);
    return () => {
      window.removeEventListener('pointermove', seguir);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', cancelar);
      window.removeEventListener('keydown', tecla);
    };
  }, [agarre, ortogonal, camera, gl]);
  return null;
}

/**
 * O PLATÔ NO 3D (25/11/2026, P3): polígono azul translúcido na cota do platô, uma alça por canto e a seta da cota.
 * Mora DENTRO do grupo espelhado do desenho (as posições são as do desenho: x/1000, cota − zero, y/1000); o mouse é
 * convertido pelo `worldToLocal` do próprio grupo. A órbita sai de cena durante o gesto (como no arraste de peça).
 */
/** Diâmetro da alça do canto NA TELA (px) — o do reel: bolinha branca com aro azul, pequena. */
const ALCA_DO_CANTO_PX = 11;

/** A textura da bolinha (disco branco com aro azul), feita uma vez por cor. */
const TEXTURAS_DA_ALCA = new Map<string, THREE.CanvasTexture>();
function texturaDaAlca(fundo: string, aro: string): THREE.CanvasTexture {
  const chave = `${fundo}|${aro}`;
  const pronta = TEXTURAS_DA_ALCA.get(chave);
  if (pronta) return pronta;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(32, 32, 26, 0, Math.PI * 2);
  ctx.fillStyle = fundo;
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = aro;
  ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  TEXTURAS_DA_ALCA.set(chave, t);
  return t;
}

/**
 * A ALÇA DO CANTO (25/11/2026, pedido com o print do reel: *"veja print o tamanho e formato da bolinha. implemente
 * igual"* + *"bolinhas do mesmo tamanho na tela em qualquer zoom"*): disco branco com aro azul, SPRITE (sempre de
 * frente para a câmera — um disco girado à mão ficava de perfil dentro do grupo espelhado `scale(1,1,-1)`) e com o
 * MESMO tamanho na tela: a escala é refeita a cada quadro pela distância à câmera. A área de pegar é um sprite
 * invisível ~2× maior, para a bolinha pequena não exigir mira. `destaque` (mouse em cima, ou o lado dela sob o mouse —
 * como no reel) = azul cheio. A pega leva `userData.plato`: o hover das curvas não acende por baixo dela.
 */
function AlcaDoCanto({
  posicao,
  agarrada = false,
  destaque = false,
  onPointerDown,
  onContextMenu,
  onSobre,
}: {
  posicao: [number, number, number];
  agarrada?: boolean;
  destaque?: boolean;
  onPointerDown?: (e: any) => void;
  onContextMenu?: (e: any) => void;
  /** Mouse entrou (true) ou saiu (false) da área de pegar. */
  onSobre?: (dentro: boolean) => void;
}) {
  const desenho = useRef<THREE.Sprite>(null);
  const pega = useRef<THREE.Sprite>(null);
  const camera = useThree((s) => s.camera);
  const altura = useThree((s) => s.size.height);
  const mundo = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const d = desenho.current;
    if (!d) return;
    d.getWorldPosition(mundo);
    const lado = mundoPorPixel(camera, mundo, altura) * ALCA_DO_CANTO_PX * (64 / 61);
    d.scale.set(lado, lado, 1);
    pega.current?.scale.set(lado * 2.2, lado * 2.2, 1);
  });
  const cheia = agarrada || destaque;
  const textura = texturaDaAlca(cheia ? '#2563eb' : '#ffffff', cheia ? '#1e40af' : '#2563eb');
  const interativa = !!(onPointerDown || onContextMenu);
  return (
    <group position={posicao}>
      {interativa && (
        <sprite
          ref={pega}
          renderOrder={23}
          userData={{ plato: true }}
          onPointerDown={onPointerDown}
          onContextMenu={onContextMenu}
          onPointerOver={() => {
            document.body.style.cursor = 'grab';
            onSobre?.(true);
          }}
          onPointerOut={() => {
            document.body.style.cursor = '';
            onSobre?.(false);
          }}
        >
          <spriteMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
        </sprite>
      )}
      <sprite ref={desenho} renderOrder={24} raycast={() => null}>
        <spriteMaterial map={textura} transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </sprite>
    </group>
  );
}

/** Mundo por pixel na distância de `ponto` (câmera em perspectiva): o que mantém as alças do mesmo tamanho na tela. */
function mundoPorPixel(camera: THREE.Camera, ponto: THREE.Vector3, alturaPx: number): number {
  const dist = camera.position.distanceTo(ponto);
  const fov = (camera as THREE.PerspectiveCamera).fov ?? 45;
  return (2 * dist * Math.tan((fov * Math.PI) / 360)) / Math.max(1, alturaPx);
}

/** As texturas da pílula do lado (`=`) e do ↕ do centro, feitas uma vez por cor. */
const TEXTURAS_DO_PLATO = new Map<string, THREE.CanvasTexture>();
function texturaDoPlato(tipo: 'lado' | 'altura', cheia: boolean): THREE.CanvasTexture {
  const chave = `${tipo}|${cheia}`;
  const pronta = TEXTURAS_DO_PLATO.get(chave);
  if (pronta) return pronta;
  const fundo = cheia ? '#2563eb' : '#ffffff';
  const traco = cheia ? '#ffffff' : '#2563eb';
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  if (tipo === 'lado') {
    // Pílula com duas barras paralelas ao lado (o "=" do reel).
    c.width = 96;
    c.height = 48;
    ctx.beginPath();
    ctx.roundRect(6, 6, 84, 36, 18);
    ctx.fillStyle = fundo;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#2563eb';
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = traco;
    ctx.beginPath();
    ctx.moveTo(32, 19);
    ctx.lineTo(64, 19);
    ctx.moveTo(32, 29);
    ctx.lineTo(64, 29);
    ctx.stroke();
  } else {
    // Disco com a seta dupla ↕ (o "mover para cima e para baixo" do reel).
    c.width = c.height = 96;
    ctx.beginPath();
    ctx.arc(48, 48, 40, 0, Math.PI * 2);
    ctx.fillStyle = fundo;
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#2563eb';
    ctx.stroke();
    ctx.fillStyle = traco;
    ctx.strokeStyle = traco;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(48, 34);
    ctx.lineTo(48, 62);
    ctx.stroke();
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(48, 48 + s * 30);
      ctx.lineTo(36, 48 + s * 14);
      ctx.lineTo(60, 48 + s * 14);
      ctx.closePath();
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  TEXTURAS_DO_PLATO.set(chave, t);
  return t;
}

/**
 * A ALÇA DO MEIO DO LADO (25/11/2026, reel: o "=" no meio de cada lado arrasta o lado inteiro). Pílula de tamanho fixo
 * na tela, girada a cada quadro para ficar ao longo do lado como ele aparece na tela.
 */
function AlcaDoLado({
  a,
  b,
  destaque,
  onPointerDown,
  onSobre,
}: {
  a: [number, number, number];
  b: [number, number, number];
  destaque: boolean;
  onPointerDown: (e: any) => void;
  onSobre: (dentro: boolean) => void;
}) {
  const desenho = useRef<THREE.Sprite>(null);
  const pega = useRef<THREE.Sprite>(null);
  const material = useRef<THREE.SpriteMaterial>(null);
  const camera = useThree((s) => s.camera);
  const tamanho = useThree((s) => s.size);
  const va = useMemo(() => new THREE.Vector3(), []);
  const vb = useMemo(() => new THREE.Vector3(), []);
  const mundo = useMemo(() => new THREE.Vector3(), []);
  const meio: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  useFrame(() => {
    const d = desenho.current;
    const pai = d?.parent?.parent;
    if (!d || !pai) return;
    d.getWorldPosition(mundo);
    const px = mundoPorPixel(camera, mundo, tamanho.height);
    d.scale.set(px * 20, px * 10, 1);
    pega.current?.scale.set(px * 30, px * 22, 1);
    // O ângulo do lado NA TELA (o grupo espelha z: a conta é com os pontos já projetados).
    va.set(...a);
    vb.set(...b);
    pai.localToWorld(va).project(camera);
    pai.localToWorld(vb).project(camera);
    let ang = Math.atan2((vb.y - va.y) * tamanho.height, (vb.x - va.x) * tamanho.width);
    if (ang > Math.PI / 2) ang -= Math.PI;
    if (ang < -Math.PI / 2) ang += Math.PI;
    if (material.current) material.current.rotation = ang;
  });
  return (
    <group position={meio}>
      <sprite
        ref={pega}
        renderOrder={23}
        userData={{ plato: true }}
        onPointerDown={onPointerDown}
        onPointerOver={() => {
          document.body.style.cursor = 'grab';
          onSobre(true);
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
          onSobre(false);
        }}
      >
        <spriteMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
      </sprite>
      <sprite ref={desenho} renderOrder={24} raycast={() => null}>
        <spriteMaterial ref={material} map={texturaDoPlato('lado', destaque)} transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </sprite>
    </group>
  );
}

/** O ↕ do centro do platô (reel): arrastar para cima/baixo muda a cota. Tamanho fixo na tela. */
function AlcaDeAltura({
  posicao,
  destaque,
  onPointerDown,
  onSobre,
}: {
  posicao: [number, number, number];
  destaque: boolean;
  onPointerDown: (e: any) => void;
  onSobre: (dentro: boolean) => void;
}) {
  const desenho = useRef<THREE.Sprite>(null);
  const pega = useRef<THREE.Sprite>(null);
  const camera = useThree((s) => s.camera);
  const altura = useThree((s) => s.size.height);
  const mundo = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const d = desenho.current;
    if (!d) return;
    d.getWorldPosition(mundo);
    const px = mundoPorPixel(camera, mundo, altura);
    d.scale.set(px * 22, px * 22, 1);
    pega.current?.scale.set(px * 34, px * 34, 1);
  });
  return (
    <group position={posicao}>
      <sprite
        ref={pega}
        renderOrder={23}
        userData={{ plato: true }}
        onPointerDown={onPointerDown}
        onPointerOver={() => {
          document.body.style.cursor = 'ns-resize';
          onSobre(true);
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
          onSobre(false);
        }}
      >
        <spriteMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
      </sprite>
      <sprite ref={desenho} renderOrder={25} raycast={() => null}>
        <spriteMaterial map={texturaDoPlato('altura', destaque)} transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </sprite>
    </group>
  );
}

/**
 * DESENHAR O PLATÔ NO 3D (25/11/2026): com a ferramenta Platô, clique no TERRENO marca um canto (o ponto do relevo
 * sob o mouse, pelo `userData.terrenoDoPlato` da malha); clique no 1º canto (perto, na tela) ou duplo clique fecha;
 * Esc cancela; Shift libera a trava de 90°. Clique = aperto e soltura sem andar (andou = era órbita).
 */
function DesenhoDoPlato3d({ onAnel }: { onAnel: (anel: { x: number; y: number }[]) => void }) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const grupo = useRef<THREE.Group>(null);
  const [pontos, setPontos] = useState<{ x: number; y: number; yM: number }[]>([]);
  const [cursor, setCursor] = useState<{ x: number; y: number; yM: number } | null>(null);
  const cb = useRef(onAnel);
  cb.current = onAnel;
  const pontosRef = useRef(pontos);
  pontosRef.current = pontos;

  useEffect(() => {
    const raio = new THREE.Raycaster();
    let aperto: { x: number; y: number } | null = null;
    let quadro = 0;
    const noTerreno = (e: MouseEvent) => {
      const g = grupo.current;
      if (!g) return null;
      const r = gl.domElement.getBoundingClientRect();
      raio.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = raio.intersectObjects(scene.children, true).find((i) => i.object.userData?.terrenoDoPlato);
      if (!hit) return null;
      const local = g.worldToLocal(hit.point.clone());
      return { x: local.x * 1000, y: local.z * 1000, yM: local.y };
    };
    const comTrava = (p: { x: number; y: number; yM: number }, shift: boolean) => {
      const ultimo = pontosRef.current[pontosRef.current.length - 1];
      if (!ultimo || shift) return p;
      const t = travarOrtogonal(ultimo, p);
      return { ...p, x: t.x, y: t.y };
    };
    const naTela = (p: { x: number; y: number; yM: number }) => {
      const g = grupo.current!;
      const v = g.localToWorld(new THREE.Vector3(p.x / 1000, p.yM, p.y / 1000)).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return { x: ((v.x + 1) / 2) * r.width + r.left, y: ((1 - v.y) / 2) * r.height + r.top };
    };
    const fechar = () => {
      const lista = pontosRef.current;
      const distintos = lista.filter((p, i) => lista.findIndex((q) => Math.round(q.x) === Math.round(p.x) && Math.round(q.y) === Math.round(p.y)) === i);
      if (distintos.length >= 3) cb.current(distintos.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })));
      setPontos([]);
      setCursor(null);
    };
    const apertou = (e: PointerEvent) => {
      if (e.button === 0) aperto = { x: e.clientX, y: e.clientY };
    };
    const soltou = (e: PointerEvent) => {
      if (e.button !== 0 || !aperto) return;
      const andou = Math.hypot(e.clientX - aperto.x, e.clientY - aperto.y) > 5;
      aperto = null;
      if (andou) return;
      const lista = pontosRef.current;
      if (lista.length >= 3) {
        const primeiro = naTela(lista[0]);
        if (Math.hypot(e.clientX - primeiro.x, e.clientY - primeiro.y) < 12) {
          fechar();
          return;
        }
      }
      const p = noTerreno(e);
      if (!p) return;
      const q = comTrava(p, e.shiftKey);
      const ultimo = lista[lista.length - 1];
      if (ultimo && Math.hypot(q.x - ultimo.x, q.y - ultimo.y) < 1) return;
      setPontos([...lista, q]);
    };
    const moveu = (e: PointerEvent) => {
      if (quadro) return;
      quadro = requestAnimationFrame(() => {
        quadro = 0;
        const p = noTerreno(e);
        setCursor(p ? comTrava(p, e.shiftKey) : null);
      });
    };
    const duplo = () => fechar();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPontos([]);
        setCursor(null);
      }
    };
    const el = gl.domElement;
    el.addEventListener('pointerdown', apertou);
    el.addEventListener('pointerup', soltou);
    el.addEventListener('pointermove', moveu);
    el.addEventListener('dblclick', duplo);
    window.addEventListener('keydown', tecla);
    return () => {
      if (quadro) cancelAnimationFrame(quadro);
      el.removeEventListener('pointerdown', apertou);
      el.removeEventListener('pointerup', soltou);
      el.removeEventListener('pointermove', moveu);
      el.removeEventListener('dblclick', duplo);
      window.removeEventListener('keydown', tecla);
    };
  }, [camera, gl, scene]);

  const linha = useMemo(() => {
    const pts = [...pontos, ...(cursor ? [cursor] : []), ...(pontos.length >= 2 ? [pontos[0]] : [])];
    return pts.map((p) => [p.x / 1000, p.yM + 0.15, p.y / 1000] as [number, number, number]);
  }, [pontos, cursor]);

  return (
    <group ref={grupo} userData={{ naoCapturar: true }}>
      {linha.length >= 2 && <Line points={linha} color="#2563eb" lineWidth={2.5} side={THREE.DoubleSide} depthTest={false} renderOrder={22} raycast={() => null} />}
      {pontos.map((p, i) => (
        <AlcaDoCanto key={`novo-${i}`} posicao={[p.x / 1000, p.yM + 0.15, p.y / 1000]} />
      ))}
    </group>
  );
}

/**
 * O PLATÔ EDITÁVEL NO 3D, com os gestos do reel "Terrain Modification Tool" (25/11/2026 — pedido: *"assista este
 * video novamente e teste so o app reproduz fielmente a facilidade de uso e funcionalidades"*; aprovado: itens 1, 2,
 * 3 e 5 do teste):
 *  - canto: bolinha (arrasta o canto; trava de 90°, Shift libera — decisão do usuário: "fica livre com o shift");
 *  - LADO: a pílula "=" no meio de cada lado arrasta o lado inteiro, na perpendicular (`moverLado`);
 *  - ALTURA: o ↕ no centro do platô sobe/desce a cota, medido em PIXELS da tela (não realimenta com o platô
 *    subindo); linha guia vertical tracejada e a cota numa etiqueta AO LADO (não em cima dos cantos);
 *  - realce: o que está sob o mouse fica azul cheio (o lado acende junto com os dois cantos dele);
 *  - contorno TRACEJADO enquanto um canto ou lado é arrastado;
 *  - o hover das curvas não acende por cima do platô nem das alças (`userData.plato`, lido no `aoMoverNoRelevo`).
 * Duplo clique no platô insere canto; botão direito numa bolinha remove (pedidos anteriores, mantidos).
 */
type GestoDoPlato =
  | { tipo: 'canto'; i: number }
  | { tipo: 'lado'; i: number; inicio: { x: number; y: number } }
  | { tipo: 'altura'; y0: number; mundoPorPx: number };
type SobreNoPlato = { tipo: 'canto' | 'lado'; i: number } | { tipo: 'altura' } | null;

function EditorDoPlato3d({ plato, sobreOPlato }: { plato: NonNullable<Props['platoEditavel']>; sobreOPlato?: Props['sobreOPlato'] }) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const controles = useThree((s) => s.controls) as { enabled: boolean } | null;
  const grupo = useRef<THREE.Group>(null);
  const [gesto, setGesto] = useState<GestoDoPlato | null>(null);
  const [sobre, setSobre] = useState<SobreNoPlato>(null);
  const cb = useRef(plato);
  cb.current = plato;
  const yDe = (p: { x: number; y: number }) => plato.cotaEm(p) - plato.cotaZeroM;
  const n = plato.anel.length;

  const geometria = useMemo(() => {
    const contorno = plato.anel.map((p) => new THREE.Vector2(p.x, p.y));
    const tris = THREE.ShapeUtils.triangulateShape(contorno, []);
    const pos = new Float32Array(plato.anel.length * 3);
    plato.anel.forEach((p, i) => pos.set([p.x / 1000, yDe(p) + 0.06, p.y / 1000], i * 3));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(tris.flat());
    g.computeVertexNormals();
    return g;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plato.anel, plato.cotaM, plato.cotaZeroM]);
  useEffect(() => () => geometria.dispose(), [geometria]);

  const noPlato = (p: { x: number; y: number }, acima = 0.08) => [p.x / 1000, yDe(p) + acima, p.y / 1000] as [number, number, number];
  const contornoLinha = useMemo(
    () => [...plato.anel, plato.anel[0]].map((p) => noPlato(p)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plato.anel, plato.cotaM, plato.cotaZeroM],
  );
  const centro = useMemo(() => {
    const c = plato.anel.reduce((a, p) => ({ x: a.x + p.x / n, y: a.y + p.y / n }), { x: 0, y: 0 });
    return c;
  }, [plato.anel, n]);
  const diagonalM = useMemo(() => {
    const xs = plato.anel.map((p) => p.x);
    const ys = plato.anel.map((p) => p.y);
    return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 1000;
  }, [plato.anel]);
  const posCentro = noPlato(centro, 0.12);
  const posicaoDoRotulo = useRef(new THREE.Vector3());
  posicaoDoRotulo.current.set(...posCentro);

  /** O ponto do DESENHO (mm) onde o raio do mouse corta o plano horizontal `yDoPlano` (referencial do grupo). */
  const pontoNoPlano = (clientX: number, clientY: number, yDoPlano: number): { x: number; y: number } | null => {
    const g = grupo.current;
    if (!g) return null;
    const r = gl.domElement.getBoundingClientRect();
    const raio = new THREE.Raycaster();
    raio.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    // O plano é do DESENHO (y para cima não muda com o espelho): passa o raio para o referencial do grupo.
    const local = raio.ray.clone().applyMatrix4(new THREE.Matrix4().copy(g.matrixWorld).invert());
    const ponto = new THREE.Vector3();
    if (!local.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -yDoPlano), ponto)) return null;
    return { x: ponto.x * 1000, y: ponto.z * 1000 };
  };
  const meioDoLado = (anel: readonly { x: number; y: number }[], i: number) => {
    const a = anel[i];
    const b = anel[(i + 1) % anel.length];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  /**
   * Começa um gesto. Tudo NA HORA do aperto, não num efeito: a OrbitControls já ouviu o aperto (ver "arrastar pelo
   * piso"), e um clique rápido soltava ANTES de o efeito instalar o `pointerup` — o gesto ficava preso (contorno
   * tracejado, lado aceso e órbita desligada; portão plato.mjs, duplo clique perto de uma pílula).
   */
  const desmontarGesto = useRef<(() => void) | null>(null);
  const comecar = (e: any, g: GestoDoPlato) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (controles) controles.enabled = false;
    desmontarGesto.current?.();
    setGesto(g);
    const anelInicial = cb.current.anel;
    const cotaInicial = cb.current.cotaM;
    const cotaConfirmada = cb.current.equilibrio ? null : cotaInicial;
    const yDoPlano =
      g.tipo === 'canto'
        ? cb.current.cotaEm(anelInicial[g.i]) - cb.current.cotaZeroM
        : g.tipo === 'lado'
          ? cb.current.cotaEm(meioDoLado(anelInicial, g.i)) - cb.current.cotaZeroM
          : 0;
    let anel = anelInicial;
    let cota = cotaInicial;
    let quadro = 0;
    const seguir = (ev: PointerEvent) => {
      if (g.tipo === 'altura') {
        cota = cotaDaSeta(cotaInicial, (g.y0 - ev.clientY) * g.mundoPorPx, ev.shiftKey);
      } else {
        const p = pontoNoPlano(ev.clientX, ev.clientY, yDoPlano);
        if (!p) return;
        anel =
          g.tipo === 'canto'
            ? moverCanto(anelInicial, g.i, p, !ev.shiftKey)
            : moverLado(anelInicial, g.i, { x: p.x - g.inicio.x, y: p.y - g.inicio.y });
      }
      if (!quadro) {
        quadro = requestAnimationFrame(() => {
          quadro = 0;
          cb.current.onPrevia({ anel, cotaM: cota });
        });
      }
    };
    const desmontar = () => {
      if (quadro) cancelAnimationFrame(quadro);
      quadro = 0;
      window.removeEventListener('pointermove', seguir);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', cancelar);
      window.removeEventListener('keydown', tecla);
      if (desmontarGesto.current === desmontar) desmontarGesto.current = null;
    };
    const terminar = (confirmar: boolean) => {
      desmontar();
      setGesto(null);
      if (!confirmar) return cb.current.onPrevia(null);
      if (g.tipo === 'altura') {
        if (cota !== cotaInicial) cb.current.onConfirmar({ anel: anelInicial, cotaM: cota });
        else cb.current.onPrevia(null);
      } else if (anel !== anelInicial) cb.current.onConfirmar({ anel, cotaM: cotaConfirmada });
      else cb.current.onPrevia(null);
    };
    function soltar() {
      if (controles) controles.enabled = true;
      terminar(true);
    }
    // Esc no meio do gesto: o botão do mouse ainda está apertado — a órbita só volta quando ele for solto, senão o
    // resto do arraste giraria a câmera (portão plato.mjs).
    function cancelar() {
      window.addEventListener(
        'pointerup',
        () => {
          if (controles) controles.enabled = true;
        },
        { once: true },
      );
      terminar(false);
    }
    function tecla(ev: KeyboardEvent) {
      if (ev.key === 'Escape') cancelar();
    }
    window.addEventListener('pointermove', seguir);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', cancelar);
    window.addEventListener('keydown', tecla);
    desmontarGesto.current = desmontar;
  };
  // Saiu de cena no meio de um gesto: a órbita não pode ficar desligada.
  useEffect(
    () => () => {
      desmontarGesto.current?.();
      if (controles) controles.enabled = true;
      document.body.style.cursor = '';
    },
    [controles],
  );

  // Espião dos portões (só com `window.__depurarPlato3d`): onde cada alça está NA TELA, em px do cliente.
  useFrame(() => {
    const w = window as unknown as { __depurarPlato3d?: boolean; __platoNaTela?: unknown };
    const g = grupo.current;
    if (!w.__depurarPlato3d || !g) return;
    const r = gl.domElement.getBoundingClientRect();
    const tela = (p: [number, number, number]) => {
      const v = g.localToWorld(new THREE.Vector3(...p)).project(camera);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    w.__platoNaTela = {
      cantos: cb.current.anel.map((p) => tela(noPlato(p))),
      lados: cb.current.anel.map((_, i) => tela(noPlato(meioDoLado(cb.current.anel, i)))),
      altura: tela(posCentro),
    };
  });

  const ladoAceso = gesto?.tipo === 'lado' ? gesto.i : sobre?.tipo === 'lado' ? sobre.i : null;
  const cantoAceso = (i: number) =>
    (sobre?.tipo === 'canto' && sobre.i === i) || (ladoAceso !== null && (i === ladoAceso || i === (ladoAceso + 1) % n));
  const arrastando = gesto?.tipo === 'canto' || gesto?.tipo === 'lado';
  const mexendoNaAltura = gesto?.tipo === 'altura' || sobre?.tipo === 'altura';
  const linhaGuia = useMemo(
    () => [
      [posCentro[0], posCentro[1] - Math.max(20, diagonalM), posCentro[2]],
      [posCentro[0], posCentro[1] + Math.max(20, diagonalM), posCentro[2]],
    ] as [number, number, number][],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [posCentro[0], posCentro[1], posCentro[2], diagonalM],
  );
  const sair = (alvo: SobreNoPlato) => {
    if (sobreOPlato) sobreOPlato.current.alca = false;
    setSobre((s) => (JSON.stringify(s) === JSON.stringify(alvo) ? null : s));
  };
  const entrar = (alvo: NonNullable<SobreNoPlato>) => {
    if (sobreOPlato) sobreOPlato.current.alca = true;
    setSobre(alvo);
  };
  useEffect(
    () => () => {
      if (sobreOPlato) sobreOPlato.current = { mesh: false, alca: false };
    },
    [sobreOPlato],
  );

  return (
    <group ref={grupo} userData={{ naoCapturar: true }}>
      <mesh
        geometry={geometria}
        renderOrder={21}
        userData={{ plato: true }}
        onPointerOver={() => {
          if (sobreOPlato) sobreOPlato.current.mesh = true;
        }}
        onPointerOut={() => {
          if (sobreOPlato) sobreOPlato.current.mesh = false;
        }}
        // Duplo clique no platô: um canto novo no LADO mais próximo do clique (pedido 25/11/2026).
        onDoubleClick={(e) => {
          e.stopPropagation();
          const g = grupo.current;
          if (!g) return;
          const local = g.worldToLocal(e.point.clone());
          const novo = inserirCanto(cb.current.anel, { x: local.x * 1000, y: local.z * 1000 });
          if (novo.length !== cb.current.anel.length) cb.current.onConfirmar({ anel: novo, cotaM: cb.current.equilibrio ? null : cb.current.cotaM });
        }}
      >
        <meshBasicMaterial color="#2563eb" transparent opacity={0.35} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <Line
        key={arrastando ? 'tracejado' : 'cheio'}
        points={contornoLinha}
        color="#1d4ed8"
        lineWidth={2.5}
        dashed={arrastando}
        dashSize={Math.max(0.5, diagonalM * 0.025)}
        gapSize={Math.max(0.4, diagonalM * 0.018)}
        side={THREE.DoubleSide}
        renderOrder={22}
        raycast={() => null}
      />
      {ladoAceso !== null && (
        <Line
          points={[noPlato(plato.anel[ladoAceso], 0.1), noPlato(plato.anel[(ladoAceso + 1) % n], 0.1)]}
          color="#1d4ed8"
          lineWidth={4.5}
          side={THREE.DoubleSide}
          depthTest={false}
          renderOrder={23}
          raycast={() => null}
        />
      )}
      {mexendoNaAltura && (
        <Line points={linhaGuia} color="#ef4444" lineWidth={1.5} dashed dashSize={1.2} gapSize={0.8} transparent opacity={0.8} side={THREE.DoubleSide} depthTest={false} renderOrder={22} raycast={() => null} />
      )}
      {plato.anel.map((p, i) => (
        <AlcaDoLado
          key={`lado-${i}`}
          a={noPlato(p, 0.1)}
          b={noPlato(plato.anel[(i + 1) % n], 0.1)}
          destaque={ladoAceso === i}
          onPointerDown={(e) => {
            const inicio = pontoNoPlano(e.nativeEvent.clientX, e.nativeEvent.clientY, yDe(meioDoLado(cb.current.anel, i)));
            if (inicio) comecar(e, { tipo: 'lado', i, inicio });
          }}
          onSobre={(dentro) => (dentro ? entrar({ tipo: 'lado', i }) : sair({ tipo: 'lado', i }))}
        />
      ))}
      {plato.anel.map((p, i) => (
        <AlcaDoCanto
          key={`alca-${i}`}
          posicao={noPlato(p)}
          agarrada={gesto?.tipo === 'canto' && gesto.i === i}
          destaque={cantoAceso(i)}
          onPointerDown={(e) => comecar(e, { tipo: 'canto', i })}
          onSobre={(dentro) => (dentro ? entrar({ tipo: 'canto', i }) : sair({ tipo: 'canto', i }))}
          // Botão direito numa bolinha: tira o canto (o platô fica com pelo menos 3) — pedido 25/11/2026.
          onContextMenu={(e) => {
            e.stopPropagation();
            e.nativeEvent?.preventDefault?.();
            if (cb.current.anel.length <= 3) return;
            cb.current.onConfirmar({ anel: removerCanto(cb.current.anel, i), cotaM: cb.current.equilibrio ? null : cb.current.cotaM });
          }}
        />
      ))}
      <AlcaDeAltura
        posicao={posCentro}
        destaque={mexendoNaAltura}
        onPointerDown={(e) => {
          const g = grupo.current;
          if (!g) return;
          const mundo = g.localToWorld(new THREE.Vector3(...posCentro));
          comecar(e, { tipo: 'altura', y0: e.nativeEvent.clientY, mundoPorPx: mundoPorPixel(camera, mundo, gl.domElement.getBoundingClientRect().height) });
        }}
        onSobre={(dentro) => (dentro ? entrar({ tipo: 'altura' }) : sair({ tipo: 'altura' }))}
      />
      {/* A cota AO LADO do ↕ (como no reel), não por cima dos cantos. */}
      <RotuloDeRede
        texto={`${formatarCotaM(plato.cotaM)} m${plato.equilibrio ? ' · equilíbrio' : ''}`}
        cor="#1e3a8a"
        posicao={[0, 0, 0]}
        posicaoViva={posicaoDoRotulo}
        porCima
        fracaoDaTela={0.03}
        centro={[-0.25, 0.5]}
      />
    </group>
  );
}

function Fantasma({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    ref.current?.traverse((o) => {
      if (!o.userData.__meioTom) {
        o.raycast = () => {};
        o.castShadow = false;
        o.userData.__meioTom = true;
      }
      const atual = o.material;
      if (!atual) return;
      const lista = Array.isArray(atual) ? atual : [atual];
      if (lista.every((m) => m.userData?.__meioTom)) return;
      const novos = lista.map((m) => {
        if (m.userData?.__meioTom) return m;
        const c = m.clone();
        c.transparent = true;
        c.opacity = (m.opacity ?? 1) * OPACIDADE_DO_MEIO_TOM;
        c.depthWrite = false;
        c.userData = { ...c.userData, __meioTom: true };
        return c;
      });
      o.material = Array.isArray(atual) ? novos : novos[0];
    });
  });
  return <group ref={ref}>{children}</group>;
}

/**
 * E10.3 — a CAIXA DE CORTE: tudo o que está neste grupo é recortado pelos seis
 * planos (clipping LOCAL — `localClippingEnabled` no renderer). A grade, o
 * contorno da caixa e a alça de mover ficam FORA do grupo e não se cortam. O
 * material é conferido a cada quadro (o R3F e o meio-tom trocam material), e a
 * lista de planos é UMA só, mutada no lugar — a identidade é o que diz "já pus".
 */
function Recortado({
  caixa,
  plano = null,
  children,
}: {
  caixa: CaixaDeCorte | null;
  /** O plano de um CORTE do desenho (13/10/2026), somado aos seis da caixa. */
  plano?: { normal: [number, number, number]; constante: number } | null;
  children: React.ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  // A lista de planos é recriada quando a caixa ou o plano mudam: o material compara por
  // identidade (`clippingPlanes === alvo`) e só então se recompila.
  const alvo = useMemo<THREE.Plane[]>(() => {
    // A caixa e o plano são do espaço do desenho; o three aplica `clippingPlanes` no MUNDO, e
    // este grupo vive dentro do espelho (ver `blueprint3dEspelho`) — a normal troca o z.
    const doDesenho = [...(caixa ? planosDaCaixaDeCorte(caixa) : []), ...(plano ? [plano] : [])];
    return doDesenho.map((pl) => {
      const w = planoNoMundo(pl);
      return new THREE.Plane(new THREE.Vector3(...w.normal), w.constante);
    });
  }, [caixa, plano?.normal[0], plano?.normal[2], plano?.constante]);
  useFrame(() => {
    ref.current?.traverse((o) => {
      const atual = o.material;
      if (!atual) return;
      for (const m of Array.isArray(atual) ? atual : [atual]) {
        if (m.clippingPlanes === alvo) continue;
        m.clippingPlanes = alvo;
        m.clipShadows = true;
        m.needsUpdate = true;
      }
    });
  });
  return <group ref={ref}>{children}</group>;
}

/** E10.4b: um IFC externo pronto para o 3D — os bytes do arquivo e onde ele cai. */
export interface ReferenciaNo3D {
  chave: string;
  bytes: ArrayBuffer;
  /** Column-major 4×4 (`matrizDaReferencia`). */
  matriz: readonly number[];
  opacidade: number;
}

/**
 * E10.4b: o IFC EXTERNO no 3D. Lê pelo `carregarIfc` (o mesmo parser do
 * visualizador de IFC), põe pela matriz e some com o raycast — a referência é
 * para olhar, e um clique que a atravessa tem de pegar a peça do desenho atrás.
 */
function ReferenciaIfc({ bytes, matriz, opacidade }: ReferenciaNo3D) {
  const [grupo, setGrupo] = useState<THREE.Group | null>(null);
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    let vivo = true;
    let liberar: (() => void) | null = null;
    void import('../../services/ifcViewerService')
      .then(({ carregarIfc }) => carregarIfc(bytes, THREE))
      .then((c) => {
        if (!vivo) {
          c.liberar();
          return;
        }
        liberar = c.liberar;
        c.grupo.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.raycast = () => {};
          const mat = m.material as THREE.Material;
          mat.userData.opacidadeDoArquivo = mat.opacity;
        });
        setGrupo(c.grupo);
      })
      .catch((e) => console.warn('[referência IFC] não abriu:', e));
    return () => {
      vivo = false;
      liberar?.();
      setGrupo(null);
    };
  }, [bytes]);
  useEffect(() => {
    grupo?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.Material;
      mat.opacity = (mat.userData.opacidadeDoArquivo ?? 1) * opacidade;
      mat.transparent = mat.opacity < 1;
      mat.depthWrite = mat.opacity >= 1;
      mat.needsUpdate = true;
    });
  }, [grupo, opacidade]);
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    g.matrixAutoUpdate = false;
    g.matrix.fromArray(matriz as number[]);
    g.matrixWorldNeedsUpdate = true;
  }, [matriz, grupo]);
  if (!grupo) return null;
  return (
    <group ref={ref}>
      <primitive object={grupo} />
    </group>
  );
}

/** O contorno da caixa de corte (fora do grupo recortado). */
function ContornoDaCaixa({ caixa }: { caixa: CaixaDeCorte }) {
  const geom = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(caixa.max[0] - caixa.min[0], caixa.max[1] - caixa.min[1], caixa.max[2] - caixa.min[2])), [caixa]);
  return (
    <lineSegments geometry={geom} position={[(caixa.min[0] + caixa.max[0]) / 2, (caixa.min[1] + caixa.max[1]) / 2, (caixa.min[2] + caixa.max[2]) / 2]}>
      <lineBasicMaterial color="#2563eb" />
    </lineSegments>
  );
}

/** Todo id de peça do modelo — para a passada fantasma esconder o que NÃO está em meio-tom. */
function idsDoModelo(model: Props['model']): Set<string> {
  const ids = new Set<string>();
  for (const lista of Object.values(model)) {
    if (!Array.isArray(lista)) continue;
    for (const x of lista) if (x && typeof x === 'object' && typeof x.id === 'string') ids.add(x.id);
  }
  return ids;
}

export default function Blueprint3DViewer(props: Props) {
  const sobreOPlato = useRef({ mesh: false, alca: false });
  // Sinal de pronto (`data-3d-cena` / `data-3d-pronto` no contêiner) — escrito pelo próprio sinal, fora do React.
  const sinalRef = useRef<SinalDo3d | null>(null);
  if (!sinalRef.current) sinalRef.current = new SinalDo3d();
  const sinal = sinalRef.current;
  const ligarSinal = React.useCallback((el: HTMLDivElement | null) => sinal.ligar(el), [sinal]);
  useLayoutEffect(() => sinal.trocarCena(), [props.model, sinal]);
  /** Os créditos do canto do 3D: os da maquete (no estilo Maquete) e os do mapa colado no relevo (26/11/2026). */
  const creditosDo3d = [
    ...(props.estilo === 'MAQUETE' ? (props.notasDaMaquete ?? []) : []),
    ...new Set((props.mapaNoRelevo?.plano.camadas ?? []).map((c) => FONTE_DO_MAPA[c.fonte].atribuicaoTexto)),
  ];
  const controlsRef = useRef<{ target?: THREE.Vector3; update?: () => void } | null>(null);
  const { model, mostrarTerreno, relevo, relevoChave, alturaDoChao, onToggleFullscreen, isFullscreen = false } = props;

  // A conta vive em `utils/blueprint3dEnquadramento.ts`: pura, verificada pelo
  // compilador e coberta por teste. Ela morava AQUI DENTRO, sob `@ts-nocheck`, e
  // foi assim que ficou incompleta — ignorando estrutura e escada — sem que nada
  // acusasse, até a importação de IFC trazer um estudo só com estrutura.
  // 12/10/2026: o ENVELOPE também entra — vem de fora do modelo, como o relevo,
  // e sem ele um estudo só com lote enquadrava a cena vazia (ver a função).
  const { centro, raio, spread, alturaTopo } = useMemo(
    () =>
      enquadramentoDoModelo(
        model,
        !!mostrarTerreno,
        // Na Maquete o bloco desce abaixo do relevo: o enquadramento vai até o fundo dele.
        mostrarTerreno && relevo
          ? props.estilo === 'MAQUETE'
            ? { ...relevo, minY: relevo.minY - espessuraDoBloco(relevo) }
            : relevo
          : null,
        props.envelope ?? null,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, mostrarTerreno, relevoChave, props.envelope],
  );
  /**
   * SEM ESPELHO (12/10/2026): o enquadramento é do espaço do DESENHO (norte em
   * +Z); a cena entra num grupo espelhado e câmera, órbita, luzes, grade e o
   * percorrer vivem no MUNDO (norte em −Z) — recebem este centro. Ver
   * `utils/blueprint3dEspelho.ts`.
   */
  const centroNoMundo = useMemo(() => doDesenhoParaMundo(centro), [centro]);
  /** O chão do percorrer é consultado no espaço do desenho: o z da câmera volta trocado. */
  const alturaDoChaoNoMundo = useMemo(
    () => (alturaDoChao ? (x: number, z: number) => alturaDoChao(x, -z) : undefined),
    [alturaDoChao],
  );

  // A grade do chão desce para baixo do ponto mais baixo do relevo: fixa em
  // −14 cm, ela cortaria um terreno que desce 2 m abaixo do piso.
  const cotaDaGrade =
    mostrarTerreno && relevo ? Math.min(COTA_GRADE_Y, relevo.minY - 0.14) : COTA_GRADE_Y;

  // A conta vive em `utils/blueprint3dEnquadramento.ts` — pura e coberta por
  // teste. Aqui dentro, sob `@ts-nocheck`, ela seria invisível ao compilador,
  // que é como o enquadramento chegou a ignorar duas famílias inteiras.
  const { passo: passoDaGrade, alcance: alcanceDaGrade } = gradeDaCena(spread);
  const sombra = sombraDaCena(spread);
  const solDaLuz = props.estilo === 'CONCEPCAO' ? null : props.sol;

  /** Sobe a cada clique em "Centralizar" — é o que reenquadra sob demanda. */
  const [tokenDeEnquadrar, setTokenDeEnquadrar] = useState(0);
  /** Modo de percorrer o desenho a pé. Ver `Percorrer`. */
  const [andando, setAndando] = useState(false);
  /** E10.3: a caixa de corte (null = sem corte). Nasce do enquadramento; "Centralizar" não mexe nela. */
  const [caixa, setCaixa] = useState<CaixaDeCorte | null>(props.caixaDeCorteInicial ?? null);
  const ajustarCaixa = (eixo: 0 | 1 | 2, lado: 'min' | 'max', v: number) =>
    setCaixa((c) => {
      if (!c) return c;
      const n = { min: [...c.min] as [number, number, number], max: [...c.max] as [number, number, number] };
      n[lado][eixo] = v;
      return limitarCaixa(n);
    });
  const limites = useMemo(() => caixaInicial({ centro, raio }, 1), [centro, raio]);
  /** E10.3: mover no 3D — a alça aparece com seleção e `onMover`; a prévia só durante o arraste. */
  const { onMover, onElevar, selecionados } = props;
  const alca = useMemo(() => (onMover && selecionados && selecionados.size > 0 ? pontoDaAlca(model, [...selecionados]) : null), [onMover, selecionados, model]);
  const [arrastando, setArrastando] = useState(false);
  const [chaveDaAlca, setChaveDaAlca] = useState(0);
  const deslocamentoRef = useRef<[number, number, number]>([0, 0, 0]);
  /** Arrastar a peça pelo piso (13/10/2026): o ponto agarrado (mundo) e a prévia (desenho). */
  const [agarre, setAgarre] = useState<[number, number, number] | null>(null);
  const [previaNoPiso, setPreviaNoPiso] = useState<[number, number, number]>([0, 0, 0]);
  const agarrar = onMover && !andando
    ? (p: [number, number, number]) => {
        // A órbita já recebeu o aperto (ouve o canvas antes do R3F): desligada aqui, ela ignora o
        // resto do gesto; o `pointerup` dela não depende do `enabled` e a solta normalmente.
        if (controlsRef.current) controlsRef.current.enabled = false;
        setPreviaNoPiso([0, 0, 0]);
        setAgarre(p);
      }
    : undefined;
  const soltarDoPiso = (m: { x: number; y: number }) => {
    if (controlsRef.current) controlsRef.current.enabled = true;
    setAgarre(null);
    if (m.x || m.y) onMover?.(m);
  };
  /** A prévia translúcida da seleção (só ela), no espaço do desenho — a da alça e a do piso. */
  const previaDaSelecao = () => (
    <Fantasma>
      <Cena
        {...props}
        ocultos={(() => {
          const o = new Set(idsDoModelo(props.model));
          for (const id of selecionados ?? []) o.delete(id);
          return o;
        })()}
        mostrarRotulosDeRede={false}
        selecionados={undefined}
        onSelecionar={undefined}
        onPredioDoMapa={undefined}
        armadura={undefined}
        mostrarTerreno={false}
        envelope={undefined}
        massa={undefined}
        entorno={undefined}
      />
    </Fantasma>
  );

  return (
    <div ref={ligarSinal} className="relative h-full w-full overflow-hidden bg-slate-50">
      <div className={`absolute right-4 top-4 z-10 flex flex-col gap-2${props.semControles ? ' hidden' : ''}`}>
        <div className="flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
          <button
            onClick={() => setTokenDeEnquadrar((t) => t + 1)}
            className="rounded p-1.5 pointer-coarse:p-2 text-slate-600 transition-colors hover:bg-slate-100"
            title="Centralizar"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setAndando((v) => !v)}
            className={`ml-1 rounded border-l border-slate-100 p-1.5 pointer-coarse:p-2 pl-2 transition-colors hover:bg-slate-100 ${
              andando ? 'text-blue-700' : 'text-slate-600'
            }`}
            title={
              andando
                ? 'Sair de percorrer (Esc)'
                : 'Percorrer a pé — clique na cena e use WASD ou as setas'
            }
          >
            <Footprints className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCaixa((c) => (c ? null : caixaInicial({ centro, raio }, 0.3)))}
            className={`ml-1 rounded border-l border-slate-100 p-1.5 pointer-coarse:p-2 pl-2 transition-colors hover:bg-slate-100 ${caixa ? 'text-blue-700' : 'text-slate-600'}`}
            title={caixa ? 'Tirar a caixa de corte' : 'Caixa de corte — recorta o 3D por seis planos'}
            aria-pressed={!!caixa}
          >
            <BoxSelect className="h-4 w-4" />
          </button>
          {onToggleFullscreen && (
            <button
              onClick={onToggleFullscreen}
              className="ml-1 rounded border-l border-slate-100 p-1.5 pointer-coarse:p-2 pl-2 text-slate-600 transition-colors hover:bg-slate-100"
              title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      {props.planoDeCorte && (
        <div className="absolute left-4 top-4 z-10 inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white/95 px-3 py-1.5 text-xs text-slate-700 shadow-sm" data-testid="corte-no-3d">
          <span className="font-semibold text-blue-700">{props.rotuloDoCorte ?? 'Corte'} no 3D</span>
          <span className="text-slate-400">— só o que fica atrás da linha</span>
          {props.onSairDoCorte && (
            <button type="button" onClick={props.onSairDoCorte} className="rounded border border-slate-300 px-2 py-0.5 text-slate-600 transition-colors hover:bg-slate-50">
              Ver tudo
            </button>
          )}
        </div>
      )}

      {caixa && (
        <div className={`absolute right-4 top-16 z-10 w-56 rounded-lg border border-slate-200 bg-white p-2 text-[11px] text-slate-600 shadow-sm${props.semControles ? ' hidden' : ''}`} data-testid="caixa-de-corte">
          <p className="mb-1 font-semibold text-slate-700">Caixa de corte</p>
          {([['Leste–oeste (X)', 0], ['Altura (Y)', 1], ['Norte–sul (Z)', 2]] as const).map(([rotulo, eixo]) => (
            <div key={eixo} className="mb-1">
              <span>{rotulo}</span>
              {(['min', 'max'] as const).map((lado) => (
                <input
                  key={lado}
                  type="range"
                  min={limites.min[eixo]}
                  max={limites.max[eixo]}
                  step={0.05}
                  value={caixa[lado][eixo]}
                  onChange={(e) => ajustarCaixa(eixo, lado, Number(e.target.value))}
                  aria-label={`${rotulo} ${lado === 'min' ? 'início' : 'fim'}`}
                  className="block w-full"
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {creditosDo3d.length > 0 && (
        // Créditos das fontes (exigidos pelas licenças) e o motivo quando algo não veio. Embaixo à
        // esquerda, ACIMA da linha da dica: em cima à esquerda mora a barra de captura da aba 3D
        // ("HD 1920 × 1080 / Exportar imagem") e a nota a cobria (print do usuário, 25/11/2026);
        // à direita ficam os botões.
        // 26/11/2026: na mesma caixa, os créditos do MAPA colado no relevo (ruas, relevo, satélite da Esri).
        <div className="pointer-events-none absolute bottom-16 left-2 z-10 max-w-[55%] space-y-0.5 rounded-[6px] bg-white/85 px-2 py-1 text-[11px] text-slate-600" data-testid="notas-da-maquete">
          {creditosDo3d.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}

      {props.saldoDoPlato && (
        // O platô no 3D: o painel completo à esquerda ou o selo compacto do rodapé (escolha do usuário, 25/11/2026).
        <PlatoNo3d saldo={props.saldoDoPlato} painel={props.painelDoPlato} onEquilibrio={props.onEquilibrio} aviso={props.avisoDoPlato} semControles={props.semControles} />
      )}

      <div className={`pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border border-slate-200 bg-white/80 px-3 py-1.5 text-xs text-slate-500 shadow-sm backdrop-blur${props.semControles ? ' hidden' : ''}`}>
        {/* A DICA TEM DE DIZER O QUE VALE AGORA. Em modo de percorrer, "arraste
            para orbitar" está simplesmente errado — a órbita saiu de cena —, e
            uma instrução falsa é pior que nenhuma: quem a segue conclui que
            quebrou. */}
        {props.desenharPlato3d
          ? 'Clique os cantos do platô no terreno · clique no 1º canto (ou duplo clique) fecha · Shift libera a trava de 90° · Esc cancela'
          : andando
          ? 'WASD ou setas para andar · mouse para olhar · Esc para sair'
          : alca
            ? `Arraste a peça para movê-la (trava 90° ${(props.ortogonal ?? true) ? 'ligada' : 'desligada'}, Shift inverte) · setas da alça para um eixo${onElevar ? ', a verde sobe e desce' : ''} · Ctrl+Z desfaz`
            : 'Arraste para orbitar · scroll para zoom · botão direito para mover · Shift+clique soma à seleção'}
      </div>

      <Canvas
        shadows
        dpr={[1, 2]}
        onCreated={(s) => {
          // E10.3: a caixa de corte recorta por material (clipping local).
          s.gl.localClippingEnabled = true;
        }}
        camera={{
          position: [centroNoMundo[0] + spread * 1.1, alturaTopo + spread * 0.8, centroNoMundo[2] + spread * 1.3],
          fov: 45,
          near: 0.1,
          far: spread * 20,
        }}
      >
        <color attach="background" args={[props.estilo === 'CONCEPCAO' ? '#ffffff' : props.estilo === 'MAQUETE' ? COR_FUNDO_DA_MAQUETE : '#f8fafc']} />
        <ambientLight intensity={0.75} />
        {/* A câmera de sombra acompanha a CENA (`sombraDaCena`): a padrão cobre
            ±5 m, e num lote de 60 m com relevo a sombra simplesmente não
            existia fora daquele quadrado — ou virava acne com o mapa esticado. */}
        {/* SOL (E5.1): com a direção do sol, a luz vem de lá — no MUNDO o norte é −Z
            (y → −z). Até 12/10/2026 a geometria punha o norte em +Z (o 3D espelhado)
            e o sol ficava do lado oposto: as sombras saíam trocadas. Sol baixo, luz
            mais fraca e quente. */}
        <directionalLight
          // Na Concepção, a luz de apresentação (a padrão), não o sol do estudo: a sombra é para dar volume.
          position={
            solDaLuz
              ? [centroNoMundo[0] + solDaLuz.x * spread * 2, Math.max(0.5, solDaLuz.z * spread * 2), centroNoMundo[2] - solDaLuz.y * spread * 2]
              : [spread, alturaTopo + spread, spread * 0.6]
          }
          intensity={solDaLuz ? (solDaLuz.z <= 0 ? 0.15 : 0.6 + 0.7 * Math.min(1, solDaLuz.z * 1.5)) : 1.1}
          color={solDaLuz && solDaLuz.z < 0.35 ? '#ffe4b5' : '#ffffff'}
          castShadow
          shadow-mapSize-width={sombra.mapa}
          shadow-mapSize-height={sombra.mapa}
          shadow-camera-left={-sombra.meia}
          shadow-camera-right={sombra.meia}
          shadow-camera-top={sombra.meia}
          shadow-camera-bottom={-sombra.meia}
          shadow-camera-near={0.5}
          shadow-camera-far={sombra.far}
          shadow-bias={-0.0005}
        />
        <directionalLight position={[-spread, spread, -spread]} intensity={0.3} />
        {/* Na Maquete o bloco "flutua" no fundo claro, como a maquete na mesa — sem grade. */}
        {props.estilo !== 'CONCEPCAO' && props.estilo !== 'MAQUETE' && (
        <Grid
          args={[spread * 6, spread * 6]}
          cellSize={passoDaGrade}
          cellThickness={0.5}
          cellColor="#d1d5db"
          sectionSize={passoDaGrade * 5}
          sectionThickness={1}
          sectionColor="#9ca3af"
          fadeDistance={alcanceDaGrade}
          position={[centroNoMundo[0], cotaDaGrade, centroNoMundo[2]]}
          infiniteGrid
          userData={{ naoCapturar: true }}
        />
        )}
        {/* SEM ESPELHO (12/10/2026): tudo o que está no espaço do DESENHO (norte em +Z) — a
            cena, as referências IFC, o contorno da caixa e a alça de mover — entra neste grupo,
            que leva ao mundo (norte em −Z). Ver `utils/blueprint3dEspelho.ts`. A alça dentro dele
            continua devolvendo deslocamento do desenho. */}
        <group scale={ESCALA_DO_DESENHO_NO_MUNDO}>
        <Recortado caixa={caixa} plano={props.planoDeCorte ?? null}>
        {(() => {
          // CAMADAS EM MEIO-TOM: a principal esconde os atenuados; o fantasma mostra só eles.
          const { atenuados, terrenoEmMeioTom, ocultos } = props;
          const comMeioTom = (atenuados?.size ?? 0) > 0 || !!terrenoEmMeioTom;
          if (!comMeioTom) return <Cena {...props} onAgarrar={agarrar} sobreOPlato={sobreOPlato} />;
          const ocultosDaPrincipal = new Set([...(ocultos ?? []), ...(atenuados ?? [])]);
          const ocultosDoFantasma = new Set([...(ocultos ?? [])]);
          for (const id of idsDoModelo(props.model)) if (!atenuados?.has(id)) ocultosDoFantasma.add(id);
          const semTerreno = { mostrarTerreno: false, relevo: null, extrasDoRelevo: null, envelope: undefined, massa: undefined };
          return (
            <>
              <Cena {...props} onAgarrar={agarrar} ocultos={ocultosDaPrincipal} sobreOPlato={sobreOPlato} {...(terrenoEmMeioTom ? semTerreno : {})} />
              <Fantasma>
                <Cena
                  {...props}
                  {...(terrenoEmMeioTom ? {} : semTerreno)}
                  ocultos={ocultosDoFantasma}
                  entorno={undefined}
                  mostrarRotulosDeRede={false}
                  selecionados={undefined}
                  onSelecionar={undefined}
                  onPredioDoMapa={undefined}
                  armadura={undefined}
                />
              </Fantasma>
            </>
          );
        })()}
        {props.referencias?.map((r) => <ReferenciaIfc key={r.chave} {...r} />)}
        </Recortado>
        {caixa && !props.semControles && (
          <group userData={{ naoCapturar: true }}>
            <ContornoDaCaixa caixa={caixa} />
          </group>
        )}
        {/* E10.3 — a ALÇA de mover: só em planta (X e Z); a prévia translúcida acompanha durante o arraste;
            ao soltar, UM comando (TranslateEntities) — um Ctrl+Z. */}
        {/* Arrastar a peça pelo piso (13/10/2026): a prévia anda com o ponteiro; a alça some no gesto. */}
        {agarre && <group position={previaNoPiso}>{previaDaSelecao()}</group>}
        {alca && !andando && !agarre && (
          <group key={chaveDaAlca} position={alca} userData={{ naoCapturar: true, alca: true }}>
            <PivotControls
              activeAxes={[true, !!onElevar, true]}
              disableRotations
              disableScaling
              disableSliders
              depthTest={false}
              fixed
              scale={90}
              onDragStart={() => {
                deslocamentoRef.current = [0, 0, 0];
                setArrastando(true);
              }}
              onDrag={(l) => {
                const v = new THREE.Vector3().setFromMatrixPosition(l);
                deslocamentoRef.current = [v.x, v.y, v.z];
              }}
              onDragEnd={() => {
                setArrastando(false);
                const d = deltaDoMundoParaModelo(deslocamentoRef.current);
                const dz = deltaVerticalMm(deslocamentoRef.current);
                // A alça volta à origem (remonta); o desenho é que se move, pelo comando.
                setChaveDaAlca((k) => k + 1);
                if (d.x || d.y) onMover?.(d);
                if (dz) onElevar?.(dz);
              }}
            >
              {arrastando && (
                <group position={[-alca[0], -alca[1], -alca[2]]}>{previaDaSelecao()}</group>
              )}
            </PivotControls>
          </group>
        )}
        {props.platoEditavel && props.platoEditavel.anel.length >= 3 && !andando && !props.desenharPlato3d && <EditorDoPlato3d plato={props.platoEditavel} sobreOPlato={sobreOPlato} />}
        {props.desenharPlato3d && !andando && <DesenhoDoPlato3d onAnel={props.desenharPlato3d.onAnel} />}
        </group>
        {/* A ÓRBITA SAI DE CENA ao andar: os dois disputariam o mesmo mouse, e
            o resultado seria a câmera brigando consigo mesma a cada gesto. */}
        {!andando && (
          <OrbitControls ref={controlsRef} makeDefault target={centroNoMundo} enabled={!agarre} enableDamping maxPolarAngle={props.pontoDeVista ? Math.PI / 2 : Math.PI / 2.05} />
        )}
        <ArrastarNoPiso agarre={agarre} ortogonal={props.ortogonal ?? true} onMudar={setPreviaNoPiso} onSoltar={soltarDoPiso} />
        <Percorrer ativo={andando} centro={centroNoMundo} alturaDoChao={alturaDoChaoNoMundo} onSair={() => setAndando(false)} />
        <Enquadrar
          centro={centroNoMundo}
          raio={raio}
          spread={spread}
          alturaTopo={alturaTopo}
          token={tokenDeEnquadrar}
          controlsRef={controlsRef}
        />
        <CameraDaConcepcao ativo={props.estilo === 'CONCEPCAO'} centro={centroNoMundo} raio={raio} controlsRef={controlsRef} />
        {/* F12: DEPOIS do Enquadrar — efeitos de irmãos rodam na ordem da árvore, e o enquadramento
            automático da montagem passava por cima do ponto de vista (o 3D abria de fora, não do olho). */}
        {!andando && <PontoDeVista vista={props.pontoDeVista ?? null} controlsRef={controlsRef} fovPadrao={props.estilo === 'CONCEPCAO' ? FOV_DA_CONCEPCAO : FOV_PADRAO} />}
        <Captura alvo={props.capturaRef} />
        <ContadorDeQuadros sinal={sinal} />
      </Canvas>
    </div>
  );
}
