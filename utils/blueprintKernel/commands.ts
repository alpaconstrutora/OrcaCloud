/**
 * Comandos, diff e histórico (PRD §12.3).
 *
 * ADR-01: o renderer não é o modelo. Todo gesto vira comando; todo comando é
 * validado pelo kernel e produz um diff. Nada muda o modelo por atribuição direta.
 *
 * IDEMPOTÊNCIA: repetir o mesmo `commandId` não duplica efeito. É o que permite ao
 * cliente reenviar um lote depois de uma queda de rede sem criar parede fantasma.
 */

import { KernelError, assertIntegerMm, roundToMm } from './units';
import { arcoConsistente, discretizarArco } from './arco';
import { aguasDaExtrusao, MENSAGEM_DO_ERRO_DE_PERFIL, type ErroDoPerfil, type PontoDoPerfil } from './coberturaExtrusao';
import { faixaDaEstruturaNaParede } from './sobreposicao';
import { estruturaNoAndar, limparAndaresDosPilares } from './pilarPorAndar';
import {
  type BlueprintModel,
  type Circuito,
  type CamadaParede,
  type DisciplinaDeRede,
  type TipoDePontoEletrico,
  type TipoDeInterruptor,
  type TipoDePontoHidraulico,
  type MaterialDeTubo,
  type SecaoDeCalha,
  type PapelDoReservatorio,
  type FormaDoReservatorio,
  type PosicaoDoSprinkler,
  type AgenteExtintor,
  type PontoDaCurvaDaBomba,
  type LigacaoDoCircuito,
  type FaseDoCircuito,
  CorrenteDiferencialMa,
  PolosDoDR,
  DispositivoDPS,
  CurvaDoDisjuntor,
  TipoDeQuadro,
  type TipoDeAmbiente,
  type Georreferencia,
  type OrigemDoProjeto,
  MAX_ORIGEM_DEFINIDA_POR,
  MAX_COORDENADA_DO_ARQUIVO_M,
  type ObjectId,
  type Opening,
  type Wall,
  assertModelInvariants,
  assinaturaDasCamadas,
  clonarCamadas,
  clonarArco,
  type ArcoDaParede,
  type CortinaDeVidro,
  type Brise,
  type RevisaoDaNuvem,
  findVistaDependente,
  findSubRegiao,
  findRodape,
  findRevestimento,
  MATERIAIS_DE_SUB_REGIAO,
  MAX_NOME_DE_SUB_REGIAO,
  type MaterialDeSubRegiao,
  MAX_NOME_DE_VERTICE,
  TIPOS_DE_LIMITE,
  MAX_DOCUMENTO_DO_CONFRONTANTE,
  type TipoDeLimite,
  TOLERANCIA_DO_VERTICE_MM,
  type VerticeDoTerreno,
  findQuadra,
  findLote,
  findVia,
  findAreaPublica,
  findAreaDeOperacao,
  findBloco,
  findCamera,
  assertCamera,
  findMuro,
  assertMuro,
  ALTURA_PADRAO_DO_MURO_MM,
  ESPESSURA_PADRAO_DO_MURO_MM,
  ALTURA_PADRAO_DA_MURETA_MM,
  MAX_ROTULO_DE_MURO,
  MAX_NOME_DO_MODELO,
  type Muro,
  type PortaoDoMuro,
  type TipoDeMuro,
  ehMotorDeLancamento,
  problemaDasEscolhas,
  semRegistrosDosAlvos,
  type MotorDeLancamento,
  type RegistroDeLancamento,
  type ValorDeEscolha,
  ALTURA_DO_OLHO_PADRAO_MM,
  FOCAL_PADRAO_MM,
  MAX_NOME_DE_CAMERA,
  type Camera,
  USOS_DO_BLOCO,
  MAX_NOME_DE_BLOCO,
  MAX_PAVIMENTOS_DO_BLOCO,
  PE_DIREITO_PADRAO_DO_BLOCO_MM,
  PE_DIREITO_MIN_DO_BLOCO_MM,
  PE_DIREITO_MAX_DO_BLOCO_MM,
  type UsoDoBloco,
  PROTECOES_DE_ESCADA,
  MARCAS_DE_EMERGENCIA,
  type ProtecaoDaEscada,
  type MarcaDeEmergencia,
  RISCOS_DE_SPRINKLER,
  MAX_NOME_DE_AREA_DE_OPERACAO,
  type RiscoDeSprinkler,
  TIPOS_DE_LOTE,
  TIPOS_DE_AREA_PUBLICA,
  MAX_NOME_DE_QUADRA,
  MAX_NUMERO_DE_LOTE,
  MAX_NOME_DE_VIA,
  MAX_NOME_DE_AREA_PUBLICA,
  MAX_LARGURA_DE_VIA_MM,
  type TipoDeLote,
  type TipoDeAreaPublica,
  CONJUNTOS_DE_COMPONENTES,
  ehConjunto,
  filhosDoConjunto,
  extensaoDoConjunto,
  MAX_NOME_DE_VISTA_DEPENDENTE,
  acabamentosOuAusente,
  departamentoNormalizado,
  acabamentosSemOPiso,
  classificacaoDoAmbiente,
  MAX_CHARS_DO_USO_DO_CATALOGO,
  type UsoDoAmbiente,
  classificacaoNbr12721Valida,
  findAmbienteDeclarado,
  limparReferenciasNbr12721,
  MAX_NOME_DE_AMBIENTE_DECLARADO,
  type AcessorioDaUnidade,
  type ClassificacaoNbr12721,
  findEtapa,
  MAX_NOME_DE_ETAPA,
  type AcabamentosDoAmbiente,
  cloneModel,
  somaDasCamadas,
  type BoundaryKind,
  type BoundaryPapel,
  type Esquadria,
  type StructuralKind,
  type TipoCirculacao,
  type Trecho,
  FORMA_ESTRUTURAL,
  findAgua,
  findCorte,
  findEscada,
  findBoundary,
  findLevel,
  findStructural,
  findWall,
  ladoOposto,
  nextId,
  nomeDoTipoEstrutural,
  pontosEsperados,
  pontasDeslocadas,
  faceOndeAPontaMorre,
  pontaNaFaceNova,
  reservaDeAberturas,
  pontasNoVerticeMovido,
  wallLength,
  deslocamentoDasPontasPresas,
  assertParametros,
  findEixo,
  findRestricao,
  limparRestricoesOrfas,
  findUnidade,
  limparEtiquetasOrfasDasUnidades,
  limparBombasOrfas,
  limparPlacasOrfas,
  limparLacosOrfos,
  limparCondensadorasOrfas,
  TIPOS_COM_CAPACIDADE,
  TIPOS_COM_VAZAO,
  TIPOS_DE_EVAPORADORA,
  TIPOS_QUE_LIGAM_NA_CONDENSADORA,
  TIPOS_DO_LACO_DE_ALARME,
  findGrupo,
  findNucleo,
  type TipoDeNucleo,
  findVaga,
  DIMENSAO_DA_VAGA,
  type TipoDeVaga,
  findComponente,
  findGuardaCorpo,
  findAnotacao,
  PONTOS_MINIMOS_DA_ANOTACAO,
  ALTURA_PADRAO_DO_TEXTO_MM,
  MAX_TEXTO_DE_ANOTACAO,
  type TipoDeAnotacao,
  type VistaDaAnotacao,
  type TracoDaAnotacao,
  type PadraoDeHachura,
  type HachuraDaCamada,
  type PlanoDaAnotacao,
  ALTURA_PADRAO_DO_GUARDA_CORPO_MM,
  MAX_ROTULO_DE_GUARDA_CORPO,
  type TipoDeGuardaCorpo,
  type MaterialDeGuardaCorpo,
  CATALOGO_DE_COMPONENTES,
  FASES_DE_REFORMA,
  type FaseDeReforma,
  MAX_ROTULO_DE_COMPONENTE,
  type TipoDeComponente,
  type FamiliaDeComponente,
  FAIXA_PADRAO_DA_RESTRICAO,
  type TipoDeRestricaoDoLote,
  uidDaCopia,
  transformarPontoDoGrupo,
  giroTransformadoDoGrupo,
  copiasDeInstancia,
  limparOrigensOrfasDosGrupos,
  MAX_NOME_DE_GRUPO,
  type Grupo,
  type InstanciaDeGrupo,
  type RotacaoDoGrupo,
  type EspelhoDoGrupo,
  MAX_NUMERO_DE_UNIDADE,
  MAX_TIPOLOGIA_DE_UNIDADE,
  MAX_NOME_DE_EIXO,
  eixoEhVertical,
  proximoNomeDeEixo,
  type Restricao,
  type TipoDeRestricao,
  type FamiliaRestringivel,
  type Parametros,
  PARAMETRO_COTA_DA_REDE,
  type ValorDeParametro,
  type Level,
  type SpaceLabel,
  type SecaoNoAndar,
  type Structural,
  normalizarVidro,
  type VidroDaAbertura,
  normalizarConfiguracao,
  esquadriaComMateriais,
  normalizarPecasDoGuardaCorpo,
  type PecaDoGuardaCorpo,
  type ConfiguracaoDaEsquadria,
  normalizarMateriaisDaPeca,
  PARTES_DA_ESCADA,
  PARTES_DO_COMPONENTE,
  temEscolhaDeAguaQuente,
} from './model';
import {
  type AlinhamentoParede,
  type Point,
  areCollinear,
  interiorPoint,
  pointInPolygon,
  pointsEqual,
} from './geom';
import { recomputeSpaces } from './arrangement';
import { snapshotHash } from './canonical';
import { novoUid, type ElementUid } from './identity';

export type Command =
  /** `tipoDeId`: nasce vinculado a este pavimento tipo (E2.1). */
  /** `uid` (P2.32): identidade dada por quem importa, para as peças do MESMO lote apontarem pelo `levelUid` — o id só nasce ao aplicar. */
  | { type: 'AddLevel'; name: string; elevationMm: number; defaultHeightMm: number; tipoDeId?: ObjectId; uid?: ElementUid }
  /**
   * LOTE ATÔMICO (03/10/2026): N paredes, aberturas ou etiquetas num comando SÓ — e portanto uma cauda só (sincronizar
   * as cópias do pavimento tipo e dos grupos, rederivar os ambientes, conferir os invariantes). Cada item é o comando
   * unitário (`AddWall`, `AddOpening`, `PlaceSpaceLabel`), aplicado em ordem SEM rederivar no meio: a etiqueta acha o
   * ambiente pelo arranjo de antes do comando, e a abertura acha a parede já criada. Medido: a planta das unidades de
   * um bloco em H (24 unidades, 8 pavimentos) eram ~650 comandos e 22–40 s, porque cada comando refazia a cauda num
   * modelo de 1.600 paredes. Quem gera centenas de peças de uma vez usa estes; o desenho à mão continua unitário.
   */
  | { type: 'AddWalls'; walls: Omit<ComandoAddWall, 'type'>[] }
  | { type: 'AddOpenings'; openings: Omit<ComandoAddOpening, 'type'>[] }
  | { type: 'PlaceSpaceLabels'; labels: Omit<ComandoPlaceSpaceLabel, 'type'>[] }
  | {
      type: 'AddWall';
      levelId: ObjectId;
      /** P2.32: pavimento criado no mesmo lote — resolvido antes de aplicar; com ele, `levelId` pode vir vazio. */
      levelUid?: ElementUid;
      a: Point;
      b: Point;
      thicknessMm: number;
      heightMm: number;
      /**
       * De que lado do eixo estava o traço clicado. `a`/`b` continuam sendo o
       * EIXO já resolvido por `eixoDaParede` — este campo não o desloca, só
       * grava a autoria para quem for mudar a espessura depois. Omitido =
       * `'EIXO'`, o comportamento de sempre. Ver `Wall.alinhamento`.
       */
      alinhamento?: AlinhamentoParede;
      /**
       * Composição já na criação.
       *
       * `SetWallLayers` existe e faz o mesmo, mas exige o `id` da parede — que
       * só nasce ao aplicar o comando. Quem importa um arquivo monta a lista
       * INTEIRA antes de aplicar (é o que torna a importação "ou tudo, ou
       * nada"), e não tem esse id. Mesma razão de `secaoT` estar em
       * `AddStructural`.
       *
       * Quando presente, `thicknessMm` é IGNORADO: a espessura vem da soma das
       * camadas, como em `SetWallLayers`.
       */
      camadas?: CamadaParede[];
      /** MODELO DE PAREDE (13/12/2026): o nome do modelo de onde vieram as camadas. Só com `camadas`. */
      modelo?: string;
      /**
       * Identidade vinda de FORA — o `GlobalId` de um arquivo importado.
       *
       * Omitido (o caso de todo desenho feito à mão) = `novoUid()`. Presente,
       * é o que faz a ida e volta com o Revit fechar: `IfcGloballyUniqueId` é
       * um UUID comprimido, então o `uid` do kernel PODE ser o identificador do
       * próprio arquivo, e a exportação devolve o mesmo `GlobalId`.
       */
      uid?: ElementUid;
    }
  /** CORTINA DE VIDRO (0.54.0, P2.20): `null` volta a parede opaca. */
  | { type: 'SetWallCortina'; wallId: ObjectId; cortina: CortinaDeVidro | null }
  /** BRISE (0.54.0, P2.20): `null` tira o brise. */
  | { type: 'SetWallBrise'; wallId: ObjectId; brise: Brise | null }
  /**
   * PAREDE CURVA (0.48.0, P2.12): arco por três pontos — início, fim e um
   * ponto por onde passa — gravado como N paredes retas (facetas) com o
   * metadado `arco`. Ver `arco.ts`. Recusa colineares (`DEGENERATE_ARC`).
   */
  | {
      type: 'AddCurvedWall';
      levelId: ObjectId;
      a: Point;
      b: Point;
      passandoPor: Point;
      thicknessMm: number;
      heightMm: number;
      alinhamento?: AlinhamentoParede;
      camadas?: CamadaParede[];
    }
  | {
      type: 'AddOpening';
      /**
       * A parede furada. Vazio quando quem chama só tem o `uid` — ver
       * `wallUid`, e exatamente um dos dois tem de vir preenchido.
       */
      wallId: ObjectId;
      /**
       * A parede furada pela IDENTIDADE, e não pelo id.
       *
       * ─── POR QUE ISTO EXISTE ────────────────────────────────────────────
       *
       * Quem importa um arquivo monta a lista INTEIRA de comandos antes de
       * aplicar — é o que faz a importação ser "ou tudo, ou nada". A parede
       * nasce nessa mesma lista, então o `id` dela ainda não existe quando o
       * vão precisa apontar para ela. O `uid`, sim: ele veio do arquivo.
       *
       * É para isto que serve identidade estável. A alternativa seria o
       * chamador prever o id que `nextId` vai gerar, acoplando-o ao gerador.
       */
      wallUid?: ElementUid;
      kind: 'door' | 'window' | 'passage' | 'sliding';
      offsetMm: number;
      widthMm: number;
      heightMm: number;
      sillMm: number;
      /** Omitido = `true`/`false` — o padrão de sempre, para não obrigar todo
       * chamador existente a decidir orientação numa porta nova. */
      hingeAtStart?: boolean;
      swingReversed?: boolean;
      /** Só para `sliding`. Omitido = corre por FORA, que é a forma comum. */
      embutida?: boolean;
      /** O tipo, quando a barra já o escolheu. Omitido = sem tipo. */
      esquadria?: Esquadria;
      /** ESQUADRIA CONFIGURÁVEL (0.98.0): folhas e bandeira. Omitido = o desenho de sempre. */
      configuracao?: ConfiguracaoDaEsquadria;
      /** 0.117.0: o vidro já na criação (a esquadria do modelo entra inteira na importação). Omitido = não declarado. */
      vidro?: VidroDaAbertura;
    }
  /**
   * Limite sem material. `kind` distingue o anel do LOTE de uma divisa solta —
   * ver `BoundaryKind`. Omitido continua valendo `DIVISA`, para não obrigar o
   * chamador antigo (os testes de ambiente dividido) a decidir sobre terreno.
   */
  | {
      type: 'AddBoundary';
      levelId: ObjectId;
      a: Point;
      b: Point;
      kind?: BoundaryKind;
      papel?: BoundaryPapel | null;
      /** Obrigatório com `kind = 'RESTRICAO'`; omitido = faixa padrão do tipo. */
      restricao?: { tipo: TipoDeRestricaoDoLote; faixaMm?: number };
    }
  /** Tipo e faixa da RESTRICAO; trocar o tipo sem faixa leva a faixa padrão do tipo novo. */
  | { type: 'SetBoundaryRestricao'; boundaryId: ObjectId; tipo?: TipoDeRestricaoDoLote; faixaMm?: number }
  | { type: 'MoveBoundaryVertex'; boundaryId: ObjectId; end: 'a' | 'b'; to: Point }
  | { type: 'DeleteBoundary'; boundaryId: ObjectId }
  /**
   * Cria um elemento de estrutura. `pontos` já vem com a cardinalidade da forma
   * (1, 2 ou ≥3) — quem monta o gesto é que sabe quando o contorno fechou, e
   * inferir a forma pelo tamanho do array aqui aceitaria em silêncio uma laje
   * de dois vértices como se fosse viga.
   *
   * Os campos que não se aplicam à forma (profundidade numa viga, largura numa
   * laje) são opcionais e nascem em 0 — pela mesma razão que `sillMm` existe em
   * porta: um tipo que bifurca por `kind` espalha o `switch` por todo chamador.
   */
  | {
      type: 'AddStructural';
      levelId: ObjectId;
      /** P2.32: idem `AddWall.levelUid`. */
      levelUid?: ElementUid;
      kind: StructuralKind;
      pontos: Point[];
      larguraMm?: number;
      profundidadeMm?: number;
      alturaMm: number;
      baseMm?: number;
      circular?: boolean;
      rotacaoDeg?: number;
      rotulo?: string | null;
      /** Seção em T (mesa + alma). Ausente = seção cheia. Ver `secaoT.ts`. */
      secaoT?: { mesaAlturaMm: number; almaLarguraMm: number };
      /** MODELO e MATERIAL DA PEÇA (13/12/2026). Vazios = sem. */
      modelo?: string;
      itemCode?: string;
      descricao?: string;
    }
  /** Campo omitido fica como está — o painel edita uma medida por vez. */
  | {
      type: 'SetStructuralProps';
      structuralId: ObjectId;
      larguraMm?: number;
      /** CAMADAS (0.91.0, E1.2 da climatização): só na LAJE, de cima para baixo; `null` remove. */
      camadas?: CamadaParede[] | null;
      profundidadeMm?: number;
      alturaMm?: number;
      baseMm?: number;
      circular?: boolean;
      rotacaoDeg?: number;
      rotulo?: string | null;
      /** MODELO e MATERIAL DA PEÇA (13/12/2026): ausente = fica; `null`/`''` = limpa. */
      modelo?: string | null;
      itemCode?: string | null;
      descricao?: string | null;
    }
  /**
   * LOTE ATÔMICO das seções (18/12/2026): medidas e posição de N peças numa cauda só, pela razão de `AddWalls`. O
   * pré-dimensionamento muda centenas de peças de uma vez: num prédio de 12 andares, 431 comandos unitários levavam 99 s.
   * `pontos` troca os vértices sem mudar quantos são.
   */
  | { type: 'SetStructuralSections'; pecas: { structuralId: ObjectId; larguraMm?: number; profundidadeMm?: number; alturaMm?: number; baseMm?: number; pontos?: Point[]; porAndar?: SecaoNoAndar[] | null }[] }
  /**
   * Troca o tipo de uma peça já lançada — DENTRO da mesma forma geométrica.
   *
   * Existe pela lição de `SetOpeningKind`: sem ele, quem lançou um pilar e
   * queria uma estaca tem de apagar e refazer, perdendo seção, cota e rótulo já
   * ajustados. E RECUSA a troca que mude a forma (pilar → viga) porque os
   * `pontos` não sobrevivem: um centro não é um eixo, e converter inventaria
   * geometria que ninguém desenhou. A UI oferece só os destinos compatíveis.
   */
  | { type: 'SetStructuralKind'; structuralId: ObjectId; kind: StructuralKind }
  /** Move UM vértice. Espelha `MoveBoundaryVertex`; em `PONTO` reposiciona a peça. */
  | { type: 'MoveStructuralVertex'; structuralId: ObjectId; index: number; to: Point }
  | { type: 'DeleteStructural'; structuralId: ObjectId }
  /**
   * Lança uma ÁGUA de telhado — o polígono em planta mais a regra de caimento.
   *
   * `beiralIndex` nasce em 0 (o primeiro lado desenhado) porque quem contorna
   * uma água costuma começar pelo beiral, que é a linha que ele enxerga na
   * fachada. Trocar depois é um clique no painel, e o desenho mostra a seta.
   */
  | {
      type: 'AddAgua';
      levelId: ObjectId;
      pontos: Point[];
      inclinacaoPct: number;
      beiralIndex?: number;
      baseMm?: number;
      espessuraMm?: number;
      /** MODELO (13/12/2026). */
      modelo?: string;
    }
  /**
   * COBERTURA POR EXTRUSÃO (0.49.0, P2.13): perfil em corte (`s` através do
   * eixo, `z` altura sobre o piso) extrudado ao longo de A→B — uma água por
   * trecho reto, com o metadado `extrusao`. Ver `coberturaExtrusao.ts`.
   */
  | {
      type: 'AddRoofByExtrusion';
      levelId: ObjectId;
      eixoA: Point;
      eixoB: Point;
      perfil: PontoDoPerfil[];
      espessuraMm?: number;
    }
  /** Campo omitido fica como está — o painel edita uma medida por vez. */
  | {
      type: 'SetAguaProps';
      aguaId: ObjectId;
      inclinacaoPct?: number;
      beiralIndex?: number;
      /** CAMADAS (0.91.0, E1.2 da climatização): a composição de cima para baixo; `null` remove. */
      camadas?: CamadaParede[] | null;
      baseMm?: number;
      espessuraMm?: number;
      /** MODELO (13/12/2026): ausente = fica; `null`/`''` = limpa. */
      modelo?: string | null;
    }
  /** Move UM vértice da água. Espelha `MoveStructuralVertex`. */
  | { type: 'MoveAguaVertex'; aguaId: ObjectId; index: number; to: Point }
  | { type: 'DeleteAgua'; aguaId: ObjectId }
  /**
   * Lança uma LINHA DE CORTE — dois cliques, como a viga.
   *
   * `olharPara` nasce em `ESQUERDA` porque é a convenção em que o eixo
   * horizontal do desenho cai sobre `a → b`: quem traça da esquerda para a
   * direita vê o corte na mesma mão em que desenhou.
   */
  | {
      type: 'AddCorte';
      a: Point;
      b: Point;
      olharPara?: 'ESQUERDA' | 'DIREITA';
      rotulo?: string;
    }
  | {
      type: 'SetCorteProps';
      corteId: ObjectId;
      olharPara?: 'ESQUERDA' | 'DIREITA';
      rotulo?: string;
    }
  /** Move UMA ponta da linha. Espelha `MoveBoundaryVertex`. */
  | { type: 'MoveCorteVertex'; corteId: ObjectId; end: 'a' | 'b'; to: Point }
  | { type: 'DeleteCorte'; corteId: ObjectId }
  /** CÂMERA (0.99.0): o ponto de vista. Omitidos: altura do olho 1,60 m, focal 24 mm, nome "Câmera N". */
  | { type: 'AddCamera'; levelId: ObjectId; posicao: Point; alvo: Point; alturaOlhoMm?: number; focalMm?: number; nome?: string }
  | { type: 'SetCameraProps'; cameraId: ObjectId; posicao?: Point; alvo?: Point; alturaOlhoMm?: number; focalMm?: number; nome?: string }
  | { type: 'DeleteCamera'; cameraId: ObjectId }
  /**
   * MURO (0.104.0): muro de divisa, grade ou mureta com grade, com os portões como vãos. Omitidos: alvenaria, 1,80 m
   * de altura, 15 cm de espessura, mureta de 60 cm no misto, a base no piso do pavimento, sem portão. `cotasDaBaseMm`
   * dá a base por vértice (o terreno); `null` no Set volta a base ao piso.
   */
  | { type: 'AddMuro'; levelId: ObjectId; pontos: Point[]; tipo?: TipoDeMuro; alturaMm?: number; espessuraMm?: number; alturaDaMuretaMm?: number; cotasDaBaseMm?: number[] | null; portoes?: PortaoDoMuro[]; rotulo?: string | null; modelo?: string | null }
  | { type: 'SetMuroProps'; muroId: ObjectId; pontos?: Point[]; tipo?: TipoDeMuro; alturaMm?: number; espessuraMm?: number; alturaDaMuretaMm?: number; cotasDaBaseMm?: number[] | null; portoes?: PortaoDoMuro[]; rotulo?: string | null; modelo?: string | null }
  | { type: 'DeleteMuro'; muroId: ObjectId }
  /**
   * EIXO da malha (E1.4). `nome` omitido = palpite pela direção: horizontal
   * (|dx| ≥ |dy|) ganha a próxima LETRA, vertical o próximo NÚMERO — a
   * convenção de prancha. `nome: ''` explícito = linha de referência sem bolha.
   */
  | { type: 'AddEixo'; a: Point; b: Point; nome?: string }
  | { type: 'SetEixoProps'; eixoId: ObjectId; nome?: string }
  | { type: 'MoveEixoVertex'; eixoId: ObjectId; end: 'a' | 'b'; to: Point }
  | { type: 'DeleteEixo'; eixoId: ObjectId }
  /**
   * RESTRIÇÃO (E1.4b): declara a intenção; a conferência é derivada. Alvo e
   * referência por ID de peça (o comando resolve o uid). Ver `Restricao`.
   */
  | {
      type: 'AddRestricao';
      tipo: TipoDeRestricao;
      alvo: { familia: 'wall' | 'structural'; id: ObjectId };
      referencia?: { familia: FamiliaRestringivel; id: ObjectId };
      valorMm?: number;
    }
  | { type: 'DeleteRestricao'; restricaoId: ObjectId }
  /**
   * UNIDADE (E2.2): conjunto de etiquetas de ambiente. `labelIds` são IDs de
   * etiqueta (o comando resolve o uid); etiqueta que estava em outra unidade
   * é TRANSFERIDA. Número duplicado é recusado (`BAD_UNIT`).
   */
  | { type: 'AddUnidade'; numero: string; tipologia?: string | null; pcd?: boolean; labelIds?: ObjectId[] }
  /** Campo omitido fica como está; `labelIds` substitui o conjunto inteiro. */
  | { type: 'SetUnidadeProps'; unidadeId: ObjectId; numero?: string; tipologia?: string | null; pcd?: boolean; labelIds?: ObjectId[] }
  | { type: 'DeleteUnidade'; unidadeId: ObjectId }
  /**
   * Põe UM ambiente numa unidade (ou tira: `unidadeId: null`). Ambiente sem
   * etiqueta ganha uma com `nome` — a unidade só sabe falar de etiquetas.
   */
  | { type: 'SetUnidadeDoAmbiente'; spaceId: ObjectId; unidadeId: ObjectId | null; nome?: string }
  /**
   * GRUPO COM ORIGEM (E2.3). A origem são peças que já existem, do mesmo
   * pavimento; as aberturas das paredes vão junto. `pivo` omitido = canto
   * inferior-esquerdo da caixa das peças. Ver `Grupo`.
   */
  | { type: 'AddGrupo'; nome: string; wallIds: ObjectId[]; structuralIds?: ObjectId[]; labelIds?: ObjectId[]; pivo?: Point; instancias?: EspecificacaoDeInstancia[] }
  | { type: 'SetGrupoProps'; grupoId: ObjectId; nome?: string; pivo?: Point }
  /**
   * Nova instância: espelho e giro em torno do pivô, depois translação. As
   * cópias nascem no MESMO comando. Com `unidade`, as etiquetas copiadas já
   * nascem numa unidade nova ("unidade tipo" = grupo + unidade).
   */
  | ({ type: 'AddInstanciaDeGrupo'; grupoId: ObjectId } & EspecificacaoDeInstancia)
  | { type: 'SetInstanciaDeGrupo'; grupoId: ObjectId; instanciaUid: ElementUid; translacao?: Point; rotacaoGraus?: RotacaoDoGrupo; espelho?: EspelhoDoGrupo }
  | { type: 'DeleteInstanciaDeGrupo'; grupoId: ObjectId; instanciaUid: ElementUid }
  /** `manterInstancias` = desagrupar: as cópias ficam, livres. Senão somem. */
  | { type: 'DeleteGrupo'; grupoId: ObjectId; manterInstancias: boolean }
  /**
   * ESCADA ou RAMPA pelo PERCURSO.
   *
   * ⚠️ NÃO existe um `degraus` aqui, e a ausência é o ponto. O número de
   * espelhos é DERIVADO do desnível (`medirEscada`), e aceitá-lo como parâmetro
   * abriria a porta exata que a família fechou: uma escada com 20 degraus numa
   * altura que pede 22, que desenha bonito e não chega ao piso de cima.
   *
   * `alvoEspelhoMm` nasce em 175 — o espelho da casa brasileira, e o meio da
   * faixa de 160 a 180 da NBR 9050.
   */
  | {
      type: 'AddEscada';
      levelId: ObjectId;
      pontos: Point[];
      tipo?: TipoCirculacao;
      larguraMm?: number;
      alvoEspelhoMm?: number;
      rotulo?: string | null;
      /** INCÊNDIO (0.84.0). */
      protecao?: ProtecaoDaEscada | null;
      /** ESCADA DE ACESSO (0.103.0): a cota da calçada, mm do zero do desenho. Ver `Escada.desdeCotaMm`. */
      desdeCotaMm?: number | null;
      /** RAMPA DE VEÍCULOS (0.104.0), só com `tipo: 'RAMPA'`. Ver `Escada.veicular`. */
      veicular?: boolean;
      /** PATAMAR REAL (0.128.0). Ver `Escada.comPatamares`. */
      comPatamares?: boolean;
      /** Comprimento do patamar no vértice alinhado (0.128.0). Ver `Escada.patamarMm`. */
      patamarMm?: number | null;
      /** PISO POR BLONDEL (0.135.0). Ver `Escada.alvoBlondelMm`. */
      alvoBlondelMm?: number | null;
      /** MODELO (0.120.0): o nome do modelo do cadastro. Vazio/nulo = sem modelo. */
      modelo?: string | null;
      /** MATERIAL POR PARTE (0.121.0): `{ DEGRAU, ESPELHO }`. Vazio/nulo = sem materiais. */
      materiais?: Record<string, string> | null;
    }
  | {
      type: 'SetEscadaProps';
      escadaId: ObjectId;
      tipo?: TipoCirculacao;
      larguraMm?: number;
      alvoEspelhoMm?: number;
      rotulo?: string | null;
      /** Escada multiandares (E2.4): `null` volta ao próximo pavimento acima. */
      ateLevelId?: ObjectId | null;
      /** INCÊNDIO (0.84.0): `null` = não declarada. */
      protecao?: ProtecaoDaEscada | null;
      /** ESCADA DE ACESSO (0.103.0): a cota da calçada; `null` volta a escada entre pavimentos. */
      desdeCotaMm?: number | null;
      /** RAMPA DE VEÍCULOS (0.104.0): `false`/`null` volta à rampa de pedestre. */
      veicular?: boolean | null;
      /** PATAMAR REAL (0.128.0): `false`/`null` volta à escada sem patamar. */
      comPatamares?: boolean | null;
      /** Comprimento do patamar no vértice alinhado (0.128.0); `null` volta à largura. */
      patamarMm?: number | null;
      /** PISO POR BLONDEL (0.135.0); `null` volta ao piso pelo eixo dividido. */
      alvoBlondelMm?: number | null;
      /** MODELO (0.120.0): o nome do modelo do cadastro; `null`/`''` limpa. */
      modelo?: string | null;
      /** MATERIAL POR PARTE (0.121.0): substitui os materiais; `null`/`{}` limpa. */
      materiais?: Record<string, string> | null;
    }
  /** INCÊNDIO (0.84.0): as marcas de emergência da porta; `[]` = nenhuma. A ordem e a repetição não importam. */
  | { type: 'SetOpeningEmergencia'; openingId: ObjectId; marcas: MarcaDeEmergencia[] }
  /**
   * NÚCLEO VERTICAL (E2.4): shaft ou elevador, polígono em planta que atravessa
   * de `levelId` a `ateLevelId` (ausente = o mais alto). Ver `Nucleo`.
   */
  | {
      type: 'AddNucleo';
      levelId: ObjectId;
      tipo: TipoDeNucleo;
      ring: Point[];
      ateLevelId?: ObjectId | null;
      rotulo?: string | null;
      /** Só SHAFT (E11.1): a disciplina que a prumada carrega; ausente = geral. */
      disciplina?: DisciplinaDeRede | null;
      pocoMm?: number | null;
      casaDeMaquinasMm?: number | null;
      capacidade?: number | null;
    }
  | {
      type: 'SetNucleoProps';
      nucleoId: ObjectId;
      tipo?: TipoDeNucleo;
      ateLevelId?: ObjectId | null;
      rotulo?: string | null;
      disciplina?: DisciplinaDeRede | null;
      pocoMm?: number | null;
      casaDeMaquinasMm?: number | null;
      capacidade?: number | null;
    }
  | { type: 'MoveNucleoVertex'; nucleoId: ObjectId; index: number; to: Point }
  | { type: 'DeleteNucleo'; nucleoId: ObjectId }
  /**
   * VAGA DE GARAGEM (E2.5). Medidas omitidas = as do tipo (`DIMENSAO_DA_VAGA`).
   * `sugerida: true` vem do lançamento automático; mover confirma.
   */
  | { type: 'AddVaga'; levelId: ObjectId; at: Point; tipo?: TipoDeVaga; larguraMm?: number; comprimentoMm?: number; rotacaoGraus?: number; numero?: string | null; sugerida?: boolean; modelo?: string | null }
  /** Trocar o tipo sem medidas leva as medidas do tipo novo. */
  | { type: 'SetVagaProps'; vagaId: ObjectId; tipo?: TipoDeVaga; larguraMm?: number; comprimentoMm?: number; rotacaoGraus?: number; numero?: string | null; sugerida?: boolean | null; modelo?: string | null }
  | { type: 'MoveVaga'; vagaId: ObjectId; to: Point }
  | { type: 'DeleteVaga'; vagaId: ObjectId }
  /**
   * COMPONENTE (E7.1). Medidas e família omitidas = as do catálogo
   * (`CATALOGO_DE_COMPONENTES`); trocar o tipo em `SetComponenteProps` sem
   * medidas puxa as do tipo novo, como a vaga.
   */
  // MODELO (0.120.0, frente 3c): nome do modelo e item de orçamento; o ponto declarado só no tipo OUTRO. `null`/`''` limpa.
  | { type: 'AddComponente'; levelId: ObjectId; tipoId: TipoDeComponente; at: Point; familia?: FamiliaDeComponente; larguraMm?: number; profundidadeMm?: number; alturaMm?: number; rotacaoGraus?: number; cotaMm?: number | null; rotulo?: string | null; sugerido?: boolean; modelo?: string | null; itemCode?: string | null; descricao?: string | null; ligaAoPonto?: TipoDePontoHidraulico | null; ligaAoPontoEletrico?: TipoDePontoEletrico | null; materiais?: Record<string, string> | null; aguaQuente?: boolean | null }
  | { type: 'SetComponenteProps'; componenteId: ObjectId; tipoId?: TipoDeComponente; familia?: FamiliaDeComponente; larguraMm?: number; profundidadeMm?: number; alturaMm?: number; rotacaoGraus?: number; cotaMm?: number | null; rotulo?: string | null; sugerido?: boolean | null; modelo?: string | null; itemCode?: string | null; descricao?: string | null; ligaAoPonto?: TipoDePontoHidraulico | null; ligaAoPontoEletrico?: TipoDePontoEletrico | null; materiais?: Record<string, string> | null; aguaQuente?: boolean | null }
  | { type: 'MoveComponente'; componenteId: ObjectId; to: Point }
  /** FAMÍLIAS ANINHADAS (0.52.0, P2.18): insere um CONJUNTO (pai + filhos com `paiUid`) centrado em `at`. */
  | { type: 'AddConjunto'; levelId: ObjectId; tipoId: TipoDeComponente; at: Point; rotacaoGraus?: number }
  | { type: 'DeleteComponente'; componenteId: ObjectId }
  /**
   * GUARDA-CORPO / CORRIMÃO (E7.3). Altura omitida = a padrão do tipo (1,10 m /
   * 0,92 m); material omitido = METALICO. `MoveGuardaCorpo` desloca a polilinha
   * inteira por um vetor; vértice a vértice vai por `SetGuardaCorpoProps.pontos`.
   */
  /** VISTA DEPENDENTE (0.51.0, P2.17): recorte nomeado de uma planta, com escala própria. */
  /** TRECHO DE RODAPÉ (0.55.0, P2.21): polilinha ao pé da parede, com altura e item. */
  | { type: 'AddRodape'; levelId: ObjectId; pontos: Point[]; alturaMm?: number; itemCode?: string; descricao?: string; sugerido?: boolean; spaceUid?: ElementUid | null }
  | { type: 'SetRodapeProps'; rodapeId: ObjectId; pontos?: Point[]; alturaMm?: number; itemCode?: string; descricao?: string; sugerido?: boolean | null }
  | { type: 'MoveRodape'; rodapeId: ObjectId; dx: number; dy: number }
  | { type: 'DeleteRodape'; rodapeId: ObjectId }
  /** TRECHO DE REVESTIMENTO DE PAREDE (13/12/2026). `topoMm` null = até o forro; ausentes: base 0 e até o forro. */
  | { type: 'AddRevestimento'; levelId: ObjectId; pontos: Point[]; baseMm?: number; topoMm?: number | null; camadas: CamadaParede[]; modelo?: string; sugerido?: boolean; spaceUid?: ElementUid | null }
  | { type: 'SetRevestimentoProps'; revestimentoId: ObjectId; pontos?: Point[]; baseMm?: number; topoMm?: number | null; camadas?: CamadaParede[]; modelo?: string | null; sugerido?: boolean | null }
  | { type: 'MoveRevestimento'; revestimentoId: ObjectId; dx: number; dy: number }
  | { type: 'DeleteRevestimento'; revestimentoId: ObjectId }
  /** SUB-REGIÃO DO TERRENO (0.53.0, P2.19): polígono com material de superfície. */
  | { type: 'AddSubRegiao'; levelId: ObjectId; material: MaterialDeSubRegiao; pontos: Point[]; nome?: string | null }
  | { type: 'SetSubRegiaoProps'; subRegiaoId: ObjectId; material?: MaterialDeSubRegiao; nome?: string | null; pontos?: Point[] }
  | { type: 'MoveSubRegiaoVertex'; subRegiaoId: ObjectId; index: number; to: Point }
  | { type: 'DeleteSubRegiao'; subRegiaoId: ObjectId }
  /**
   * NBR 12721 (0.100.0). Classificação em LOTE: etiquetas e ambientes
   * declarados de uma vez (a tela classifica dezenas de ambientes por clique).
   * `null` = volta a "a classificar".
   */
  | { type: 'SetNbr12721DoAmbiente'; labelIds?: ObjectId[]; declaradoIds?: ObjectId[]; nbr12721: ClassificacaoNbr12721 | null }
  /** Substitui a lista de acessórios vinculados da unidade (vaga/etiqueta/declarado por uid). */
  | { type: 'SetAcessoriosDaUnidade'; unidadeId: ObjectId; acessorios: AcessorioDaUnidade[] }
  /** Ambiente de área DECLARADA, sem geometria (estudo sem desenho, pavimento não desenhado). */
  | { type: 'AddAmbienteDeclarado'; levelId: ObjectId; nome: string; areaMm2: number; unidadeId?: ObjectId | null; nbr12721?: ClassificacaoNbr12721 | null }
  | { type: 'SetAmbienteDeclaradoProps'; declaradoId: ObjectId; nome?: string; areaMm2?: number; unidadeId?: ObjectId | null; levelId?: ObjectId }
  | { type: 'DeleteAmbienteDeclarado'; declaradoId: ObjectId }
  // VÉRTICES DO TERRENO (0.59.0)
  | {
      type: 'SetVerticeDoTerreno';
      ponto: Point;
      nome: string;
      tipo?: 'M' | 'P' | 'V' | null;
      sigmaMm?: number | null;
      metodo?: string | null;
      /** A4: sigmas por eixo (mm) e altitude elipsoidal (m). `null` apaga; ausente não mexe. */
      sigmaEMm?: number | null;
      sigmaNMm?: number | null;
      sigmaHMm?: number | null;
      altitudeM?: number | null;
      /** 0.127.0: cota do levantamento (m), no sistema do topógrafo. `null` apaga; ausente não mexe. */
      cotaM?: number | null;
    }
  | { type: 'RemoverVerticeDoTerreno'; ponto: Point }
  | {
      type: 'NomearVerticesDoTerreno';
      pontos: Point[];
      prefixo?: string;
      inicio?: number;
      /**
       * A4: o padrão do SIGEF — `<credenciado>-<tipo>-<sequencial>` ("ABCD-M-0001"),
       * uma sequência POR TIPO. O tipo é o do vértice (P quando não informado).
       * `inicio` por tipo continua de onde o credenciado parou (a numeração é dele,
       * não do imóvel: não pode repetir).
       */
      sigef?: { credenciado: string; inicio?: Partial<Record<'M' | 'P' | 'V', number>> };
    }
  // LOTEAMENTO (0.58.0)
  | { type: 'AddQuadra'; levelId: ObjectId; nome: string; pontos: Point[] }
  | { type: 'SetQuadraProps'; quadraId: ObjectId; nome?: string; pontos?: Point[] }
  | { type: 'MoveQuadraVertex'; quadraId: ObjectId; index: number; to: Point }
  | { type: 'DeleteQuadra'; quadraId: ObjectId }
  | { type: 'AddLote'; levelId: ObjectId; quadraId?: ObjectId | null; numero: string; pontos: Point[]; testadaIndex?: number | null; tipo?: TipoDeLote }
  | { type: 'SetLoteProps'; loteId: ObjectId; quadraId?: ObjectId | null; numero?: string; pontos?: Point[]; testadaIndex?: number | null; tipo?: TipoDeLote }
  | { type: 'MoveLoteVertex'; loteId: ObjectId; index: number; to: Point }
  | { type: 'DeleteLote'; loteId: ObjectId }
  | { type: 'AddVia'; levelId: ObjectId; nome: string; eixo: Point[]; larguraMm: number; calcadaMm?: number }
  | { type: 'SetViaProps'; viaId: ObjectId; nome?: string; eixo?: Point[]; larguraMm?: number; calcadaMm?: number }
  | { type: 'MoveViaVertex'; viaId: ObjectId; index: number; to: Point }
  | { type: 'DeleteVia'; viaId: ObjectId }
  | { type: 'AddAreaPublica'; levelId: ObjectId; tipo: TipoDeAreaPublica; pontos: Point[]; nome?: string | null }
  | { type: 'SetAreaPublicaProps'; areaId: ObjectId; tipo?: TipoDeAreaPublica; nome?: string | null; pontos?: Point[] }
  | { type: 'MoveAreaPublicaVertex'; areaId: ObjectId; index: number; to: Point }
  | { type: 'DeleteAreaPublica'; areaId: ObjectId }
  /** INCÊNDIO (0.83.0): área de operação dos sprinklers. `risco: null` = volta ao do estudo; `nome: null` = sem nome. */
  | { type: 'AddAreaDeOperacao'; levelId: ObjectId; pontos: Point[]; risco?: RiscoDeSprinkler | null; nome?: string | null }
  | { type: 'SetAreaDeOperacaoProps'; areaId: ObjectId; pontos?: Point[]; risco?: RiscoDeSprinkler | null; nome?: string | null }
  | { type: 'DeleteAreaDeOperacao'; areaId: ObjectId }
  /**
   * ESTUDO DE MASSA (0.90.0): bloco volumétrico. Omitidos no AddBloco: cota 0,
   * 1 pavimento, piso a piso de 3,00 m, uso RESIDENCIAL.
   */
  | { type: 'AddBloco'; levelId: ObjectId; nome: string; pontos: Point[]; cotaBaseMm?: number; pavimentos?: number; peDireitoMm?: number; uso?: UsoDoBloco }
  | { type: 'SetBlocoProps'; blocoId: ObjectId; nome?: string; pontos?: Point[]; cotaBaseMm?: number; pavimentos?: number; peDireitoMm?: number; uso?: UsoDoBloco }
  | { type: 'MoveBlocoVertex'; blocoId: ObjectId; index: number; to: Point }
  | { type: 'DeleteBloco'; blocoId: ObjectId }
  | { type: 'AddVistaDependente'; levelId: ObjectId; nome: string; recorte: { minX: number; minY: number; maxX: number; maxY: number }; denominador?: number }
  | { type: 'SetVistaDependenteProps'; vistaId: ObjectId; nome?: string; recorte?: { minX: number; minY: number; maxX: number; maxY: number }; denominador?: number }
  | { type: 'DeleteVistaDependente'; vistaId: ObjectId }
  | { type: 'AddGuardaCorpo'; levelId: ObjectId; tipo: TipoDeGuardaCorpo; pontos: Point[]; alturaMm?: number; material?: MaterialDeGuardaCorpo; itemCode?: string; descricao?: string; rotulo?: string | null; sugerido?: boolean; espessuraMm?: number; modelo?: string | null; pecas?: PecaDoGuardaCorpo[] }
  /**
   * FASES DE REFORMA (E10.2): marca paredes, aberturas, estruturas e componentes
   * de uma vez. `null` ou `'NOVO'` apaga a chave (NOVO é o padrão e a ausência).
   * Id desconhecido é recusado — marcar o que não existe é erro de quem chama.
   */
  | { type: 'SetFase'; ids: ObjectId[]; fase: FaseDeReforma | null }
  /** ETAPAS DE OBRA (0.57.0, backlog P2 "fases personalizadas"): a linha do tempo e a peça nela. */
  | { type: 'AddEtapa'; nome: string; ordem?: number }
  | { type: 'SetEtapaProps'; etapaId: ObjectId; nome?: string; ordem?: number }
  /** Apaga a etapa e solta as peças que a referenciam (nascimento e demolição). */
  | { type: 'DeleteEtapa'; etapaId: ObjectId }
  /** Campo omitido fica como está; `null` apaga. A demolição tem de vir depois do nascimento. */
  | { type: 'SetEtapaDasPecas'; ids: ObjectId[]; etapaId?: ObjectId | null; demolidaEmEtapaId?: ObjectId | null }
  | { type: 'SetGuardaCorpoProps'; guardaCorpoId: ObjectId; tipo?: TipoDeGuardaCorpo; pontos?: Point[]; alturaMm?: number; material?: MaterialDeGuardaCorpo; itemCode?: string; descricao?: string; rotulo?: string | null; sugerido?: boolean | null; espessuraMm?: number | null; modelo?: string | null; pecas?: PecaDoGuardaCorpo[] | null }
  | { type: 'MoveGuardaCorpo'; guardaCorpoId: ObjectId; dx: number; dy: number }
  | { type: 'DeleteGuardaCorpo'; guardaCorpoId: ObjectId }
  /**
   * ANOTAÇÃO (E8.1). Texto omitido em TEXTO/LEADER = "Texto"; altura omitida =
   * 250 mm do modelo; hachura omitida na HACHURA = DIAGONAL. `MoveAnotacao`
   * desloca todos os pontos; um vértice só vai por `SetAnotacaoProps.pontos`.
   */
  | { type: 'AddAnotacao'; vista: VistaDaAnotacao; tipo: TipoDeAnotacao; pontos: Point[]; texto?: string | null; alturaMm?: number; traco?: TracoDaAnotacao; hachura?: PadraoDeHachura | null; rotacaoGraus?: number; cor?: string | null; /** Obrigatória na NUVEM (0.50.0), recusada nas demais. */ revisao?: RevisaoDaNuvem; /** F7 (0.97.0) */ material?: HachuraDaCamada; fundo?: string; tracejadoMm?: [number, number]; plano?: PlanoDaAnotacao; ordem?: number }
  | { type: 'SetAnotacaoProps'; anotacaoId: ObjectId; pontos?: Point[]; texto?: string | null; alturaMm?: number; traco?: TracoDaAnotacao; hachura?: PadraoDeHachura | null; rotacaoGraus?: number; cor?: string | null; revisao?: RevisaoDaNuvem; /** F7 (0.97.0): `null` remove. */ material?: HachuraDaCamada | null; fundo?: string | null; tracejadoMm?: [number, number] | null; plano?: PlanoDaAnotacao | null; ordem?: number | null; }
  | { type: 'MoveAnotacao'; anotacaoId: ObjectId; dx: number; dy: number }
  | { type: 'DeleteAnotacao'; anotacaoId: ObjectId }
  /**
   * Um TRECHO de instalação — ver o cabeçalho de `Trecho` em `model.ts`.
   *
   * As duas cotas são OBRIGATÓRIAS, e não têm padrão. Um padrão aqui (zero, por
   * exemplo) faria toda prumada nascer degenerada e todo esgoto nascer sem
   * caimento — e um esgoto sem caimento é um desenho que fecha e não funciona.
   */
  | {
      type: 'AddTrecho';
      levelId: ObjectId;
      /** E7.2: idem `AddWall.levelUid` — o eletroduto importado do IFC num pavimento criado no mesmo lote. */
      levelUid?: ElementUid;
      disciplina: DisciplinaDeRede;
      a: Point;
      b: Point;
      cotaAMm: number;
      cotaBMm: number;
      bitolaMm: number;
      itemCode?: string | null;
      rotulo?: string | null;
      /** Um circuito já conhecido ao criar — açúcar para `circuitoIds: [id]`. Só em `ELETRICA`. */
      circuitoId?: ObjectId | null;
      /** Os circuitos que passam pelo eletroduto (lançamento automático compartilhado). */
      circuitoIds?: ObjectId[] | null;
      /** Condutores já conhecidos ao criar. */
      condutores?: number | null;
      /** Material do cano (água fria/quente) — ver `Trecho.material`. */
      material?: MaterialDeTubo | null;
      /** Calha (pluvial) — ver `Trecho.secaoCalha`. */
      secaoCalha?: SecaoDeCalha | null;
      alturaCalhaMm?: number | null;
      /** Climatização (0.92.0): sucção da linha frigorígena e isolamento. */
      bitolaSuccaoMm?: number | null;
      isolamentoMm?: number | null;
      /** Climatização E7.1 (0.93.0): a altura do duto retangular (`null` volta a redondo). */
      alturaDutoMm?: number | null;
      /** Gerado pelo lançamento automático — ver `Trecho.sugerido`. */
      sugerido?: boolean | null;
    }
  | {
      type: 'SetTrechoProps';
      trechoId: ObjectId;
      disciplina?: DisciplinaDeRede;
      cotaAMm?: number;
      cotaBMm?: number;
      bitolaMm?: number;
      itemCode?: string | null;
      rotulo?: string | null;
      /** UM circuito: `null` desliga todos; um id = só ele. Açúcar de `circuitoIds`. Ausente não mexe. */
      circuitoId?: ObjectId | null;
      /** Os circuitos do trecho, sem repetição; `[]` desliga. Ausente não mexe. */
      circuitoIds?: ObjectId[] | null;
      /** Quantos condutores passam no eletroduto. `null` = não informado. */
      condutores?: number | null;
      /** Material do cano; `null` volta ao padrão da disciplina. Ausente não mexe. */
      material?: MaterialDeTubo | null;
      /** Calha: `null` volta a tubo (e limpa a altura). Ausente não mexe. */
      secaoCalha?: SecaoDeCalha | null;
      alturaCalhaMm?: number | null;
      /** Climatização (0.92.0): sucção da linha frigorígena e isolamento. */
      bitolaSuccaoMm?: number | null;
      isolamentoMm?: number | null;
      /** Climatização E7.1 (0.93.0): a altura do duto retangular (`null` volta a redondo). */
      alturaDutoMm?: number | null;
      /** `false` aceita o caminho sugerido — ver `Trecho.sugerido`. */
      sugerido?: boolean | null;
    }
  | {
      type: 'AddTerminal';
      levelId: ObjectId;
      /** E7.2: idem `AddWall.levelUid` — o ponto importado do IFC num pavimento criado no mesmo lote. */
      levelUid?: ElementUid;
      disciplina: DisciplinaDeRede;
      tipo: string;
      at: Point;
      cotaMm: number;
      itemCode?: string | null;
      rotulo?: string | null;
      /** Classificação, quando a ferramenta já a conhece — ver `TIPOS_DE_PONTO_ELETRICO`. */
      tipoEletrico?: TipoDePontoEletrico | null;
      /** Letra do comando, quando já se sabe qual é. */
      comando?: string | null;
      /** E2.1: a letra vale no desenho inteiro (escada). `null`/`false` = do pavimento. */
      comandoGlobal?: boolean | null;
      /** Gerado pela distribuição automática — ver `Terminal.sugerida`. */
      sugerida?: boolean | null;
      /**
       * Parâmetros já na criação (13/10/2026): a ligação à rede posta pelo esgoto
       * automático nasce com `cota_da_rede: 'estimada'`. Sem isto, o lançamento
       * teria de mandar um `SetParametros` com o id que `nextId` ainda vai gerar.
       * Validados pela invariante, como os do `SetParametros`.
       */
      parametros?: Parametros;
      /** Potência já conhecida ao criar (a mínima da norma na luz sugerida). */
      potenciaW?: number | null;
      /** A variante do interruptor — ver `TIPOS_DE_INTERRUPTOR`. */
      interruptor?: TipoDeInterruptor | null;
      /** Classificação hidráulica — ver `TIPOS_DE_PONTO_HIDRAULICO`. */
      tipoHidraulico?: TipoDePontoHidraulico | null;
      /** Climatização (0.92.0): capacidade declarada (BTU/h) e a condensadora da evaporadora/derivador. */
      capacidadeBtuH?: number | null;
      /** Climatização E7.2 (0.93.0): a vazão de ar declarada, m³/h. */
      vazaoM3h?: number | null;
      condensadoraId?: ObjectId | null;
      /** Volume em litros — só faz sentido em `RESERVATORIO`; ignorado nos demais. */
      volumeL?: number | null;
      /** Papel e forma (E4.2) — só em `RESERVATORIO`; ignorados nos demais. */
      papelReservatorio?: PapelDoReservatorio | null;
      formaReservatorio?: FormaDoReservatorio | null;
      /** Fator K e posição (incêndio E1.1) — só em `SPRINKLER`; ignorados nos demais. */
      fatorK?: number | null;
      posicaoSprinkler?: PosicaoDoSprinkler | null;
      /** Extintor (incêndio E7.1) — só em `EXTINTOR`. `null` apaga. */
      agenteExtintor?: AgenteExtintor | null;
      cargaExtintorKg?: number | null;
      capacidadeExtintora?: string | null;
      /** Placa (incêndio E7.2) — só em `PLACA`: o código e o equipamento. `null` apaga. */
      codigoPlaca?: string | null;
      alvoId?: ObjectId | null;
      /** Luminária de emergência (incêndio E7.3): autonomia, min. `null` = a da ficha. */
      autonomiaMin?: number | null;
      /** Laço de alarme (incêndio E7.4): a central. `null` = fora de laço. */
      centralAlarmeId?: ObjectId | null;
      /** Reserva de incêndio (E3.2) — só na caixa de água fria; ignorada nas demais. */
      volumeRtiL?: number | null;
      /** Bomba de incêndio (E4.1): curva, NPSH requerido e, na jockey, a principal. */
      curvaBomba?: PontoDaCurvaDaBomba[] | null;
      npshrMm?: number | null;
      bombaPrincipalId?: ObjectId | null;
      /** Medidas já conhecidas ao criar (E7.1: o tanque séptico dimensionado). Ausentes = as da família. */
      larguraMm?: number | null;
      alturaMm?: number | null;
      profundidadeMm?: number | null;
      /** Incêndio E7.2: o giro em planta já na criação (a placa de rota nasce apontando). */
      rotacaoGraus?: number | null;
      /** E4.3: o quadro da entrada/medidor, quando já se sabe. */
      quadroId?: ObjectId | null;
      /** E4.4: a unidade que o medidor (e, 0.108.0, o hidrômetro) mede. */
      unidadeId?: ObjectId | null;
      /** 0.107.0: o pavimento da unidade medida (a cópia viva do tipo); ausente = o da própria unidade. */
      unidadeLevelId?: ObjectId | null;
    }
  | {
      type: 'SetTerminalProps';
      terminalId: ObjectId;
      tipo?: string;
      cotaMm?: number;
      itemCode?: string | null;
      rotulo?: string | null;
      /** `null` desliga o ponto do circuito; ausente não mexe. */
      circuitoId?: ObjectId | null;
      /** E4.3: o quadro da entrada/medidor; `null` desliga. */
      quadroId?: ObjectId | null;
      /** E4.4: a unidade que o medidor mede; `null` desliga (e leva o pavimento da unidade junto). */
      unidadeId?: ObjectId | null;
      /** 0.107.0: o pavimento da unidade medida; `null` volta ao da própria unidade. */
      unidadeLevelId?: ObjectId | null;
      potenciaW?: number | null;
      /** Letra do comando ("a", "b"). `null` apaga. */
      comando?: string | null;
      /** E2.1: a letra vale no desenho inteiro (escada). `null`/`false` = do pavimento. */
      comandoGlobal?: boolean | null;
      /** `false` aceita a posição sugerida. */
      sugerida?: boolean | null;
      interruptor?: TipoDeInterruptor | null;
      /** Classificação do ponto elétrico. `null` volta a "a classificar". */
      tipoEletrico?: TipoDePontoEletrico | null;
      /** Classificação hidráulica. `null` volta a "a classificar". */
      tipoHidraulico?: TipoDePontoHidraulico | null;
      /** Climatização (0.92.0): capacidade declarada (BTU/h) e a condensadora da evaporadora/derivador. */
      capacidadeBtuH?: number | null;
      /** Climatização E7.2 (0.93.0): a vazão de ar declarada, m³/h. */
      vazaoM3h?: number | null;
      condensadoraId?: ObjectId | null;
      /** Volume em litros (reservatório). `null` apaga. */
      volumeL?: number | null;
      /** Papel e forma do reservatório (E4.2). `null` volta ao padrão (SUPERIOR, PRISMA). */
      papelReservatorio?: PapelDoReservatorio | null;
      formaReservatorio?: FormaDoReservatorio | null;
      /** Fator K e posição do sprinkler (incêndio E1.1). `null` volta ao da ficha. */
      fatorK?: number | null;
      posicaoSprinkler?: PosicaoDoSprinkler | null;
      /** Extintor (incêndio E7.1) — só em `EXTINTOR`. `null` apaga. */
      agenteExtintor?: AgenteExtintor | null;
      cargaExtintorKg?: number | null;
      capacidadeExtintora?: string | null;
      /** Placa (incêndio E7.2) — só em `PLACA`: o código e o equipamento. `null` apaga. */
      codigoPlaca?: string | null;
      alvoId?: ObjectId | null;
      /** Luminária de emergência (incêndio E7.3): autonomia, min. `null` = a da ficha. */
      autonomiaMin?: number | null;
      /** Laço de alarme (incêndio E7.4): a central. `null` = fora de laço. */
      centralAlarmeId?: ObjectId | null;
      /** Reserva de incêndio na caixa de água fria (E3.2). `null` apaga. */
      volumeRtiL?: number | null;
      /** Bomba de incêndio (E4.1). `null` apaga. */
      curvaBomba?: PontoDaCurvaDaBomba[] | null;
      npshrMm?: number | null;
      bombaPrincipalId?: ObjectId | null;
      /** Medidas em mm. `null` volta ao padrão da família; ausente não mexe. */
      larguraMm?: number | null;
      alturaMm?: number | null;
      profundidadeMm?: number | null;
      /** Giro em planta, em graus. Normalizado para 0–359; `null` volta a 0. */
      rotacaoGraus?: number | null;
    }
  | {
      type: 'AddQuadro';
      levelId: ObjectId;
      nome: string;
      at: Point;
      cotaMm?: number;
      /** A alimentação, quando já se sabe — ver `Quadro.ligacao`/`tensaoV`/`alimentadorM`. */
      ligacao?: LigacaoDoCircuito | null;
      tensaoV?: number | null;
      alimentadorM?: number | null;
      /** E3.3: Icn (kA) dos disjuntores do quadro. */
      icnKa?: number | null;
      /** E4.1: tipo (QD/QGBT/MEDICAO) e o quadro que alimenta este. */
      tipo?: TipoDeQuadro | null;
      quadroPaiId?: ObjectId | null;
      /** E4.4: a unidade que este quadro atende. */
      unidadeId?: ObjectId | null;
    }
  | {
      type: 'SetQuadroProps';
      quadroId: ObjectId;
      nome?: string;
      cotaMm?: number;
      /** Medidas em mm. `null` volta ao padrão da família; ausente não mexe. */
      larguraMm?: number | null;
      alturaMm?: number | null;
      profundidadeMm?: number | null;
      /** Giro em planta, em graus. Normalizado para 0–359; `null` volta a 0. */
      rotacaoGraus?: number | null;
      /** A alimentação declarada — ver `Quadro.ligacao`/`tensaoV`/`alimentadorM`. */
      ligacao?: LigacaoDoCircuito | null;
      tensaoV?: number | null;
      alimentadorM?: number | null;
      /** E3.2: o DPS do quadro, inteiro; `null` tira. */
      dps?: DispositivoDPS | null;
      /** E3.3: Icn (kA) dos disjuntores do quadro; `null` tira. */
      icnKa?: number | null;
      /** E4.1: tipo e quadro-pai; `null` volta a QD / a quadro de entrada. Pai inexistente, ele mesmo ou ciclo são recusados. */
      tipo?: TipoDeQuadro | null;
      quadroPaiId?: ObjectId | null;
      /** E4.4: a unidade que este quadro atende; `null` tira. */
      unidadeId?: ObjectId | null;
    }
  /**
   * Um CIRCUITO. Exige o quadro: circuito órfão não existe — ele é o que um
   * disjuntor DE UM QUADRO protege.
   */
  | {
      type: 'AddCircuito';
      quadroId: ObjectId;
      nome: string;
      tipo?: string | null;
      tensaoV?: number | null;
      disjuntorA?: number | null;
      secaoMm2?: number | null;
      /** E2.3: neutro e PE declarados; ausentes = a conta da norma. */
      secaoNeutroMm2?: number | null;
      secaoPeMm2?: number | null;
      ligacao?: LigacaoDoCircuito | null;
      protecaoDR?: boolean | null;
      fase?: FaseDoCircuito | null;
      /** E3.3: curva do disjuntor (B/C/D). */
      curva?: CurvaDoDisjuntor | null;
      /** E4.1: circuito de reserva (sem pontos, por desenho). */
      reserva?: boolean | null;
    }
  | {
      type: 'SetCircuitoProps';
      circuitoId: ObjectId;
      /**
       * MOVER o circuito para outro quadro (E0.2, 29/09/2026). Os pontos vão
       * junto (apontam para o circuito, não para o quadro). Os eletrodutos
       * também guardam só o circuito — mas foram TRAÇADOS até o quadro antigo:
       * a rede do quadro novo precisa ser relançada. O painel avisa; o kernel
       * não apaga trecho nenhum, porque isso é decisão de quem move.
       */
      quadroId?: ObjectId;
      nome?: string;
      tipo?: string | null;
      tensaoV?: number | null;
      disjuntorA?: number | null;
      secaoMm2?: number | null;
      /** E2.3: neutro e PE declarados; ausentes = a conta da norma. */
      secaoNeutroMm2?: number | null;
      secaoPeMm2?: number | null;
      ligacao?: LigacaoDoCircuito | null;
      protecaoDR?: boolean | null;
      fase?: FaseDoCircuito | null;
      /** E3.3: curva do disjuntor (B/C/D); `null` volta à sugestão. */
      curva?: CurvaDoDisjuntor | null;
      /** E4.1: circuito de reserva. */
      reserva?: boolean | null;
    }
  /**
   * Um DISPOSITIVO DR no quadro (E3.1). `geral` protege o quadro inteiro (e
   * não lista circuitos); senão `circuitoIds` — DESTE quadro. Padrão 30 mA.
   */
  | {
      type: 'AddDR';
      quadroId: ObjectId;
      inA?: number | null;
      idnMa?: CorrenteDiferencialMa;
      polos?: PolosDoDR | null;
      geral?: boolean;
      circuitoIds?: ObjectId[];
    }
  | {
      type: 'SetDRProps';
      drId: ObjectId;
      inA?: number | null;
      idnMa?: CorrenteDiferencialMa;
      polos?: PolosDoDR | null;
      /** Virar geral limpa a lista; deixar de ser geral mantém a lista dada (ou vazia). */
      geral?: boolean;
      circuitoIds?: ObjectId[];
    }
  | { type: 'DeleteDR'; drId: ObjectId }
  /** Move UM vértice do percurso. Espelha `MoveAguaVertex`. */
  | { type: 'MoveEscadaVertex'; escadaId: ObjectId; index: number; to: Point }
  | { type: 'DeleteEscada'; escadaId: ObjectId }
  | { type: 'DeleteTrecho'; trechoId: ObjectId }
  | { type: 'DeleteTerminal'; terminalId: ObjectId }
  /**
   * Apaga o QUADRO — e os circuitos dele junto.
   *
   * ⚠️ O circuito não sobrevive ao quadro: ele é o que um disjuntor DE UM QUADRO
   * protege. Deixá-lo órfão criaria uma etiqueta solta que apareceria no quadro
   * de cargas de ninguém, e os invariantes a recusariam na leitura seguinte.
   */
  | { type: 'DeleteQuadro'; quadroId: ObjectId }
  | { type: 'DeleteCircuito'; circuitoId: ObjectId }
  /**
   * Quem CEDE o volume disputado quando dois componentes ocupam o mesmo espaço.
   *
   * Um comando só para parede e para peça de concreto porque a pergunta é a
   * mesma dos dois lados — "este componente abre mão do que divide com o
   * outro?" — e o `id` já diz qual família é. Dois comandos gêmeos obrigariam
   * quem chama a saber o tipo antes de perguntar, para responder o mesmo.
   *
   * O comando grava só a DECISÃO. O volume é recalculado a cada leitura do
   * quantitativo (`sobreposicoesDoModelo`), senão mover o pilar deixaria para
   * trás um desconto obsoleto — que não some da tela, vira número plausível.
   */
  | { type: 'SetCedeSobreposicao'; id: ObjectId; cede: boolean }
  /**
   * CORTA a parede onde a peça de concreto passa: ela deixa de atravessar o
   * pilar e termina na face dele.
   *
   * Pedido do usuário (01/09/2026): *"A parede tem de ser cortada de verdade"*.
   * Diferente de `SetCedeSobreposicao`, que só abate o volume no cálculo, aqui a
   * GEOMETRIA muda — e por isso o desconto sai de graça: a parede fica mais
   * curta, e alvenaria mais curta é menos alvenaria.
   *
   * ⚠️ Só faz sentido com a PONTE ESTRUTURAL do arranjo planar
   * (`pontesEstruturais`). Sem ela, o pedaço removido abre o anel e o ambiente
   * some — medido: sala de 4 × 3 m cai de 12,00 m² para zero.
   */
  | { type: 'CutWallAtStructural'; wallId: ObjectId; structuralId: ObjectId }
  /** Qual recuo se aplica a esta divisa. `null` tira o papel. */
  | { type: 'SetBoundaryPapel'; boundaryId: ObjectId; papel: BoundaryPapel | null }
  /**
   * O que a ESCRITURA diz deste lado: a medida da matrícula e o confrontante.
   *
   * Os dois num comando só porque é assim que se lê uma matrícula — "12,00 m
   * confrontando com a Rua das Acácias" é uma frase, não duas. `null` em
   * qualquer um apaga aquele campo; confrontante em branco vira `null`, para não
   * guardar string vazia que depois se compara com `!== null` e engana.
   */
  | {
      type: 'SetBoundaryEscritura';
      boundaryId: ObjectId;
      medidaMm: number | null;
      confrontante: string | null;
    }
  /**
   * A4 (0.60.0): o que o SIGEF pede de um trecho da divisa — tipo de limite e
   * documentos do confrontante. Ausente não mexe; `null` (ou texto vazio) apaga.
   */
  | {
      type: 'SetBoundarySigef';
      boundaryId: ObjectId;
      tipoDeLimite?: TipoDeLimite | null;
      confrontanteCns?: string | null;
      confrontanteMatricula?: string | null;
      confrontanteDocumento?: string | null;
    }
  /** Área do lote na escritura, em mm². `null` tira. */
  | { type: 'SetAreaEscritura'; areaMm2: number | null }
  | {
      /**
       * Onde o desenho fica no mundo. `null` tira a georreferência.
       *
       * Um só comando para as duas formas (lat/long e projetada) porque elas
       * descrevem o MESMO fato: separar em dois deixaria o desenho afirmar uma
       * coordenada geográfica e uma projetada que não são o mesmo lugar.
       */
      type: 'SetGeorreferencia';
      georreferencia: Georreferencia | null;
    }
  | {
      /**
       * PONTO DE ORIGEM DO PROJETO (0.127.0): onde o (0,0) do desenho cai no sistema dos arquivos, e a cota absoluta
       * dele. Substitui o registro inteiro; `null` apaga. Sem `diff`, como `SetGeorreferencia`.
       */
      type: 'SetOrigemDoProjeto';
      origem: OrigemDoProjeto | null;
    }
  /**
   * REGISTRO DO LANÇAMENTO (0.105.0): grava COM QUE ESCOLHAS um motor lançou a rede de um alvo (`null` = a planta
   * inteira; senão um quadro ou um pavimento). Upsert por (motor, alvo): as escolhas são SUBSTITUÍDAS inteiras. Vai
   * no MESMO lote do lançamento — o Ctrl+Z volta a rede e o registro juntos. Ver `RegistroDeLancamento`.
   */
  | { type: 'RegistrarLancamento'; motor: MotorDeLancamento; alvoId: ObjectId | null; escolhas: Record<string, ValorDeEscolha> }
  /**
   * Tira o registro de (motor, alvo) — o motor refez e não sobrou rede a lançar. Registro ausente não é erro: o
   * motor manda o comando sem precisar saber se havia registro (rede antiga não tem).
   */
  | { type: 'ApagarRegistroDeLancamento'; motor: MotorDeLancamento; alvoId: ObjectId | null }
  /**
   * ⚠️ RECUSADO numa parede que tem camadas (`THICKNESS_FROM_LAYERS`): lá a
   * espessura é a SOMA da composição, e usar este comando obrigaria a escolher
   * como redistribuir os milímetros entre as faixas. Escalar proporcionalmente
   * daria espessuras fracionárias e mexeria em material que ninguém mandou
   * mexer — em silêncio, que é a pior forma. Use `SetWallLayers`.
   */
  | { type: 'SetThickness'; wallId: ObjectId; thicknessMm: number }
  /**
   * ALTURA de uma parede já traçada (F4 do plano `2026-10-11-planta-recursos-video-
   * synaps.md`, 11/10/2026 — o conta-gotas copia a altura). Até aqui a altura só
   * nascia no `AddWall`. Não muda o formato do modelo (`Wall.heightMm` sempre
   * existiu), por isso não sobe `KERNEL_VERSION`; um cliente antigo que receba o
   * comando pela colaboração o recusa e avisa "recarregue" (`useBlueprintColaboracao`).
   * Recusa baixar a parede abaixo do topo de uma abertura dela — a janela furaria
   * a parede por cima, e o quantitativo daria área líquida negativa.
   */
  | { type: 'SetWallHeight'; wallId: ObjectId; heightMm: number }
  /**
   * Troca a COMPOSIÇÃO inteira da parede, e com ela a espessura.
   *
   * ─── UM COMANDO, E NÃO CINCO ────────────────────────────────────────────
   *
   * Adicionar, excluir, duplicar, reordenar e editar camada são todos ESTE
   * comando: a UI monta a lista nova inteira e manda. Cinco comandos
   * granulares custariam caro em três frentes ao mesmo tempo, e a terceira é
   * fatal: `applyBatch` revalida o modelo a cada comando, um gesto viraria
   * vários passos de desfazer, e os estados intermediários seriam INVÁLIDOS —
   * tirar uma camada antes de engrossar outra viola
   * `LAYERS_THICKNESS_MISMATCH` numa edição que, vista como um todo, fecha.
   * É a mesma razão que `TranslateEntities` documenta.
   *
   * ─── A ESPESSURA VEM JUNTO ──────────────────────────────────────────────
   *
   * `thicknessMm` é RECALCULADO como a soma — não é o chamador que informa. Uma
   * espessura passada por fora seria a segunda fonte da verdade sobre a mesma
   * medida, e a primeira coisa a divergir.
   *
   * ⚠️ A geometria NÃO se move sozinha aqui. Mudar a espessura de uma parede
   * traçada pela face exige transladar o eixo para a face escolhida ficar
   * parada — quem chama emite `TranslateEntities` com `manterJuncoes` no MESMO
   * lote, como `mudarEspessura` já faz para `SetThickness`.
   *
   * `camadas: null` volta a parede a homogênea, preservando a espessura atual.
   */
  | {
      type: 'SetWallLayers';
      wallId: ObjectId;
      camadas: CamadaParede[] | null;
      /**
       * MODELO (13/12/2026): ausente = o nome fica como está; `null`/`''` = sem modelo. Aplicar um modelo é ESTE
       * comando com as camadas e o nome — um Ctrl+Z. `camadas: null` tira o nome junto (homogênea não tem modelo).
       */
      modelo?: string | null;
    }
  /**
   * LOTE (18/12/2026): o `SetWallLayers` de várias paredes com UMA remontagem dos ambientes no fim. "Aplicar a várias
   * paredes" num pavimento de 187 levava 7 s, quase tudo refazendo os ambientes a cada parede.
   */
  | { type: 'SetWallsLayers'; paredes: { wallId: ObjectId; camadas: CamadaParede[] | null; modelo?: string | null }[] }
  /**
   * VIRAR FACES (13/12/2026): inverte a ordem das camadas — a face externa passa para o outro lado. A soma não muda,
   * então nada se move (eixo, face traçada, junções e vãos ficam). Parede homogênea recusa (`NO_LAYERS`).
   */
  | { type: 'FlipWallLayers'; wallId: ObjectId }
  /**
   * Move UMA ponta de UMA parede.
   *
   * `manterJuncoes` (padrão `false`) leva junto o que estava preso naquela ponta:
   * as pontas de outras paredes/limites que estavam no vértice, e as que
   * repousavam no CORPO da parede movida (o T). Sem ele, o vértice se desprende —
   * que é a semântica CRUA de que `conectarAgora`, `juntarPontas` e o lote de
   * `esticarParede` dependem, e por isso o padrão não pode mudar.
   */
  | {
      type: 'MoveVertex';
      wallId: ObjectId;
      end: 'a' | 'b';
      to: Point;
      manterJuncoes?: boolean;
    }
  /**
   * Desloca um CONJUNTO de paredes e limites de uma vez, rigidamente.
   *
   * Existe em vez de um lote de `MoveVertex` por três motivos independentes,
   * cada um suficiente sozinho:
   *
   * 1. `applyBatch` roda `recomputeSpaces` + `assertModelInvariants` +
   *    `snapshotHash` A CADA comando. Mover 40 paredes seriam 80 recomputações
   *    do arranjo planar num único gesto do usuário.
   * 2. **Os estados intermediários de um lote são inválidos.** `MoveVertex`
   *    mexe numa ponta de cada vez, e com uma ponta andada a parede fica mais
   *    curta — o suficiente para `OPENING_OUT_OF_BOUNDS` recusar o lote inteiro
   *    numa translação que, vista como um todo, não encurta nada. Aqui as duas
   *    pontas andam juntas: o comprimento é preservado por construção, então
   *    nenhuma abertura sai de posição.
   * 3. Um gesto = um passo de desfazer, sem depender de `runBatch` para fingir
   *    atomicidade.
   *
   * As ABERTURAS não precisam de nada: `offsetMm` é relativo à parede que as
   * hospeda, e a parede inteira andou.
   *
   * `manterJuncoes` é a diferença entre MANTER e SOLTAR: ligado, a ponta de um
   * segmento NÃO selecionado que estava presa ao bloco acompanha pela componente
   * do deslocamento paralela ao eixo dela — muda de comprimento, nunca de
   * direção. Desligado, o bloco se desprende, mantendo as próprias medidas.
   * A regra completa, e por que não é a translação crua, está em
   * `pontasDeslocadas`.
   */
  | {
      type: 'TranslateEntities';
      wallIds: ObjectId[];
      /**
       * Limites deslocados no MESMO passo das paredes. Separar em dois comandos
       * quebraria o anel do lote em cada passo intermediário — e é justamente o
       * anel que o `manterJuncoes` precisa enxergar inteiro.
       */
      boundaryIds: ObjectId[];
      /**
       * Estruturas deslocadas no mesmo passo. Elas andam RÍGIDAS: não têm
       * junção com nada (não entram no arranjo planar), então `manterJuncoes`
       * não as alcança e o delta é aplicado a cada vértice sem mais nenhuma
       * regra. Ficarem de fora seria pior do que parece — arrastar uma parede
       * com o pilar embutido deixaria o pilar para trás, no meio do ambiente.
       */
      structuralIds: ObjectId[];
      /**
       * Águas deslocadas junto. Opcional pela razão do `aguaIds` de
       * `DuplicateEntities`, e presente pela razão do `structuralIds` logo
       * acima: arrastar a casa sem levar o telhado o deixaria para trás, no ar.
       */
      aguaIds?: ObjectId[];
      /**
       * INSTALAÇÕES deslocadas junto. Mesma razão de todas as anteriores:
       * arrastar a parede sem levar o eletroduto embutido nela deixaria o cano
       * atravessando o ar, e o clash passaria a acusar um encontro que só existe
       * porque metade do desenho ficou para trás.
       *
       * ⚠️ Só x e y. As COTAS não mudam: arrastar em planta é gesto horizontal,
       * e mexer na altura por causa dele moveria o cano para dentro da laje sem
       * ninguém ter pedido.
       */
      trechoIds?: ObjectId[];
      terminalIds?: ObjectId[];
      quadroIds?: ObjectId[];
      /**
       * NÚCLEOS, VAGAS e COMPONENTES deslocados junto (20/09/2026, backlog P2 —
       * P2.4). Andam RÍGIDOS como a estrutura: o contorno do shaft, o centro da
       * vaga e o do móvel recebem o delta e nada mais — nenhum deles entra no
       * arranjo planar. Mover a vaga/o componente sugerido CONFIRMA, como o
       * terminal: quem arrastou para o lugar certo já decidiu.
       */
      nucleoIds?: ObjectId[];
      vagaIds?: ObjectId[];
      componenteIds?: ObjectId[];
      /** ESTUDO DE MASSA (0.90.0): o bloco anda rígido, como o núcleo. */
      blocoIds?: ObjectId[];
      /** CÂMERA (0.99.0): posição e alvo andam juntos. */
      cameraIds?: ObjectId[];
      /** MURO (0.104.0): o percurso anda rígido (a base do terreno fica — confira depois). */
      muroIds?: ObjectId[];
      delta: Point;
      manterJuncoes: boolean;
    }
  /**
   * ESPELHA um conjunto (17/09/2026: *"Espelhar seleção (horizontal/vertical)
   * — plantas geminadas e apartamentos espelhados"*).
   *
   * Reflexão em torno de uma reta paralela a um eixo: `eixo: 'VERTICAL'` é a
   * reta x = `em` (troca esquerda ↔ direita), `'HORIZONTAL'` é y = `em`
   * (troca frente ↔ fundos). O conjunto anda RÍGIDO, como em `DuplicateEntities`
   * — sem `manterJuncoes`: uma reflexão não é translação, e "esticar a vizinha
   * até a nova posição" não tem sentido geométrico quando a peça virou do
   * avesso. Quem espelha metade de um contorno fechado abre o anel, e o
   * ambiente derivado some — é o mesmo que acontece ao arrastar em SOLTAR.
   *
   * O que a reflexão faz com cada família:
   * - parede: `a` e `b` refletidos, SEM trocar de lugar — o `offsetMm` das
   *   aberturas é medido de `a`, e mantê-lo em `a'` põe a porta no ponto
   *   refletido; `swingReversed` inverte, porque o lado de abrir é relativo ao
   *   sentido a→b e a reflexão troca esquerda por direita.
   * - estrutura: vértices refletidos e `rotacaoDeg` negada (uma reflexão leva
   *   o giro θ em −θ, seja qual for o eixo).
   * - água, trecho, terminal, quadro: pontos refletidos; o giro do terminal e
   *   do quadro também é negado. As cotas não mudam (gesto em planta).
   *
   * `em` é aceito em MEIO milímetro: o centro de uma caixa de largura ímpar cai
   * em ,5, e 2·em − x continua inteiro.
   */
  | {
      type: 'MirrorEntities';
      wallIds: ObjectId[];
      boundaryIds: ObjectId[];
      structuralIds: ObjectId[];
      aguaIds?: ObjectId[];
      trechoIds?: ObjectId[];
      terminalIds?: ObjectId[];
      quadroIds?: ObjectId[];
      eixo: 'VERTICAL' | 'HORIZONTAL';
      /** Posição da reta de reflexão (x para VERTICAL, y para HORIZONTAL), em mm. */
      em: number;
    }
  /**
   * GIRA um conjunto em torno de um centro (18/09/2026, roadmap E0.1:
   * *"Rotacionar — P0, edição básica"*).
   *
   * Ângulo em graus INTEIROS, no mesmo sentido de `rotacaoDeg` da estrutura
   * (x' = cx + dx·cos − dy·sen, y' = cy + dx·sen + dy·cos). Múltiplos de 90°
   * são EXATOS — seno e cosseno viram 0/±1 e nenhuma coordenada é arredondada;
   * é o caso de quase todo giro em planta (virar a unidade, girar o bloco de
   * banheiros). Outros ângulos arredondam cada vértice ao milímetro: o conjunto
   * continua rígido a menos de 1 mm, e um vértice compartilhado por duas
   * paredes cai no MESMO ponto arredondado — a junção não abre.
   *
   * O que o giro faz com cada família, como no espelhamento:
   * - parede/limite: `a` e `b` girados; as aberturas mantêm o `offsetMm` (o
   *   sentido a→b se preserva num giro, então `swingReversed` NÃO muda). Se o
   *   arredondamento encurtou a parede em 1 mm e a última abertura deixou de
   *   caber, o offset recua esse milímetro — nunca `OPENING_OUT_OF_BOUNDS` por
   *   causa de um giro.
   * - estrutura: vértices girados e `rotacaoDeg` somado (normalizado a [0, 360)).
   * - água, trecho, terminal, quadro: pontos girados; o giro do terminal e do
   *   quadro é somado. As cotas não mudam (gesto em planta).
   *
   * `centro` em mm INTEIROS — é o que mantém o giro de 90° exato. Quem chama
   * arredonda o centro da caixa (`comandoDeRotacao`).
   */
  | {
      type: 'RotateEntities';
      wallIds: ObjectId[];
      boundaryIds: ObjectId[];
      structuralIds: ObjectId[];
      aguaIds?: ObjectId[];
      trechoIds?: ObjectId[];
      terminalIds?: ObjectId[];
      quadroIds?: ObjectId[];
      anguloGraus: number;
      centro: Point;
    }
  /**
   * PARÂMETROS PERSONALIZADOS (18/09/2026, E1.2): grava/apaga chaves de
   * `parametros` numa peça. `null` apaga a chave; o objeto que ficar vazio some
   * (nunca `{}`). Um comando para as oito famílias, pela chave da família + id —
   * oito comandos seriam oito cópias da mesma regra.
   */
  | {
      type: 'SetParametros';
      familia: FamiliaComParametros;
      id: ObjectId;
      valores: Record<string, ValorDeParametro | null>;
    }
  | { type: 'SplitWall'; wallId: ObjectId; at: Point }
  | { type: 'MergeWalls'; firstId: ObjectId; secondId: ObjectId }
  | { type: 'DeleteWall'; wallId: ObjectId }
  /**
   * Apaga TRECHOS de uma parede (07/12/2026, "Unir ambientes"): `deMm`/`ateMm` medidos de `a` ao longo do eixo. O que
   * sobra vira parede(s) com a mesma composição — a primeira herda o uid —; a abertura inteira num pedaço que sobra
   * vai com ele, a que o trecho apagado toca sai. Vários trechos num comando: a união é um Ctrl+Z só.
   */
  | { type: 'DeleteWallStretch'; wallId: ObjectId; trechos: { deMm: number; ateMm: number }[] }
  | { type: 'DeleteOpening'; openingId: ObjectId }
  /**
   * Alterna um dos dois eixos do símbolo de porta. Os dois são independentes —
   * ver o comentário de `Opening.hingeAtStart`/`swingReversed` em `model.ts` —
   * então o comando pede QUAL eixo, nunca os dois de uma vez.
   */
  | { type: 'FlipOpening'; openingId: ObjectId; axis: 'hinge' | 'swing' }
  /**
   * Muda o tamanho de uma abertura já inserida. Campo omitido fica como está —
   * o painel edita uma medida de cada vez, e mandar as três a cada tecla faria
   * um comando dizer que mexeu no que ninguém tocou.
   */
  | {
      type: 'SetOpeningSize';
      openingId: ObjectId;
      widthMm?: number;
      heightMm?: number;
      sillMm?: number;
    }
  /**
   * Desliza a abertura ao longo da parede que já a hospeda.
   *
   * NÃO troca de parede: `wallId` fica como está. Mudar de hospedeira é outra
   * operação, com outras perguntas (o que acontece com a orientação da folha
   * quando a parede nova aponta para outro lado?) — e resolver as duas no mesmo
   * comando esconderia a segunda dentro da primeira.
   */
  | { type: 'MoveOpening'; openingId: ObjectId; offsetMm: number }
  /**
   * Troca o TIPO de uma abertura já inserida.
   *
   * Faltava, e a falta era mais cara do que parece: o tipo só podia ser
   * escolhido no seletor ANTES do clique, então quem inseriu uma porta e
   * queria janela tinha de apagar e refazer — perdendo posição, largura,
   * altura e peitoril já ajustados. Com quatro tipos e dois deles novos, era
   * o caminho por onde todo mundo passava.
   *
   * `embutida` só é lida quando o tipo de destino é `sliding`; nos outros ela
   * é zerada, para não guardar uma afirmação sobre bolso numa janela.
   */
  | {
      type: 'SetOpeningKind';
      openingId: ObjectId;
      kind: 'door' | 'window' | 'passage' | 'sliding';
      embutida?: boolean;
    }
  /**
   * Declara ou remove o TIPO de uma abertura. `null` remove.
   *
   * Aplicar um tipo do catálogo é ESTE comando mais `SetOpeningKind` e
   * `SetOpeningSize`, num `applyBatch` — um passo de desfazer, como a
   * composição da parede. Não é um comando único "aplicar tipo" porque cada
   * um dos três já existe com as suas guardas, e um quarto que refizesse as
   * três seria a segunda cópia de cada regra.
   */
  | { type: 'SetOpeningEsquadria'; openingId: ObjectId; esquadria: Esquadria | null }
  /** VIDRO (0.91.0): fator solar, U e proteção solar da abertura. `null` remove a declaração. */
  | { type: 'SetOpeningVidro'; openingId: ObjectId; vidro: VidroDaAbertura | null }
  /** ESQUADRIA CONFIGURÁVEL (0.98.0): as folhas e a bandeira. Só porta e janela. `null` volta ao desenho de sempre. */
  | { type: 'SetOpeningConfiguracao'; openingId: ObjectId; configuracao: ConfiguracaoDaEsquadria | null }
  /**
   * EDITAR MUITAS PEÇAS num comando só (18/12/2026): cada edição é um comando da própria peça (`EDICOES_EM_LOTE`), e o
   * clone, as invariantes e a sincronização dos pavimentos acontecem UMA vez, no fim. Num lote comum, aplicar um modelo a
   * 34 janelas de um prédio levava 17 s. Vale o resultado final: tudo entra ou nada entra.
   */
  | { type: 'EditMany'; edicoes: Command[] }
  /** Nome vazio remove a etiqueta. */
  | { type: 'NameSpace'; spaceId: ObjectId; name: string; tipoDeAmbiente?: TipoDeAmbiente | null; uso?: UsoDoAmbiente | null; usoDoCatalogo?: string | null; acabamentos?: AcabamentosDoAmbiente | null; departamento?: string | null; semPiso?: boolean; paredesInteiras?: boolean }
  /**
   * NOME DE AMBIENTE POR PONTO (P2.35, Padrão ÒPURA): a etiqueta nasce em `at`,
   * no pavimento dado, no MESMO lote que cria as paredes — o ambiente ainda não
   * existe quando a lista é montada, então não há `spaceId` a apontar. Se já
   * há ambiente ali com etiqueta, ela é renomeada (não empilha); se não há
   * ambiente (as paredes não fecharam), a etiqueta fica no ponto e passa a
   * nomear o ambiente assim que ele fechar — é o que `recomputeSpaces` faz.
   */
  | { type: 'PlaceSpaceLabel'; levelId: ObjectId; at: Point; name: string; tipoDeAmbiente?: TipoDeAmbiente | null; uso?: UsoDoAmbiente | null; usoDoCatalogo?: string | null }
  /**
   * Classifica a ETIQUETA de um ambiente. `null` volta a "a classificar".
   * `acabamentos` (E7.2) SUBSTITUI o conjunto inteiro (piso, forro e rodapé);
   * `null` limpa. Ausente não mexe.
   */
  | { type: 'SetSpaceLabelProps'; labelId: ObjectId; tipoDeAmbiente?: TipoDeAmbiente | null; uso?: UsoDoAmbiente | null; usoDoCatalogo?: string | null; acabamentos?: AcabamentosDoAmbiente | null; departamento?: string | null; semPiso?: boolean; paredesInteiras?: boolean }
  /**
   * Renomeia e reposiciona um pavimento. Campo omitido fica como está — o painel
   * edita uma propriedade de cada vez.
   *
   * `elevationMm`/`defaultHeightMm` não tocam nas paredes: cada parede carrega o
   * próprio `heightMm`, e `defaultHeightMm` é só o palpite para a PRÓXIMA parede
   * do nível. Por isso o comando não pode invalidar abertura nenhuma.
   */
  | {
      type: 'SetLevelProps';
      levelId: ObjectId;
      name?: string;
      elevationMm?: number;
      defaultHeightMm?: number;
      /**
       * PAVIMENTO TIPO (E2.1): id do tipo para vincular, `null` para desvincular
       * (as cópias ficam, agora editáveis). Vincular DESCARTA o que o pavimento
       * tinha de arquitetura/estrutura — ele passa a ser a cópia do tipo.
       */
      tipoDeId?: ObjectId | null;
      /**
       * 0.106.0 (prédio automático, PA1): só no pavimento TIPO — `true` faz as cópias re-derivarem também as instalações
       * (pontos, trechos, quadros, componentes e os circuitos desses quadros); `false` desliga (o que já foi copiado fica,
       * agora editável). Ligar com instalação própria nas cópias é recusado, com a lista do que seria substituído.
       */
      copiaInstalacoes?: boolean;
    }
  /**
   * Remove um pavimento E tudo que vive nele (paredes, aberturas, limites,
   * etiquetas) — cascata. Recusa o ÚLTIMO nível: um modelo sem nível nenhum não
   * tem onde desenhar, e `useBlueprintEditor` recria um "Térreo" no vazio, o que
   * mascararia a remoção.
   */
  | { type: 'RemoveLevel'; levelId: ObjectId }
  /**
   * Cria um pavimento novo com a geometria de outro — o "copiar andar" do CAD.
   *
   * Um passo de histórico, e não um lote de `AddLevel` + N×`AddWall`: a cópia é
   * geometria derivada do modelo, então mora no kernel, testável por golden. Os
   * ids saem do contador determinístico (`nextId`), nunca de `randomUUID`.
   */
  | { type: 'DuplicateLevel'; levelId: ObjectId; novoNome: string; elevationMm: number }
  /**
   * Copia paredes, limites e aberturas para outro lugar — o "colar" do editor.
   *
   * UM comando, e não um lote de `AddWall` + N×`AddOpening`, por duas razões que
   * o lote não alcança:
   *
   * 1. **A abertura precisa do id da parede que ainda não existe.** Num lote,
   *    quem monta os comandos teria de adivinhar o id que `nextId` vai gerar no
   *    passo anterior. Aqui o de-para é interno, como já é em `DuplicateLevel`.
   * 2. **Um gesto = um passo de desfazer.** Colar seis paredes e voltar atrás
   *    seis vezes seria o mesmo defeito que `TranslateEntities` já corrigiu para
   *    o arraste.
   *
   * As aberturas hospedadas em `wallIds` **vêm junto sozinhas** — é o que faz
   * "copiar a parede" trazer a porta e a janela dela. Pedi-las também em
   * `openings` duplicaria cada uma.
   *
   * `openings` é para a abertura AVULSA: a porta copiada sem a parede, que o
   * usuário cola em outra parede qualquer. Por isso ela carrega o hospedeiro e o
   * offset de destino, decididos pela UI (a parede sob o cursor) — `delta` não
   * diz nada sobre onde uma abertura cai, porque o offset dela é medido ao longo
   * do eixo do hospedeiro, não no plano.
   */
  | {
      type: 'DuplicateEntities';
      /**
       * Nível de destino das cópias. É parâmetro, e não o nível de origem, para
       * que colar num pavimento diferente do copiado seja o mesmo comando.
       */
      levelId: ObjectId;
      wallIds: ObjectId[];
      boundaryIds: ObjectId[];
      /** Estruturas copiadas, deslocadas por `delta` como paredes e limites. */
      structuralIds: ObjectId[];
      /**
       * Águas copiadas. OPCIONAL, ao contrário das outras listas: toda chamada
       * existente foi escrita antes do telhado existir, e exigir a lista aqui
       * quebraria as onze delas para dizer `[]`.
       */
      aguaIds?: ObjectId[];
      /**
       * INSTALAÇÃO copiada (E1.3 do roadmap elétrico, 29/09/2026): pontos,
       * trechos e quadros andam pelo `delta` como as paredes. A cópia nasce SEM
       * circuito (o ponto perde `circuitoId`, o trecho perde `circuitoIds`): o
       * circuito é do quadro de origem, e a cópia num outro lugar/pavimento é
       * de outro quadro — ligar é o passo seguinte (planejador ou painel), e a
       * prévia diz isso. Opcionais pela razão de `aguaIds`.
       */
      terminalIds?: ObjectId[];
      trechoIds?: ObjectId[];
      quadroIds?: ObjectId[];
      /**
       * COMPONENTES copiados (10/10/2026, pendência da E10.4 — a matriz de
       * evaporadoras, condensadoras, reservas e mobiliário). Uid novo, sem a marca
       * de "sugerido"; o filho de CONJUNTO aponta para a cópia do pai quando o pai
       * também foi copiado, e fica solto quando não foi — a mesma regra do
       * `DuplicateLevel`. Opcional pela razão de `aguaIds`.
       */
      componenteIds?: ObjectId[];
      openings: { openingId: ObjectId; wallId: ObjectId; offsetMm: number }[];
      delta: Point;
    };

/** As famílias que carregam `parametros` — as mesmas de `assertParametros`. */
export type FamiliaComParametros = 'wall' | 'opening' | 'structural' | 'roof' | 'stair' | 'trecho' | 'terminal' | 'quadro';

export interface Diff {
  created: ObjectId[];
  updated: ObjectId[];
  deleted: ObjectId[];
  /** split/merge: quem veio de quem. Preserva linhagem quando o ID muda. */
  ancestry: Record<ObjectId, ObjectId[]>;
}

export interface CommandResult {
  model: BlueprintModel;
  diff: Diff;
  hash: string;
}

/**
 * A origem do projeto validada e limpa (0.127.0). Recusa número que não é número e coordenada fora de qualquer sistema;
 * UTM sem o sistema (CRS) é recusado pela razão de `Georreferencia.projetada`: o número existe e ninguém sabe de onde é.
 * Sem coordenada e sem cota não há o que guardar: vira `null`.
 */
function origemNormalizada(o: OrigemDoProjeto | null): OrigemDoProjeto | null {
  if (!o) return null;
  const p = o.noArquivo ?? null;
  if (p) {
    if (!Number.isFinite(p.xM) || !Number.isFinite(p.yM)) {
      throw new KernelError('BAD_ORIGEM', 'A coordenada do ponto de origem não é um número');
    }
    if (Math.abs(p.xM) > MAX_COORDENADA_DO_ARQUIVO_M || Math.abs(p.yM) > MAX_COORDENADA_DO_ARQUIVO_M) {
      throw new KernelError('BAD_ORIGEM', `Coordenada do ponto de origem fora de qualquer sistema: ${p.xM}, ${p.yM}`);
    }
    if (p.sistema !== 'LOCAL' && p.sistema !== 'UTM') {
      throw new KernelError('BAD_ORIGEM', `Sistema do ponto de origem desconhecido: ${String(p.sistema)}`);
    }
    if (p.sistema === 'UTM' && !(p.crs ?? '').trim()) {
      throw new KernelError('BAD_ORIGEM', 'Ponto de origem em UTM sem o sistema (CRS)');
    }
  }
  if (o.cotaM != null && !Number.isFinite(o.cotaM)) {
    throw new KernelError('BAD_ORIGEM', 'A cota do ponto de origem não é um número');
  }
  if (!p && o.cotaM == null) return null;
  const crs = p?.sistema === 'UTM' ? (p.crs ?? '').trim() : '';
  const definidaPor = o.definidaPor?.trim().slice(0, MAX_ORIGEM_DEFINIDA_POR) || null;
  return {
    noArquivo: p ? { xM: p.xM, yM: p.yM, sistema: p.sistema, ...(crs ? { crs } : {}) } : null,
    cotaM: o.cotaM ?? null,
    definidaPor,
  };
}

function emptyDiff(): Diff {
  return { created: [], updated: [], deleted: [], ancestry: {} };
}

/**
 * Aplica um comando sobre uma CÓPIA do modelo.
 *
 * Copiar antes de validar é o que garante que um comando rejeitado não deixa o
 * modelo pela metade: ou o diff inteiro entra, ou nada muda.
 */
/**
 * O corpo de `applyCommand`, SEM calcular o hash.
 *
 * ─── POR QUE ISTO EXISTE ────────────────────────────────────────────────────
 *
 * `snapshotHash` serializa o modelo INTEIRO e faz SHA-256 dele. Num modelo de
 * 2.000 peças isso custa ~18 ms — por comando. `applyBatch` chamava
 * `applyCommand` em laço, então um lote de n comandos pagava n hashes de um
 * modelo que cresce, e o custo virava O(n²): medido em 06/09/2026, importar as
 * 3.345 peças de um IFC estrutural real levava **62 segundos** de navegador
 * congelado. A curva não deixa dúvida — 250 peças em 0,3 s, 500 em 1,2 s,
 * 1.000 em 4,9 s, 2.000 em 21 s: dobrar quadruplica.
 *
 * E TODOS ESSES HASHES ERAM DESCARTADOS. `applyBatch` calcula o seu no fim; os
 * intermediários não eram lidos por ninguém.
 *
 * Medido função a função no mesmo modelo: `snapshotHash` 18,25 ms/chamada,
 * `assertModelInvariants` 0,50 ms, `recomputeSpaces` 0,00 ms. Por isso só o
 * hash saiu do laço — as outras duas continuam rodando a cada comando, e a
 * semântica do lote fica idêntica: invariante conferida peça a peça, arranjo
 * recomputado sempre. Adiantar essas duas economizaria menos de 1 s e mudaria
 * o que o lote garante.
 */
/** P2.32: `AddWall`/`AddStructural` (E7.2: e `AddTerminal`/`AddTrecho`) com `levelUid` apontam para um pavimento criado no mesmo lote; aqui vira `levelId`. */
function resolverLevelUid(model: BlueprintModel, command: Command): Command {
  if ((command.type !== 'AddWall' && command.type !== 'AddStructural' && command.type !== 'AddTerminal' && command.type !== 'AddTrecho') || !command.levelUid) return command;
  const nivel = model.levels.find((l) => l.uid === command.levelUid);
  if (!nivel) throw new KernelError('LEVEL_NOT_FOUND', `Nenhum pavimento com uid ${command.levelUid}`);
  const { levelUid: _levelUid, ...resto } = command;
  void _levelUid;
  return { ...resto, levelId: nivel.id } as Command;
}

/**
 * O que entra em `EditMany`: edição de UMA peça, que não lê o que outra edição do lote mudou. Criar e apagar peça
 * estrutural entram pela fundação do pré-dimensionamento, que troca centenas de estacas de uma vez.
 */
const EDICOES_EM_LOTE: ReadonlySet<Command['type']> = new Set([
  'FlipOpening',
  'SetOpeningKind',
  'SetOpeningSize',
  'SetOpeningEsquadria',
  'SetOpeningVidro',
  'SetOpeningConfiguracao',
  'SetStructuralSections',
  'AddStructural',
  'DeleteStructural',
]);

function aplicarSemHash(
  model: BlueprintModel,
  comandoCru: Command,
): { model: BlueprintModel; diff: Diff } {
  const next = cloneModel(model);
  // PAVIMENTO CRIADO NO MESMO LOTE (P2.32): `levelUid` vira `levelId` antes de tudo — inclusive antes das
  // recusas por pavimento vinculado, que leem `levelId`.
  const command = resolverLevelUid(next, comandoCru);
  recusarEdicaoEmPavimentoVinculado(model, command);
  recusarInstalacaoEmCopia(model, command);
  recusarEdicaoEmInstanciaDeGrupo(model, command);
  /**
   * Cópias de instância de grupo que existem agora — a sincronização apaga as que deixarem de ser esperadas.
   * Mutável de propósito: desagrupar (e o pavimento da origem que some) LIBERA as cópias — tira-as daqui para a
   * sincronização da cauda não as apagar como órfãs.
   */
  const copiasAntes = new Set(copiasDeInstancia(model).keys());
  /** As cópias das instâncias de `g` deixam de ser cópias: ficam como peças livres. */
  const liberarCopias = (g: Grupo) => {
    for (const [uid, dono] of copiasDeInstancia(next)) if (dono.grupo.id === g.id) copiasAntes.delete(uid);
  };
  const diff = emptyDiff();

  const executar = (command: Command): void => {
  switch (command.type) {
    case 'EditMany':
      for (const c of command.edicoes) {
        if (!EDICOES_EM_LOTE.has(c.type)) throw new KernelError('BAD_BATCH', `O comando ${c.type} não entra em EditMany`);
        executar(c);
      }
      break;

    case 'AddLevel': {
      const id = nextId(next, 'lvl');
      if (command.tipoDeId !== undefined) findLevel(next, command.tipoDeId);
      if (command.uid && next.levels.some((l) => l.uid === command.uid)) throw new KernelError('DUPLICATE_UID', `Já existe pavimento com uid ${command.uid}`);
      next.levels.push({
        id,
        uid: command.uid ?? novoUid(),
        name: command.name,
        elevationMm: command.elevationMm,
        defaultHeightMm: command.defaultHeightMm,
        ...(command.tipoDeId !== undefined ? { tipoDeId: command.tipoDeId } : {}),
      });
      diff.created.push(id);
      break;
    }

    case 'AddWall': {
      adicionarParede(next, diff, command);
      break;
    }

    // ── Lote atômico (ver o tipo) ────────────────────────────────────────────
    case 'AddWalls': {
      for (const w of command.walls) adicionarParede(next, diff, resolverLevelUid(next, { ...w, type: 'AddWall' }) as ComandoAddWall);
      break;
    }
    case 'AddOpenings': {
      for (const o of command.openings) adicionarAbertura(next, diff, { ...o, type: 'AddOpening' });
      break;
    }
    case 'PlaceSpaceLabels': {
      for (const l of command.labels) colocarEtiqueta(next, diff, { ...l, type: 'PlaceSpaceLabel' });
      break;
    }
    case 'SetWallCortina': {
      const w = findWall(next, command.wallId);
      if (command.cortina) w.cortina = { moduloMm: assertIntegerMm(roundToMm(command.cortina.moduloMm), 'moduloMm'), montanteMm: assertIntegerMm(roundToMm(command.cortina.montanteMm), 'montanteMm'), painel: command.cortina.painel };
      else delete w.cortina;
      diff.updated.push(w.id);
      break;
    }

    case 'SetWallBrise': {
      const w = findWall(next, command.wallId);
      if (command.brise) w.brise = { orientacao: command.brise.orientacao, laminaMm: assertIntegerMm(roundToMm(command.brise.laminaMm), 'laminaMm'), passoMm: assertIntegerMm(roundToMm(command.brise.passoMm), 'passoMm'), afastamentoMm: assertIntegerMm(roundToMm(command.brise.afastamentoMm), 'afastamentoMm'), lado: command.brise.lado };
      else delete w.brise;
      diff.updated.push(w.id);
      break;
    }

    case 'AddCurvedWall': {
      const arco = discretizarArco(command.a, command.b, command.passandoPor);
      if (!arco) {
        throw new KernelError('DEGENERATE_ARC', 'Os três pontos não definem um arco (colineares, coincidentes ou raio minúsculo)');
      }
      const metadado: ArcoDaParede = { centro: { x: arco.centro.x, y: arco.centro.y }, raioMm: arco.raioMm };
      for (let i = 1; i < arco.vertices.length; i++) {
        const id = nextId(next, 'wal');
        next.walls.push({
          id,
          uid: novoUid(),
          levelId: command.levelId,
          a: { ...arco.vertices[i - 1] },
          b: { ...arco.vertices[i] },
          thicknessMm: command.camadas ? somaDasCamadas(command.camadas) : command.thicknessMm,
          heightMm: command.heightMm,
          ...(command.camadas ? { camadas: clonarCamadas(command.camadas) } : {}),
          ...(command.alinhamento && command.alinhamento !== 'EIXO' ? { alinhamento: command.alinhamento } : {}),
          arco: { centro: { ...metadado.centro }, raioMm: metadado.raioMm },
        });
        diff.created.push(id);
      }
      break;
    }

    case 'AddOpening': {
      adicionarAbertura(next, diff, command);
      break;
    }
    case 'AddBoundary': {
      // A MESMA guarda de `AddWall`. Faltava enquanto nenhuma UI criava limite:
      // agora que se desenha terreno clicando, dois cliques no mesmo vértice
      // produziriam uma aresta nula, que o arranjo planar engole sem erro — o
      // lado sumiria do anel e a área do lote sairia menor, calada.
      if (pointsEqual(command.a, command.b)) {
        throw new KernelError('DEGENERATE_BOUNDARY', 'Limite de comprimento zero');
      }
      findLevel(next, command.levelId);
      const id = nextId(next, 'bnd');
      next.boundaries.push({
        id,
        uid: novoUid(),
        levelId: command.levelId,
        a: { ...command.a },
        b: { ...command.b },
        kind: command.kind ?? 'DIVISA',
        papel: command.papel ?? null,
        ...(command.kind === 'RESTRICAO'
          ? {
              restricao: {
                tipo: command.restricao?.tipo ?? 'NAO_EDIFICAVEL',
                faixaMm: assertIntegerMm(roundToMm(command.restricao?.faixaMm ?? FAIXA_PADRAO_DA_RESTRICAO[command.restricao?.tipo ?? 'NAO_EDIFICAVEL']), 'faixaMm'),
              },
            }
          : {}),
      });
      diff.created.push(id);
      break;
    }

    case 'SetBoundaryRestricao': {
      const boundary = findBoundary(next, command.boundaryId);
      if (boundary.kind !== 'RESTRICAO') throw new KernelError('BAD_RESTRICTION', 'Só a faixa restrita tem tipo e faixa');
      const atual = boundary.restricao ?? { tipo: 'NAO_EDIFICAVEL' as const, faixaMm: FAIXA_PADRAO_DA_RESTRICAO.NAO_EDIFICAVEL };
      const tipo = command.tipo ?? atual.tipo;
      const faixaMm = command.faixaMm !== undefined ? assertIntegerMm(roundToMm(command.faixaMm), 'faixaMm') : command.tipo && command.tipo !== atual.tipo ? FAIXA_PADRAO_DA_RESTRICAO[command.tipo] : atual.faixaMm;
      if (faixaMm <= 0) throw new KernelError('BAD_RESTRICTION', 'A faixa tem de ser positiva');
      boundary.restricao = { tipo, faixaMm };
      diff.updated.push(boundary.id);
      break;
    }

    case 'MoveBoundaryVertex': {
      const boundary = findBoundary(next, command.boundaryId);
      const outra = command.end === 'a' ? boundary.b : boundary.a;
      if (pointsEqual(command.to, outra)) {
        throw new KernelError('DEGENERATE_BOUNDARY', 'Mover o vértice colapsaria o limite');
      }
      boundary[command.end] = { ...command.to };
      diff.updated.push(boundary.id);
      // Sem a checagem de abertura que `MoveVertex` faz: limite não hospeda
      // porta nem janela. Encurtá-lo não pode deixar nada pendurado fora.
      break;
    }

    case 'DeleteBoundary': {
      const boundary = findBoundary(next, command.boundaryId);
      next.boundaries = next.boundaries.filter((b) => b.id !== boundary.id);
      diff.deleted.push(boundary.id);
      break;
    }

    case 'SetBoundaryPapel': {
      const boundary = findBoundary(next, command.boundaryId);
      boundary.papel = command.papel;
      diff.updated.push(boundary.id);
      break;
    }

    // ── Estrutura ────────────────────────────────────────────────────────────

    case 'AddStructural': {
      findLevel(next, command.levelId);

      const forma = FORMA_ESTRUTURAL[command.kind];
      if (!forma) {
        throw new KernelError('BAD_STRUCTURAL_KIND', `Tipo estrutural desconhecido: ${command.kind}`);
      }

      // A cardinalidade é conferida AQUI, e não só nos invariantes, para a
      // mensagem falar do gesto que falhou ("a laje precisa de 3 vértices") em
      // vez de citar um id que o usuário nunca viu.
      const minimo = pontosEsperados(command.kind);
      const ok = forma === 'AREA' ? command.pontos.length >= minimo : command.pontos.length === minimo;
      if (!ok) {
        throw new KernelError(
          'BAD_STRUCTURAL_POINTS',
          `${nomeDoTipoEstrutural(command.kind)} precisa de ${forma === 'AREA' ? `pelo menos ${minimo}` : minimo} vértice(s); recebeu ${command.pontos.length}`,
        );
      }

      const pontos = command.pontos.map((p, i) => ({
        x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`),
        y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`),
      }));

      if (forma === 'LINHA' && pointsEqual(pontos[0], pontos[1])) {
        throw new KernelError('DEGENERATE_STRUCTURAL', 'Estrutura linear de comprimento zero');
      }

      const id = nextId(next, 'str');
      next.structures.push({
        id,
        uid: novoUid(),
        levelId: command.levelId,
        kind: command.kind,
        pontos,
        larguraMm: command.larguraMm ?? 0,
        profundidadeMm: command.profundidadeMm ?? 0,
        alturaMm: command.alturaMm,
        baseMm: command.baseMm ?? 0,
        circular: command.circular ?? false,
        rotacaoDeg: command.rotacaoDeg ?? 0,
        rotulo: command.rotulo?.trim() ? command.rotulo.trim() : null,
        // Só entra quando existe: campo ausente mantém o payload canônico do
        // acervo byte a byte, que é o que preserva os hashes já publicados.
        ...(command.secaoT ? { secaoT: command.secaoT } : {}),
        ...comModelo(command.modelo),
        ...textoOuNada('itemCode', command.itemCode),
        ...textoOuNada('descricao', command.descricao),
      });
      diff.created.push(id);
      break;
    }

    case 'SetStructuralProps': {
      const s = findStructural(next, command.structuralId);
      const secaoAntes = chaveDaSecao(s);
      if (command.larguraMm !== undefined) s.larguraMm = command.larguraMm;
      if (command.profundidadeMm !== undefined) s.profundidadeMm = command.profundidadeMm;
      if (command.alturaMm !== undefined) s.alturaMm = command.alturaMm;
      if (command.baseMm !== undefined) s.baseMm = command.baseMm;
      if (command.circular !== undefined) s.circular = command.circular;
      if (command.camadas !== undefined) {
        if (command.camadas === null) delete s.camadas;
        else {
          if (s.kind !== 'LAJE') throw new KernelError('BAD_LAYER_THICKNESS', `${s.id} (${s.kind}) não tem camadas — só a laje`);
          s.camadas = clonarCamadas(command.camadas);
        }
      }
      if (command.rotacaoDeg !== undefined) {
        // Normaliza para [0, 360) — sem isso, girar dez vezes guardaria 3600 no
        // payload canônico e duas peças visualmente idênticas teriam hashes
        // diferentes.
        const g = Math.round(command.rotacaoDeg) % 360;
        s.rotacaoDeg = g < 0 ? g + 360 : g;
      }
      // String vazia vira `null`: guardar '' faria `rotulo !== null` mentir, e
      // a tela mostraria um rótulo em branco onde não há rótulo nenhum.
      if (command.rotulo !== undefined) {
        s.rotulo = command.rotulo?.trim() ? command.rotulo.trim() : null;
      }
      if (command.modelo !== undefined) {
        const nome = nomeDoModelo(command.modelo);
        if (nome) s.modelo = nome;
        else delete s.modelo;
      }
      for (const k of ['itemCode', 'descricao'] as const) {
        if (command[k] === undefined) continue;
        const v = command[k]?.trim();
        if (v) s[k] = v;
        else delete s[k];
      }
      if (chaveDaSecao(s) !== secaoAntes) delete s.porAndar;
      diff.updated.push(s.id);
      break;
    }

    case 'SetStructuralSections': {
      const porId = new Map((next.structures ?? []).map((s) => [s.id, s]));
      for (const p of command.pecas) {
        const s = porId.get(p.structuralId) ?? findStructural(next, p.structuralId);
        const secaoAntes = chaveDaSecao(s);
        for (const k of ['larguraMm', 'profundidadeMm', 'alturaMm', 'baseMm'] as const) if (p[k] !== undefined) s[k] = p[k];
        if (p.porAndar?.length) {
          // Aqui, e não nos invariantes: a limpeza dos andares desvinculados levaria o andar errado em silêncio.
          const errado = p.porAndar.find((a) => next.levels.find((l) => l.id === a.levelId)?.tipoDeId !== s.levelId);
          if (errado) throw new KernelError('BAD_STRUCTURAL', `${s.id}: ${errado.levelId} não é cópia do pavimento do pilar`);
          s.porAndar = p.porAndar.map((a) => ({ ...a }));
        }
        else if (p.porAndar !== undefined || chaveDaSecao(s) !== secaoAntes) delete s.porAndar;
        if (p.pontos) {
          if (p.pontos.length !== s.pontos.length) throw new KernelError('BAD_STRUCTURAL_POINTS', `${s.id} tem ${s.pontos.length} vértices, vieram ${p.pontos.length}`);
          const pontos = p.pontos.map((q) => ({ x: assertIntegerMm(roundToMm(q.x), 'pontos.x'), y: assertIntegerMm(roundToMm(q.y), 'pontos.y') }));
          if (FORMA_ESTRUTURAL[s.kind] === 'LINHA' && pointsEqual(pontos[0], pontos[1])) throw new KernelError('DEGENERATE_STRUCTURAL', 'Mover o vértice colapsaria a peça');
          s.pontos = pontos;
        }
        diff.updated.push(s.id);
      }
      break;
    }

    case 'CutWallAtStructural': {
      const wall = findWall(next, command.wallId);
      const peca = (next.structures ?? []).find((s) => s.id === command.structuralId);
      if (!peca) {
        throw new KernelError('NOT_FOUND', `Peça ${command.structuralId} não existe`);
      }

      const faixa = faixaDaEstruturaNaParede(wall, peca);
      if (!faixa) {
        throw new KernelError(
          'NO_OVERLAP',
          'A peça não atravessa esta parede — não há o que cortar',
        );
      }

      const comp = wallLength(wall);
      const x0 = Math.max(0, Math.round(faixa.x0));
      const x1 = Math.min(comp, Math.round(faixa.x1));
      if (x1 <= x0) {
        throw new KernelError('NO_OVERLAP', 'A peça toca a parede sem atravessá-la');
      }

      // Ponto sobre o eixo a `t` mm de `a`.
      const ux = (wall.b.x - wall.a.x) / comp;
      const uy = (wall.b.y - wall.a.y) / comp;
      const sobreOEixo = (t: number): Point => ({
        x: roundToMm(wall.a.x + ux * t),
        y: roundToMm(wall.a.y + uy * t),
      });

      const daParede = next.openings.filter((o) => o.wallId === wall.id);
      // ⚠️ A CONFERÊNCIA VEM ANTES DE QUALQUER MUTAÇÃO. Abertura que ficaria
      // partida — ou que mora inteira no pedaço removido — aborta o corte. Some
      // uma porta em silêncio é pior do que não cortar: o desenho continua
      // parecendo certo e o orçamento perde uma esquadria.
      for (const o of daParede) {
        const oFim = o.offsetMm + o.widthMm;
        const foraDoVao = oFim <= x0 || o.offsetMm >= x1;
        if (!foraDoVao) {
          throw new KernelError(
            'CUT_THROUGH_OPENING',
            `O corte atravessa a abertura ${o.id}`,
          );
        }
      }

      const sobraInicio = x0 > 0;
      const sobraFim = x1 < comp;

      // A peça cobre a parede inteira: não sobra alvenaria nenhuma.
      if (!sobraInicio && !sobraFim) {
        next.openings = next.openings.filter((o) => o.wallId !== wall.id);
        next.walls = next.walls.filter((w) => w.id !== wall.id);
        for (const o of daParede) diff.deleted.push(o.id);
        diff.deleted.push(wall.id);
        break;
      }

      // Sobra UM trecho: encurta no lugar, sem criar id novo. Manter a mesma
      // parede preserva o que estiver pendurado nela (o `alinhamento`, a decisão
      // de sobreposição) e não polui o histórico com uma peça "nova" que é a
      // mesma de antes.
      if (sobraInicio !== sobraFim) {
        if (sobraInicio) wall.b = sobreOEixo(x0);
        else {
          wall.a = sobreOEixo(x1);
          for (const o of next.openings) {
            if (o.wallId === wall.id) o.offsetMm -= x1;
          }
        }
        diff.updated.push(wall.id);
        break;
      }

      // Sobram os DOIS trechos: vira duas paredes, com o vão do concreto entre
      // elas. Mesmo idioma de `SplitWall` — ids novos, ancestralidade nos dois.
      const primeiroId = nextId(next, 'wal');
      const segundoId = nextId(next, 'wal');
      // IDENTIDADE: o trecho que contém `a` HERDA o uid (pelo spread); o outro
      // nasce com uid novo. Mesma regra de `SplitWall`, pelo mesmo motivo — ver
      // o comentário lá.
      const primeiro: Wall = { ...wall, id: primeiroId, a: { ...wall.a }, b: sobreOEixo(x0) };
      const segundo: Wall = {
        ...wall,
        id: segundoId,
        uid: novoUid(),
        a: sobreOEixo(x1),
        b: { ...wall.b },
      };

      next.walls = next.walls.filter((w) => w.id !== wall.id);
      next.walls.push(primeiro, segundo);
      next.openings = next.openings.map((o) => {
        if (o.wallId !== wall.id) return o;
        return o.offsetMm + o.widthMm <= x0
          ? { ...o, wallId: primeiroId }
          : { ...o, wallId: segundoId, offsetMm: o.offsetMm - x1 };
      });

      diff.deleted.push(wall.id);
      diff.created.push(primeiroId, segundoId);
      diff.ancestry[primeiroId] = [wall.id];
      diff.ancestry[segundoId] = [wall.id];
      break;
    }

    case 'SetFase': {
      if (command.fase !== null && !FASES_DE_REFORMA.includes(command.fase)) {
        throw new KernelError('BAD_PHASE', `Fase de reforma inválida: ${String(command.fase)}`);
      }
      for (const id of command.ids) {
        const alvo =
          next.walls.find((w) => w.id === id) ??
          next.openings.find((o) => o.id === id) ??
          (next.structures ?? []).find((s) => s.id === id) ??
          (next.componentes ?? []).find((c) => c.id === id);
        if (!alvo) throw new KernelError('NOT_FOUND', `Peça ${id} não existe`);
        if (command.fase && command.fase !== 'NOVO') alvo.fase = command.fase;
        else delete alvo.fase;
        diff.updated.push(id);
      }
      break;
    }

    case 'AddEtapa': {
      const nome = command.nome.trim();
      if (!nome || nome.length > MAX_NOME_DE_ETAPA) throw new KernelError('BAD_STAGE', `Nome de etapa inválido: ${JSON.stringify(command.nome)}`);
      const ordem = command.ordem ?? ((next.etapas ?? []).reduce((m, e) => Math.max(m, e.ordem), 0) + 1);
      if (!Number.isInteger(ordem)) throw new KernelError('BAD_STAGE', 'Ordem da etapa tem de ser inteira');
      const id = nextId(next, 'etp');
      next.etapas = [...(next.etapas ?? []), { id, uid: novoUid(), nome, ordem }];
      diff.created.push(id);
      break;
    }

    case 'SetEtapaProps': {
      const e = findEtapa(next, command.etapaId);
      if (command.nome !== undefined) {
        const nome = command.nome.trim();
        if (!nome || nome.length > MAX_NOME_DE_ETAPA) throw new KernelError('BAD_STAGE', `Nome de etapa inválido: ${JSON.stringify(command.nome)}`);
        e.nome = nome;
      }
      if (command.ordem !== undefined) {
        if (!Number.isInteger(command.ordem)) throw new KernelError('BAD_STAGE', 'Ordem da etapa tem de ser inteira');
        e.ordem = command.ordem;
      }
      diff.updated.push(e.id);
      break;
    }

    case 'DeleteEtapa': {
      findEtapa(next, command.etapaId);
      next.etapas = (next.etapas ?? []).filter((e) => e.id !== command.etapaId);
      for (const p of [...next.walls, ...next.openings, ...(next.structures ?? []), ...(next.componentes ?? [])]) {
        let tocou = false;
        if (p.etapaId === command.etapaId) {
          delete p.etapaId;
          tocou = true;
        }
        if (p.demolidaEmEtapaId === command.etapaId) {
          delete p.demolidaEmEtapaId;
          tocou = true;
        }
        if (tocou) diff.updated.push(p.id);
      }
      diff.deleted.push(command.etapaId);
      break;
    }

    case 'SetEtapaDasPecas': {
      if (command.etapaId) findEtapa(next, command.etapaId);
      if (command.demolidaEmEtapaId) findEtapa(next, command.demolidaEmEtapaId);
      for (const id of command.ids) {
        const alvo =
          next.walls.find((w) => w.id === id) ??
          next.openings.find((o) => o.id === id) ??
          (next.structures ?? []).find((s) => s.id === id) ??
          (next.componentes ?? []).find((c) => c.id === id);
        if (!alvo) throw new KernelError('NOT_FOUND', `Peça ${id} não existe`);
        if (command.etapaId !== undefined) {
          if (command.etapaId) alvo.etapaId = command.etapaId;
          else delete alvo.etapaId;
        }
        if (command.demolidaEmEtapaId !== undefined) {
          if (command.demolidaEmEtapaId) alvo.demolidaEmEtapaId = command.demolidaEmEtapaId;
          else delete alvo.demolidaEmEtapaId;
        }
        diff.updated.push(id);
      }
      break;
    }

    case 'SetCedeSobreposicao': {
      const alvo =
        next.walls.find((w) => w.id === command.id) ??
        (next.structures ?? []).find((s) => s.id === command.id);
      if (!alvo) {
        throw new KernelError('NOT_FOUND', `Componente ${command.id} não existe`);
      }
      // `false` APAGA a chave em vez de gravá-la. `cedeSobreposicao: false` e a
      // ausência significam a mesma coisa, e emitir a chave acrescentaria peso
      // ao payload canônico de todo desenho que passasse por aqui uma vez.
      if (command.cede) alvo.cedeSobreposicao = true;
      else delete alvo.cedeSobreposicao;
      diff.updated.push(alvo.id);
      break;
    }

    case 'SetStructuralKind': {
      const s = findStructural(next, command.structuralId);
      const destino = FORMA_ESTRUTURAL[command.kind];
      if (!destino) {
        throw new KernelError('BAD_STRUCTURAL_KIND', `Tipo estrutural desconhecido: ${command.kind}`);
      }
      if (destino !== FORMA_ESTRUTURAL[s.kind]) {
        throw new KernelError(
          'STRUCTURAL_SHAPE_MISMATCH',
          `Não dá para converter ${nomeDoTipoEstrutural(s.kind)} em ${nomeDoTipoEstrutural(command.kind)}: as formas geométricas são diferentes`,
        );
      }
      s.kind = command.kind;
      if (s.kind !== 'PILAR') delete s.porAndar;
      diff.updated.push(s.id);
      break;
    }

    case 'MoveStructuralVertex': {
      const s = findStructural(next, command.structuralId);
      if (command.index < 0 || command.index >= s.pontos.length) {
        throw new KernelError(
          'BAD_STRUCTURAL_POINTS',
          `Vértice ${command.index} fora de ${s.id} (${s.pontos.length} vértices)`,
        );
      }
      const to = {
        x: assertIntegerMm(roundToMm(command.to.x), 'to.x'),
        y: assertIntegerMm(roundToMm(command.to.y), 'to.y'),
      };
      // Colapsar o eixo da viga é o mesmo defeito que `MoveBoundaryVertex`
      // recusa no limite: a peça continua na tela e o volume vai a zero.
      if (FORMA_ESTRUTURAL[s.kind] === 'LINHA') {
        const outra = s.pontos[command.index === 0 ? 1 : 0];
        if (pointsEqual(to, outra)) {
          throw new KernelError('DEGENERATE_STRUCTURAL', 'Mover o vértice colapsaria a peça');
        }
      }
      s.pontos[command.index] = to;
      diff.updated.push(s.id);
      break;
    }

    case 'DeleteStructural': {
      const s = findStructural(next, command.structuralId);
      next.structures = next.structures.filter((e) => e.id !== s.id);
      diff.deleted.push(s.id);
      break;
    }

    // ── Telhado ──────────────────────────────────────────────────────────────

    case 'AddAgua': {
      findLevel(next, command.levelId);

      // A cardinalidade é conferida AQUI, e não só nos invariantes, pela razão
      // de `AddStructural`: a mensagem tem de falar do gesto que falhou, não
      // citar um id que o usuário nunca viu.
      if (command.pontos.length < 3) {
        throw new KernelError(
          'BAD_ROOF_POINTS',
          `A água precisa de pelo menos 3 vértices; recebeu ${command.pontos.length}`,
        );
      }

      const pontos = command.pontos.map((p, i) => ({
        x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`),
        y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`),
      }));

      const beiral = command.beiralIndex ?? 0;
      if (!Number.isInteger(beiral) || beiral < 0 || beiral >= pontos.length) {
        throw new KernelError(
          'BAD_ROOF_EDGE',
          `Lado ${beiral} não existe num polígono de ${pontos.length} lados`,
        );
      }

      const id = nextId(next, 'agu');
      next.roofs = [
        ...(next.roofs ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          pontos,
          beiralIndex: beiral,
          inclinacaoPct: command.inclinacaoPct,
          baseMm: command.baseMm ?? 0,
          // 120 mm é o pacote telha + trama de uma cobertura cerâmica comum. É
          // ponto de partida editável, não afirmação: o painel mostra o campo.
          espessuraMm: command.espessuraMm ?? 120,
          ...comModelo(command.modelo),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'AddRoofByExtrusion': {
      findLevel(next, command.levelId);
      const eixoA = { x: assertIntegerMm(roundToMm(command.eixoA.x), 'eixoA.x'), y: assertIntegerMm(roundToMm(command.eixoA.y), 'eixoA.y') };
      const eixoB = { x: assertIntegerMm(roundToMm(command.eixoB.x), 'eixoB.x'), y: assertIntegerMm(roundToMm(command.eixoB.y), 'eixoB.y') };
      const perfil = command.perfil.map((p, i) => ({ s: assertIntegerMm(roundToMm(p.s), `perfil[${i}].s`), z: assertIntegerMm(roundToMm(p.z), `perfil[${i}].z`) }));
      let geradas: ReturnType<typeof aguasDaExtrusao>;
      try {
        geradas = aguasDaExtrusao(eixoA, eixoB, perfil);
      } catch (e) {
        const codigo = (e as Error).message as ErroDoPerfil;
        throw new KernelError('BAD_EXTRUSION', MENSAGEM_DO_ERRO_DE_PERFIL[codigo] ?? String(codigo));
      }
      for (const g of geradas.aguas) {
        const id = nextId(next, 'agu');
        next.roofs = [
          ...(next.roofs ?? []),
          {
            id,
            uid: novoUid(),
            levelId: command.levelId,
            pontos: g.pontos,
            beiralIndex: g.beiralIndex,
            inclinacaoPct: g.inclinacaoPct,
            baseMm: g.baseMm,
            espessuraMm: command.espessuraMm ?? 120,
            extrusao: { a: { ...eixoA }, b: { ...eixoB } },
          },
        ];
        diff.created.push(id);
      }
      break;
    }

    case 'SetAguaProps': {
      const agua = findAgua(next, command.aguaId);
      if (command.inclinacaoPct !== undefined) agua.inclinacaoPct = command.inclinacaoPct;
      if (command.baseMm !== undefined) agua.baseMm = assertIntegerMm(roundToMm(command.baseMm), 'baseMm');
      if (command.espessuraMm !== undefined) {
        agua.espessuraMm = assertIntegerMm(roundToMm(command.espessuraMm), 'espessuraMm');
      }
      if (command.beiralIndex !== undefined) agua.beiralIndex = command.beiralIndex;
      if (command.camadas !== undefined) {
        // Cópia, nunca o array do chamador (a razão de `clonarCamadas` na parede).
        if (command.camadas === null) delete agua.camadas;
        else agua.camadas = clonarCamadas(command.camadas);
      }
      if (command.modelo !== undefined) {
        const nome = nomeDoModelo(command.modelo);
        if (nome) agua.modelo = nome;
        else delete agua.modelo;
      }
      diff.updated.push(agua.id);
      break;
    }

    case 'MoveAguaVertex': {
      const agua = findAgua(next, command.aguaId);
      if (command.index < 0 || command.index >= agua.pontos.length) {
        throw new KernelError(
          'BAD_ROOF_POINTS',
          `Vértice ${command.index} não existe em ${agua.id}`,
        );
      }
      agua.pontos[command.index] = {
        x: assertIntegerMm(roundToMm(command.to.x), 'to.x'),
        y: assertIntegerMm(roundToMm(command.to.y), 'to.y'),
      };
      // COBERTURA POR EXTRUSÃO: vértice movido = a água já não é a faixa que o
      // perfil fez; sai do grupo (o metadado é agrupamento, não geometria).
      delete agua.extrusao;
      diff.updated.push(agua.id);
      break;
    }

    // ── Corte ────────────────────────────────────────────────────────────────

    case 'AddCorte': {
      if (pointsEqual(command.a, command.b)) {
        throw new KernelError('DEGENERATE_SECTION', 'Linha de corte de comprimento zero');
      }
      const id = nextId(next, 'cor');
      // A letra da PRÓXIMA marca, quando ninguém disse: A, B, C… pela contagem
      // do que já existe. É palpite de rótulo, não numeração canônica — o
      // usuário troca no painel, e duas letras iguais não quebram nada.
      const proximaLetra = String.fromCharCode(65 + ((next.sections ?? []).length % 26));
      next.sections = [
        ...(next.sections ?? []),
        {
          id,
          uid: novoUid(),
          a: { ...command.a },
          b: { ...command.b },
          olharPara: command.olharPara ?? 'ESQUERDA',
          rotulo: command.rotulo?.trim() || proximaLetra,
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetCorteProps': {
      const corte = findCorte(next, command.corteId);
      if (command.olharPara !== undefined) corte.olharPara = command.olharPara;
      if (command.rotulo !== undefined) corte.rotulo = command.rotulo.trim();
      diff.updated.push(corte.id);
      break;
    }

    case 'MoveCorteVertex': {
      const corte = findCorte(next, command.corteId);
      const outra = command.end === 'a' ? corte.b : corte.a;
      if (pointsEqual(command.to, outra)) {
        throw new KernelError('DEGENERATE_SECTION', 'Mover a ponta colapsaria o corte');
      }
      corte[command.end] = {
        x: assertIntegerMm(roundToMm(command.to.x), 'to.x'),
        y: assertIntegerMm(roundToMm(command.to.y), 'to.y'),
      };
      diff.updated.push(corte.id);
      break;
    }

    case 'DeleteCorte': {
      const corte = findCorte(next, command.corteId);
      next.sections = (next.sections ?? []).filter((c) => c.id !== corte.id);
      // As anotações DO corte vão junto: sem o plano, não há onde desenhá-las (E8.1).
      const anotacoesDoCorte = (next.anotacoes ?? []).filter((a) => a.vista.tipo === 'CORTE' && a.vista.corteId === corte.id);
      next.anotacoes = (next.anotacoes ?? []).filter((a) => !(a.vista.tipo === 'CORTE' && a.vista.corteId === corte.id));
      diff.deleted.push(corte.id, ...anotacoesDoCorte.map((a) => a.id));
      break;
    }

    // ── Câmera (0.99.0) ──────────────────────────────────────────────────────

    case 'AddCamera': {
      findLevel(next, command.levelId);
      const id = nextId(next, 'cam');
      const camera: Camera = {
        id,
        uid: novoUid(),
        levelId: command.levelId,
        posicao: paraPontoMm(command.posicao, 0),
        alvo: paraPontoMm(command.alvo, 1),
        alturaOlhoMm: Math.round(command.alturaOlhoMm ?? ALTURA_DO_OLHO_PADRAO_MM),
        focalMm: Math.round(command.focalMm ?? FOCAL_PADRAO_MM),
        nome: (command.nome ?? '').trim().slice(0, MAX_NOME_DE_CAMERA).trim() || `Câmera ${(next.cameras ?? []).length + 1}`,
      };
      assertCamera(camera);
      next.cameras = [...(next.cameras ?? []), camera];
      diff.created.push(id);
      break;
    }

    case 'SetCameraProps': {
      const c = findCamera(next, command.cameraId);
      if (command.posicao !== undefined) c.posicao = paraPontoMm(command.posicao, 0);
      if (command.alvo !== undefined) c.alvo = paraPontoMm(command.alvo, 1);
      if (command.alturaOlhoMm !== undefined) c.alturaOlhoMm = Math.round(command.alturaOlhoMm);
      if (command.focalMm !== undefined) c.focalMm = Math.round(command.focalMm);
      if (command.nome !== undefined) c.nome = command.nome.trim().slice(0, MAX_NOME_DE_CAMERA).trim();
      assertCamera(c);
      diff.updated.push(c.id);
      break;
    }

    case 'DeleteCamera': {
      const c = findCamera(next, command.cameraId);
      next.cameras = (next.cameras ?? []).filter((x) => x.id !== c.id);
      diff.deleted.push(c.id);
      break;
    }

    // ── Muro (0.104.0) ───────────────────────────────────────────────────────

    case 'AddMuro': {
      findLevel(next, command.levelId);
      const id = nextId(next, 'mur');
      const tipo = command.tipo ?? 'ALVENARIA';
      const muro: Muro = {
        id,
        uid: novoUid(),
        levelId: command.levelId,
        tipo,
        pontos: command.pontos.map((p, i) => paraPontoMm(p, i)),
        alturaMm: assertIntegerMm(roundToMm(command.alturaMm ?? ALTURA_PADRAO_DO_MURO_MM), 'alturaMm'),
        espessuraMm: assertIntegerMm(roundToMm(command.espessuraMm ?? ESPESSURA_PADRAO_DO_MURO_MM), 'espessuraMm'),
        ...(tipo === 'MURETA_COM_GRADE' ? { alturaDaMuretaMm: assertIntegerMm(roundToMm(command.alturaDaMuretaMm ?? ALTURA_PADRAO_DA_MURETA_MM), 'alturaDaMuretaMm') } : {}),
        ...(command.cotasDaBaseMm ? { cotasDaBaseMm: command.cotasDaBaseMm.map((c, i) => assertIntegerMm(roundToMm(c), `cotasDaBaseMm[${i}]`)) } : {}),
        portoes: portoesDoComando(command.portoes ?? []),
        rotulo: command.rotulo?.trim().slice(0, MAX_ROTULO_DE_MURO) || null,
        ...comModelo(command.modelo),
      };
      assertMuro(muro);
      next.muros = [...(next.muros ?? []), muro];
      diff.created.push(id);
      break;
    }

    case 'SetMuroProps': {
      const m = findMuro(next, command.muroId);
      if (command.pontos !== undefined) m.pontos = command.pontos.map((p, i) => paraPontoMm(p, i));
      if (command.tipo !== undefined) m.tipo = command.tipo;
      if (command.alturaMm !== undefined) m.alturaMm = assertIntegerMm(roundToMm(command.alturaMm), 'alturaMm');
      if (command.espessuraMm !== undefined) m.espessuraMm = assertIntegerMm(roundToMm(command.espessuraMm), 'espessuraMm');
      if (command.alturaDaMuretaMm !== undefined) m.alturaDaMuretaMm = assertIntegerMm(roundToMm(command.alturaDaMuretaMm), 'alturaDaMuretaMm');
      // A mureta é só do misto: virou outro tipo, cai; virou misto sem ela, nasce com a padrão (ou a metade do muro).
      if (m.tipo !== 'MURETA_COM_GRADE') delete m.alturaDaMuretaMm;
      else if (m.alturaDaMuretaMm === undefined) m.alturaDaMuretaMm = Math.min(ALTURA_PADRAO_DA_MURETA_MM, Math.round(m.alturaMm / 2));
      if (command.cotasDaBaseMm !== undefined) {
        if (command.cotasDaBaseMm === null) delete m.cotasDaBaseMm;
        else m.cotasDaBaseMm = command.cotasDaBaseMm.map((c, i) => assertIntegerMm(roundToMm(c), `cotasDaBaseMm[${i}]`));
      }
      if (command.portoes !== undefined) m.portoes = portoesDoComando(command.portoes);
      if (command.rotulo !== undefined) m.rotulo = command.rotulo?.trim().slice(0, MAX_ROTULO_DE_MURO) || null;
      if (command.modelo !== undefined) trocarModelo(m, command.modelo);
      assertMuro(m);
      diff.updated.push(m.id);
      break;
    }

    case 'DeleteMuro': {
      const m = findMuro(next, command.muroId);
      next.muros = (next.muros ?? []).filter((x) => x.id !== m.id);
      diff.deleted.push(m.id);
      break;
    }

    // ── Eixos ────────────────────────────────────────────────────────────────

    case 'AddEixo': {
      if (pointsEqual(command.a, command.b)) {
        throw new KernelError('DEGENERATE_AXIS', 'Eixo de comprimento zero');
      }
      const id = nextId(next, 'eix');
      let nome = command.nome !== undefined ? command.nome.trim().slice(0, MAX_NOME_DE_EIXO) : null;
      if (nome === null) {
        // Palpite: VERTICAL = letra, HORIZONTAL = número (07/10/2026 — era o contrário; a planta de referência do
        // usuário tem A–D nos verticais e 1–7 nos horizontais), contando só os da mesma família já existentes.
        nome = proximoNomeDeEixo(new Set((next.eixos ?? []).map((e) => e.nome)), eixoEhVertical(command.a, command.b));
      }
      next.eixos = [
        ...(next.eixos ?? []),
        {
          id,
          uid: novoUid(),
          nome,
          a: { x: assertIntegerMm(roundToMm(command.a.x), 'a.x'), y: assertIntegerMm(roundToMm(command.a.y), 'a.y') },
          b: { x: assertIntegerMm(roundToMm(command.b.x), 'b.x'), y: assertIntegerMm(roundToMm(command.b.y), 'b.y') },
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetEixoProps': {
      const e = findEixo(next, command.eixoId);
      if (command.nome !== undefined) e.nome = command.nome.trim().slice(0, MAX_NOME_DE_EIXO);
      diff.updated.push(e.id);
      break;
    }

    case 'MoveEixoVertex': {
      const e = findEixo(next, command.eixoId);
      const outra = command.end === 'a' ? e.b : e.a;
      if (pointsEqual(command.to, outra)) throw new KernelError('DEGENERATE_AXIS', 'Mover a ponta colapsaria o eixo');
      e[command.end] = {
        x: assertIntegerMm(roundToMm(command.to.x), 'to.x'),
        y: assertIntegerMm(roundToMm(command.to.y), 'to.y'),
      };
      diff.updated.push(e.id);
      break;
    }

    case 'DeleteEixo': {
      const e = findEixo(next, command.eixoId);
      next.eixos = (next.eixos ?? []).filter((x) => x.id !== e.id);
      diff.deleted.push(e.id);
      break;
    }

    // ── Unidades ─────────────────────────────────────────────────────────────

    case 'AddUnidade': {
      const numero = command.numero.trim();
      if (!numero || numero.length > MAX_NUMERO_DE_UNIDADE) throw new KernelError('BAD_UNIT', `Número da unidade vazio ou maior que ${MAX_NUMERO_DE_UNIDADE} caracteres`);
      if ((next.unidades ?? []).some((u) => u.numero === numero)) throw new KernelError('BAD_UNIT', `Já existe a unidade "${numero}"`);
      const uids = (command.labelIds ?? []).map((id) => findLabel(next, id).uid);
      const id = nextId(next, 'und');
      next.unidades = next.unidades ?? [];
      transferirEtiquetas(next, uids, null, diff);
      next.unidades.push({
        id,
        uid: novoUid(),
        numero,
        tipologia: tipologiaValida(command.tipologia),
        pcd: command.pcd ?? false,
        etiquetaUids: [...new Set(uids)],
      });
      diff.created.push(id);
      break;
    }

    case 'SetUnidadeProps': {
      const u = findUnidade(next, command.unidadeId);
      if (command.numero !== undefined) {
        const numero = command.numero.trim();
        if (!numero || numero.length > MAX_NUMERO_DE_UNIDADE) throw new KernelError('BAD_UNIT', `Número da unidade vazio ou maior que ${MAX_NUMERO_DE_UNIDADE} caracteres`);
        if ((next.unidades ?? []).some((x) => x.id !== u.id && x.numero === numero)) throw new KernelError('BAD_UNIT', `Já existe a unidade "${numero}"`);
        u.numero = numero;
      }
      if (command.tipologia !== undefined) u.tipologia = tipologiaValida(command.tipologia);
      if (command.pcd !== undefined) u.pcd = command.pcd;
      if (command.labelIds !== undefined) {
        const uids = [...new Set(command.labelIds.map((id) => findLabel(next, id).uid))];
        transferirEtiquetas(next, uids, u.id, diff);
        u.etiquetaUids = uids;
      }
      diff.updated.push(u.id);
      break;
    }

    case 'DeleteUnidade': {
      const u = findUnidade(next, command.unidadeId);
      next.unidades = (next.unidades ?? []).filter((x) => x.id !== u.id);
      // E4.4: quadro e medidor que a citavam ficam sem unidade — não somem.
      next.quadros = (next.quadros ?? []).map((q) => (q.unidadeId === u.id ? { ...q, unidadeId: null } : q));
      next.terminais = (next.terminais ?? []).map((t) => {
        if (t.unidadeId !== u.id) return t;
        const { unidadeLevelId: _semPavimento, ...resto } = t;
        return { ...resto, unidadeId: null };
      });
      diff.deleted.push(u.id);
      break;
    }

    case 'SetUnidadeDoAmbiente': {
      const space = next.spaces.find((s) => s.id === command.spaceId);
      if (!space) throw new KernelError('SPACE_NOT_FOUND', `Ambiente inexistente: ${command.spaceId}`);
      let label = space.labelUid ? next.labels.find((l) => l.uid === space.labelUid) : undefined;
      if (!label) {
        const nome = command.nome?.trim();
        if (!nome) throw new KernelError('BAD_UNIT', 'Ambiente sem etiqueta: informe o nome para criá-la');
        const id = nextId(next, 'lbl');
        label = { id, uid: novoUid(), levelId: space.levelId, at: interiorPoint(space.ring, space.holes), name: nome, tipoDeAmbiente: null };
        next.labels.push(label);
        diff.created.push(id);
      }
      const destino = command.unidadeId === null ? null : findUnidade(next, command.unidadeId);
      transferirEtiquetas(next, [label.uid], destino?.id ?? null, diff);
      if (destino && !destino.etiquetaUids.includes(label.uid)) {
        destino.etiquetaUids.push(label.uid);
        diff.updated.push(destino.id);
      }
      break;
    }

    // ── Núcleo vertical ──────────────────────────────────────────────────────

    case 'AddNucleo': {
      findLevel(next, command.levelId);
      if (command.ateLevelId) findLevel(next, command.ateLevelId);
      if (command.ring.length < 3) throw new KernelError('BAD_CORE', `O contorno precisa de pelo menos 3 vértices; recebeu ${command.ring.length}`);
      const ring = command.ring.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `ring[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `ring[${i}].y`) }));
      const id = nextId(next, 'nuc');
      const elevador = command.tipo === 'ELEVADOR';
      next.nucleos = [
        ...(next.nucleos ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          ...(command.ateLevelId ? { ateLevelId: command.ateLevelId } : {}),
          tipo: command.tipo,
          ring,
          rotulo: command.rotulo?.trim() || null,
          ...(!elevador && command.disciplina ? { disciplina: command.disciplina } : {}),
          ...(elevador && command.pocoMm != null ? { pocoMm: assertIntegerMm(roundToMm(command.pocoMm), 'pocoMm') } : {}),
          ...(elevador && command.casaDeMaquinasMm != null ? { casaDeMaquinasMm: assertIntegerMm(roundToMm(command.casaDeMaquinasMm), 'casaDeMaquinasMm') } : {}),
          ...(elevador && command.capacidade != null ? { capacidade: Math.round(command.capacidade) } : {}),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetNucleoProps': {
      const n = findNucleo(next, command.nucleoId);
      if (command.tipo !== undefined) {
        n.tipo = command.tipo;
        // Virar shaft apaga as medidas de elevador: não há poço num shaft.
        if (n.tipo !== 'ELEVADOR') {
          delete n.pocoMm;
          delete n.casaDeMaquinasMm;
          delete n.capacidade;
        }
        // E o elevador não tem disciplina.
        if (n.tipo !== 'SHAFT') delete n.disciplina;
      }
      if (command.disciplina !== undefined) {
        if (command.disciplina && n.tipo !== 'SHAFT') throw new KernelError('BAD_CORE', 'disciplina só existe no shaft');
        if (command.disciplina) n.disciplina = command.disciplina;
        else delete n.disciplina;
      }
      if (command.ateLevelId !== undefined) {
        if (command.ateLevelId) {
          findLevel(next, command.ateLevelId);
          n.ateLevelId = command.ateLevelId;
        } else delete n.ateLevelId;
      }
      if (command.rotulo !== undefined) n.rotulo = command.rotulo?.trim() || null;
      const medida = (k: 'pocoMm' | 'casaDeMaquinasMm' | 'capacidade', v: number | null | undefined) => {
        if (v === undefined) return;
        if (n.tipo !== 'ELEVADOR') throw new KernelError('BAD_CORE', `${k} só existe no elevador`);
        if (v === null) delete n[k];
        else n[k] = k === 'capacidade' ? Math.round(v) : assertIntegerMm(roundToMm(v), k);
      };
      medida('pocoMm', command.pocoMm);
      medida('casaDeMaquinasMm', command.casaDeMaquinasMm);
      medida('capacidade', command.capacidade);
      diff.updated.push(n.id);
      break;
    }

    case 'MoveNucleoVertex': {
      const n = findNucleo(next, command.nucleoId);
      if (command.index < 0 || command.index >= n.ring.length) throw new KernelError('BAD_CORE', `Vértice ${command.index} fora do contorno`);
      n.ring = n.ring.map((p, i) => (i === command.index ? { x: assertIntegerMm(roundToMm(command.to.x), 'to.x'), y: assertIntegerMm(roundToMm(command.to.y), 'to.y') } : p));
      diff.updated.push(n.id);
      break;
    }

    case 'DeleteNucleo': {
      const n = findNucleo(next, command.nucleoId);
      next.nucleos = (next.nucleos ?? []).filter((x) => x.id !== n.id);
      diff.deleted.push(n.id);
      break;
    }

    // ── Vagas de garagem ─────────────────────────────────────────────────────

    case 'AddVaga': {
      findLevel(next, command.levelId);
      const tipo = command.tipo ?? 'COMUM';
      const padrao = DIMENSAO_DA_VAGA[tipo];
      const id = nextId(next, 'vag');
      next.vagas = [
        ...(next.vagas ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          at: { x: assertIntegerMm(roundToMm(command.at.x), 'at.x'), y: assertIntegerMm(roundToMm(command.at.y), 'at.y') },
          larguraMm: assertIntegerMm(roundToMm(command.larguraMm ?? padrao.larguraMm), 'larguraMm'),
          comprimentoMm: assertIntegerMm(roundToMm(command.comprimentoMm ?? padrao.comprimentoMm), 'comprimentoMm'),
          rotacaoGraus: ((Math.round(command.rotacaoGraus ?? 0) % 360) + 360) % 360,
          tipo,
          numero: command.numero?.trim() || null,
          ...(command.sugerida ? { sugerida: true } : {}),
          ...comModelo(command.modelo),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetVagaProps': {
      const v = findVaga(next, command.vagaId);
      if (command.tipo !== undefined && command.tipo !== v.tipo) {
        v.tipo = command.tipo;
        if (command.larguraMm === undefined) v.larguraMm = DIMENSAO_DA_VAGA[command.tipo].larguraMm;
        if (command.comprimentoMm === undefined) v.comprimentoMm = DIMENSAO_DA_VAGA[command.tipo].comprimentoMm;
      }
      if (command.larguraMm !== undefined) v.larguraMm = assertIntegerMm(roundToMm(command.larguraMm), 'larguraMm');
      if (command.comprimentoMm !== undefined) v.comprimentoMm = assertIntegerMm(roundToMm(command.comprimentoMm), 'comprimentoMm');
      if (command.rotacaoGraus !== undefined) v.rotacaoGraus = ((Math.round(command.rotacaoGraus) % 360) + 360) % 360;
      if (command.numero !== undefined) v.numero = command.numero?.trim() || null;
      if (command.sugerida !== undefined) {
        if (command.sugerida) v.sugerida = true;
        else delete v.sugerida;
      }
      if (command.modelo !== undefined) trocarModelo(v, command.modelo);
      diff.updated.push(v.id);
      break;
    }

    case 'MoveVaga': {
      const v = findVaga(next, command.vagaId);
      v.at = { x: assertIntegerMm(roundToMm(command.to.x), 'to.x'), y: assertIntegerMm(roundToMm(command.to.y), 'to.y') };
      // Mover confirma: a vaga sugerida deixa de ser sugestão, como o terminal.
      delete v.sugerida;
      diff.updated.push(v.id);
      break;
    }

    case 'DeleteVaga': {
      const v = findVaga(next, command.vagaId);
      next.vagas = (next.vagas ?? []).filter((x) => x.id !== v.id);
      diff.deleted.push(v.id);
      break;
    }

    // ── Componentes (E7.1) ──────────────────────────────────────────────────

    case 'AddComponente': {
      findLevel(next, command.levelId);
      const ficha = CATALOGO_DE_COMPONENTES[command.tipoId];
      if (!ficha) throw new KernelError('BAD_COMPONENT', `Tipo de componente desconhecido: ${String(command.tipoId)}`);
      const id = nextId(next, 'cmp');
      next.componentes = [
        ...(next.componentes ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          tipoId: command.tipoId,
          familia: command.familia ?? ficha.familia,
          at: { x: assertIntegerMm(roundToMm(command.at.x), 'at.x'), y: assertIntegerMm(roundToMm(command.at.y), 'at.y') },
          larguraMm: assertIntegerMm(roundToMm(command.larguraMm ?? ficha.larguraMm), 'larguraMm'),
          profundidadeMm: assertIntegerMm(roundToMm(command.profundidadeMm ?? ficha.profundidadeMm), 'profundidadeMm'),
          alturaMm: assertIntegerMm(roundToMm(command.alturaMm ?? ficha.alturaMm), 'alturaMm'),
          rotacaoGraus: ((Math.round(command.rotacaoGraus ?? 0) % 360) + 360) % 360,
          // Cota: a pedida, senão a da ficha (evaporadora/exaustor nascem no alto); zero não se grava.
          ...((command.cotaMm ?? ficha.cotaMm ?? 0) > 0 ? { cotaMm: assertIntegerMm(roundToMm(command.cotaMm ?? ficha.cotaMm ?? 0), 'cotaMm') } : {}),
          rotulo: command.rotulo?.trim().slice(0, MAX_ROTULO_DE_COMPONENTE) || null,
          ...(command.sugerido ? { sugerido: true } : {}),
          ...comModelo(command.modelo),
          ...comTexto('itemCode', command.itemCode),
          ...comTexto('descricao', command.descricao),
          ...pontosDoOutro(command.tipoId, command.ligaAoPonto, command.ligaAoPontoEletrico),
          ...comMateriais(normalizarMateriaisDaPeca(command.materiais, PARTES_DO_COMPONENTE[command.tipoId], `o componente ${command.tipoId}`, 'BAD_COMPONENT')),
          ...aguaQuenteDoComando(command.tipoId, command.aguaQuente),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'AddConjunto': {
      findLevel(next, command.levelId);
      const filhos = CONJUNTOS_DE_COMPONENTES[command.tipoId];
      if (!filhos) throw new KernelError('BAD_COMPONENT', `${String(command.tipoId)} não é um conjunto`);
      const fichaPai = CATALOGO_DE_COMPONENTES[command.tipoId];
      const giro = ((Math.round(command.rotacaoGraus ?? 0) % 360) + 360) % 360;
      const rad = (giro * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sen = Math.sin(rad);
      const at = { x: assertIntegerMm(roundToMm(command.at.x), 'at.x'), y: assertIntegerMm(roundToMm(command.at.y), 'at.y') };
      const ext = extensaoDoConjunto(command.tipoId);
      const idPai = nextId(next, 'cmp');
      const uidPai = novoUid();
      next.componentes = [
        ...(next.componentes ?? []),
        { id: idPai, uid: uidPai, levelId: command.levelId, tipoId: command.tipoId, familia: fichaPai.familia, at, larguraMm: ext.larguraMm, profundidadeMm: ext.profundidadeMm, alturaMm: fichaPai.alturaMm, rotacaoGraus: giro, rotulo: null },
      ];
      diff.created.push(idPai);
      for (const f of filhos) {
        const ficha = CATALOGO_DE_COMPONENTES[f.tipoId];
        const id = nextId(next, 'cmp');
        next.componentes.push({
          id,
          uid: novoUid(),
          levelId: command.levelId,
          tipoId: f.tipoId,
          familia: ficha.familia,
          at: { x: assertIntegerMm(roundToMm(at.x + (f.dxMm - ext.centroXMm) * cos - (f.dyMm - ext.centroYMm) * sen), 'at.x'), y: assertIntegerMm(roundToMm(at.y + (f.dxMm - ext.centroXMm) * sen + (f.dyMm - ext.centroYMm) * cos), 'at.y') },
          larguraMm: ficha.larguraMm,
          profundidadeMm: ficha.profundidadeMm,
          alturaMm: ficha.alturaMm,
          rotacaoGraus: (((f.rotacaoGraus + giro) % 360) + 360) % 360,
          ...((ficha.cotaMm ?? 0) > 0 ? { cotaMm: ficha.cotaMm } : {}),
          rotulo: null,
          paiUid: uidPai,
        });
        diff.created.push(id);
      }
      break;
    }

    case 'SetComponenteProps': {
      const c = findComponente(next, command.componenteId);
      if (command.tipoId !== undefined && command.tipoId !== c.tipoId) {
        const ficha = CATALOGO_DE_COMPONENTES[command.tipoId];
        if (!ficha) throw new KernelError('BAD_COMPONENT', `Tipo de componente desconhecido: ${String(command.tipoId)}`);
        c.tipoId = command.tipoId;
        if (command.familia === undefined) c.familia = ficha.familia;
        if (command.larguraMm === undefined) c.larguraMm = ficha.larguraMm;
        if (command.profundidadeMm === undefined) c.profundidadeMm = ficha.profundidadeMm;
        if (command.alturaMm === undefined) c.alturaMm = ficha.alturaMm;
        if (command.cotaMm === undefined) {
          if ((ficha.cotaMm ?? 0) > 0) c.cotaMm = ficha.cotaMm;
          else delete c.cotaMm;
        }
        // Frente 3c (revisão final): o modelo implica o tipo — trocar o tipo sem trazer outro modelo tira o nome, o item e
        // a descrição do anterior (senão o vaso que virou lavatório seguiria no orçamento como bacia).
        if (command.modelo === undefined) delete c.modelo;
        if (command.itemCode === undefined) delete c.itemCode;
        if (command.descricao === undefined) delete c.descricao;
        // 0.121.0: as partes são do tipo — trocar o tipo sem trazer materiais tira os do anterior.
        if (command.materiais === undefined) delete c.materiais;
        // 0.123.0: a escolha da água quente é da peça daquele tipo — trocar o tipo sem trazê-la volta ao padrão.
        if (command.aguaQuente === undefined) delete c.aguaQuente;
      }
      if (command.cotaMm !== undefined) {
        if (command.cotaMm == null || command.cotaMm <= 0) delete c.cotaMm;
        else c.cotaMm = assertIntegerMm(roundToMm(command.cotaMm), 'cotaMm');
      }
      if (command.familia !== undefined) c.familia = command.familia;
      if (command.larguraMm !== undefined) c.larguraMm = assertIntegerMm(roundToMm(command.larguraMm), 'larguraMm');
      if (command.profundidadeMm !== undefined) c.profundidadeMm = assertIntegerMm(roundToMm(command.profundidadeMm), 'profundidadeMm');
      if (command.alturaMm !== undefined) c.alturaMm = assertIntegerMm(roundToMm(command.alturaMm), 'alturaMm');
      if (command.rotacaoGraus !== undefined) {
        const novo = ((Math.round(command.rotacaoGraus) % 360) + 360) % 360;
        // FAMÍLIAS ANINHADAS: girar o conjunto gira os filhos em torno do centro dele.
        const delta = novo - c.rotacaoGraus;
        if (delta !== 0 && ehConjunto(c.tipoId)) {
          const rad = (delta * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sen = Math.sin(rad);
          for (const f of filhosDoConjunto(next, c)) {
            const dx = f.at.x - c.at.x;
            const dy = f.at.y - c.at.y;
            f.at = { x: assertIntegerMm(roundToMm(c.at.x + dx * cos - dy * sen), 'at.x'), y: assertIntegerMm(roundToMm(c.at.y + dx * sen + dy * cos), 'at.y') };
            f.rotacaoGraus = (((f.rotacaoGraus + delta) % 360) + 360) % 360;
            diff.updated.push(f.id);
          }
        }
        c.rotacaoGraus = novo;
      }
      if (command.rotulo !== undefined) c.rotulo = command.rotulo?.trim().slice(0, MAX_ROTULO_DE_COMPONENTE) || null;
      if (command.sugerido !== undefined) {
        if (command.sugerido) c.sugerido = true;
        else delete c.sugerido;
      }
      if (command.modelo !== undefined) trocarModelo(c, command.modelo);
      if (command.itemCode !== undefined) trocarTexto(c, 'itemCode', command.itemCode);
      if (command.descricao !== undefined) trocarTexto(c, 'descricao', command.descricao);
      if (command.materiais !== undefined) {
        const m = normalizarMateriaisDaPeca(command.materiais, PARTES_DO_COMPONENTE[c.tipoId], `o componente ${c.id}`, 'BAD_COMPONENT');
        if (m) c.materiais = m;
        else delete c.materiais;
      }
      if (command.aguaQuente !== undefined) {
        delete c.aguaQuente;
        Object.assign(c, aguaQuenteDoComando(c.tipoId, command.aguaQuente));
      }
      // O ponto declarado é só do OUTRO: pedido noutro tipo é recusado; a peça que deixa de ser OUTRO o perde.
      if (command.ligaAoPonto !== undefined || command.ligaAoPontoEletrico !== undefined) {
        const pontos = pontosDoOutro(c.tipoId, command.ligaAoPonto ?? c.ligaAoPonto ?? null, command.ligaAoPontoEletrico ?? c.ligaAoPontoEletrico ?? null);
        if (command.ligaAoPonto === null) delete pontos.ligaAoPonto;
        if (command.ligaAoPontoEletrico === null) delete pontos.ligaAoPontoEletrico;
        delete c.ligaAoPonto;
        delete c.ligaAoPontoEletrico;
        Object.assign(c, pontos);
      }
      if (c.tipoId !== 'OUTRO') {
        delete c.ligaAoPonto;
        delete c.ligaAoPontoEletrico;
      }
      diff.updated.push(c.id);
      break;
    }

    case 'MoveComponente': {
      const c = findComponente(next, command.componenteId);
      const destino = { x: assertIntegerMm(roundToMm(command.to.x), 'to.x'), y: assertIntegerMm(roundToMm(command.to.y), 'to.y') };
      // FAMÍLIAS ANINHADAS: mover o conjunto leva os filhos pelo mesmo vetor.
      const dxPai = destino.x - c.at.x;
      const dyPai = destino.y - c.at.y;
      if (ehConjunto(c.tipoId)) {
        for (const f of filhosDoConjunto(next, c)) {
          f.at = { x: f.at.x + dxPai, y: f.at.y + dyPai };
          diff.updated.push(f.id);
        }
      }
      c.at = destino;
      // Mover confirma, como o terminal e a vaga.
      delete c.sugerido;
      diff.updated.push(c.id);
      break;
    }

    case 'DeleteComponente': {
      const c = findComponente(next, command.componenteId);
      // FAMÍLIAS ANINHADAS: apagar o conjunto apaga os filhos; apagar um filho tira só ele.
      const filhos = ehConjunto(c.tipoId) ? filhosDoConjunto(next, c) : [];
      const fora = new Set([c.id, ...filhos.map((f) => f.id)]);
      next.componentes = (next.componentes ?? []).filter((x) => !fora.has(x.id));
      diff.deleted.push(...fora);
      break;
    }

    // ── Guarda-corpos (E7.3) ────────────────────────────────────────────────

    case 'AddGuardaCorpo': {
      findLevel(next, command.levelId);
      const id = nextId(next, 'grc');
      next.guardaCorpos = [
        ...(next.guardaCorpos ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          tipo: command.tipo,
          pontos: command.pontos.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) })),
          alturaMm: assertIntegerMm(roundToMm(command.alturaMm ?? ALTURA_PADRAO_DO_GUARDA_CORPO_MM[command.tipo] ?? 1100), 'alturaMm'),
          material: command.material ?? 'METALICO',
          itemCode: command.itemCode ?? '',
          descricao: command.descricao ?? '',
          rotulo: command.rotulo?.trim().slice(0, MAX_ROTULO_DE_GUARDA_CORPO) || null,
          ...(command.sugerido ? { sugerido: true } : {}),
          ...(command.espessuraMm !== undefined ? { espessuraMm: espessuraDoGuardaCorpo(command.espessuraMm) } : {}),
          ...comModelo(command.modelo),
          ...comPecas(command.pecas, id),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetGuardaCorpoProps': {
      const g = findGuardaCorpo(next, command.guardaCorpoId);
      if (command.tipo !== undefined && command.tipo !== g.tipo) {
        // Trocar o tipo puxa a altura padrão do novo quando a atual era a padrão do antigo.
        const eraPadrao = g.alturaMm === ALTURA_PADRAO_DO_GUARDA_CORPO_MM[g.tipo];
        g.tipo = command.tipo;
        if (eraPadrao && command.alturaMm === undefined) g.alturaMm = ALTURA_PADRAO_DO_GUARDA_CORPO_MM[command.tipo];
      }
      if (command.pontos !== undefined) g.pontos = command.pontos.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) }));
      if (command.alturaMm !== undefined) g.alturaMm = assertIntegerMm(roundToMm(command.alturaMm), 'alturaMm');
      if (command.material !== undefined) g.material = command.material;
      if (command.itemCode !== undefined) g.itemCode = command.itemCode;
      if (command.descricao !== undefined) g.descricao = command.descricao;
      if (command.rotulo !== undefined) g.rotulo = command.rotulo?.trim().slice(0, MAX_ROTULO_DE_GUARDA_CORPO) || null;
      if (command.sugerido !== undefined) {
        if (command.sugerido) g.sugerido = true;
        else delete g.sugerido;
      }
      if (command.espessuraMm !== undefined) {
        if (command.espessuraMm === null) delete g.espessuraMm;
        else g.espessuraMm = espessuraDoGuardaCorpo(command.espessuraMm);
      }
      if (command.modelo !== undefined) trocarModelo(g, command.modelo);
      if (command.pecas !== undefined) {
        const pecas = command.pecas === null ? undefined : normalizarPecasDoGuardaCorpo(command.pecas, g.id);
        if (pecas) g.pecas = pecas;
        else delete g.pecas;
      }
      diff.updated.push(g.id);
      break;
    }

    case 'MoveGuardaCorpo': {
      const g = findGuardaCorpo(next, command.guardaCorpoId);
      const dx = assertIntegerMm(roundToMm(command.dx), 'dx');
      const dy = assertIntegerMm(roundToMm(command.dy), 'dy');
      g.pontos = g.pontos.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      // Mover confirma, como o terminal, a vaga e o componente.
      delete g.sugerido;
      diff.updated.push(g.id);
      break;
    }

    // ── Trechos de rodapé (P2.21) ──────────────────────────────────────────

    case 'AddRodape': {
      findLevel(next, command.levelId);
      if (command.pontos.length < 2) throw new KernelError('BAD_BASEBOARD', `O rodapé precisa de 2 vértices ou mais; recebeu ${command.pontos.length}`);
      const id = nextId(next, 'rod');
      next.rodapes = [
        ...(next.rodapes ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          pontos: command.pontos.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) })),
          alturaMm: assertIntegerMm(roundToMm(command.alturaMm ?? 70), 'alturaMm'),
          itemCode: command.itemCode ?? '',
          descricao: command.descricao ?? 'Rodapé',
          ...(command.sugerido ? { sugerido: true } : {}),
          ...(command.spaceUid ? { spaceUid: command.spaceUid } : {}),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetRodapeProps': {
      const r = findRodape(next, command.rodapeId);
      if (command.pontos !== undefined) r.pontos = command.pontos.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) }));
      if (command.alturaMm !== undefined) r.alturaMm = assertIntegerMm(roundToMm(command.alturaMm), 'alturaMm');
      if (command.itemCode !== undefined) r.itemCode = command.itemCode;
      if (command.descricao !== undefined) r.descricao = command.descricao;
      if (command.sugerido !== undefined) {
        if (command.sugerido) r.sugerido = true;
        else delete r.sugerido;
      }
      diff.updated.push(r.id);
      break;
    }

    case 'MoveRodape': {
      const r = findRodape(next, command.rodapeId);
      const dx = assertIntegerMm(roundToMm(command.dx), 'dx');
      const dy = assertIntegerMm(roundToMm(command.dy), 'dy');
      r.pontos = r.pontos.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      // Mover confirma, como o guarda-corpo.
      delete r.sugerido;
      diff.updated.push(r.id);
      break;
    }

    case 'DeleteRodape': {
      const r = findRodape(next, command.rodapeId);
      next.rodapes = (next.rodapes ?? []).filter((x) => x.id !== r.id);
      diff.deleted.push(r.id);
      break;
    }

    // ── Trechos de revestimento de parede (13/12/2026) ─────────────────────

    case 'AddRevestimento': {
      findLevel(next, command.levelId);
      if (command.pontos.length < 2) throw new KernelError('BAD_WALL_FINISH', `O revestimento precisa de 2 vértices ou mais; recebeu ${command.pontos.length}`);
      const id = nextId(next, 'rev');
      next.revestimentos = [
        ...(next.revestimentos ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          pontos: command.pontos.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) })),
          baseMm: assertIntegerMm(roundToMm(command.baseMm ?? 0), 'baseMm'),
          topoMm: command.topoMm == null ? null : assertIntegerMm(roundToMm(command.topoMm), 'topoMm'),
          camadas: clonarCamadas(command.camadas) ?? [],
          ...comModelo(command.modelo),
          ...(command.sugerido ? { sugerido: true } : {}),
          ...(command.spaceUid ? { spaceUid: command.spaceUid } : {}),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetRevestimentoProps': {
      const r = findRevestimento(next, command.revestimentoId);
      if (command.pontos !== undefined) r.pontos = command.pontos.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) }));
      if (command.baseMm !== undefined) r.baseMm = assertIntegerMm(roundToMm(command.baseMm), 'baseMm');
      if (command.topoMm !== undefined) r.topoMm = command.topoMm === null ? null : assertIntegerMm(roundToMm(command.topoMm), 'topoMm');
      if (command.camadas !== undefined) r.camadas = clonarCamadas(command.camadas) ?? [];
      if (command.modelo !== undefined) {
        const nome = nomeDoModelo(command.modelo);
        if (nome) r.modelo = nome;
        else delete r.modelo;
      }
      if (command.sugerido !== undefined) {
        if (command.sugerido) r.sugerido = true;
        else delete r.sugerido;
      }
      diff.updated.push(r.id);
      break;
    }

    case 'MoveRevestimento': {
      const r = findRevestimento(next, command.revestimentoId);
      const dx = assertIntegerMm(roundToMm(command.dx), 'dx');
      const dy = assertIntegerMm(roundToMm(command.dy), 'dy');
      r.pontos = r.pontos.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      delete r.sugerido;
      diff.updated.push(r.id);
      break;
    }

    case 'DeleteRevestimento': {
      const r = findRevestimento(next, command.revestimentoId);
      next.revestimentos = (next.revestimentos ?? []).filter((x) => x.id !== r.id);
      diff.deleted.push(r.id);
      break;
    }

    // ── Sub-regiões do terreno (P2.19) ─────────────────────────────────────

    case 'AddSubRegiao': {
      findLevel(next, command.levelId);
      if (!MATERIAIS_DE_SUB_REGIAO.includes(command.material)) throw new KernelError('BAD_SUBREGION', `Material desconhecido: ${String(command.material)}`);
      if (command.pontos.length < 3) throw new KernelError('BAD_SUBREGION', `A sub-região precisa de pelo menos 3 vértices; recebeu ${command.pontos.length}`);
      const id = nextId(next, 'sub');
      next.subRegioes = [
        ...(next.subRegioes ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          material: command.material,
          pontos: command.pontos.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) })),
          nome: command.nome?.trim().slice(0, MAX_NOME_DE_SUB_REGIAO) || null,
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetSubRegiaoProps': {
      const s = findSubRegiao(next, command.subRegiaoId);
      if (command.material !== undefined) {
        if (!MATERIAIS_DE_SUB_REGIAO.includes(command.material)) throw new KernelError('BAD_SUBREGION', `Material desconhecido: ${String(command.material)}`);
        s.material = command.material;
      }
      if (command.nome !== undefined) s.nome = command.nome?.trim().slice(0, MAX_NOME_DE_SUB_REGIAO) || null;
      if (command.pontos !== undefined) s.pontos = command.pontos.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) }));
      diff.updated.push(s.id);
      break;
    }

    case 'MoveSubRegiaoVertex': {
      const s = findSubRegiao(next, command.subRegiaoId);
      if (command.index < 0 || command.index >= s.pontos.length) throw new KernelError('BAD_SUBREGION', `Vértice ${command.index} não existe em ${s.id}`);
      s.pontos[command.index] = { x: assertIntegerMm(roundToMm(command.to.x), 'to.x'), y: assertIntegerMm(roundToMm(command.to.y), 'to.y') };
      diff.updated.push(s.id);
      break;
    }

    case 'DeleteSubRegiao': {
      const s = findSubRegiao(next, command.subRegiaoId);
      next.subRegioes = (next.subRegioes ?? []).filter((x) => x.id !== s.id);
      diff.deleted.push(s.id);
      break;
    }

    // ── NBR 12721 (0.100.0) ─────────────────────────────────────────────────

    case 'SetNbr12721DoAmbiente': {
      const labelIds = command.labelIds ?? [];
      const declaradoIds = command.declaradoIds ?? [];
      if (labelIds.length === 0 && declaradoIds.length === 0) throw new KernelError('BAD_NBR12721', 'Nenhum ambiente para classificar');
      const c = classificacaoNbr12721Valida(command.nbr12721, 'Classificação NBR 12721');
      // Objeto NOVO por alvo: as cópias do pavimento tipo compartilham a
      // referência da origem até a próxima sincronização — mutar no lugar
      // mudaria a cópia sem passar pela sincronização.
      for (const id of labelIds) {
        const label = next.labels.find((l) => l.id === id);
        if (!label) throw new KernelError('LABEL_NOT_FOUND', `Etiqueta inexistente: ${id}`);
        if (c) label.nbr12721 = { ...c };
        else delete label.nbr12721;
        diff.updated.push(label.id);
      }
      for (const id of declaradoIds) {
        const a = findAmbienteDeclarado(next, id);
        if (c) a.nbr12721 = { ...c };
        else delete a.nbr12721;
        diff.updated.push(a.id);
      }
      break;
    }

    case 'SetAcessoriosDaUnidade': {
      const u = findUnidade(next, command.unidadeId);
      const lista = command.acessorios.map((a) => ({ uid: a.uid, afetaPrivativa: a.afetaPrivativa, afetaCoeficiente: a.afetaCoeficiente, ...(a.levelUid ? { levelUid: a.levelUid } : {}) }));
      // uid que NUNCA existiu é erro de quem chamou — recusado aqui, porque a
      // limpeza da cauda (que é para referência que MORREU) o descartaria calada.
      const existentes = new Set<ElementUid>([
        ...(next.vagas ?? []).map((v) => v.uid),
        ...next.labels.map((l) => l.uid),
        ...(next.ambientesDeclarados ?? []).map((a) => a.uid),
      ]);
      const desconhecido = lista.find((a) => !existentes.has(a.uid));
      if (desconhecido) throw new KernelError('BAD_UNIT', `Unidade ${u.id}: acessório inexistente ${desconhecido.uid}`);
      // Idem para o andar (0.101.0): pavimento que não é cópia seria descartado calado pela cauda.
      const copias = new Set(next.levels.filter((l) => l.tipoDeId !== undefined).map((l) => l.uid));
      const foraDeCopia = lista.find((a) => a.levelUid !== undefined && !copias.has(a.levelUid));
      if (foraDeCopia) throw new KernelError('BAD_UNIT', `Unidade ${u.id}: o acessório ${foraDeCopia.uid} aponta para um pavimento que não existe ou não é cópia do tipo`);
      // Tirar de outra unidade é o gesto ("esta vaga agora é do 102"), como as etiquetas.
      const novos = new Set(lista.map((a) => a.uid));
      for (const outra of next.unidades ?? []) {
        if (outra.id === u.id || !outra.acessorios) continue;
        const resto = outra.acessorios.filter((a) => !novos.has(a.uid));
        if (resto.length !== outra.acessorios.length) {
          if (resto.length) outra.acessorios = resto;
          else delete outra.acessorios;
          diff.updated.push(outra.id);
        }
      }
      if (lista.length) u.acessorios = lista;
      else delete u.acessorios;
      diff.updated.push(u.id);
      break;
    }

    case 'AddAmbienteDeclarado': {
      findLevel(next, command.levelId);
      const nome = nomeDeAmbienteDeclarado(command.nome);
      const id = nextId(next, 'dcl');
      const c = classificacaoNbr12721Valida(command.nbr12721, 'Classificação NBR 12721');
      next.ambientesDeclarados = [
        ...(next.ambientesDeclarados ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          nome,
          areaMm2: areaDeclaradaMm2(command.areaMm2),
          ...(command.unidadeId ? { unidadeUid: findUnidade(next, command.unidadeId).uid } : {}),
          ...(c ? { nbr12721: c } : {}),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetAmbienteDeclaradoProps': {
      const a = findAmbienteDeclarado(next, command.declaradoId);
      if (command.nome !== undefined) a.nome = nomeDeAmbienteDeclarado(command.nome);
      if (command.areaMm2 !== undefined) a.areaMm2 = areaDeclaradaMm2(command.areaMm2);
      if (command.levelId !== undefined) {
        findLevel(next, command.levelId);
        a.levelId = command.levelId;
      }
      if (command.unidadeId !== undefined) {
        if (command.unidadeId === null) delete a.unidadeUid;
        else a.unidadeUid = findUnidade(next, command.unidadeId).uid;
      }
      diff.updated.push(a.id);
      break;
    }

    case 'DeleteAmbienteDeclarado': {
      const a = findAmbienteDeclarado(next, command.declaradoId);
      next.ambientesDeclarados = (next.ambientesDeclarados ?? []).filter((x) => x.id !== a.id);
      diff.deleted.push(a.id);
      break;
    }

    // ── Vértices nomeados do terreno (0.59.0) ──────────────────────

    case 'SetVerticeDoTerreno': {
      const nome = command.nome?.trim().slice(0, MAX_NOME_DE_VERTICE) ?? '';
      if (!nome) throw new KernelError('BAD_VERTEX', 'O vértice precisa de nome');
      const ponto = paraPontoMm(command.ponto, 0);
      const lista = next.verticesDoTerreno ?? [];
      // A âncora é o PONTO, com tolerância: quem clica no vértice raramente
      // acerta o milímetro, e um nome por coordenada exata nunca seria reeditado.
      const existente = lista.find((v) => Math.hypot(v.ponto.x - ponto.x, v.ponto.y - ponto.y) <= TOLERANCIA_DO_VERTICE_MM);
      const dados: Partial<VerticeDoTerreno> = {
        nome,
        ...(command.tipo !== undefined ? { tipo: command.tipo ?? undefined } : {}),
        ...(command.sigmaMm !== undefined ? { sigmaMm: command.sigmaMm ?? undefined } : {}),
        ...(command.metodo !== undefined ? { metodo: command.metodo?.trim() || undefined } : {}),
        ...(command.sigmaEMm !== undefined ? { sigmaEMm: command.sigmaEMm ?? undefined } : {}),
        ...(command.sigmaNMm !== undefined ? { sigmaNMm: command.sigmaNMm ?? undefined } : {}),
        ...(command.sigmaHMm !== undefined ? { sigmaHMm: command.sigmaHMm ?? undefined } : {}),
        ...(command.altitudeM !== undefined ? { altitudeM: command.altitudeM ?? undefined } : {}),
        ...(command.cotaM !== undefined ? { cotaM: command.cotaM ?? undefined } : {}),
      };
      if (dados.cotaM !== undefined && !Number.isFinite(dados.cotaM)) {
        throw new KernelError('BAD_VERTEX', 'A cota do vértice não é um número');
      }
      if (existente) {
        Object.assign(existente, dados);
        diff.updated.push(existente.uid);
      } else {
        next.verticesDoTerreno = [...lista, { uid: novoUid(), ponto, ...dados, nome }];
        diff.created.push(next.verticesDoTerreno[next.verticesDoTerreno.length - 1].uid);
      }
      break;
    }

    case 'RemoverVerticeDoTerreno': {
      const ponto = paraPontoMm(command.ponto, 0);
      const lista = next.verticesDoTerreno ?? [];
      const alvo = lista.find((v) => Math.hypot(v.ponto.x - ponto.x, v.ponto.y - ponto.y) <= TOLERANCIA_DO_VERTICE_MM);
      if (!alvo) break;
      next.verticesDoTerreno = lista.filter((v) => v !== alvo);
      diff.deleted.push(alvo.uid);
      break;
    }

    /**
     * NOMEAR EM LOTE: P1, P2, P3… na ordem em que os pontos chegam (que é a do
     * anel). Um comando só, um Ctrl+Z — nomear 40 vértices um a um seria o
     * trabalho que a ferramenta existe para tirar.
     */
    case 'NomearVerticesDoTerreno': {
      const prefixo = command.prefixo?.trim() || 'P';
      const inicio = command.inicio ?? 1;
      let lista = next.verticesDoTerreno ?? [];
      // SIGEF: 4 caracteres do credenciado, o tipo, e 4 dígitos por tipo.
      const credenciado = command.sigef?.credenciado.trim().toUpperCase() ?? '';
      if (command.sigef && !/^[A-Z0-9]{4}$/.test(credenciado)) {
        throw new KernelError('BAD_VERTEX', `Código do credenciado tem 4 caracteres (letras e números): "${command.sigef.credenciado}"`);
      }
      const proximo: Record<'M' | 'P' | 'V', number> = { M: command.sigef?.inicio?.M ?? 1, P: command.sigef?.inicio?.P ?? 1, V: command.sigef?.inicio?.V ?? 1 };
      command.pontos.forEach((p, i) => {
        const ponto = paraPontoMm(p, i);
        const existente = lista.find((v) => Math.hypot(v.ponto.x - ponto.x, v.ponto.y - ponto.y) <= TOLERANCIA_DO_VERTICE_MM);
        let nome: string;
        if (command.sigef) {
          const tipo = existente?.tipo ?? 'P';
          nome = `${credenciado}-${tipo}-${String(proximo[tipo]++).padStart(4, '0')}`;
        } else {
          nome = `${prefixo}${inicio + i}`.slice(0, MAX_NOME_DE_VERTICE);
        }
        if (existente) {
          existente.nome = nome;
          diff.updated.push(existente.uid);
        } else {
          const novo: VerticeDoTerreno = { uid: novoUid(), ponto, nome };
          lista = [...lista, novo];
          diff.created.push(novo.uid);
        }
      });
      next.verticesDoTerreno = lista;
      break;
    }

    // ── Loteamento (0.58.0): quadra, lote, via e area publica ─────────

    case 'AddQuadra': {
      findLevel(next, command.levelId);
      const nome = command.nome?.trim().slice(0, MAX_NOME_DE_QUADRA) ?? '';
      if (!nome) throw new KernelError('BAD_BLOCK', 'A quadra precisa de nome');
      if (command.pontos.length < 3) throw new KernelError('BAD_BLOCK', `A quadra precisa de pelo menos 3 vértices; recebeu ${command.pontos.length}`);
      const id = nextId(next, 'qdr');
      next.quadras = [
        ...(next.quadras ?? []),
        { id, uid: novoUid(), levelId: command.levelId, nome, pontos: command.pontos.map(paraPontoMm) },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetQuadraProps': {
      const q = findQuadra(next, command.quadraId);
      if (command.nome !== undefined) {
        const nome = command.nome?.trim().slice(0, MAX_NOME_DE_QUADRA) ?? '';
        if (!nome) throw new KernelError('BAD_BLOCK', 'A quadra precisa de nome');
        q.nome = nome;
      }
      if (command.pontos !== undefined) {
        if (command.pontos.length < 3) throw new KernelError('BAD_BLOCK', 'A quadra precisa de pelo menos 3 vértices');
        q.pontos = command.pontos.map(paraPontoMm);
      }
      diff.updated.push(q.id);
      break;
    }

    case 'MoveQuadraVertex': {
      const q = findQuadra(next, command.quadraId);
      if (command.index < 0 || command.index >= q.pontos.length) throw new KernelError('BAD_BLOCK', `Vértice ${command.index} não existe em ${q.id}`);
      q.pontos[command.index] = { x: assertIntegerMm(roundToMm(command.to.x), 'to.x'), y: assertIntegerMm(roundToMm(command.to.y), 'to.y') };
      diff.updated.push(q.id);
      break;
    }

    /**
     * Apagar a quadra NAO apaga os lotes: o desenho do lote e trabalho, e
     * perde-lo por um clique na quadra seria destruicao silenciosa. Os lotes
     * ficam soltos (`quadraId = null`) e a conferencia os acusa.
     */
    case 'DeleteQuadra': {
      const q = findQuadra(next, command.quadraId);
      next.quadras = (next.quadras ?? []).filter((x) => x.id !== q.id);
      for (const l of next.lotes ?? []) {
        if (l.quadraId === q.id) {
          l.quadraId = null;
          diff.updated.push(l.id);
        }
      }
      diff.deleted.push(q.id);
      break;
    }

    case 'AddLote': {
      findLevel(next, command.levelId);
      if (command.quadraId != null) findQuadra(next, command.quadraId);
      const numero = command.numero?.trim().slice(0, MAX_NUMERO_DE_LOTE) ?? '';
      if (!numero) throw new KernelError('BAD_PLOT', 'O lote precisa de número');
      if (command.pontos.length < 3) throw new KernelError('BAD_PLOT', `O lote precisa de pelo menos 3 vértices; recebeu ${command.pontos.length}`);
      const tipo = command.tipo ?? 'LOTE';
      if (!TIPOS_DE_LOTE.includes(tipo)) throw new KernelError('BAD_PLOT', `Tipo de lote desconhecido: ${String(tipo)}`);
      const pontos = command.pontos.map(paraPontoMm);
      const testadaIndex = command.testadaIndex ?? null;
      if (testadaIndex != null && (!Number.isInteger(testadaIndex) || testadaIndex < 0 || testadaIndex >= pontos.length)) {
        throw new KernelError('BAD_PLOT', `Testada ${String(testadaIndex)} fora das ${pontos.length} arestas`);
      }
      const id = nextId(next, 'lot');
      next.lotes = [
        ...(next.lotes ?? []),
        { id, uid: novoUid(), levelId: command.levelId, quadraId: command.quadraId ?? null, numero, pontos, testadaIndex, tipo },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetLoteProps': {
      const l = findLote(next, command.loteId);
      if (command.quadraId !== undefined) {
        if (command.quadraId != null) findQuadra(next, command.quadraId);
        l.quadraId = command.quadraId ?? null;
      }
      if (command.numero !== undefined) {
        const numero = command.numero?.trim().slice(0, MAX_NUMERO_DE_LOTE) ?? '';
        if (!numero) throw new KernelError('BAD_PLOT', 'O lote precisa de número');
        l.numero = numero;
      }
      if (command.tipo !== undefined) {
        if (!TIPOS_DE_LOTE.includes(command.tipo)) throw new KernelError('BAD_PLOT', `Tipo de lote desconhecido: ${String(command.tipo)}`);
        l.tipo = command.tipo;
      }
      if (command.pontos !== undefined) {
        if (command.pontos.length < 3) throw new KernelError('BAD_PLOT', 'O lote precisa de pelo menos 3 vértices');
        l.pontos = command.pontos.map(paraPontoMm);
        // Menos vertices do que antes pode deixar a testada apontando para fora.
        if (l.testadaIndex != null && l.testadaIndex >= l.pontos.length) l.testadaIndex = null;
      }
      if (command.testadaIndex !== undefined) {
        const t = command.testadaIndex;
        if (t != null && (!Number.isInteger(t) || t < 0 || t >= l.pontos.length)) throw new KernelError('BAD_PLOT', `Testada ${String(t)} fora das ${l.pontos.length} arestas`);
        l.testadaIndex = t ?? null;
      }
      diff.updated.push(l.id);
      break;
    }

    case 'MoveLoteVertex': {
      const l = findLote(next, command.loteId);
      if (command.index < 0 || command.index >= l.pontos.length) throw new KernelError('BAD_PLOT', `Vértice ${command.index} não existe em ${l.id}`);
      l.pontos[command.index] = { x: assertIntegerMm(roundToMm(command.to.x), 'to.x'), y: assertIntegerMm(roundToMm(command.to.y), 'to.y') };
      diff.updated.push(l.id);
      break;
    }

    case 'DeleteLote': {
      const l = findLote(next, command.loteId);
      next.lotes = (next.lotes ?? []).filter((x) => x.id !== l.id);
      diff.deleted.push(l.id);
      break;
    }

    case 'AddVia': {
      findLevel(next, command.levelId);
      const nome = command.nome?.trim().slice(0, MAX_NOME_DE_VIA) ?? '';
      if (!nome) throw new KernelError('BAD_STREET', 'A via precisa de nome');
      if (command.eixo.length < 2) throw new KernelError('BAD_STREET', `O eixo da via precisa de pelo menos 2 vértices; recebeu ${command.eixo.length}`);
      const larguraMm = assertIntegerMm(roundToMm(command.larguraMm), 'larguraMm');
      if (larguraMm < 1 || larguraMm > MAX_LARGURA_DE_VIA_MM) throw new KernelError('BAD_STREET', `Largura da via fora de 1..${MAX_LARGURA_DE_VIA_MM} mm: ${larguraMm}`);
      const calcadaMm = assertIntegerMm(roundToMm(command.calcadaMm ?? 0), 'calcadaMm');
      if (calcadaMm < 0 || calcadaMm * 2 >= larguraMm) throw new KernelError('BAD_STREET', `As duas calçadas de ${calcadaMm} mm não cabem na caixa de ${larguraMm} mm`);
      const id = nextId(next, 'via');
      next.vias = [
        ...(next.vias ?? []),
        { id, uid: novoUid(), levelId: command.levelId, nome, eixo: command.eixo.map(paraPontoMm), larguraMm, calcadaMm },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetViaProps': {
      const v = findVia(next, command.viaId);
      if (command.nome !== undefined) {
        const nome = command.nome?.trim().slice(0, MAX_NOME_DE_VIA) ?? '';
        if (!nome) throw new KernelError('BAD_STREET', 'A via precisa de nome');
        v.nome = nome;
      }
      if (command.eixo !== undefined) {
        if (command.eixo.length < 2) throw new KernelError('BAD_STREET', 'O eixo da via precisa de pelo menos 2 vértices');
        v.eixo = command.eixo.map(paraPontoMm);
      }
      // Largura e calcada se conferem JUNTAS: mudar so uma das duas pode
      // deixar as calcadas maiores que a caixa.
      const larguraMm = command.larguraMm === undefined ? v.larguraMm : assertIntegerMm(roundToMm(command.larguraMm), 'larguraMm');
      const calcadaMm = command.calcadaMm === undefined ? v.calcadaMm : assertIntegerMm(roundToMm(command.calcadaMm), 'calcadaMm');
      if (larguraMm < 1 || larguraMm > MAX_LARGURA_DE_VIA_MM) throw new KernelError('BAD_STREET', `Largura da via fora de 1..${MAX_LARGURA_DE_VIA_MM} mm: ${larguraMm}`);
      if (calcadaMm < 0 || calcadaMm * 2 >= larguraMm) throw new KernelError('BAD_STREET', `As duas calçadas de ${calcadaMm} mm não cabem na caixa de ${larguraMm} mm`);
      v.larguraMm = larguraMm;
      v.calcadaMm = calcadaMm;
      diff.updated.push(v.id);
      break;
    }

    case 'MoveViaVertex': {
      const v = findVia(next, command.viaId);
      if (command.index < 0 || command.index >= v.eixo.length) throw new KernelError('BAD_STREET', `Vértice ${command.index} não existe em ${v.id}`);
      v.eixo[command.index] = { x: assertIntegerMm(roundToMm(command.to.x), 'to.x'), y: assertIntegerMm(roundToMm(command.to.y), 'to.y') };
      diff.updated.push(v.id);
      break;
    }

    case 'DeleteVia': {
      const v = findVia(next, command.viaId);
      next.vias = (next.vias ?? []).filter((x) => x.id !== v.id);
      diff.deleted.push(v.id);
      break;
    }

    case 'AddAreaPublica': {
      findLevel(next, command.levelId);
      if (!TIPOS_DE_AREA_PUBLICA.includes(command.tipo)) throw new KernelError('BAD_PUBLIC_AREA', `Tipo desconhecido: ${String(command.tipo)}`);
      if (command.pontos.length < 3) throw new KernelError('BAD_PUBLIC_AREA', `A área pública precisa de pelo menos 3 vértices; recebeu ${command.pontos.length}`);
      const id = nextId(next, 'apb');
      next.areasPublicas = [
        ...(next.areasPublicas ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          tipo: command.tipo,
          nome: command.nome?.trim().slice(0, MAX_NOME_DE_AREA_PUBLICA) || null,
          pontos: command.pontos.map(paraPontoMm),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetAreaPublicaProps': {
      const a = findAreaPublica(next, command.areaId);
      if (command.tipo !== undefined) {
        if (!TIPOS_DE_AREA_PUBLICA.includes(command.tipo)) throw new KernelError('BAD_PUBLIC_AREA', `Tipo desconhecido: ${String(command.tipo)}`);
        a.tipo = command.tipo;
      }
      if (command.nome !== undefined) a.nome = command.nome?.trim().slice(0, MAX_NOME_DE_AREA_PUBLICA) || null;
      if (command.pontos !== undefined) {
        if (command.pontos.length < 3) throw new KernelError('BAD_PUBLIC_AREA', 'A área pública precisa de pelo menos 3 vértices');
        a.pontos = command.pontos.map(paraPontoMm);
      }
      diff.updated.push(a.id);
      break;
    }

    case 'MoveAreaPublicaVertex': {
      const a = findAreaPublica(next, command.areaId);
      if (command.index < 0 || command.index >= a.pontos.length) throw new KernelError('BAD_PUBLIC_AREA', `Vértice ${command.index} não existe em ${a.id}`);
      a.pontos[command.index] = { x: assertIntegerMm(roundToMm(command.to.x), 'to.x'), y: assertIntegerMm(roundToMm(command.to.y), 'to.y') };
      diff.updated.push(a.id);
      break;
    }

    case 'DeleteAreaPublica': {
      const a = findAreaPublica(next, command.areaId);
      next.areasPublicas = (next.areasPublicas ?? []).filter((x) => x.id !== a.id);
      diff.deleted.push(a.id);
      break;
    }

    // ── Área de operação dos sprinklers (0.83.0) ────────────────────────────

    case 'AddAreaDeOperacao': {
      findLevel(next, command.levelId);
      if (command.pontos.length < 3) throw new KernelError('BAD_OPERATION_AREA', `A área de operação precisa de pelo menos 3 vértices; recebeu ${command.pontos.length}`);
      if (command.risco != null && !RISCOS_DE_SPRINKLER.includes(command.risco)) throw new KernelError('BAD_OPERATION_AREA', `Risco desconhecido: ${String(command.risco)}`);
      const id = nextId(next, 'aop');
      const nome = command.nome?.trim().slice(0, MAX_NOME_DE_AREA_DE_OPERACAO).trim();
      next.areasDeOperacao = [
        ...(next.areasDeOperacao ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          pontos: command.pontos.map(paraPontoMm),
          ...(command.risco != null ? { risco: command.risco } : {}),
          ...(nome ? { nome } : {}),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetAreaDeOperacaoProps': {
      const a = findAreaDeOperacao(next, command.areaId);
      if (command.pontos !== undefined) {
        if (command.pontos.length < 3) throw new KernelError('BAD_OPERATION_AREA', 'A área de operação precisa de pelo menos 3 vértices');
        a.pontos = command.pontos.map(paraPontoMm);
      }
      if (command.risco !== undefined) {
        if (command.risco === null) delete a.risco;
        else if (!RISCOS_DE_SPRINKLER.includes(command.risco)) throw new KernelError('BAD_OPERATION_AREA', `Risco desconhecido: ${String(command.risco)}`);
        else a.risco = command.risco;
      }
      if (command.nome !== undefined) {
        const nome = command.nome?.trim().slice(0, MAX_NOME_DE_AREA_DE_OPERACAO).trim();
        if (nome) a.nome = nome;
        else delete a.nome;
      }
      diff.updated.push(a.id);
      break;
    }

    case 'DeleteAreaDeOperacao': {
      const a = findAreaDeOperacao(next, command.areaId);
      next.areasDeOperacao = (next.areasDeOperacao ?? []).filter((x) => x.id !== a.id);
      diff.deleted.push(a.id);
      break;
    }

    // ── Bloco de massa (0.90.0, Estudo de Massa M1) ─────────────────────────

    case 'AddBloco': {
      findLevel(next, command.levelId);
      const nome = command.nome?.trim().slice(0, MAX_NOME_DE_BLOCO).trim() ?? '';
      if (!nome) throw new KernelError('BAD_MASS', 'O bloco precisa de nome');
      if (command.pontos.length < 3) throw new KernelError('BAD_MASS', `O bloco precisa de pelo menos 3 vértices; recebeu ${command.pontos.length}`);
      const id = nextId(next, 'blc');
      next.blocos = [
        ...(next.blocos ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          nome,
          pontos: command.pontos.map(paraPontoMm),
          cotaBaseMm: cotaDoBloco(command.cotaBaseMm ?? 0),
          pavimentos: pavimentosDoBloco(command.pavimentos ?? 1),
          peDireitoMm: peDireitoDoBloco(command.peDireitoMm ?? PE_DIREITO_PADRAO_DO_BLOCO_MM),
          uso: usoDoBloco(command.uso ?? 'RESIDENCIAL'),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetBlocoProps': {
      const b = findBloco(next, command.blocoId);
      if (command.nome !== undefined) {
        const nome = command.nome?.trim().slice(0, MAX_NOME_DE_BLOCO).trim() ?? '';
        if (!nome) throw new KernelError('BAD_MASS', 'O bloco precisa de nome');
        b.nome = nome;
      }
      if (command.pontos !== undefined) {
        if (command.pontos.length < 3) throw new KernelError('BAD_MASS', 'O bloco precisa de pelo menos 3 vértices');
        b.pontos = command.pontos.map(paraPontoMm);
      }
      if (command.cotaBaseMm !== undefined) b.cotaBaseMm = cotaDoBloco(command.cotaBaseMm);
      if (command.pavimentos !== undefined) b.pavimentos = pavimentosDoBloco(command.pavimentos);
      if (command.peDireitoMm !== undefined) b.peDireitoMm = peDireitoDoBloco(command.peDireitoMm);
      if (command.uso !== undefined) b.uso = usoDoBloco(command.uso);
      diff.updated.push(b.id);
      break;
    }

    case 'MoveBlocoVertex': {
      const b = findBloco(next, command.blocoId);
      if (command.index < 0 || command.index >= b.pontos.length) throw new KernelError('BAD_MASS', `Vértice ${command.index} não existe em ${b.id}`);
      b.pontos[command.index] = { x: assertIntegerMm(roundToMm(command.to.x), 'to.x'), y: assertIntegerMm(roundToMm(command.to.y), 'to.y') };
      diff.updated.push(b.id);
      break;
    }

    case 'DeleteBloco': {
      const b = findBloco(next, command.blocoId);
      next.blocos = (next.blocos ?? []).filter((x) => x.id !== b.id);
      diff.deleted.push(b.id);
      break;
    }

    // ── Vistas dependentes (P2.17) ──────────────────────────────────────────

    case 'AddVistaDependente': {
      findLevel(next, command.levelId);
      const id = nextId(next, 'vdp');
      next.vistasDependentes = [
        ...(next.vistasDependentes ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          nome: command.nome.trim().slice(0, MAX_NOME_DE_VISTA_DEPENDENTE) || 'Vista',
          recorte: recorteInteiro(command.recorte),
          denominador: Math.max(1, Math.round(command.denominador ?? 50)),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetVistaDependenteProps': {
      const v = findVistaDependente(next, command.vistaId);
      if (command.nome !== undefined) v.nome = command.nome.trim().slice(0, MAX_NOME_DE_VISTA_DEPENDENTE) || v.nome;
      if (command.recorte !== undefined) v.recorte = recorteInteiro(command.recorte);
      if (command.denominador !== undefined) v.denominador = Math.max(1, Math.round(command.denominador));
      diff.updated.push(v.id);
      break;
    }

    case 'DeleteVistaDependente': {
      const v = findVistaDependente(next, command.vistaId);
      next.vistasDependentes = (next.vistasDependentes ?? []).filter((x) => x.id !== v.id);
      diff.deleted.push(v.id);
      break;
    }

    case 'DeleteGuardaCorpo': {
      const g = findGuardaCorpo(next, command.guardaCorpoId);
      next.guardaCorpos = (next.guardaCorpos ?? []).filter((x) => x.id !== g.id);
      diff.deleted.push(g.id);
      break;
    }

    // ── Anotações (E8.1) ────────────────────────────────────────────────────

    case 'AddAnotacao': {
      const id = nextId(next, 'ant');
      const precisaTexto = command.tipo === 'TEXTO' || command.tipo === 'LEADER';
      const texto = command.texto?.trim().slice(0, MAX_TEXTO_DE_ANOTACAO) || (precisaTexto ? 'Texto' : null);
      next.anotacoes = [
        ...(next.anotacoes ?? []),
        {
          id,
          uid: novoUid(),
          vista: { ...command.vista },
          tipo: command.tipo,
          pontos: command.pontos.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) })),
          texto: command.tipo === 'TEXTO' || command.tipo === 'LEADER' || command.tipo === 'HACHURA' || command.tipo === 'NUVEM' ? texto : null,
          alturaMm: assertIntegerMm(roundToMm(command.alturaMm ?? ALTURA_PADRAO_DO_TEXTO_MM), 'alturaMm'),
          traco: command.traco ?? 'CONTINUO',
          hachura: command.tipo === 'HACHURA' ? command.hachura ?? 'DIAGONAL' : null,
          rotacaoGraus: ((Math.round(command.rotacaoGraus ?? 0) % 360) + 360) % 360,
          cor: command.cor ?? null,
          // NUVEM DE REVISÃO (0.50.0): a revisão vem de quem cria (os invariantes recusam nuvem sem ela).
          ...(command.tipo === 'NUVEM' && command.revisao ? { revisao: { numero: command.revisao.numero, data: command.revisao.data } } : {}),
          // F7 (0.97.0): só quando vêm — os invariantes recusam material/fundo/plano fora da região hachurada.
          ...(command.material ? { material: { ...command.material } } : {}),
          ...(command.fundo ? { fundo: command.fundo } : {}),
          ...(command.tracejadoMm ? { tracejadoMm: [command.tracejadoMm[0], command.tracejadoMm[1]] as [number, number] } : {}),
          ...(command.plano ? { plano: command.plano } : {}),
          ...(command.ordem !== undefined ? { ordem: command.ordem } : {}),
        },
      ];
      if (command.pontos.length < PONTOS_MINIMOS_DA_ANOTACAO[command.tipo]) {
        throw new KernelError('BAD_ANNOTATION', `${command.tipo} pede ${PONTOS_MINIMOS_DA_ANOTACAO[command.tipo]} ponto(s)`);
      }
      diff.created.push(id);
      break;
    }

    case 'SetAnotacaoProps': {
      const a = findAnotacao(next, command.anotacaoId);
      if (command.pontos !== undefined) a.pontos = command.pontos.map((p, i) => ({ x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) }));
      if (command.texto !== undefined) a.texto = command.texto?.trim().slice(0, MAX_TEXTO_DE_ANOTACAO) || null;
      if (command.alturaMm !== undefined) a.alturaMm = assertIntegerMm(roundToMm(command.alturaMm), 'alturaMm');
      if (command.traco !== undefined) a.traco = command.traco;
      if (command.hachura !== undefined) a.hachura = command.hachura;
      if (command.rotacaoGraus !== undefined) a.rotacaoGraus = ((Math.round(command.rotacaoGraus) % 360) + 360) % 360;
      if (command.cor !== undefined) a.cor = command.cor;
      if (command.revisao !== undefined) a.revisao = { numero: command.revisao.numero, data: command.revisao.data };
      // F7 (0.97.0): `null` REMOVE a chave — anotação sem o campo volta à forma de antes.
      if (command.material !== undefined) { if (command.material) a.material = { ...command.material }; else delete a.material; }
      if (command.fundo !== undefined) { if (command.fundo) a.fundo = command.fundo; else delete a.fundo; }
      if (command.tracejadoMm !== undefined) { if (command.tracejadoMm) a.tracejadoMm = [command.tracejadoMm[0], command.tracejadoMm[1]]; else delete a.tracejadoMm; }
      if (command.plano !== undefined) { if (command.plano) a.plano = command.plano; else delete a.plano; }
      if (command.ordem !== undefined) { if (command.ordem !== null && command.ordem !== 0) a.ordem = command.ordem; else delete a.ordem; }
      diff.updated.push(a.id);
      break;
    }

    case 'MoveAnotacao': {
      const a = findAnotacao(next, command.anotacaoId);
      const dx = assertIntegerMm(roundToMm(command.dx), 'dx');
      const dy = assertIntegerMm(roundToMm(command.dy), 'dy');
      a.pontos = a.pontos.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      diff.updated.push(a.id);
      break;
    }

    case 'DeleteAnotacao': {
      const a = findAnotacao(next, command.anotacaoId);
      next.anotacoes = (next.anotacoes ?? []).filter((x) => x.id !== a.id);
      diff.deleted.push(a.id);
      break;
    }

    // ── Grupos com origem ────────────────────────────────────────────────────

    case 'AddGrupo': {
      const nome = command.nome.trim();
      if (!nome || nome.length > MAX_NOME_DE_GRUPO) throw new KernelError('BAD_GROUP', `Nome do grupo vazio ou maior que ${MAX_NOME_DE_GRUPO} caracteres`);
      const paredes = command.wallIds.map((id) => findWall(next, id));
      const estruturas = (command.structuralIds ?? []).map((id) => findStructural(next, id));
      const etiquetas = (command.labelIds ?? []).map((id) => findLabel(next, id));
      const pecas = [...paredes, ...estruturas, ...etiquetas];
      if (pecas.length === 0) throw new KernelError('EMPTY_SELECTION', 'Nada para agrupar');
      const levelId = pecas[0].levelId;
      if (pecas.some((p) => p.levelId !== levelId)) throw new KernelError('BAD_GROUP', 'As peças da origem têm de estar no mesmo pavimento');
      const pontos = [...paredes.flatMap((w) => [w.a, w.b]), ...estruturas.flatMap((s) => s.pontos), ...etiquetas.map((l) => l.at)];
      const pivo = command.pivo
        ? { x: assertIntegerMm(command.pivo.x, 'pivo.x'), y: assertIntegerMm(command.pivo.y, 'pivo.y') }
        : { x: Math.min(...pontos.map((p) => p.x)), y: Math.min(...pontos.map((p) => p.y)) };
      const id = nextId(next, 'grp');
      next.grupos = next.grupos ?? [];
      const grupo: Grupo = {
        id,
        uid: novoUid(),
        nome,
        levelId,
        pivo,
        origem: { walls: [...new Set(paredes.map((w) => w.uid))], structures: [...new Set(estruturas.map((s) => s.uid))], labels: [...new Set(etiquetas.map((l) => l.uid))] },
        instancias: [],
      };
      next.grupos.push(grupo);
      diff.created.push(id);
      // Instâncias iniciais no MESMO comando: "Repetir unidade" é agrupar + instanciar, um Ctrl+Z.
      for (const spec of command.instancias ?? []) adicionarInstancia(next, diff, grupo, spec, copiasAntes);
      break;
    }

    case 'SetGrupoProps': {
      const g = findGrupo(next, command.grupoId);
      if (command.nome !== undefined) {
        const nome = command.nome.trim();
        if (!nome || nome.length > MAX_NOME_DE_GRUPO) throw new KernelError('BAD_GROUP', `Nome do grupo vazio ou maior que ${MAX_NOME_DE_GRUPO} caracteres`);
        g.nome = nome;
      }
      if (command.pivo !== undefined) g.pivo = { x: assertIntegerMm(command.pivo.x, 'pivo.x'), y: assertIntegerMm(command.pivo.y, 'pivo.y') };
      diff.updated.push(g.id);
      break;
    }

    case 'AddInstanciaDeGrupo': {
      adicionarInstancia(next, diff, findGrupo(next, command.grupoId), command, copiasAntes);
      break;
    }

    case 'SetInstanciaDeGrupo': {
      const g = findGrupo(next, command.grupoId);
      const i = g.instancias.find((x) => x.uid === command.instanciaUid);
      if (!i) throw new KernelError('GROUP_NOT_FOUND', `Instância inexistente: ${command.instanciaUid}`);
      if (command.translacao !== undefined) i.translacao = { x: assertIntegerMm(command.translacao.x, 'translacao.x'), y: assertIntegerMm(command.translacao.y, 'translacao.y') };
      if (command.rotacaoGraus !== undefined) i.rotacaoGraus = command.rotacaoGraus;
      if (command.espelho !== undefined) i.espelho = command.espelho;
      diff.updated.push(g.id);
      break;
    }

    case 'DeleteInstanciaDeGrupo': {
      const g = findGrupo(next, command.grupoId);
      if (!g.instancias.some((x) => x.uid === command.instanciaUid)) throw new KernelError('GROUP_NOT_FOUND', `Instância inexistente: ${command.instanciaUid}`);
      g.instancias = g.instancias.filter((x) => x.uid !== command.instanciaUid);
      diff.updated.push(g.id);
      // As cópias somem na sincronização da cauda (uid esperado deixou de existir).
      break;
    }

    case 'DeleteGrupo': {
      const g = findGrupo(next, command.grupoId);
      if (!command.manterInstancias) {
        // Apaga as cópias ANTES de esquecer o grupo: depois ninguém mais sabe que eram cópias.
        g.instancias = [];
        sincronizarGrupos(next, diff, copiasAntes);
      } else {
        // ⚠️ Desagrupar: as cópias FICAM. Sem liberá-las, a sincronização da cauda (que roda porque há OUTROS grupos)
        // as via como órfãs e apagava — "as cópias ficam" só valia com um grupo só no modelo (03/10/2026).
        liberarCopias(g);
      }
      next.grupos = (next.grupos ?? []).filter((x) => x.id !== g.id);
      diff.deleted.push(g.id);
      break;
    }

    // ── Restrições ───────────────────────────────────────────────────────────

    case 'AddRestricao': {
      const alvoPeca = command.alvo.familia === 'wall' ? findWall(next, command.alvo.id) : findStructural(next, command.alvo.id);
      let referencia: Restricao['referencia'];
      if (command.referencia) {
        const f = command.referencia.familia;
        const p = f === 'wall' ? findWall(next, command.referencia.id) : f === 'structural' ? findStructural(next, command.referencia.id) : findEixo(next, command.referencia.id);
        referencia = { familia: f, uid: p.uid };
      }
      const id = nextId(next, 'rst');
      // Uma restrição igual (tipo, alvo, referência) não se repete: a segunda substitui a primeira.
      next.restricoes = (next.restricoes ?? []).filter(
        (r) => !(r.tipo === command.tipo && r.alvo.uid === alvoPeca.uid && (r.referencia?.uid ?? null) === (referencia?.uid ?? null)),
      );
      next.restricoes.push({
        id,
        uid: novoUid(),
        tipo: command.tipo,
        alvo: { familia: command.alvo.familia, uid: alvoPeca.uid },
        ...(referencia ? { referencia } : {}),
        ...(command.valorMm !== undefined ? { valorMm: assertIntegerMm(roundToMm(command.valorMm), 'valorMm') } : {}),
      });
      diff.created.push(id);
      break;
    }

    case 'DeleteRestricao': {
      const r = findRestricao(next, command.restricaoId);
      next.restricoes = (next.restricoes ?? []).filter((x) => x.id !== r.id);
      diff.deleted.push(r.id);
      break;
    }

    // ── Escada e rampa ───────────────────────────────────────────────────────

    case 'AddEscada': {
      findLevel(next, command.levelId);

      // A cardinalidade é conferida AQUI, e não só nos invariantes, pela razão
      // de `AddAgua`: a mensagem tem de falar do gesto que falhou, e não citar
      // um id que o usuário nunca viu.
      if (command.pontos.length < 2) {
        throw new KernelError(
          'BAD_STAIR_POINTS',
          `O percurso precisa de pelo menos 2 vértices; recebeu ${command.pontos.length}`,
        );
      }

      const pontos = command.pontos.map((p, i) => ({
        x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`),
        y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`),
      }));

      const id = nextId(next, 'esc');
      next.stairs = [
        ...(next.stairs ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          tipo: command.tipo ?? 'ESCADA',
          pontos,
          larguraMm: assertIntegerMm(roundToMm(command.larguraMm ?? 1200), 'larguraMm'),
          alvoEspelhoMm: assertIntegerMm(roundToMm(command.alvoEspelhoMm ?? 175), 'alvoEspelhoMm'),
          rotulo: command.rotulo?.trim() || null,
          ...(command.protecao != null ? { protecao: protecaoValida(command.protecao) } : {}),
          ...(command.desdeCotaMm != null ? { desdeCotaMm: assertIntegerMm(roundToMm(command.desdeCotaMm), 'desdeCotaMm') } : {}),
          ...(command.veicular ? { veicular: true } : {}),
          ...(command.comPatamares ? { comPatamares: true as const } : {}),
          ...(command.patamarMm != null ? { patamarMm: assertIntegerMm(roundToMm(command.patamarMm), 'patamarMm') } : {}),
          ...(command.alvoBlondelMm != null ? { alvoBlondelMm: assertIntegerMm(roundToMm(command.alvoBlondelMm), 'alvoBlondelMm') } : {}),
          ...comModelo(command.modelo),
          ...comMateriais(normalizarMateriaisDaPeca(command.materiais, PARTES_DA_ESCADA, 'a escada', 'BAD_STAIR')),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'AddTrecho': {
      findLevel(next, command.levelId);
      const a = {
        x: assertIntegerMm(roundToMm(command.a.x), 'a.x'),
        y: assertIntegerMm(roundToMm(command.a.y), 'a.y'),
      };
      const b = {
        x: assertIntegerMm(roundToMm(command.b.x), 'b.x'),
        y: assertIntegerMm(roundToMm(command.b.y), 'b.y'),
      };
      const cotaAMm = assertIntegerMm(roundToMm(command.cotaAMm), 'cotaAMm');
      const cotaBMm = assertIntegerMm(roundToMm(command.cotaBMm), 'cotaBMm');

      // ⚠️ A recusa é conferida AQUI, além dos invariantes, pela razão de
      // `AddEscada`: a mensagem tem de falar do gesto que falhou. E ela olha as
      // TRÊS dimensões — conferir só a planta recusaria toda PRUMADA, que é o
      // trecho mais comum de uma instalação.
      if (a.x === b.x && a.y === b.y && cotaAMm === cotaBMm) {
        throw new KernelError(
          'DEGENERATE_RUN',
          'O trecho tem comprimento zero: as duas pontas estão no mesmo lugar e na mesma cota',
        );
      }

      const id = nextId(next, 'trc');
      next.trechos = [
        ...(next.trechos ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          disciplina: command.disciplina,
          a,
          b,
          cotaAMm,
          cotaBMm,
          bitolaMm: assertIntegerMm(roundToMm(command.bitolaMm), 'bitolaMm'),
          itemCode: command.itemCode?.trim() || null,
          rotulo: command.rotulo?.trim() || null,
          // Só quando informados — a chave ausente é o estado de todo trecho
          // anterior, e é o que a invariante e o canônico esperam.
          ...(command.circuitoIds && command.circuitoIds.length > 0
            ? { circuitoIds: [...new Set(command.circuitoIds)] }
            : command.circuitoId != null
              ? { circuitoIds: [command.circuitoId] }
              : {}),
          ...(command.condutores != null ? { condutores: command.condutores } : {}),
          ...(command.material != null ? { material: command.material } : {}),
          ...(command.secaoCalha != null ? { secaoCalha: command.secaoCalha } : {}),
          ...(command.bitolaSuccaoMm != null ? { bitolaSuccaoMm: Math.round(command.bitolaSuccaoMm) } : {}),
          ...(command.isolamentoMm != null ? { isolamentoMm: Math.round(command.isolamentoMm) } : {}),
          ...(command.alturaDutoMm != null ? { alturaDutoMm: Math.round(command.alturaDutoMm) } : {}),
          ...(command.alturaCalhaMm != null ? { alturaCalhaMm: assertIntegerMm(roundToMm(command.alturaCalhaMm), 'alturaCalhaMm') } : {}),
          ...(command.sugerido ? { sugerido: true } : {}),
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetTrechoProps': {
      const trecho = (next.trechos ?? []).find((t) => t.id === command.trechoId);
      if (!trecho) {
        throw new KernelError('RUN_NOT_FOUND', `Trecho não encontrado: ${command.trechoId}`);
      }
      if (command.disciplina !== undefined) trecho.disciplina = command.disciplina;
      if (command.cotaAMm !== undefined) {
        trecho.cotaAMm = assertIntegerMm(roundToMm(command.cotaAMm), 'cotaAMm');
      }
      if (command.cotaBMm !== undefined) {
        trecho.cotaBMm = assertIntegerMm(roundToMm(command.cotaBMm), 'cotaBMm');
      }
      if (command.bitolaMm !== undefined) {
        trecho.bitolaMm = assertIntegerMm(roundToMm(command.bitolaMm), 'bitolaMm');
      }
      if (command.itemCode !== undefined) trecho.itemCode = command.itemCode?.trim() || null;
      if (command.rotulo !== undefined) trecho.rotulo = command.rotulo?.trim() || null;
      if (command.circuitoIds !== undefined) {
        trecho.circuitoIds = command.circuitoIds && command.circuitoIds.length > 0 ? [...new Set(command.circuitoIds)] : null;
      } else if (command.circuitoId !== undefined) {
        trecho.circuitoIds = command.circuitoId ? [command.circuitoId] : null;
      }
      if (command.condutores !== undefined) trecho.condutores = command.condutores;
      if (command.material !== undefined) trecho.material = command.material ?? null;
      if (command.bitolaSuccaoMm !== undefined) trecho.bitolaSuccaoMm = command.bitolaSuccaoMm == null ? null : Math.round(command.bitolaSuccaoMm);
      if (command.isolamentoMm !== undefined) trecho.isolamentoMm = command.isolamentoMm == null ? null : Math.round(command.isolamentoMm);
      if (command.alturaDutoMm !== undefined) trecho.alturaDutoMm = command.alturaDutoMm == null ? null : Math.round(command.alturaDutoMm);
      if (command.secaoCalha !== undefined) {
        trecho.secaoCalha = command.secaoCalha ?? null;
        if (command.secaoCalha !== 'RETANGULAR') trecho.alturaCalhaMm = null;
      }
      if (command.alturaCalhaMm !== undefined) trecho.alturaCalhaMm = command.alturaCalhaMm == null ? null : assertIntegerMm(roundToMm(command.alturaCalhaMm), 'alturaCalhaMm');
      if (command.sugerido !== undefined) trecho.sugerido = command.sugerido ? true : null;
      diff.updated.push(trecho.id);
      break;
    }

    case 'AddTerminal': {
      findLevel(next, command.levelId);
      if (!command.tipo?.trim()) {
        throw new KernelError('BAD_TERMINAL_KIND', 'O terminal precisa de um tipo');
      }
      const id = nextId(next, 'trm');
      next.terminais = [
        ...(next.terminais ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          disciplina: command.disciplina,
          tipo: command.tipo.trim(),
          at: {
            x: assertIntegerMm(roundToMm(command.at.x), 'at.x'),
            y: assertIntegerMm(roundToMm(command.at.y), 'at.y'),
          },
          cotaMm: assertIntegerMm(roundToMm(command.cotaMm), 'cotaMm'),
          itemCode: command.itemCode?.trim() || null,
          rotulo: command.rotulo?.trim() || null,
          tipoEletrico: command.tipoEletrico ?? null,
          comando: command.comando?.trim() || null,
          comandoGlobal: command.comandoGlobal ? true : null,
          sugerida: command.sugerida ? true : null,
          ...(command.parametros && Object.keys(command.parametros).length > 0 ? { parametros: { ...command.parametros } } : {}),
          ...(command.quadroId ? { quadroId: command.quadroId } : {}),
          ...(command.unidadeId ? { unidadeId: command.unidadeId } : {}),
          ...(command.unidadeId && command.unidadeLevelId ? { unidadeLevelId: command.unidadeLevelId } : {}),
          ...(command.potenciaW != null ? { potenciaW: command.potenciaW } : {}),
          ...(command.interruptor != null && command.tipoEletrico === 'INTERRUPTOR'
            ? { interruptor: command.interruptor }
            : {}),
          ...(command.tipoHidraulico != null ? { tipoHidraulico: command.tipoHidraulico } : {}),
          // Volume só entra no reservatório — a invariante recusaria nos outros.
          ...(command.volumeL != null && command.tipoHidraulico === 'RESERVATORIO'
            ? { volumeL: assertIntegerMm(Math.round(command.volumeL), 'volumeL') }
            : {}),
          ...(command.papelReservatorio != null && command.tipoHidraulico === 'RESERVATORIO' ? { papelReservatorio: command.papelReservatorio } : {}),
          ...(command.formaReservatorio != null && command.tipoHidraulico === 'RESERVATORIO' ? { formaReservatorio: command.formaReservatorio } : {}),
          ...(command.fatorK != null && command.tipoHidraulico === 'SPRINKLER' ? { fatorK: Math.round(command.fatorK) } : {}),
          ...(command.posicaoSprinkler != null && command.tipoHidraulico === 'SPRINKLER' ? { posicaoSprinkler: command.posicaoSprinkler } : {}),
          ...(command.agenteExtintor != null && command.tipoHidraulico === 'EXTINTOR' ? { agenteExtintor: command.agenteExtintor } : {}),
          ...(command.cargaExtintorKg != null && command.tipoHidraulico === 'EXTINTOR' ? { cargaExtintorKg: command.cargaExtintorKg } : {}),
          ...(command.capacidadeExtintora != null && command.tipoHidraulico === 'EXTINTOR' ? { capacidadeExtintora: command.capacidadeExtintora.trim().toUpperCase() } : {}),
          ...(command.codigoPlaca != null && command.tipoHidraulico === 'PLACA' ? { codigoPlaca: command.codigoPlaca.trim().toUpperCase() } : {}),
          ...(command.alvoId != null && command.tipoHidraulico === 'PLACA' ? { alvoId: command.alvoId } : {}),
          ...(command.autonomiaMin != null && command.tipoHidraulico === 'LUMINARIA_EMERGENCIA' ? { autonomiaMin: Math.round(command.autonomiaMin) } : {}),
          ...(command.centralAlarmeId != null && command.tipoHidraulico && TIPOS_DO_LACO_DE_ALARME.includes(command.tipoHidraulico) ? { centralAlarmeId: command.centralAlarmeId } : {}),
          ...(command.capacidadeBtuH != null ? { capacidadeBtuH: Math.round(command.capacidadeBtuH) } : {}),
          ...(command.vazaoM3h != null ? { vazaoM3h: Math.round(command.vazaoM3h) } : {}),
          ...(command.condensadoraId != null ? { condensadoraId: command.condensadoraId } : {}),
          ...(command.volumeRtiL != null && command.tipoHidraulico === 'RESERVATORIO' && command.disciplina === 'AGUA_FRIA' ? { volumeRtiL: Math.round(command.volumeRtiL) } : {}),
          ...(command.curvaBomba != null && (command.tipoHidraulico === 'BOMBA_INCENDIO' || command.tipoHidraulico === 'BOMBA_JOCKEY') ? { curvaBomba: curvaInteira(command.curvaBomba) } : {}),
          ...(command.npshrMm != null && (command.tipoHidraulico === 'BOMBA_INCENDIO' || command.tipoHidraulico === 'BOMBA_JOCKEY') ? { npshrMm: Math.round(command.npshrMm) } : {}),
          ...(command.bombaPrincipalId != null && command.tipoHidraulico === 'BOMBA_JOCKEY' ? { bombaPrincipalId: command.bombaPrincipalId } : {}),
        },
      ];
      // E7.1: as medidas, só quando informadas — a chave ausente é o estado de todo terminal anterior.
      if (command.larguraMm != null || command.alturaMm != null || command.profundidadeMm != null || command.rotacaoGraus != null) {
        const criado = next.terminais[next.terminais.length - 1];
        aplicarMedidas(criado, { larguraMm: command.larguraMm ?? undefined, alturaMm: command.alturaMm ?? undefined, profundidadeMm: command.profundidadeMm ?? undefined, rotacaoGraus: command.rotacaoGraus ?? undefined });
      }
      diff.created.push(id);
      break;
    }

    case 'SetTerminalProps': {
      const terminal = (next.terminais ?? []).find((t) => t.id === command.terminalId);
      if (!terminal) {
        throw new KernelError('TERMINAL_NOT_FOUND', `Terminal não encontrado: ${command.terminalId}`);
      }
      if (command.tipo !== undefined) {
        if (!command.tipo.trim()) {
          throw new KernelError('BAD_TERMINAL_KIND', 'O terminal precisa de um tipo');
        }
        terminal.tipo = command.tipo.trim();
      }
      if (command.cotaMm !== undefined) {
        terminal.cotaMm = assertIntegerMm(roundToMm(command.cotaMm), 'cotaMm');
        // 13/10/2026: editar a cota é DECIDIR a cota — a da rede, estimada pelo esgoto
        // automático, passa a confirmada. Objeto novo: o anterior é do histórico.
        if (terminal.parametros?.[PARAMETRO_COTA_DA_REDE] === 'estimada') {
          terminal.parametros = { ...terminal.parametros, [PARAMETRO_COTA_DA_REDE]: 'confirmada' };
        }
      }
      if (command.itemCode !== undefined) terminal.itemCode = command.itemCode?.trim() || null;
      if (command.rotulo !== undefined) terminal.rotulo = command.rotulo?.trim() || null;
      if (command.circuitoId !== undefined) terminal.circuitoId = command.circuitoId;
      if (command.quadroId !== undefined) terminal.quadroId = command.quadroId;
      if (command.unidadeId !== undefined) terminal.unidadeId = command.unidadeId;
      if (command.unidadeLevelId !== undefined) terminal.unidadeLevelId = command.unidadeLevelId;
      // Sem unidade, o pavimento dela não quer dizer nada.
      if (!terminal.unidadeId) delete terminal.unidadeLevelId;
      if (command.potenciaW !== undefined) terminal.potenciaW = command.potenciaW;
      if (command.tipoEletrico !== undefined) terminal.tipoEletrico = command.tipoEletrico;
      if (command.comando !== undefined) terminal.comando = command.comando?.trim() || null;
      if (command.comandoGlobal !== undefined) terminal.comandoGlobal = command.comandoGlobal ? true : null;
      // Sem letra não há comando global — tirar a letra tira a marca junto.
      if (!terminal.comando) terminal.comandoGlobal = null;
      if (command.sugerida !== undefined) terminal.sugerida = command.sugerida ? true : null;
      if (command.interruptor !== undefined) terminal.interruptor = command.interruptor;
      // Deixar de ser interruptor leva a variante junto — ela não tem sentido
      // numa tomada, e a invariante recusaria.
      if (terminal.tipoEletrico !== 'INTERRUPTOR' && terminal.interruptor != null) {
        terminal.interruptor = null;
      }
      if (command.tipoHidraulico !== undefined) terminal.tipoHidraulico = command.tipoHidraulico;
      if (command.volumeL !== undefined) {
        terminal.volumeL = command.volumeL == null ? null : assertIntegerMm(Math.round(command.volumeL), 'volumeL');
      }
      if (command.papelReservatorio !== undefined) terminal.papelReservatorio = command.papelReservatorio ?? null;
      if (command.formaReservatorio !== undefined) terminal.formaReservatorio = command.formaReservatorio ?? null;
      // Deixar de ser reservatório leva volume, papel e forma juntos — a invariante recusaria.
      if (terminal.tipoHidraulico !== 'RESERVATORIO') {
        if (terminal.volumeL != null) terminal.volumeL = null;
        if (terminal.papelReservatorio != null) terminal.papelReservatorio = null;
        if (terminal.formaReservatorio != null) terminal.formaReservatorio = null;
      }
      if (command.fatorK !== undefined) terminal.fatorK = command.fatorK == null ? null : Math.round(command.fatorK);
      if (command.posicaoSprinkler !== undefined) terminal.posicaoSprinkler = command.posicaoSprinkler ?? null;
      if (command.agenteExtintor !== undefined) terminal.agenteExtintor = command.agenteExtintor ?? null;
      if (command.cargaExtintorKg !== undefined) terminal.cargaExtintorKg = command.cargaExtintorKg ?? null;
      if (command.capacidadeExtintora !== undefined) terminal.capacidadeExtintora = command.capacidadeExtintora?.trim().toUpperCase() || null;
      if (command.codigoPlaca !== undefined) terminal.codigoPlaca = command.codigoPlaca?.trim().toUpperCase() || null;
      if (command.alvoId !== undefined) terminal.alvoId = command.alvoId ?? null;
      if (command.autonomiaMin !== undefined) terminal.autonomiaMin = command.autonomiaMin == null ? null : Math.round(command.autonomiaMin);
      if (terminal.tipoHidraulico !== 'LUMINARIA_EMERGENCIA' && terminal.autonomiaMin != null) terminal.autonomiaMin = null;
      if (command.centralAlarmeId !== undefined) terminal.centralAlarmeId = command.centralAlarmeId ?? null;
      // Climatização (0.92.0): capacidade e sistema. TROCAR O TIPO limpa o que o tipo novo não
      // carrega (o difusor não tem BTU/h nem condensadora); declarar num tipo errado sem trocar
      // o tipo NÃO é limpado em silêncio — a invariante recusa (BAD_CAPACITY/BAD_CONDENSER).
      if (command.capacidadeBtuH !== undefined) terminal.capacidadeBtuH = command.capacidadeBtuH == null ? null : Math.round(command.capacidadeBtuH);
      if (command.vazaoM3h !== undefined) terminal.vazaoM3h = command.vazaoM3h == null ? null : Math.round(command.vazaoM3h);
      if (command.condensadoraId !== undefined) terminal.condensadoraId = command.condensadoraId ?? null;
      if (command.tipoHidraulico !== undefined) {
        if ((!terminal.tipoHidraulico || !(TIPOS_COM_CAPACIDADE as readonly string[]).includes(terminal.tipoHidraulico)) && terminal.capacidadeBtuH != null) terminal.capacidadeBtuH = null;
        if ((!terminal.tipoHidraulico || !(TIPOS_COM_VAZAO as readonly string[]).includes(terminal.tipoHidraulico)) && terminal.vazaoM3h != null) terminal.vazaoM3h = null;
        if ((!terminal.tipoHidraulico || !(TIPOS_QUE_LIGAM_NA_CONDENSADORA as readonly string[]).includes(terminal.tipoHidraulico)) && terminal.condensadoraId != null) terminal.condensadoraId = null;
      }
      // Deixar de ser do laço leva a central junto — a invariante recusaria.
      if ((!terminal.tipoHidraulico || !TIPOS_DO_LACO_DE_ALARME.includes(terminal.tipoHidraulico)) && terminal.centralAlarmeId != null) terminal.centralAlarmeId = null;
      // Deixar de ser placa leva código e alvo juntos — a invariante recusaria.
      if (terminal.tipoHidraulico !== 'PLACA') {
        if (terminal.codigoPlaca != null) terminal.codigoPlaca = null;
        if (terminal.alvoId != null) terminal.alvoId = null;
      }
      if (command.volumeRtiL !== undefined) terminal.volumeRtiL = command.volumeRtiL == null ? null : Math.round(command.volumeRtiL);
      if (command.curvaBomba !== undefined) terminal.curvaBomba = command.curvaBomba == null ? null : curvaInteira(command.curvaBomba);
      if (command.npshrMm !== undefined) terminal.npshrMm = command.npshrMm == null ? null : Math.round(command.npshrMm);
      if (command.bombaPrincipalId !== undefined) terminal.bombaPrincipalId = command.bombaPrincipalId ?? null;
      // Deixar de ser bomba leva curva, NPSH e principal juntos — a invariante recusaria.
      if (terminal.tipoHidraulico !== 'BOMBA_INCENDIO' && terminal.tipoHidraulico !== 'BOMBA_JOCKEY') {
        if (terminal.curvaBomba != null) terminal.curvaBomba = null;
        if (terminal.npshrMm != null) terminal.npshrMm = null;
      }
      if (terminal.tipoHidraulico !== 'BOMBA_JOCKEY' && terminal.bombaPrincipalId != null) terminal.bombaPrincipalId = null;
      // Deixar de ser caixa de água fria leva a RTI junto — a invariante recusaria.
      if ((terminal.tipoHidraulico !== 'RESERVATORIO' || terminal.disciplina !== 'AGUA_FRIA') && terminal.volumeRtiL != null) terminal.volumeRtiL = null;
      // Deixar de ser extintor leva agente, carga e capacidade juntos — a invariante recusaria.
      if (terminal.tipoHidraulico !== 'EXTINTOR') {
        if (terminal.agenteExtintor != null) terminal.agenteExtintor = null;
        if (terminal.cargaExtintorKg != null) terminal.cargaExtintorKg = null;
        if (terminal.capacidadeExtintora != null) terminal.capacidadeExtintora = null;
      }
      // Deixar de ser sprinkler leva K e posição juntos — a invariante recusaria.
      if (terminal.tipoHidraulico !== 'SPRINKLER') {
        if (terminal.fatorK != null) terminal.fatorK = null;
        if (terminal.posicaoSprinkler != null) terminal.posicaoSprinkler = null;
      }
      aplicarMedidas(terminal, command);
      diff.updated.push(terminal.id);
      break;
    }

    case 'AddQuadro': {
      findLevel(next, command.levelId);
      if (!command.nome?.trim()) {
        throw new KernelError('BAD_BOARD_NAME', 'O quadro precisa de um nome');
      }
      const id = nextId(next, 'qdr');
      next.quadros = [
        ...(next.quadros ?? []),
        {
          id,
          uid: novoUid(),
          levelId: command.levelId,
          nome: command.nome.trim(),
          at: {
            x: assertIntegerMm(roundToMm(command.at.x), 'at.x'),
            y: assertIntegerMm(roundToMm(command.at.y), 'at.y'),
          },
          cotaMm: assertIntegerMm(roundToMm(command.cotaMm ?? 1600), 'cotaMm'),
          ligacao: command.ligacao ?? null,
          tensaoV: command.tensaoV ?? null,
          alimentadorM: command.alimentadorM ?? null,
          icnKa: command.icnKa ?? null,
          tipo: command.tipo ?? null,
          quadroPaiId: command.quadroPaiId ?? null,
          unidadeId: command.unidadeId ?? null,
        },
      ];
      if (command.unidadeId) findUnidade(next, command.unidadeId);
      if (command.quadroPaiId) conferirPaiDoQuadro(next, id, command.quadroPaiId);
      diff.created.push(id);
      break;
    }

    case 'SetQuadroProps': {
      const q = (next.quadros ?? []).find((x) => x.id === command.quadroId);
      if (!q) throw new KernelError('BOARD_NOT_FOUND', `Quadro não encontrado: ${command.quadroId}`);
      if (command.nome !== undefined) {
        if (!command.nome.trim()) throw new KernelError('BAD_BOARD_NAME', 'O quadro precisa de um nome');
        q.nome = command.nome.trim();
      }
      if (command.cotaMm !== undefined) {
        q.cotaMm = assertIntegerMm(roundToMm(command.cotaMm), 'cotaMm');
      }
      aplicarMedidas(q, command);
      if (command.ligacao !== undefined) q.ligacao = command.ligacao;
      if (command.tensaoV !== undefined) q.tensaoV = command.tensaoV;
      if (command.alimentadorM !== undefined) q.alimentadorM = command.alimentadorM;
      if (command.dps !== undefined) q.dps = command.dps ? { ...command.dps } : null;
      if (command.icnKa !== undefined) q.icnKa = command.icnKa;
      if (command.tipo !== undefined) q.tipo = command.tipo;
      if (command.quadroPaiId !== undefined) {
        if (command.quadroPaiId) conferirPaiDoQuadro(next, q.id, command.quadroPaiId);
        q.quadroPaiId = command.quadroPaiId;
      }
      if (command.unidadeId !== undefined) {
        if (command.unidadeId) findUnidade(next, command.unidadeId);
        q.unidadeId = command.unidadeId;
      }
      diff.updated.push(q.id);
      break;
    }

    case 'AddCircuito': {
      if (!(next.quadros ?? []).some((q) => q.id === command.quadroId)) {
        throw new KernelError('BOARD_NOT_FOUND', `Quadro não encontrado: ${command.quadroId}`);
      }
      if (!command.nome?.trim()) {
        throw new KernelError('BAD_CIRCUIT_NAME', 'O circuito precisa de um nome');
      }
      const id = nextId(next, 'cir');
      next.circuitos = [
        ...(next.circuitos ?? []),
        {
          id,
          uid: novoUid(),
          quadroId: command.quadroId,
          nome: command.nome.trim(),
          tipo: command.tipo?.trim() || null,
          tensaoV: command.tensaoV ?? null,
          disjuntorA: command.disjuntorA ?? null,
          secaoMm2: command.secaoMm2 ?? null,
          secaoNeutroMm2: command.secaoNeutroMm2 ?? null,
          secaoPeMm2: command.secaoPeMm2 ?? null,
          ligacao: command.ligacao ?? null,
          protecaoDR: command.protecaoDR ?? null,
          curva: command.curva ?? null,
          reserva: command.reserva ?? null,
          fase: command.fase ?? null,
        },
      ];
      diff.created.push(id);
      break;
    }

    case 'SetCircuitoProps': {
      const c = (next.circuitos ?? []).find((x) => x.id === command.circuitoId);
      if (!c) {
        throw new KernelError('CIRCUIT_NOT_FOUND', `Circuito não encontrado: ${command.circuitoId}`);
      }
      if (command.quadroId !== undefined) {
        if (!(next.quadros ?? []).some((q) => q.id === command.quadroId)) {
          throw new KernelError('BOARD_NOT_FOUND', `Quadro não encontrado: ${command.quadroId}`);
        }
        c.quadroId = command.quadroId;
      }
      if (command.nome !== undefined) {
        if (!command.nome.trim()) {
          throw new KernelError('BAD_CIRCUIT_NAME', 'O circuito precisa de um nome');
        }
        c.nome = command.nome.trim();
      }
      if (command.tipo !== undefined) c.tipo = command.tipo?.trim() || null;
      if (command.tensaoV !== undefined) c.tensaoV = command.tensaoV;
      if (command.disjuntorA !== undefined) c.disjuntorA = command.disjuntorA;
      if (command.secaoMm2 !== undefined) c.secaoMm2 = command.secaoMm2;
      if (command.secaoNeutroMm2 !== undefined) c.secaoNeutroMm2 = command.secaoNeutroMm2;
      if (command.secaoPeMm2 !== undefined) c.secaoPeMm2 = command.secaoPeMm2;
      if (command.ligacao !== undefined) c.ligacao = command.ligacao;
      if (command.protecaoDR !== undefined) c.protecaoDR = command.protecaoDR;
      if (command.fase !== undefined) c.fase = command.fase;
      if (command.curva !== undefined) c.curva = command.curva;
      if (command.reserva !== undefined) c.reserva = command.reserva;
      // E3.1: mudou de quadro → sai dos DRs do quadro antigo (o DR é peça daquele quadro).
      if (command.quadroId !== undefined) tirarCircuitoDosDrs(next, c.id, c.quadroId);
      diff.updated.push(c.id);
      break;
    }

    case 'AddDR': {
      const q = (next.quadros ?? []).find((x) => x.id === command.quadroId);
      if (!q) throw new KernelError('BOARD_NOT_FOUND', `Quadro não encontrado: ${command.quadroId}`);
      const geral = command.geral ?? false;
      const circuitoIds = geral ? [] : [...new Set(command.circuitoIds ?? [])];
      conferirCircuitosDoDR(next, q.id, circuitoIds);
      const id = nextId(next, 'dif');
      q.drs = [...(q.drs ?? []), { id, inA: command.inA ?? null, idnMa: command.idnMa ?? 30, polos: command.polos ?? null, geral, circuitoIds }];
      diff.created.push(id);
      diff.updated.push(q.id);
      break;
    }

    case 'SetDRProps': {
      const q = (next.quadros ?? []).find((x) => (x.drs ?? []).some((d) => d.id === command.drId));
      const atual = q?.drs?.find((d) => d.id === command.drId);
      if (!q || !atual) throw new KernelError('BOARD_NOT_FOUND', `DR não encontrado: ${command.drId}`);
      const geral = command.geral ?? atual.geral;
      const circuitoIds = geral ? [] : [...new Set(command.circuitoIds ?? (atual.geral ? [] : atual.circuitoIds))];
      conferirCircuitosDoDR(next, q.id, circuitoIds);
      const novoDR = {
        ...atual,
        inA: command.inA !== undefined ? command.inA : atual.inA,
        idnMa: command.idnMa ?? atual.idnMa,
        polos: command.polos !== undefined ? command.polos : atual.polos,
        geral,
        circuitoIds,
      };
      // Nunca em lugar: o clone do modelo compartilha o array com o anterior.
      q.drs = (q.drs ?? []).map((d) => (d.id === atual.id ? novoDR : d));
      diff.updated.push(atual.id, q.id);
      break;
    }

    case 'DeleteDR': {
      const q = (next.quadros ?? []).find((x) => (x.drs ?? []).some((d) => d.id === command.drId));
      if (!q) throw new KernelError('BOARD_NOT_FOUND', `DR não encontrado: ${command.drId}`);
      q.drs = (q.drs ?? []).filter((d) => d.id !== command.drId);
      if (q.drs.length === 0) q.drs = null;
      diff.deleted.push(command.drId);
      diff.updated.push(q.id);
      break;
    }

    case 'SetEscadaProps': {
      const escada = findEscada(next, command.escadaId);
      // Frente 3c (revisão final): o modelo é de um tipo — escada que vira rampa (ou o contrário) perde o de antes.
      if (command.tipo !== undefined && command.tipo !== escada.tipo && command.modelo === undefined) delete escada.modelo;
      if (command.tipo !== undefined) escada.tipo = command.tipo;
      if (command.larguraMm !== undefined) {
        escada.larguraMm = assertIntegerMm(roundToMm(command.larguraMm), 'larguraMm');
      }
      // ALTERNAR PARA RAMPA NÃO APAGA O ALVO DE ESPELHO. O campo fica inerte
      // enquanto o tipo for RAMPA, e volta como o usuário deixou quando ele
      // desfizer a escolha — zerar aqui faria um clique de ida e volta perder
      // um ajuste que ninguém mandou perder.
      if (command.alvoEspelhoMm !== undefined) {
        escada.alvoEspelhoMm = assertIntegerMm(roundToMm(command.alvoEspelhoMm), 'alvoEspelhoMm');
      }
      if (command.rotulo !== undefined) escada.rotulo = command.rotulo?.trim() || null;
      if (command.ateLevelId !== undefined) {
        if (command.ateLevelId) findLevel(next, command.ateLevelId);
        escada.ateLevelId = command.ateLevelId || undefined;
        if (escada.ateLevelId === undefined) delete escada.ateLevelId;
      }
      if (command.protecao !== undefined) {
        if (command.protecao === null) delete escada.protecao;
        else escada.protecao = protecaoValida(command.protecao);
      }
      if (command.desdeCotaMm !== undefined) {
        if (command.desdeCotaMm === null) delete escada.desdeCotaMm;
        else escada.desdeCotaMm = assertIntegerMm(roundToMm(command.desdeCotaMm), 'desdeCotaMm');
      }
      if (command.veicular !== undefined) {
        if (command.veicular) escada.veicular = true;
        else delete escada.veicular;
      }
      // Virou escada: a marca de veículos (só de rampa) cai junto — o clique de ida e volta a pede de novo.
      if (escada.tipo !== 'RAMPA') delete escada.veicular;
      if (command.comPatamares !== undefined) {
        if (command.comPatamares) escada.comPatamares = true;
        else delete escada.comPatamares;
      }
      if (command.patamarMm !== undefined) {
        if (command.patamarMm === null) delete escada.patamarMm;
        else escada.patamarMm = assertIntegerMm(roundToMm(command.patamarMm), 'patamarMm');
      }
      if (command.alvoBlondelMm !== undefined) {
        if (command.alvoBlondelMm === null) delete escada.alvoBlondelMm;
        else escada.alvoBlondelMm = assertIntegerMm(roundToMm(command.alvoBlondelMm), 'alvoBlondelMm');
      }
      if (command.modelo !== undefined) trocarModelo(escada, command.modelo);
      // 0.121.0: escada ↔ rampa NÃO apaga os materiais (a rampa guarda o espelho e o ignora, como o `alvoEspelhoMm`).
      if (command.materiais !== undefined) {
        const m = normalizarMateriaisDaPeca(command.materiais, PARTES_DA_ESCADA, `a escada ${escada.id}`, 'BAD_STAIR');
        if (m) escada.materiais = m;
        else delete escada.materiais;
      }
      diff.updated.push(escada.id);
      break;
    }

    case 'MoveEscadaVertex': {
      const escada = findEscada(next, command.escadaId);
      if (command.index < 0 || command.index >= escada.pontos.length) {
        throw new KernelError(
          'BAD_STAIR_POINTS',
          `Vértice ${command.index} não existe num percurso de ${escada.pontos.length} pontos`,
        );
      }
      escada.pontos = escada.pontos.map((p, i) =>
        i === command.index
          ? {
              x: assertIntegerMm(roundToMm(command.to.x), 'to.x'),
              y: assertIntegerMm(roundToMm(command.to.y), 'to.y'),
            }
          : p,
      );
      diff.updated.push(escada.id);
      break;
    }

    case 'DeleteTrecho': {
      const antes = (next.trechos ?? []).length;
      next.trechos = (next.trechos ?? []).filter((t) => t.id !== command.trechoId);
      if (next.trechos.length === antes) {
        throw new KernelError('RUN_NOT_FOUND', `Trecho não encontrado: ${command.trechoId}`);
      }
      diff.deleted.push(command.trechoId);
      break;
    }

    case 'DeleteTerminal': {
      const antes = (next.terminais ?? []).length;
      next.terminais = (next.terminais ?? []).filter((t) => t.id !== command.terminalId);
      if (next.terminais.length === antes) {
        throw new KernelError(
          'TERMINAL_NOT_FOUND',
          `Terminal não encontrado: ${command.terminalId}`,
        );
      }
      diff.deleted.push(command.terminalId);
      break;
    }

    case 'DeleteQuadro': {
      const quadro = (next.quadros ?? []).find((q) => q.id === command.quadroId);
      if (!quadro) {
        throw new KernelError('BOARD_NOT_FOUND', `Quadro não encontrado: ${command.quadroId}`);
      }
      // Os circuitos DELE vão junto, e os pontos que os citavam ficam SEM
      // circuito em vez de apontar para o vazio. Apagar o ponto seria pior: ele
      // é peça desenhada, e quem tirou o quadro não decidiu tirar as tomadas.
      const filhos = (next.circuitos ?? []).filter((c) => c.quadroId === quadro.id);
      const idsFilhos = new Set(filhos.map((c) => c.id));
      next.circuitos = (next.circuitos ?? []).filter((c) => !idsFilhos.has(c.id));
      next.terminais = (next.terminais ?? []).map((t) =>
        t.circuitoId && idsFilhos.has(t.circuitoId) ? { ...t, circuitoId: null } : t,
      );
      next.trechos = (next.trechos ?? []).map((t) => semCircuitos(t, idsFilhos));
      next.quadros = (next.quadros ?? []).filter((q) => q.id !== quadro.id);
      // E4.1: quem era alimentado por ele vira quadro de entrada — não some, fica dito na conferência.
      next.quadros = next.quadros.map((q) => (q.quadroPaiId === quadro.id ? { ...q, quadroPaiId: null } : q));
      // E4.3: entrada/medidor ligados a ele ficam soltos (a conferência avisa).
      next.terminais = (next.terminais ?? []).map((t) => (t.quadroId === quadro.id ? { ...t, quadroId: null } : t));
      // 0.105.0: o registro do lançamento deste quadro vai junto — não há mais rede dele a relançar.
      semRegistrosDosAlvos(next, new Set([quadro.id]));
      diff.deleted.push(quadro.id, ...filhos.map((c) => c.id));
      break;
    }

    case 'DeleteCircuito': {
      const antes = (next.circuitos ?? []).length;
      next.circuitos = (next.circuitos ?? []).filter((c) => c.id !== command.circuitoId);
      if (next.circuitos.length === antes) {
        throw new KernelError(
          'CIRCUIT_NOT_FOUND',
          `Circuito não encontrado: ${command.circuitoId}`,
        );
      }
      // O ponto perde o circuito, e não a existência.
      next.terminais = (next.terminais ?? []).map((t) =>
        t.circuitoId === command.circuitoId ? { ...t, circuitoId: null } : t,
      );
      // O ELETRODUTO também (14/09/2026): desde o lançamento automático o
      // trecho carrega `circuitoId`, e a invariante recusa trecho apontando
      // para circuito inexistente — sem esta linha, apagar um circuito com
      // eletroduto lançado falhava o comando inteiro.
      next.trechos = (next.trechos ?? []).map((t) => semCircuitos(t, new Set([command.circuitoId])));
      // E3.1: o DR que o citava deixa de citá-lo (a peça fica — é do quadro).
      tirarCircuitoDosDrs(next, command.circuitoId, null);
      diff.deleted.push(command.circuitoId);
      break;
    }

    case 'DeleteEscada': {
      const escada = findEscada(next, command.escadaId);
      // 0.129.0: a escada do TIPO leva junto as cópias dela — depois de apagada, a sincronização não teria mais como
      // reconhecê-las (o uid da cópia é um hash do da escada), e elas ficariam como escadas próprias de cada andar.
      const copias = new Set(next.levels.filter((l) => l.tipoDeId === escada.levelId).map((l) => uidDaCopia(l.uid, escada.uid)));
      const indo = (next.stairs ?? []).filter((e) => e.id === escada.id || (copias.has(e.uid) && next.levels.some((l) => l.id === e.levelId && l.tipoDeId === escada.levelId)));
      next.stairs = (next.stairs ?? []).filter((e) => !indo.includes(e));
      for (const e of indo) diff.deleted.push(e.id);
      break;
    }

    case 'DeleteAgua': {
      const agua = findAgua(next, command.aguaId);
      next.roofs = (next.roofs ?? []).filter((r) => r.id !== agua.id);
      diff.deleted.push(agua.id);
      break;
    }

    case 'SetBoundarySigef': {
      const boundary = findBoundary(next, command.boundaryId);
      if (command.tipoDeLimite !== undefined) {
        if (command.tipoDeLimite !== null && !(TIPOS_DE_LIMITE as readonly string[]).includes(command.tipoDeLimite)) {
          throw new KernelError('BAD_LIMIT_TYPE', `Tipo de limite desconhecido: ${String(command.tipoDeLimite)}`);
        }
        boundary.tipoDeLimite = command.tipoDeLimite;
      }
      for (const k of ['confrontanteCns', 'confrontanteMatricula', 'confrontanteDocumento'] as const) {
        if (command[k] === undefined) continue;
        const t = command[k]?.trim() ?? '';
        boundary[k] = t === '' ? null : t.slice(0, MAX_DOCUMENTO_DO_CONFRONTANTE);
      }
      diff.updated.push(boundary.id);
      break;
    }

    case 'SetBoundaryEscritura': {
      const boundary = findBoundary(next, command.boundaryId);
      boundary.medidaEscrituraMm =
        command.medidaMm === null ? null : assertIntegerMm(command.medidaMm, 'medidaEscrituraMm');
      // Espaço em volta some, e o que sobrar vazio vira `null`. String vazia
      // guardada passaria por "informado" em toda checagem de presença e
      // desenharia uma coluna de confrontantes cheia de nada.
      const texto = command.confrontante?.trim() ?? '';
      boundary.confrontante = texto === '' ? null : texto;
      diff.updated.push(boundary.id);
      break;
    }

    case 'SetGeorreferencia': {
      const g = command.georreferencia;
      if (g) {
        // ⚠️ A FAIXA É A TRAVA. Latitude fora de ±90 e longitude fora de ±180
        // não existem no planeta, e o modo comum de chegar aqui é trocar as
        // duas — que num visualizador federado põe o prédio no oceano, com a
        // forma perfeita. Trocar de volta por conta própria seria adivinhar.
        if (!Number.isFinite(g.latitude) || Math.abs(g.latitude) > 90) {
          throw new KernelError('BAD_GEOREF', `Latitude fora do planeta: ${g.latitude}`);
        }
        if (!Number.isFinite(g.longitude) || Math.abs(g.longitude) > 180) {
          throw new KernelError('BAD_GEOREF', `Longitude fora do planeta: ${g.longitude}`);
        }
        if (g.elevacaoM != null && !Number.isFinite(g.elevacaoM)) {
          throw new KernelError('BAD_GEOREF', 'Elevação não é um número');
        }
        if (g.rotacaoNorteDeg != null && !Number.isFinite(g.rotacaoNorteDeg)) {
          throw new KernelError('BAD_GEOREF', 'Rotação do norte não é um número');
        }
        if (g.projetada) {
          const p = g.projetada;
          if (!Number.isFinite(p.lesteM) || !Number.isFinite(p.norteM)) {
            throw new KernelError('BAD_GEOREF', 'Coordenada projetada não é um número');
          }
          // CRS em branco com coordenada preenchida é o pior dos casos: o
          // número existe e ninguém sabe de que sistema é.
          if (!p.crs.trim()) {
            throw new KernelError('BAD_GEOREF', 'Coordenada projetada sem o sistema (CRS)');
          }
        }
      }
      next.georreferencia = g
        ? { ...g, projetada: g.projetada ? { ...g.projetada } : null }
        : null;
      // Sem `diff.updated`: é do DESENHO, não de um objeto com id — a mesma
      // razão de `SetAreaEscritura`.
      break;
    }

    case 'SetOrigemDoProjeto': {
      next.origemDoProjeto = origemNormalizada(command.origem);
      // Sem `diff`: é do DESENHO, como a georreferência.
      break;
    }

    case 'RegistrarLancamento': {
      const { motor, alvoId } = command;
      assertMotorDeLancamento(next, motor, alvoId);
      const problema = problemaDasEscolhas(command.escolhas ?? {});
      if (problema) throw new KernelError('BAD_REGISTRO', `Registro do lançamento recusado: ${problema}`);
      const escolhas: Record<string, ValorDeEscolha> = {};
      // `undefined` = a escolha não existe (estado opcional da tela): fica de fora, como no JSON.
      for (const [chave, valor] of Object.entries(command.escolhas ?? {})) if (valor !== undefined) escolhas[chave] = valor;
      const registro: RegistroDeLancamento = { motor, alvoId, escolhas };
      const lista = next.registrosDeLancamento ?? [];
      const i = lista.findIndex((r) => r.motor === motor && r.alvoId === alvoId);
      next.registrosDeLancamento = i >= 0 ? lista.map((r, j) => (j === i ? registro : r)) : [...lista, registro];
      // Sem `diff`: o registro não é peça com id — a razão de `SetGeorreferencia`.
      break;
    }

    case 'ApagarRegistroDeLancamento': {
      const { motor, alvoId } = command;
      if (!ehMotorDeLancamento(motor)) {
        throw new KernelError('BAD_REGISTRO', `Motor de lançamento desconhecido: ${String(motor)}`);
      }
      next.registrosDeLancamento = (next.registrosDeLancamento ?? []).filter((r) => !(r.motor === motor && r.alvoId === alvoId));
      break;
    }

    case 'SetAreaEscritura': {
      next.areaEscrituraMm2 = command.areaMm2;
      // Sem `diff.updated`: a área da escritura é do LOTE, não de um objeto com
      // id. Empurrar um id inventado aqui faria a trilha de auditoria apontar
      // para algo que não existe.
      break;
    }

    case 'SetThickness': {
      const wall = findWall(next, command.wallId);
      // Numa parede com composição a espessura é DERIVADA. Recusar em vez de
      // redistribuir: escalar as faixas produziria milímetro fracionário e
      // mexeria em material que ninguém mandou mexer, calado. Ver o comentário
      // do comando.
      if (wall.camadas) {
        throw new KernelError(
          'THICKNESS_FROM_LAYERS',
          `A espessura de ${wall.id} vem das camadas — edite a composição`,
        );
      }
      acompanharPontasNaFace(next, diff, wall, command.thicknessMm);
      wall.thicknessMm = command.thicknessMm;
      diff.updated.push(wall.id);
      break;
    }

    case 'SetWallHeight': {
      const wall = findWall(next, command.wallId);
      if (!(command.heightMm > 0)) {
        throw new KernelError('BAD_WALL_HEIGHT', 'Altura da parede tem que ser maior que zero');
      }
      assertIntegerMm(command.heightMm, `${wall.id}.heightMm`);
      const topo = Math.max(0, ...next.openings.filter((o) => o.wallId === wall.id).map((o) => o.sillMm + o.heightMm));
      if (command.heightMm < topo) {
        throw new KernelError(
          'WALL_LOWER_THAN_OPENING',
          `A parede ${wall.id} tem abertura até ${topo} mm — não pode ficar com ${command.heightMm} mm`,
        );
      }
      wall.heightMm = command.heightMm;
      diff.updated.push(wall.id);
      break;
    }

    case 'SetWallLayers':
      trocarCamadas(next, diff, command);
      break;
    case 'SetWallsLayers':
      for (const p of command.paredes) trocarCamadas(next, diff, p);
      break;

    case 'FlipWallLayers': {
      const wall = findWall(next, command.wallId);
      if (!wall.camadas?.length) throw new KernelError('NO_LAYERS', 'Parede sem camadas — não há faces para virar');
      wall.camadas = clonarCamadas(wall.camadas)!.reverse();
      diff.updated.push(wall.id);
      break;
    }

    case 'MoveVertex': {
      const wall = findWall(next, command.wallId);
      // MILÍMETRO INTEIRO (14/12/2026): o destino fracionado vira inteiro aqui, como nos outros comandos de ponto.
      const to = pontoDaParede(command.to, 'to');
      const other = command.end === 'a' ? wall.b : wall.a;
      if (pointsEqual(to, other)) {
        throw new KernelError('DEGENERATE_WALL', 'Mover o vértice colapsaria a parede');
      }

      // O VÉRTICE COMO ESTAVA, e o corpo como fica. A vizinhança é procurada no
      // lugar antigo — no novo é justamente onde ela não está.
      const antes = { ...wall[command.end] };
      const corpoNovo =
        command.end === 'a' ? { a: { ...to }, b: wall.b } : { a: wall.a, b: { ...to } };

      if (command.manterJuncoes) {
        // Só o PAVIMENTO da parede (07/12/2026): a ponta de outro andar no mesmo x,y não é junção — e, com o separador
        // copiado do tipo, esticar na cópia levaria o tipo junto.
        const acompanham = pontasNoVerticeMovido(
          [...next.walls, ...next.boundaries].filter((x) => x.levelId === wall.levelId),
          wall.id,
          antes,
          to,
          corpoNovo,
        );
        for (const alvo of [...next.walls, ...next.boundaries]) {
          const destino = acompanham.get(alvo.id);
          if (!destino) continue;
          alvo.a = { x: assertIntegerMm(destino.a.x, 'x'), y: assertIntegerMm(destino.a.y, 'y') };
          alvo.b = { x: assertIntegerMm(destino.b.x, 'x'), y: assertIntegerMm(destino.b.y, 'y') };
          diff.updated.push(alvo.id);
        }
      }

      wall[command.end] = { ...to };
      diff.updated.push(wall.id);

      // §9.1: mexer na parede hospedeira pode invalidar a abertura. Erro explícito
      // é melhor que silenciosamente deixar a abertura pendurada fora da parede.
      // Com `manterJuncoes` as VIZINHAS também mudaram de comprimento, então a
      // checagem tem de cobrir todas as paredes tocadas, não só a movida.
      const tocadas = new Set(diff.updated);
      for (const alvo of next.walls) {
        if (!tocadas.has(alvo.id)) continue;
        const newLimit = wallLength(alvo);
        for (const opening of next.openings.filter((o) => o.wallId === alvo.id)) {
          if (opening.offsetMm + opening.widthMm > newLimit) {
            throw new KernelError(
              'OPENING_OUT_OF_BOUNDS',
              `Encurtar ${alvo.id} deixaria a abertura ${opening.id} fora da parede`,
            );
          }
        }
      }
      break;
    }

    case 'TranslateEntities': {
      const estruturaIds = command.structuralIds ?? [];
      const aguaIds = command.aguaIds ?? [];
      const trechoIds = command.trechoIds ?? [];
      const terminalIds = command.terminalIds ?? [];
      const quadroIds = command.quadroIds ?? [];
      const nucleoIds = command.nucleoIds ?? [];
      const vagaIds = command.vagaIds ?? [];
      const componenteIds = command.componenteIds ?? [];
      const blocoIds = command.blocoIds ?? [];
      const cameraIds = command.cameraIds ?? [];
      const muroIds = command.muroIds ?? [];
      if (
        command.wallIds.length === 0 &&
        command.boundaryIds.length === 0 &&
        estruturaIds.length === 0 &&
        aguaIds.length === 0 &&
        trechoIds.length === 0 &&
        terminalIds.length === 0 &&
        quadroIds.length === 0 &&
        nucleoIds.length === 0 &&
        vagaIds.length === 0 &&
        componenteIds.length === 0 &&
        blocoIds.length === 0 &&
        cameraIds.length === 0 &&
        muroIds.length === 0
      ) {
        throw new KernelError('EMPTY_SELECTION', 'Nada para deslocar');
      }

      const dx = assertIntegerMm(roundToMm(command.delta.x), 'delta.x');
      const dy = assertIntegerMm(roundToMm(command.delta.y), 'delta.y');

      // `findWall`/`findBoundary` lançam em id inexistente — resolver TODOS
      // antes de mexer em qualquer um é o que garante que um id errado no meio
      // da lista não deixe metade do conjunto deslocada.
      command.wallIds.forEach((id) => findWall(next, id));
      command.boundaryIds.forEach((id) => findBoundary(next, id));
      const estruturas = estruturaIds.map((id) => findStructural(next, id));

      // PAREDES E LIMITES NA MESMA CONTA. Rodar duas vezes, uma para cada
      // família, faria a vizinhança de um tipo não enxergar o outro: arrastar um
      // bloco de paredes com "esticar" deixaria a divisa encostada nele para
      // trás, o anel do lote abriria e o ambiente derivado sumiria sem erro.
      // `soltas` é sinal de UI (a prévia desenha o anel de alerta), não regra de
      // modelo: aqui só interessam os destinos.
      // Só os PAVIMENTOS da seleção (07/12/2026): a ponta de outro andar no mesmo x,y não é junção — ver `MoveVertex`.
      const niveisDaSelecao = new Set([
        ...command.wallIds.map((id) => findWall(next, id).levelId),
        ...command.boundaryIds.map((id) => findBoundary(next, id).levelId),
      ]);
      const { destinos } = pontasDeslocadas(
        [...next.walls, ...next.boundaries].filter((x) => niveisDaSelecao.has(x.levelId)),
        [...command.wallIds, ...command.boundaryIds],
        { x: dx, y: dy },
        command.manterJuncoes,
        reservaDeAberturas(next),
      );

      const inteiro = (v: number) => assertIntegerMm(v, 'coordenada deslocada');
      const selecionadas = new Set(command.wallIds);
      for (const alvo of [...next.walls, ...next.boundaries]) {
        const destino = destinos.get(alvo.id);
        if (!destino) continue;
        // A PONTA `a` DE UMA PAREDE SELECIONADA pode ter sido levada ao canto
        // (estendida ou aparada sobre o próprio eixo — ver `pontasDeslocadas`).
        // As aberturas medem `offsetMm` a partir de `a`: para ficarem no MESMO
        // lugar do mundo, o offset anda o contrário do que `a` andou no eixo.
        // Aparar só acontece dentro da reserva, então nenhuma sai da parede.
        if (selecionadas.has(alvo.id)) {
          const rigidaA = { x: alvo.a.x + dx, y: alvo.a.y + dy };
          const ux = destino.b.x - destino.a.x;
          const uy = destino.b.y - destino.a.y;
          const comp = Math.hypot(ux, uy);
          const andouA = comp === 0 ? 0 : ((destino.a.x - rigidaA.x) * ux + (destino.a.y - rigidaA.y) * uy) / comp;
          if (Math.abs(andouA) >= 1) {
            for (const o of next.openings) {
              if (o.wallId !== alvo.id) continue;
              o.offsetMm = assertIntegerMm(roundToMm(o.offsetMm - andouA), 'offsetMm');
              diff.updated.push(o.id);
            }
          }
        }
        alvo.a = { x: inteiro(destino.a.x), y: inteiro(destino.a.y) };
        alvo.b = { x: inteiro(destino.b.x), y: inteiro(destino.b.y) };
        // PAREDE CURVA: o centro do arco anda rígido com a faceta SELECIONADA;
        // uma vizinha esticada saiu do círculo e `retirarArcosDesfeitos` cuida.
        if (selecionadas.has(alvo.id) && 'arco' in alvo && alvo.arco) {
          alvo.arco = { centro: { x: inteiro(alvo.arco.centro.x + dx), y: inteiro(alvo.arco.centro.y + dy) }, raioMm: alvo.arco.raioMm };
        }
        diff.updated.push(alvo.id);
      }

      // Estrutura anda RÍGIDA, fora de `pontasDeslocadas`: ela não tem junção
      // com nada (não entra no arranjo planar), então não há vizinha para
      // esticar nem ponta para soltar. Todo vértice recebe o mesmo delta.
      for (const s of estruturas) {
        s.pontos = s.pontos.map((p) => ({
          x: inteiro(p.x + dx),
          y: inteiro(p.y + dy),
        }));
        diff.updated.push(s.id);
      }

      // Água anda rígida pelo mesmo motivo da estrutura: não tem junção com
      // nada. `beiralIndex` é índice de lado e acompanha os vértices sem
      // precisar de ajuste — o lado continua sendo o mesmo lado.
      for (const id of aguaIds) {
        const agua = findAgua(next, id);
        agua.pontos = agua.pontos.map((p) => ({
          x: inteiro(p.x + dx),
          y: inteiro(p.y + dy),
        }));
        if (agua.extrusao) agua.extrusao = { a: { x: inteiro(agua.extrusao.a.x + dx), y: inteiro(agua.extrusao.a.y + dy) }, b: { x: inteiro(agua.extrusao.b.x + dx), y: inteiro(agua.extrusao.b.y + dy) } };
        diff.updated.push(agua.id);
      }

      // INSTALAÇÕES: a peça (terminal, quadro) anda rígida; o trecho anda pelas
      // PONTAS, para a rede continuar ligada (25/10/2026).
      //
      // ⚠️ E as COTAS não mudam. Arrastar em planta desloca em x e y; a altura
      // do trecho é outra dimensão, e mexer nela por causa de um arraste
      // horizontal moveria o cano para dentro da laje sem ninguém pedir.
      // ⚠️ As PONTAS PRESAS às peças que vão andar, calculadas ANTES de mover
      // qualquer coisa — depois, a peça já não está onde a ponta está, e a
      // igualdade que define a conexão deixaria de valer.
      // 25/10/2026: o NÓ DE CHEGADA que só serve à peça vai junto, e o trecho
      // SELECIONADO não se solta — ver `deslocamentoDasPontasPresas`.
      for (const id of trechoIds) {
        if (!(next.trechos ?? []).some((x) => x.id === id)) throw new KernelError('RUN_NOT_FOUND', `Trecho não encontrado: ${id}`);
      }
      const pontas = deslocamentoDasPontasPresas(next, terminalIds, quadroIds, { x: dx, y: dy }, trechoIds);

      // ─── A CONEXÃO SE MANTÉM (10/09/2026) ────────────────────────────────
      //
      // A ponta do trecho que está NA peça anda com ela. Sem isto, mover uma
      // tomada deixava o eletroduto apontando para onde ela ESTAVA — a ponta no
      // ar, a 30 cm da peça, e nada na tela dizendo. Só x e y — a cota é outra
      // dimensão.
      for (const [id, lados] of pontas) {
        const t = (next.trechos ?? []).find((x) => x.id === id);
        if (!t) continue;
        if (lados.a) t.a = { x: inteiro(t.a.x + lados.a.x), y: inteiro(t.a.y + lados.a.y) };
        if (lados.b) t.b = { x: inteiro(t.b.x + lados.b.x), y: inteiro(t.b.y + lados.b.y) };
        diff.updated.push(t.id);
      }
      // MOVER É DECIDIR, como na tomada sugerida: o caminho que a pessoa
      // arrastou deixou de ser proposta do sistema.
      for (const id of trechoIds) {
        const t = (next.trechos ?? []).find((x) => x.id === id)!;
        if (t.sugerido) t.sugerido = null;
        if (!pontas.has(id)) diff.updated.push(t.id);
      }
      for (const id of terminalIds) {
        const t = (next.terminais ?? []).find((x) => x.id === id);
        if (!t) throw new KernelError('TERMINAL_NOT_FOUND', `Terminal não encontrado: ${id}`);
        t.at = { x: inteiro(t.at.x + dx), y: inteiro(t.at.y + dy) };
        // ⚠️ MOVER É DECIDIR: a marca de "sugerida" cai aqui, e não num botão.
        // Quem arrastou a tomada para o lugar certo já disse onde ela fica.
        if (t.sugerida) t.sugerida = null;
        diff.updated.push(t.id);
      }
      for (const id of quadroIds) {
        const q = (next.quadros ?? []).find((x) => x.id === id);
        if (!q) throw new KernelError('BOARD_NOT_FOUND', `Quadro não encontrado: ${id}`);
        q.at = { x: inteiro(q.at.x + dx), y: inteiro(q.at.y + dy) };
        diff.updated.push(q.id);
      }
      // P2.4: núcleo (contorno inteiro), vaga e componente (centro) — rígidos.
      for (const id of nucleoIds) {
        const n = findNucleo(next, id);
        n.ring = n.ring.map((p) => ({ x: inteiro(p.x + dx), y: inteiro(p.y + dy) }));
        diff.updated.push(n.id);
      }
      for (const id of vagaIds) {
        const v = findVaga(next, id);
        v.at = { x: inteiro(v.at.x + dx), y: inteiro(v.at.y + dy) };
        if (v.sugerida) delete v.sugerida;
        diff.updated.push(v.id);
      }
      for (const id of blocoIds) {
        const b = findBloco(next, id);
        b.pontos = b.pontos.map((p) => ({ x: inteiro(p.x + dx), y: inteiro(p.y + dy) }));
        diff.updated.push(b.id);
      }
      for (const id of cameraIds) {
        const c = findCamera(next, id);
        c.posicao = { x: inteiro(c.posicao.x + dx), y: inteiro(c.posicao.y + dy) };
        c.alvo = { x: inteiro(c.alvo.x + dx), y: inteiro(c.alvo.y + dy) };
        diff.updated.push(c.id);
      }
      for (const id of muroIds) {
        const m = findMuro(next, id);
        m.pontos = m.pontos.map((p) => ({ x: inteiro(p.x + dx), y: inteiro(p.y + dy) }));
        diff.updated.push(m.id);
      }
      // FAMÍLIAS ANINHADAS: os filhos dos conjuntos selecionados vão junto (uma vez só).
      const idsDeComponente = new Set(componenteIds);
      for (const id of componenteIds) {
        const c = findComponente(next, id);
        if (ehConjunto(c.tipoId)) for (const f of filhosDoConjunto(next, c)) idsDeComponente.add(f.id);
      }
      for (const id of idsDeComponente) {
        const c = findComponente(next, id);
        c.at = { x: inteiro(c.at.x + dx), y: inteiro(c.at.y + dy) };
        if (c.sugerido) delete c.sugerido;
        diff.updated.push(c.id);
      }

      // Só as VIZINHAS podem ter mudado de comprimento — as selecionadas
      // andaram rígidas. `assertModelInvariants` no fim de `applyCommand` cobre
      // a abertura que ficaria fora da parede, e como a cópia é feita antes de
      // validar, o modelo original fica intacto quando isso acontece.
      break;
    }

    case 'MirrorEntities': {
      const aguaIds = command.aguaIds ?? [];
      const trechoIds = command.trechoIds ?? [];
      const terminalIds = command.terminalIds ?? [];
      const quadroIds = command.quadroIds ?? [];
      if (
        command.wallIds.length === 0 &&
        command.boundaryIds.length === 0 &&
        command.structuralIds.length === 0 &&
        aguaIds.length === 0 &&
        trechoIds.length === 0 &&
        terminalIds.length === 0 &&
        quadroIds.length === 0
      ) {
        throw new KernelError('EMPTY_SELECTION', 'Nada para espelhar');
      }
      // 2·em inteiro: aceita o meio milímetro do centro de uma caixa ímpar e
      // garante que toda coordenada refletida continue inteira.
      const dobro = assertIntegerMm(Math.round(command.em * 2), 'em');
      const vertical = command.eixo === 'VERTICAL';
      const refletir = (p: Point): Point =>
        vertical
          ? { x: assertIntegerMm(dobro - p.x, 'coordenada espelhada'), y: p.y }
          : { x: p.x, y: assertIntegerMm(dobro - p.y, 'coordenada espelhada') };
      const giroEspelhado = (g: number) => {
        const n = Math.round(-g) % 360;
        return n < 0 ? n + 360 : n;
      };

      // Resolver TODOS antes de tocar em qualquer um — um id errado no meio da
      // lista não pode deixar metade do conjunto espelhada.
      const paredes = command.wallIds.map((id) => findWall(next, id));
      const limites = command.boundaryIds.map((id) => findBoundary(next, id));
      const estruturas = command.structuralIds.map((id) => findStructural(next, id));
      const aguas = aguaIds.map((id) => findAgua(next, id));
      const trechos = trechoIds.map((id) => {
        const t = (next.trechos ?? []).find((x) => x.id === id);
        if (!t) throw new KernelError('RUN_NOT_FOUND', `Trecho não encontrado: ${id}`);
        return t;
      });
      const terminais = terminalIds.map((id) => {
        const t = (next.terminais ?? []).find((x) => x.id === id);
        if (!t) throw new KernelError('TERMINAL_NOT_FOUND', `Terminal não encontrado: ${id}`);
        return t;
      });
      const quadros = quadroIds.map((id) => {
        const q = (next.quadros ?? []).find((x) => x.id === id);
        if (!q) throw new KernelError('BOARD_NOT_FOUND', `Quadro não encontrado: ${id}`);
        return q;
      });

      const espelhadas = new Set(command.wallIds);
      for (const w of [...paredes, ...limites]) {
        w.a = refletir(w.a);
        w.b = refletir(w.b);
        diff.updated.push(w.id);
      }
      for (const w of paredes) if (w.arco) w.arco = { centro: refletir(w.arco.centro), raioMm: w.arco.raioMm };
      // O lado de abrir é relativo ao sentido a→b; a reflexão troca os lados.
      for (const o of next.openings) {
        if (!espelhadas.has(o.wallId)) continue;
        o.swingReversed = !o.swingReversed;
        diff.updated.push(o.id);
      }
      for (const s of estruturas) {
        s.pontos = s.pontos.map(refletir);
        if (s.rotacaoDeg) s.rotacaoDeg = giroEspelhado(s.rotacaoDeg);
        if (s.porAndar) s.porAndar = andaresTransformados(s.porAndar, refletir);
        diff.updated.push(s.id);
      }
      for (const a of aguas) {
        a.pontos = a.pontos.map(refletir);
        if (a.extrusao) a.extrusao = { a: refletir(a.extrusao.a), b: refletir(a.extrusao.b) };
        diff.updated.push(a.id);
      }
      for (const t of trechos) {
        t.a = refletir(t.a);
        t.b = refletir(t.b);
        if (t.sugerido) t.sugerido = null;
        diff.updated.push(t.id);
      }
      for (const t of terminais) {
        t.at = refletir(t.at);
        if (t.rotacaoGraus) t.rotacaoGraus = giroEspelhado(t.rotacaoGraus);
        if (t.sugerida) t.sugerida = null;
        diff.updated.push(t.id);
      }
      for (const q of quadros) {
        q.at = refletir(q.at);
        if (q.rotacaoGraus) q.rotacaoGraus = giroEspelhado(q.rotacaoGraus);
        diff.updated.push(q.id);
      }
      break;
    }

    case 'RotateEntities': {
      const aguaIds = command.aguaIds ?? [];
      const trechoIds = command.trechoIds ?? [];
      const terminalIds = command.terminalIds ?? [];
      const quadroIds = command.quadroIds ?? [];
      if (
        command.wallIds.length === 0 &&
        command.boundaryIds.length === 0 &&
        command.structuralIds.length === 0 &&
        aguaIds.length === 0 &&
        trechoIds.length === 0 &&
        terminalIds.length === 0 &&
        quadroIds.length === 0
      ) {
        throw new KernelError('EMPTY_SELECTION', 'Nada para girar');
      }
      if (!Number.isInteger(command.anguloGraus)) {
        throw new KernelError('BAD_ROTATION', `anguloGraus tem de ser inteiro: ${command.anguloGraus}`);
      }
      const g = ((command.anguloGraus % 360) + 360) % 360;
      const cx = assertIntegerMm(command.centro.x, 'centro.x');
      const cy = assertIntegerMm(command.centro.y, 'centro.y');
      // Múltiplo de 90°: seno e cosseno inteiros, giro exato. Fora disso, o
      // arredondamento ao milímetro é inevitável e é feito UMA vez por vértice.
      const quarto = g % 90 === 0 ? g / 90 : -1;
      const cos = quarto >= 0 ? [1, 0, -1, 0][quarto] : Math.cos((g * Math.PI) / 180);
      const sen = quarto >= 0 ? [0, 1, 0, -1][quarto] : Math.sin((g * Math.PI) / 180);
      const girar = (p: Point): Point => {
        const dx = p.x - cx;
        const dy = p.y - cy;
        return {
          x: assertIntegerMm(Math.round(cx + dx * cos - dy * sen), 'coordenada girada'),
          y: assertIntegerMm(Math.round(cy + dx * sen + dy * cos), 'coordenada girada'),
        };
      };
      const somarGiro = (atual: number | null | undefined) => (((atual ?? 0) + g) % 360 + 360) % 360;

      // Resolver TODOS antes de tocar em qualquer um — como no espelhamento.
      const paredes = command.wallIds.map((id) => findWall(next, id));
      const limites = command.boundaryIds.map((id) => findBoundary(next, id));
      const estruturas = command.structuralIds.map((id) => findStructural(next, id));
      const aguas = aguaIds.map((id) => findAgua(next, id));
      const trechos = trechoIds.map((id) => {
        const t = (next.trechos ?? []).find((x) => x.id === id);
        if (!t) throw new KernelError('RUN_NOT_FOUND', `Trecho não encontrado: ${id}`);
        return t;
      });
      const terminais = terminalIds.map((id) => {
        const t = (next.terminais ?? []).find((x) => x.id === id);
        if (!t) throw new KernelError('TERMINAL_NOT_FOUND', `Terminal não encontrado: ${id}`);
        return t;
      });
      const quadros = quadroIds.map((id) => {
        const q = (next.quadros ?? []).find((x) => x.id === id);
        if (!q) throw new KernelError('BOARD_NOT_FOUND', `Quadro não encontrado: ${id}`);
        return q;
      });

      const giradas = new Set(command.wallIds);
      for (const w of [...paredes, ...limites]) {
        w.a = girar(w.a);
        w.b = girar(w.b);
        diff.updated.push(w.id);
      }
      for (const w of paredes) if (w.arco) w.arco = { centro: girar(w.arco.centro), raioMm: w.arco.raioMm };
      // O arredondamento pode ter tirado 1 mm da parede; a abertura que deixou
      // de caber recua esse milímetro em vez de derrubar o gesto inteiro.
      for (const o of next.openings) {
        if (!giradas.has(o.wallId)) continue;
        const w = paredes.find((x) => x.id === o.wallId)!;
        const comp = wallLength(w);
        if (o.offsetMm + o.widthMm > comp && o.widthMm <= comp) {
          o.offsetMm = comp - o.widthMm;
          diff.updated.push(o.id);
        }
      }
      for (const s of estruturas) {
        s.pontos = s.pontos.map(girar);
        s.rotacaoDeg = somarGiro(s.rotacaoDeg);
        if (s.porAndar) s.porAndar = andaresTransformados(s.porAndar, girar);
        diff.updated.push(s.id);
      }
      for (const a of aguas) {
        a.pontos = a.pontos.map(girar);
        if (a.extrusao) a.extrusao = { a: girar(a.extrusao.a), b: girar(a.extrusao.b) };
        diff.updated.push(a.id);
      }
      for (const t of trechos) {
        t.a = girar(t.a);
        t.b = girar(t.b);
        if (t.sugerido) t.sugerido = null;
        diff.updated.push(t.id);
      }
      for (const t of terminais) {
        t.at = girar(t.at);
        if (g !== 0 || t.rotacaoGraus) t.rotacaoGraus = somarGiro(t.rotacaoGraus);
        if (t.sugerida) t.sugerida = null;
        diff.updated.push(t.id);
      }
      for (const q of quadros) {
        q.at = girar(q.at);
        if (g !== 0 || q.rotacaoGraus) q.rotacaoGraus = somarGiro(q.rotacaoGraus);
        diff.updated.push(q.id);
      }
      break;
    }

    case 'SetParametros': {
      const listaDe = (f: FamiliaComParametros): { id: ObjectId; parametros?: Parametros }[] => {
        switch (f) {
          case 'wall': return next.walls;
          case 'opening': return next.openings;
          case 'structural': return next.structures;
          case 'roof': return next.roofs ?? [];
          case 'stair': return next.stairs ?? [];
          case 'trecho': return next.trechos ?? [];
          case 'terminal': return next.terminais ?? [];
          case 'quadro': return next.quadros ?? [];
        }
      };
      const peca = listaDe(command.familia).find((x) => x.id === command.id);
      if (!peca) throw new KernelError('NOT_FOUND', `Peça não encontrada para parâmetros: ${command.familia} ${command.id}`);
      // Objeto NOVO, nunca mutação: `cloneModel` copia as peças rasas, e mutar
      // o objeto aqui alteraria o modelo anterior do histórico (Ctrl+Z quebrado).
      const novo: Parametros = { ...(peca.parametros ?? {}) };
      for (const [chave, valor] of Object.entries(command.valores)) {
        if (valor === null) delete novo[chave];
        else novo[chave] = typeof valor === 'string' ? valor.trim() : valor;
      }
      if (Object.keys(novo).length === 0) delete peca.parametros;
      else peca.parametros = novo;
      // A validação fina (chave, tamanho, contagem) é da invariante, ao fim do comando.
      assertParametros(peca.parametros, `${command.familia} ${command.id}`);
      diff.updated.push(command.id);
      break;
    }

    case 'SplitWall': {
      const wall = findWall(next, command.wallId);
      if (!areCollinear(wall.a, wall.b, command.at)) {
        throw new KernelError('SPLIT_OFF_AXIS', 'Ponto de divisão fora do eixo da parede');
      }
      if (pointsEqual(command.at, wall.a) || pointsEqual(command.at, wall.b)) {
        throw new KernelError('SPLIT_AT_ENDPOINT', 'Divisão coincide com uma ponta');
      }

      const firstId = nextId(next, 'wal');
      const secondId = nextId(next, 'wal');
      // Os dois fragmentos herdam a MESMA composição — dividir uma parede não
      // muda de que ela é feita —, mas cada um com a sua CÓPIA: `...wall` copia
      // a referência do array, e as duas metades ficariam com a mesma lista.
      const first: Wall = {
        ...wall,
        id: firstId,
        a: { ...wall.a },
        b: { ...command.at },
        ...(wall.camadas ? { camadas: clonarCamadas(wall.camadas)! } : {}),
      };
      // IDENTIDADE: `first` HERDA o uid da parede original (pelo spread) e
      // `second` nasce com um novo. É `first`, e não "a metade maior", porque é
      // o fragmento que preservou a origem `a`, o sentido `a → b` e, com eles,
      // os `offsetMm` das aberturas intactos — para o mundo de fora (IFC,
      // cronograma) ele é a mesma parede, encurtada. "A maior" seria ambígua no
      // corte ao meio e dependeria de onde o usuário clicou.
      const second: Wall = {
        ...wall,
        id: secondId,
        uid: novoUid(),
        a: { ...command.at },
        b: { ...wall.b },
        ...(wall.camadas ? { camadas: clonarCamadas(wall.camadas)! } : {}),
      };

      next.walls = next.walls.filter((w) => w.id !== wall.id);
      next.walls.push(first, second);

      // Cada abertura vai para o fragmento que a contém, com offset recalculado.
      const cutAt = Math.round(
        Math.sqrt((command.at.x - wall.a.x) ** 2 + (command.at.y - wall.a.y) ** 2),
      );
      const rehosted: Opening[] = [];
      for (const opening of next.openings) {
        if (opening.wallId !== wall.id) {
          rehosted.push(opening);
          continue;
        }
        if (opening.offsetMm + opening.widthMm <= cutAt) {
          rehosted.push({ ...opening, wallId: firstId });
        } else if (opening.offsetMm >= cutAt) {
          rehosted.push({ ...opening, wallId: secondId, offsetMm: opening.offsetMm - cutAt });
        } else {
          throw new KernelError(
            'SPLIT_THROUGH_OPENING',
            `A divisão atravessa a abertura ${opening.id}`,
          );
        }
      }
      next.openings = rehosted;

      diff.deleted.push(wall.id);
      diff.created.push(firstId, secondId);
      diff.ancestry[firstId] = [wall.id];
      diff.ancestry[secondId] = [wall.id];
      break;
    }

    case 'MergeWalls': {
      const first = findWall(next, command.firstId);
      const second = findWall(next, command.secondId);

      if (first.levelId !== second.levelId) {
        throw new KernelError('MERGE_CROSS_LEVEL', 'Paredes em níveis diferentes');
      }
      if (first.thicknessMm !== second.thicknessMm) {
        throw new KernelError('MERGE_THICKNESS_MISMATCH', 'Espessuras diferentes');
      }
      // A COMPOSIÇÃO também tem de bater, e a checagem de espessura não cobre
      // isto: 25+140+25 e 190 homogênea somam o mesmo, e uma delas é bloco com
      // reboco e a outra é concreto. Unir sem conferir escolheria a composição
      // da `first` em silêncio e apagaria a da `second` — um material sumindo do
      // orçamento sem nada na tela dizendo que sumiu.
      if (assinaturaDasCamadas(first.camadas) !== assinaturaDasCamadas(second.camadas)) {
        throw new KernelError('MERGE_LAYERS_MISMATCH', 'Composições de camadas diferentes');
      }
      // CORTINA/BRISE (P2.20): pele diferente não se une — uma seria apagada em silêncio.
      if (JSON.stringify(first.cortina ?? null) !== JSON.stringify(second.cortina ?? null) || JSON.stringify(first.brise ?? null) !== JSON.stringify(second.brise ?? null)) {
        throw new KernelError('MERGE_SKIN_MISMATCH', 'Cortina de vidro ou brise diferentes');
      }
      if (!areCollinear(first.a, first.b, second.a) || !areCollinear(first.a, first.b, second.b)) {
        throw new KernelError('MERGE_NOT_COLLINEAR', 'Paredes não são colineares');
      }

      // Encontrar a ponta compartilhada e montar o eixo resultante.
      let start: Point | null = null;
      let end: Point | null = null;
      if (pointsEqual(first.b, second.a)) {
        start = first.a;
        end = second.b;
      } else if (pointsEqual(first.a, second.b)) {
        start = second.a;
        end = first.b;
      } else if (pointsEqual(first.a, second.a)) {
        start = first.b;
        end = second.b;
      } else if (pointsEqual(first.b, second.b)) {
        start = first.a;
        end = second.a;
      }
      if (!start || !end) {
        throw new KernelError('MERGE_NOT_ADJACENT', 'Paredes não compartilham uma ponta');
      }

      const mergedId = nextId(next, 'wal');
      next.walls = next.walls.filter((w) => w.id !== first.id && w.id !== second.id);

      // O LADO DO TRAÇO ACOMPANHA O SENTIDO, como o offset das aberturas logo
      // abaixo — é a mesma pergunta ("a `first` foi percorrida ao contrário?") e
      // tem de ter a mesma resposta. Só o caso `first.a === second.a` inverte a
      // `first`, e ali a face que era à DIREITA passa a estar à ESQUERDA do
      // sentido novo. Sem isto, unir duas paredes viraria a face do avesso e a
      // próxima troca de espessura andaria para o lado errado.
      const primeiraInvertida = !pointsEqual(start, first.a);
      const alinhamentoUnido = primeiraInvertida
        ? ladoOposto(first.alinhamento)
        : (first.alinhamento ?? 'EIXO');

      // A ORDEM DAS CAMADAS ACOMPANHA O SENTIDO, pela mesma razão do lado do
      // traço logo acima: a composição é gravada da face ESQUERDA para a
      // DIREITA relativas a `a → b`, então inverter o sentido troca as duas
      // faces de lugar. Sem isto, unir duas paredes poria o reboco externo do
      // lado de dentro — e como os dois rebocos costumam ter a mesma espessura,
      // o desenho continuaria plausível e ninguém veria.
      const camadasUnidas = primeiraInvertida
        ? clonarCamadas(first.camadas)?.reverse()
        : clonarCamadas(first.camadas);

      next.walls.push({
        id: mergedId,
        // IDENTIDADE: a parede unida continua sendo a `first` para o mundo de
        // fora — o uid da `second` some com ela. Simétrico ao `SplitWall`, em
        // que `first` é quem herda.
        uid: first.uid,
        levelId: first.levelId,
        a: { ...start },
        b: { ...end },
        thicknessMm: first.thicknessMm,
        heightMm: first.heightMm,
        ...(alinhamentoUnido !== 'EIXO' ? { alinhamento: alinhamentoUnido } : {}),
        ...(camadasUnidas ? { camadas: camadasUnidas } : {}),
        // MODELO (13/12/2026): as duas têm a mesma composição (recusado acima se não); fica o nome da primeira, ou o
        // da segunda quando só ela tem.
        ...(camadasUnidas && (first.modelo ?? second.modelo) ? { modelo: first.modelo ?? second.modelo } : {}),
      });

      // Reancorar aberturas medindo o offset a partir da nova origem.
      const firstLen = wallLength(first);
      next.openings = next.openings.map((o) => {
        if (o.wallId !== first.id && o.wallId !== second.id) return o;
        const fromFirst = o.wallId === first.id;
        const flipped = fromFirst ? !pointsEqual(start!, first.a) : !pointsEqual(start!, second.a);
        const base = fromFirst ? 0 : firstLen;
        const own = flipped
          ? (fromFirst ? firstLen : wallLength(second)) - o.offsetMm - o.widthMm
          : o.offsetMm;
        return { ...o, wallId: mergedId, offsetMm: base + own };
      });

      diff.deleted.push(first.id, second.id);
      diff.created.push(mergedId);
      diff.ancestry[mergedId] = [first.id, second.id];
      break;
    }

    case 'DeleteOpening': {
      const opening = next.openings.find((o) => o.id === command.openingId);
      if (!opening) {
        throw new KernelError('OPENING_NOT_FOUND', `Abertura inexistente: ${command.openingId}`);
      }
      next.openings = next.openings.filter((o) => o.id !== opening.id);
      diff.deleted.push(opening.id);
      break;
    }

    case 'SetOpeningKind': {
      const opening = next.openings.find((o) => o.id === command.openingId);
      if (!opening) {
        throw new KernelError('OPENING_NOT_FOUND', `Abertura inexistente: ${command.openingId}`);
      }
      // Posição e medidas ficam: trocar o tipo é dizer O QUE é a abertura, não
      // onde ela está nem quanto ela mede. Zerar isso obrigaria a refazer o
      // ajuste — exatamente o que este comando existe para evitar.
      next.openings = next.openings.map((o) =>
        o.id === opening.id
          ? {
              ...semConfiguracaoSeNaoCabe(o, command.kind, command.kind === 'sliding' ? (command.embutida ?? o.embutida) : false),
              kind: command.kind,
              embutida: command.kind === 'sliding' ? (command.embutida ?? o.embutida) : false,
              // CONFIGURAÇÃO (0.98.0, 0.110.0): fica se couber no tipo novo — ver `semConfiguracaoSeNaoCabe`.
            }
          : o,
      );
      diff.updated.push(opening.id);
      break;
    }

    case 'SetOpeningEmergencia': {
      const opening = next.openings.find((o) => o.id === command.openingId);
      if (!opening) throw new KernelError('OPENING_NOT_FOUND', `Abertura inexistente: ${command.openingId}`);
      for (const m of command.marcas) if (!MARCAS_DE_EMERGENCIA.includes(m)) throw new KernelError('BAD_EMERGENCY_MARKS', `Marca desconhecida: ${String(m)}`);
      // Normaliza: sem repetição, na ordem da lista; vazia = some.
      const marcas = MARCAS_DE_EMERGENCIA.filter((m) => command.marcas.includes(m));
      if (marcas.length) opening.emergencia = marcas;
      else delete opening.emergencia;
      diff.updated.push(opening.id);
      break;
    }

    case 'SetOpeningEsquadria': {
      const opening = next.openings.find((o) => o.id === command.openingId);
      if (!opening) {
        throw new KernelError('OPENING_NOT_FOUND', `Abertura inexistente: ${command.openingId}`);
      }
      if (command.esquadria === null) {
        delete opening.esquadria;
      } else {
        if (!command.esquadria.nome.trim()) {
          throw new KernelError('BAD_ESQUADRIA', 'O tipo de esquadria precisa de um nome');
        }
        // Cópia, e não o objeto do chamador: o catálogo passa o próprio registro,
        // e editar a abertura depois não pode reescrever o molde por referência.
        opening.esquadria = esquadriaComMateriais(
          {
            nome: command.esquadria.nome.trim(),
            itemCode: command.esquadria.itemCode.trim(),
            descricao: command.esquadria.descricao,
            ...(command.esquadria.materiais ? { materiais: command.esquadria.materiais } : {}),
          },
          opening.id,
        );
      }
      diff.updated.push(opening.id);
      break;
    }

    case 'SetOpeningVidro': {
      const opening = next.openings.find((o) => o.id === command.openingId);
      if (!opening) {
        throw new KernelError('OPENING_NOT_FOUND', `Abertura inexistente: ${command.openingId}`);
      }
      if (command.vidro === null) {
        delete opening.vidro;
      } else {
        if (opening.kind === 'passage') throw new KernelError('BAD_VIDRO', `Vão livre ${opening.id} não tem vidro`);
        // Cópia validada — o painel passa o próprio objeto de estado.
        opening.vidro = normalizarVidro(command.vidro, opening.id);
      }
      diff.updated.push(opening.id);
      break;
    }

    case 'SetOpeningConfiguracao': {
      const opening = next.openings.find((o) => o.id === command.openingId);
      if (!opening) throw new KernelError('OPENING_NOT_FOUND', `Abertura inexistente: ${command.openingId}`);
      // Cópia validada — o painel passa o próprio objeto de estado.
      if (command.configuracao === null) delete opening.configuracao;
      else {
        opening.configuracao = normalizarConfiguracao(command.configuracao, opening.kind, opening.heightMm, opening.id);
        // Folhas no vão numa embutida a tornam "de correr" (0.110.0): bolso e folhas configuradas não convivem.
        if (opening.kind === 'sliding') opening.embutida = false;
      }
      diff.updated.push(opening.id);
      break;
    }

    case 'SetOpeningSize': {
      const opening = next.openings.find((o) => o.id === command.openingId);
      if (!opening) {
        throw new KernelError('OPENING_NOT_FOUND', `Abertura inexistente: ${command.openingId}`);
      }
      const wall = findWall(next, opening.wallId);

      const largura = command.widthMm ?? opening.widthMm;
      const altura = command.heightMm ?? opening.heightMm;
      const peitoril = command.sillMm ?? opening.sillMm;

      // Recusar ANTES de gravar, com a medida no texto. `assertModelInvariants`
      // pegaria os mesmos casos no fim do comando, mas a mensagem dela fala de
      // um id de abertura — aqui dá para dizer quanto sobrou, que é o que a
      // pessoa precisa saber para escolher outro número.
      if (largura <= 0) {
        throw new KernelError('BAD_OPENING_WIDTH', 'Largura tem que ser maior que zero');
      }
      if (altura <= 0) {
        throw new KernelError('BAD_OPENING_HEIGHT', 'Altura tem que ser maior que zero');
      }
      if (peitoril < 0) {
        throw new KernelError('BAD_SILL', 'Peitoril não pode ser negativo');
      }

      const limite = wallLength(wall);
      if (opening.offsetMm + largura > limite) {
        throw new KernelError(
          'OPENING_OUT_OF_BOUNDS',
          `Largura máxima aqui é ${limite - opening.offsetMm} mm — a abertura começa a ${opening.offsetMm} mm de uma parede de ${limite} mm`,
        );
      }
      if (peitoril + altura > wall.heightMm) {
        throw new KernelError(
          'OPENING_TALLER_THAN_WALL',
          `Altura máxima aqui é ${wall.heightMm - peitoril} mm — a parede tem ${wall.heightMm} mm e o peitoril está em ${peitoril} mm`,
        );
      }

      next.openings = next.openings.map((o) =>
        o.id !== opening.id
          ? o
          : { ...o, widthMm: largura, heightMm: altura, sillMm: peitoril },
      );
      diff.updated.push(opening.id);
      break;
    }

    case 'MoveOpening': {
      const opening = next.openings.find((o) => o.id === command.openingId);
      if (!opening) {
        throw new KernelError('OPENING_NOT_FOUND', `Abertura inexistente: ${command.openingId}`);
      }
      const wall = findWall(next, opening.wallId);
      const limite = wallLength(wall);

      if (command.offsetMm < 0) {
        throw new KernelError('OPENING_OUT_OF_BOUNDS', 'A abertura não pode começar antes da parede');
      }
      // A medida MÁXIMA na mensagem, como em `SetOpeningSize`: recusar sem dizer
      // até onde dá obriga a descobrir por tentativa.
      if (command.offsetMm + opening.widthMm > limite) {
        throw new KernelError(
          'OPENING_OUT_OF_BOUNDS',
          `Distância máxima aqui é ${limite - opening.widthMm} mm — a abertura tem ${opening.widthMm} mm numa parede de ${limite} mm`,
        );
      }

      next.openings = next.openings.map((o) =>
        o.id !== opening.id ? o : { ...o, offsetMm: command.offsetMm },
      );
      diff.updated.push(opening.id);
      break;
    }

    case 'FlipOpening': {
      const opening = next.openings.find((o) => o.id === command.openingId);
      if (!opening) {
        throw new KernelError('OPENING_NOT_FOUND', `Abertura inexistente: ${command.openingId}`);
      }
      // Não muda offset/largura/parede hospedeira — é só o SÍMBOLO que muda de
      // lado. Por isso não há validação de limite aqui: nada que `AddOpening`
      // já aceitou pode deixar de caber por causa de girar ou espelhar.
      next.openings = next.openings.map((o) =>
        o.id !== opening.id
          ? o
          : command.axis === 'hinge'
            ? { ...o, hingeAtStart: !o.hingeAtStart }
            : { ...o, swingReversed: !o.swingReversed },
      );
      diff.updated.push(opening.id);
      break;
    }

    case 'DeleteWallStretch': {
      const wall = findWall(next, command.wallId);
      const len = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
      const { tirar, sobra } = sobraDoTrecho(len, command.trechos);
      if (tirar.length === 0) throw new KernelError('STRETCH_EMPTY', 'Nenhum trecho da parede a apagar');
      // Milímetro inteiro (revisão de 07/12/2026): na parede diagonal o ponto do corte é fracionário, e o kernel
      // recusa depois qualquer edição numa parede fora da grade de 1 mm.
      const ponto = (t: number): Point => ({
        x: roundToMm(wall.a.x + ((wall.b.x - wall.a.x) * t) / len),
        y: roundToMm(wall.a.y + ((wall.b.y - wall.a.y) * t) / len),
      });
      const novas: Wall[] = sobra.map(([de, ate], i) => ({
        ...wall,
        id: nextId(next, 'wal'),
        ...(i === 0 ? {} : { uid: novoUid() }),
        a: ponto(de),
        b: ponto(ate),
        ...(wall.camadas ? { camadas: clonarCamadas(wall.camadas)! } : {}),
      }));
      next.walls = [...next.walls.filter((w) => w.id !== wall.id), ...novas];
      const saem: ObjectId[] = [];
      next.openings = next.openings.flatMap((o) => {
        if (o.wallId !== wall.id) return [o];
        const i = sobraQueGuarda(sobra, o);
        if (i < 0) {
          saem.push(o.id);
          return [];
        }
        return [{ ...o, wallId: novas[i].id, offsetMm: Math.max(0, roundToMm(o.offsetMm - sobra[i][0])) }];
      });
      diff.deleted.push(wall.id, ...saem);
      for (const w of novas) {
        diff.created.push(w.id);
        diff.ancestry[w.id] = [wall.id];
      }
      break;
    }

    case 'DeleteWall': {
      const wall = findWall(next, command.wallId);
      next.walls = next.walls.filter((w) => w.id !== wall.id);
      const orphans = next.openings.filter((o) => o.wallId === wall.id);
      next.openings = next.openings.filter((o) => o.wallId !== wall.id);
      diff.deleted.push(wall.id, ...orphans.map((o) => o.id));
      break;
    }

    case 'NameSpace': {
      const space = next.spaces.find((s) => s.id === command.spaceId);
      if (!space) {
        throw new KernelError('SPACE_NOT_FOUND', `Ambiente inexistente: ${command.spaceId}`);
      }

      // O nome é ancorado num PONTO dentro do ambiente, não no id dele. Ambiente
      // é derivado: mover uma parede recria todos com ids novos, e um nome
      // guardado por id não sobreviveria a nenhuma edição.
      const ancora = interiorPoint(space.ring, space.holes);

      // Renomear o mesmo ambiente substitui a etiqueta, não empilha outra.
      const existente = next.labels.find(
        (l) =>
          l.levelId === space.levelId &&
          pointInPolygon(space.ring, l.at) &&
          !space.holes.some((h) => pointInPolygon(h, l.at)),
      );

      const nome = command.name.trim();

      if (!nome) {
        if (existente) {
          next.labels = next.labels.filter((l) => l.id !== existente.id);
          diff.deleted.push(existente.id);
        }
        break;
      }

      if (existente) {
        next.labels = next.labels.map((l) => {
          if (l.id !== existente.id) return l;
          const atualizada: SpaceLabel = {
            ...l,
            name: nome,
            ...(command.acabamentos !== undefined ? { acabamentos: acabamentosOuAusente(command.acabamentos) } : {}),
            ...(command.departamento !== undefined ? { departamento: departamentoNormalizado(command.departamento) } : {}),
          };
          // Ausente não mexe no tipo nem no uso: renomear não é reclassificar.
          aplicarClassificacao(atualizada, command);
          aplicarSemPiso(atualizada, command.semPiso);
          aplicarParedesInteiras(atualizada, command.paredesInteiras);
          return atualizada;
        });
        diff.updated.push(existente.id);
      } else {
        const id = nextId(next, 'lbl');
        const nova: SpaceLabel = {
          id,
          uid: novoUid(),
          levelId: space.levelId,
          at: ancora,
          name: nome,
          tipoDeAmbiente: null,
          ...(command.acabamentos ? { acabamentos: acabamentosOuAusente(command.acabamentos) } : {}),
          ...(departamentoNormalizado(command.departamento) ? { departamento: departamentoNormalizado(command.departamento) } : {}),
        };
        aplicarClassificacao(nova, command);
        aplicarSemPiso(nova, command.semPiso);
        aplicarParedesInteiras(nova, command.paredesInteiras);
        next.labels.push(nova);
        diff.created.push(id);
      }
      break;
    }

    case 'PlaceSpaceLabel': {
      colocarEtiqueta(next, diff, command);
      break;
    }
    case 'SetSpaceLabelProps': {
      const label = next.labels.find((l) => l.id === command.labelId);
      if (!label) throw new KernelError('LABEL_NOT_FOUND', `Etiqueta inexistente: ${command.labelId}`);
      aplicarClassificacao(label, command);
      if (command.departamento !== undefined) {
        const d = departamentoNormalizado(command.departamento);
        if (d) label.departamento = d;
        else delete label.departamento;
      }
      if (command.acabamentos !== undefined) {
        const a = acabamentosOuAusente(command.acabamentos);
        if (a) label.acabamentos = a;
        else delete label.acabamentos;
      }
      aplicarSemPiso(label, command.semPiso);
      aplicarParedesInteiras(label, command.paredesInteiras);
      diff.updated.push(label.id);
      break;
    }

    case 'SetLevelProps': {
      const level = findLevel(next, command.levelId);
      if (command.name !== undefined) {
        const nome = command.name.trim();
        if (!nome) {
          throw new KernelError('BAD_LEVEL_NAME', 'Nome do pavimento não pode ser vazio');
        }
        level.name = nome;
      }
      if (command.elevationMm !== undefined) {
        level.elevationMm = assertIntegerMm(command.elevationMm, 'elevationMm');
      }
      if (command.defaultHeightMm !== undefined) {
        const altura = assertIntegerMm(command.defaultHeightMm, 'defaultHeightMm');
        if (altura <= 0) {
          throw new KernelError('BAD_LEVEL_HEIGHT', 'Pé-direito tem que ser maior que zero');
        }
        level.defaultHeightMm = altura;
      }
      diff.updated.push(level.id);
      if (command.tipoDeId !== undefined) {
        if (command.tipoDeId === null) {
          delete level.tipoDeId;
        } else {
          if (command.tipoDeId === level.id) throw new KernelError('BAD_LEVEL_LINK', 'Um pavimento não pode ser tipo de si mesmo');
          const tipo = findLevel(next, command.tipoDeId);
          if (tipo.tipoDeId !== undefined) throw new KernelError('BAD_LEVEL_LINK', `"${tipo.name}" já é cópia de outro pavimento — vincule ao tipo dele`);
          if (next.levels.some((l) => l.tipoDeId === level.id)) throw new KernelError('BAD_LEVEL_LINK', `"${level.name}" é tipo de outros pavimentos — desvincule-os antes`);
          // 0.106.0: o tipo que copia instalações substituiria as deste pavimento — recusa em vez de apagar em silêncio.
          if (tipo.copiaInstalacoes) {
            const proprias = instalacoesDoPavimento(next, level.id);
            if (proprias) throw new KernelError('LEVEL_LINKED', `"${tipo.name}" copia as instalações e "${level.name}" tem instalação própria (${proprias}) — ela seria substituída pela do tipo. Apague-a antes de vincular.`);
          }
          level.tipoDeId = command.tipoDeId;
          // Cópia não é tipo: a marca de copiar instalações não vale nela.
          delete level.copiaInstalacoes;
        }
      }
      if (command.copiaInstalacoes !== undefined) {
        if (command.copiaInstalacoes) {
          if (level.tipoDeId !== undefined) throw new KernelError('BAD_LEVEL_LINK', `"${level.name}" é cópia de outro pavimento — marque o TIPO para copiar as instalações`);
          const presas = next.levels
            .filter((l) => l.tipoDeId === level.id)
            .map((l) => ({ l, proprias: instalacoesDoPavimento(next, l.id) }))
            .filter((x) => x.proprias);
          if (presas.length) {
            throw new KernelError(
              'LEVEL_LINKED',
              `As cópias de "${level.name}" já têm instalação própria, que seria substituída pela do tipo: ${presas.map((x) => `${x.l.name} (${x.proprias})`).join('; ')}. Apague-a ou desvincule esses pavimentos antes.`,
            );
          }
          level.copiaInstalacoes = true;
        } else delete level.copiaInstalacoes;
      }
      break;
    }

    case 'RemoveLevel': {
      const level = findLevel(next, command.levelId);
      if (next.levels.length <= 1) {
        throw new KernelError('LAST_LEVEL', 'Não dá para remover o único pavimento');
      }
      // O tipo some: os pavimentos que o copiavam ficam SOLTOS, com as cópias.
      for (const l of next.levels) if (l.tipoDeId === level.id) delete l.tipoDeId;
      const paredesDoNivel = new Set(
        next.walls.filter((w) => w.levelId === level.id).map((w) => w.id),
      );
      const aberturasOrfas = next.openings.filter((o) => paredesDoNivel.has(o.wallId));
      const limitesDoNivel = next.boundaries.filter((b) => b.levelId === level.id);
      const etiquetasDoNivel = next.labels.filter((l) => l.levelId === level.id);
      const estruturasDoNivel = next.structures.filter((s) => s.levelId === level.id);
      const aguasDoNivel = (next.roofs ?? []).filter((r) => r.levelId === level.id);
      // A escada VAI JUNTO — ao contrário do corte, que não tem pavimento.
      // Ela parte deste piso; sem ele, não parte de lugar nenhum.
      const escadasDoNivel = (next.stairs ?? []).filter((e) => e.levelId === level.id);
      // Instalação também vai junto: as cotas dela são medidas DESTE piso.
      const trechosDoNivel = (next.trechos ?? []).filter((t) => t.levelId === level.id);
      const terminaisDoNivel = (next.terminais ?? []).filter((t) => t.levelId === level.id);
      const vagasDoNivel = (next.vagas ?? []).filter((v) => v.levelId === level.id);
      const componentesDoNivel = (next.componentes ?? []).filter((c) => c.levelId === level.id);
      const guardaCorposDoNivel = (next.guardaCorpos ?? []).filter((g) => g.levelId === level.id);
      const anotacoesDoNivel = (next.anotacoes ?? []).filter((a) => a.vista.tipo === 'PLANTA' && a.vista.levelId === level.id);
      const vistasDoNivel = (next.vistasDependentes ?? []).filter((v) => v.levelId === level.id);
      const subRegioesDoNivel = (next.subRegioes ?? []).filter((s) => s.levelId === level.id);
      const declaradosDoNivel = (next.ambientesDeclarados ?? []).filter((a) => a.levelId === level.id);
      const rodapesDoNivel = (next.rodapes ?? []).filter((r) => r.levelId === level.id);
      const revestimentosDoNivel = (next.revestimentos ?? []).filter((r) => r.levelId === level.id);

      next.walls = next.walls.filter((w) => w.levelId !== level.id);
      next.openings = next.openings.filter((o) => !paredesDoNivel.has(o.wallId));
      next.boundaries = next.boundaries.filter((b) => b.levelId !== level.id);
      next.structures = next.structures.filter((s) => s.levelId !== level.id);
      next.roofs = (next.roofs ?? []).filter((r) => r.levelId !== level.id);
      next.stairs = (next.stairs ?? []).filter((e) => e.levelId !== level.id).map((e) => (e.ateLevelId === level.id ? { ...e, ateLevelId: undefined } : e));
      const nucleosDoNivel = (next.nucleos ?? []).filter((n) => n.levelId === level.id);
      next.nucleos = (next.nucleos ?? []).filter((n) => n.levelId !== level.id).map((n) => (n.ateLevelId === level.id ? { ...n, ateLevelId: undefined } : n));
      next.trechos = (next.trechos ?? []).filter((t) => t.levelId !== level.id);
      // 0.107.0: o medidor (de outro pavimento) que media a unidade DESTE pavimento volta a medir a do tipo.
      next.terminais = (next.terminais ?? [])
        .filter((t) => t.levelId !== level.id)
        .map((t) => {
          if (t.unidadeLevelId !== level.id) return t;
          const { unidadeLevelId: _semPavimento, ...resto } = t;
          return resto;
        });
      next.vagas = (next.vagas ?? []).filter((v) => v.levelId !== level.id);
      next.componentes = (next.componentes ?? []).filter((c) => c.levelId !== level.id);
      next.guardaCorpos = (next.guardaCorpos ?? []).filter((g) => g.levelId !== level.id);
      next.anotacoes = (next.anotacoes ?? []).filter((a) => !(a.vista.tipo === 'PLANTA' && a.vista.levelId === level.id));
      next.vistasDependentes = (next.vistasDependentes ?? []).filter((v) => v.levelId !== level.id);
      next.subRegioes = (next.subRegioes ?? []).filter((s) => s.levelId !== level.id);
      next.ambientesDeclarados = (next.ambientesDeclarados ?? []).filter((a) => a.levelId !== level.id);
      next.rodapes = (next.rodapes ?? []).filter((r) => r.levelId !== level.id);
      next.revestimentos = (next.revestimentos ?? []).filter((r) => r.levelId !== level.id);
      const operacaoDoNivel = (next.areasDeOperacao ?? []).filter((a) => a.levelId === level.id);
      next.areasDeOperacao = (next.areasDeOperacao ?? []).filter((a) => a.levelId !== level.id);
      // O bloco de massa vai junto: a cota dele é medida DESTE pavimento.
      const blocosDoNivel = (next.blocos ?? []).filter((b) => b.levelId === level.id);
      next.blocos = (next.blocos ?? []).filter((b) => b.levelId !== level.id);
      // CÂMERAS (0.99.0): a altura do olho conta do piso deste pavimento — vão junto.
      const camerasDoNivel = (next.cameras ?? []).filter((c) => c.levelId === level.id);
      next.cameras = (next.cameras ?? []).filter((c) => c.levelId !== level.id);
      diff.deleted.push(...camerasDoNivel.map((c) => c.id));
      // MUROS (0.104.0): são do pavimento — vão junto.
      const murosDoNivel = (next.muros ?? []).filter((m) => m.levelId === level.id);
      next.muros = (next.muros ?? []).filter((m) => m.levelId !== level.id);
      diff.deleted.push(...murosDoNivel.map((m) => m.id));
      // O LOTEAMENTO deste piso vai junto (quadras, lotes, vias, áreas públicas) — antes ficava, e o invariante
      // "pavimento inexistente" recusava a remoção inteira com um erro críptico. Lote de OUTRO piso que apontava para
      // uma quadra daqui fica sem quadra, como no `DeleteQuadra`.
      const quadrasDoNivel = (next.quadras ?? []).filter((q) => q.levelId === level.id);
      const idsQuadraDoNivel = new Set(quadrasDoNivel.map((q) => q.id));
      const lotesDoNivel = (next.lotes ?? []).filter((l) => l.levelId === level.id);
      const viasDoNivel = (next.vias ?? []).filter((v) => v.levelId === level.id);
      const publicasDoNivel = (next.areasPublicas ?? []).filter((a) => a.levelId === level.id);
      if (next.quadras) next.quadras = next.quadras.filter((q) => q.levelId !== level.id);
      if (next.lotes) next.lotes = next.lotes.filter((l) => l.levelId !== level.id);
      if (next.vias) next.vias = next.vias.filter((v) => v.levelId !== level.id);
      if (next.areasPublicas) next.areasPublicas = next.areasPublicas.filter((a) => a.levelId !== level.id);
      for (const l of next.lotes ?? []) {
        if (l.quadraId && idsQuadraDoNivel.has(l.quadraId)) {
          l.quadraId = null;
          diff.updated.push(l.id);
        }
      }
      // GRUPOS (E2.3): o grupo cuja ORIGEM é deste piso some, e as cópias dele em OUTROS pisos ficam livres (como
      // desagrupar — o conteúdo dos outros andares não some com este); a instância que caía NESTE piso sai (as cópias
      // dela já saíram com as peças do piso).
      const gruposDoNivel = (next.grupos ?? []).filter((g) => g.levelId === level.id);
      for (const g of gruposDoNivel) liberarCopias(g);
      if (next.grupos) {
        next.grupos = next.grupos.filter((g) => g.levelId !== level.id);
        for (const g of next.grupos) {
          const antes = g.instancias.length;
          g.instancias = g.instancias.filter((i) => i.levelId !== level.id);
          if (g.instancias.length !== antes) diff.updated.push(g.id);
        }
      }
      // ⚠️ O quadro vai junto (é peça deste piso); os CIRCUITOS dele vão junto
      // também, senão ficariam apontando para um quadro que não existe mais. E
      // os terminais que os citavam já saíram, ou perdem a referência.
      const quadrosDoNivel = (next.quadros ?? []).filter((q) => q.levelId === level.id);
      const idsQuadro = new Set(quadrosDoNivel.map((q) => q.id));
      const circuitosOrfaos = (next.circuitos ?? []).filter((c) => idsQuadro.has(c.quadroId));
      const idsCircuito = new Set(circuitosOrfaos.map((c) => c.id));
      next.quadros = (next.quadros ?? []).filter((q) => !idsQuadro.has(q.id));
      // 0.105.0: os registros do lançamento do pavimento E dos quadros dele vão junto.
      semRegistrosDosAlvos(next, new Set([level.id, ...idsQuadro]));
      next.circuitos = (next.circuitos ?? []).filter((c) => !idsCircuito.has(c.id));
      next.terminais = (next.terminais ?? []).map((t) =>
        t.circuitoId && idsCircuito.has(t.circuitoId) ? { ...t, circuitoId: null } : t,
      );
      next.trechos = (next.trechos ?? []).map((t) => semCircuitos(t, idsCircuito));
      next.labels = next.labels.filter((l) => l.levelId !== level.id);
      next.levels = next.levels.filter((l) => l.id !== level.id);

      diff.deleted.push(
        level.id,
        ...paredesDoNivel,
        ...aberturasOrfas.map((o) => o.id),
        ...limitesDoNivel.map((b) => b.id),
        ...estruturasDoNivel.map((s) => s.id),
        ...aguasDoNivel.map((r) => r.id),
        ...escadasDoNivel.map((e) => e.id),
        ...nucleosDoNivel.map((n) => n.id),
        ...trechosDoNivel.map((t) => t.id),
        ...terminaisDoNivel.map((t) => t.id),
        ...vagasDoNivel.map((v) => v.id),
        ...componentesDoNivel.map((c) => c.id),
        ...guardaCorposDoNivel.map((g) => g.id),
        ...anotacoesDoNivel.map((a) => a.id),
        ...vistasDoNivel.map((v) => v.id),
        ...subRegioesDoNivel.map((s) => s.id),
        ...declaradosDoNivel.map((a) => a.id),
        ...rodapesDoNivel.map((r) => r.id),
        ...revestimentosDoNivel.map((r) => r.id),
        ...operacaoDoNivel.map((a) => a.id),
        ...blocosDoNivel.map((b) => b.id),
        ...quadrasDoNivel.map((q) => q.id),
        ...lotesDoNivel.map((l) => l.id),
        ...viasDoNivel.map((v) => v.id),
        ...publicasDoNivel.map((a) => a.id),
        ...gruposDoNivel.map((g) => g.id),
        ...quadrosDoNivel.map((q) => q.id),
        ...circuitosOrfaos.map((c) => c.id),
        ...etiquetasDoNivel.map((l) => l.id),
      );
      break;
    }

    case 'DuplicateLevel': {
      const origem = findLevel(next, command.levelId);
      const nome = command.novoNome.trim();
      if (!nome) {
        throw new KernelError('BAD_LEVEL_NAME', 'Nome do pavimento não pode ser vazio');
      }
      const novoNivelId = nextId(next, 'lvl');
      // IDENTIDADE: toda cópia — o nível e cada peça dele — nasce com uid NOVO,
      // atribuído DEPOIS do spread para sobrescrever o herdado. Cópia com o uid
      // do original seria `DUPLICATE_UID` nos invariantes.
      next.levels.push({
        id: novoNivelId,
        uid: novoUid(),
        name: nome,
        elevationMm: assertIntegerMm(command.elevationMm, 'elevationMm'),
        defaultHeightMm: origem.defaultHeightMm,
      });
      diff.created.push(novoNivelId);

      // `.filter` tira uma FOTO do array antes dos `push` abaixo — o laço não
      // enxerga o que ele mesmo acabou de acrescentar, então não há cópia da
      // cópia.
      const dePara = new Map<ObjectId, ObjectId>();
      for (const w of next.walls.filter((w) => w.levelId === origem.id)) {
        const id = nextId(next, 'wal');
        dePara.set(w.id, id);
        next.walls.push({ ...w, id, uid: novoUid(), levelId: novoNivelId, a: { ...w.a }, b: { ...w.b } });
        diff.created.push(id);
      }
      for (const o of next.openings.filter((o) => dePara.has(o.wallId))) {
        const id = nextId(next, 'opn');
        // `esquadria` copiada a fundo pela razão de `camadas` em `cloneModel`.
        next.openings.push({
          ...o,
          id,
          uid: novoUid(),
          wallId: dePara.get(o.wallId)!,
          ...(o.esquadria ? { esquadria: { ...o.esquadria } } : {}),
        });
        diff.created.push(id);
      }
      // O LOTE NÃO SE COPIA (0.127.0): o estudo tem um lote só, no pavimento em que entrou — copiar o pavimento criava
      // um segundo lote calado, e depois todo caminho de criar lote recusava.
      for (const b of next.boundaries.filter((b) => b.levelId === origem.id && b.kind !== 'TERRENO')) {
        const id = nextId(next, 'bnd');
        next.boundaries.push({ ...b, id, uid: novoUid(), levelId: novoNivelId, a: { ...b.a }, b: { ...b.b } });
        diff.created.push(id);
      }
      for (const s of next.structures.filter((s) => s.levelId === origem.id)) {
        const id = nextId(next, 'str');
        next.structures.push({
          ...s,
          id,
          uid: novoUid(),
          levelId: novoNivelId,
          pontos: s.pontos.map((p) => ({ ...p })),
        });
        diff.created.push(id);
      }
      // `.filter` sobre a lista ANTES dos push, como as famílias acima — aqui a
      // cópia é reatribuída em vez de `push`ada porque `roofs` pode não existir
      // num modelo antigo, e `?? []` só funciona numa expressão.
      for (const r of (next.roofs ?? []).filter((r) => r.levelId === origem.id)) {
        const id = nextId(next, 'agu');
        next.roofs = [
          ...(next.roofs ?? []),
          { ...r, id, uid: novoUid(), levelId: novoNivelId, pontos: r.pontos.map((p) => ({ ...p })) },
        ];
        diff.created.push(id);
      }
      const uidDaEtiquetaCopiada = new Map<string, ElementUid>();
      for (const l of next.labels.filter((l) => l.levelId === origem.id)) {
        const id = nextId(next, 'lbl');
        const uid = novoUid();
        if (l.uid) uidDaEtiquetaCopiada.set(l.uid, uid);
        next.labels.push({ ...l, id, uid, levelId: novoNivelId, at: { ...l.at } });
        diff.created.push(id);
      }
      // REVESTIMENTO DE PAREDE (13/12/2026): os trechos vêm junto, presos à etiqueta COPIADA do mesmo ambiente — sem
      // isso o ambiente copiado teria a declaração e os trechos soltos, e seria medido duas vezes.
      for (const r of (next.revestimentos ?? []).filter((r) => r.levelId === origem.id)) {
        const id = nextId(next, 'rev');
        const spaceUid = r.spaceUid ? uidDaEtiquetaCopiada.get(r.spaceUid) : undefined;
        const { spaceUid: _origem, ...resto } = r;
        next.revestimentos = [
          ...(next.revestimentos ?? []),
          { ...resto, id, uid: novoUid(), levelId: novoNivelId, pontos: r.pontos.map((p) => ({ ...p })), camadas: clonarCamadas(r.camadas)!, ...(spaceUid ? { spaceUid } : {}) },
        ];
        diff.created.push(id);
      }
      // INSTALAÇÃO (E1.3 do roadmap elétrico, 29/09/2026): a cópia SOLTA de um
      // pavimento leva quadros, pontos e trechos — antes só a arquitetura e a
      // estrutura vinham, e o andar copiado nascia sem uma tomada. Os circuitos
      // NÃO vêm: são do quadro de origem; o ponto copiado fica "sem circuito" e o
      // trecho sem `circuitoIds`, para o planejador ou o painel ligarem ao quadro
      // copiado. O pavimento VINCULADO (`tipoDeId`) continua sem instalação —
      // ela é re-derivada do tipo a cada comando e duplicaria a cada sync.
      for (const q of (next.quadros ?? []).filter((q) => q.levelId === origem.id)) {
        const id = nextId(next, 'qdr');
        // E3.1: a cópia vem SEM circuitos — e sem os DRs, que os citavam.
        next.quadros = [...(next.quadros ?? []), { ...q, id, uid: novoUid(), levelId: novoNivelId, at: { ...q.at }, drs: null, quadroPaiId: null }];
        diff.created.push(id);
      }
      for (const t of (next.terminais ?? []).filter((t) => t.levelId === origem.id)) {
        const id = nextId(next, 'trm');
        const { circuitoId: _circuito, sugerida: _sugerida, ...resto } = t;
        void _circuito;
        void _sugerida;
        next.terminais = [...(next.terminais ?? []), { ...resto, id, uid: novoUid(), levelId: novoNivelId, at: { ...t.at } }];
        diff.created.push(id);
      }
      for (const t of (next.trechos ?? []).filter((t) => t.levelId === origem.id)) {
        const id = nextId(next, 'trc');
        const { circuitoIds: _circuitos, sugerido: _sugerido, ...resto } = t;
        void _circuitos;
        void _sugerido;
        next.trechos = [...(next.trechos ?? []), { ...resto, id, uid: novoUid(), levelId: novoNivelId, a: { ...t.a }, b: { ...t.b } }];
        diff.created.push(id);
      }
      // COMPONENTES (E0.4 do roadmap de climatização, 04/10/2026): a cópia do
      // pavimento deixava mobiliário, louça e as RESERVAS de climatização para
      // trás — o pavimento-tipo duplicado nascia sem split. Vêm todos, com uid
      // novo; o filho de CONJUNTO aponta para a CÓPIA do pai (o pai está no
      // mesmo pavimento, então sempre foi copiado antes de o filho precisar dele).
      const uidCopiado = new Map<ElementUid, ElementUid>();
      const copias: NonNullable<typeof next.componentes>[number][] = [];
      for (const c of (next.componentes ?? []).filter((c) => c.levelId === origem.id)) {
        const id = nextId(next, 'cmp');
        const uid = novoUid();
        uidCopiado.set(c.uid, uid);
        const { sugerido: _sugerido, ...resto } = c;
        void _sugerido;
        copias.push({ ...resto, id, uid, levelId: novoNivelId, at: { ...c.at } });
        diff.created.push(id);
      }
      for (const c of copias) {
        if (!c.paiUid) continue;
        const pai = uidCopiado.get(c.paiUid);
        if (pai) c.paiUid = pai;
        else delete c.paiUid;
      }
      if (copias.length) next.componentes = [...(next.componentes ?? []), ...copias];
      break;
    }

    case 'DuplicateEntities': {
      findLevel(next, command.levelId);

      // O deslocamento passa pela MESMA porta do arraste (`TranslateEntities`):
      // arredondado ao milímetro e conferido como inteiro. Colar com um delta
      // fracionário poria coordenada quebrada no payload canônico, e o hash da
      // versão publicada deixaria de ser reproduzível.
      const dx = assertIntegerMm(roundToMm(command.delta.x), 'delta.x');
      const dy = assertIntegerMm(roundToMm(command.delta.y), 'delta.y');
      const deslocar = (p: Point): Point => ({
        x: assertIntegerMm(p.x + dx, 'coordenada colada'),
        y: assertIntegerMm(p.y + dy, 'coordenada colada'),
      });

      // Resolver TODOS os originais antes de criar qualquer cópia: um id
      // inexistente na lista tem de derrubar o comando inteiro, e não deixar
      // metade da seleção colada. `applyCommand` já trabalha sobre uma cópia do
      // modelo, mas só se ninguém publicar resultado parcial no caminho.
      const paredes = command.wallIds.map((id) => findWall(next, id));
      const limites = command.boundaryIds.map((id) => findBoundary(next, id));
      const estruturas = (command.structuralIds ?? []).map((id) => findStructural(next, id));
      const aguas = (command.aguaIds ?? []).map((id) => findAgua(next, id));
      const terminais = (command.terminalIds ?? []).map((id) => {
        const t = (next.terminais ?? []).find((x) => x.id === id);
        if (!t) throw new KernelError('TERMINAL_NOT_FOUND', `Terminal não encontrado: ${id}`);
        return t;
      });
      const trechosCopiados = (command.trechoIds ?? []).map((id) => {
        const t = (next.trechos ?? []).find((x) => x.id === id);
        if (!t) throw new KernelError('TRECHO_NOT_FOUND', `Trecho não encontrado: ${id}`);
        return t;
      });
      const quadrosCopiados = (command.quadroIds ?? []).map((id) => {
        const q = (next.quadros ?? []).find((x) => x.id === id);
        if (!q) throw new KernelError('BOARD_NOT_FOUND', `Quadro não encontrado: ${id}`);
        return q;
      });
      const componentesCopiados = (command.componenteIds ?? []).map((id) => {
        const c = (next.componentes ?? []).find((x) => x.id === id);
        if (!c) throw new KernelError('COMPONENT_NOT_FOUND', `Componente não encontrado: ${id}`);
        return c;
      });
      const avulsas = command.openings.map((alvo) => {
        const original = next.openings.find((o) => o.id === alvo.openingId);
        if (!original) {
          throw new KernelError('OPENING_NOT_FOUND', `Abertura inexistente: ${alvo.openingId}`);
        }
        return { alvo, original, hospedeira: findWall(next, alvo.wallId) };
      });

      if (
        paredes.length === 0 &&
        limites.length === 0 &&
        estruturas.length === 0 &&
        aguas.length === 0 &&
        avulsas.length === 0 &&
        terminais.length === 0 &&
        trechosCopiados.length === 0 &&
        quadrosCopiados.length === 0 &&
        componentesCopiados.length === 0
      ) {
        throw new KernelError('NOTHING_TO_DUPLICATE', 'Nada selecionado para copiar');
      }

      const dePara = new Map<ObjectId, ObjectId>();
      for (const w of paredes) {
        const id = nextId(next, 'wal');
        dePara.set(w.id, id);
        // IDENTIDADE: cópia nasce com uid NOVO, depois do spread — ver
        // `DuplicateLevel`.
        next.walls.push({
          ...w,
          id,
          uid: novoUid(),
          levelId: command.levelId,
          a: deslocar(w.a),
          b: deslocar(w.b),
          ...(w.arco ? { arco: { centro: deslocar(w.arco.centro), raioMm: w.arco.raioMm } } : {}),
        });
        diff.created.push(id);
      }

      // `.filter` tira uma FOTO antes dos `push` — o laço não enxerga o que ele
      // mesmo acrescenta, então não há cópia da cópia. Mesma disciplina de
      // `DuplicateLevel`.
      for (const o of next.openings.filter((o) => dePara.has(o.wallId))) {
        const id = nextId(next, 'opn');
        // `esquadria` copiada a fundo pela razão de `camadas` em `cloneModel`.
        next.openings.push({
          ...o,
          id,
          uid: novoUid(),
          wallId: dePara.get(o.wallId)!,
          ...(o.esquadria ? { esquadria: { ...o.esquadria } } : {}),
        });
        diff.created.push(id);
      }

      for (const { alvo, original, hospedeira } of avulsas) {
        const offset = assertIntegerMm(roundToMm(alvo.offsetMm), 'offsetMm');
        const limite = wallLength(hospedeira);
        // Recusar AQUI, e não deixar para `assertModelInvariants`: a mensagem
        // dela fala de um id de abertura, e quem colou precisa saber quanto
        // sobrou na parede que ele mirou.
        if (offset < 0 || offset + original.widthMm > limite) {
          throw new KernelError(
            'OPENING_OUT_OF_BOUNDS',
            `Abertura ${offset}+${original.widthMm} não cabe em ${limite} mm`,
          );
        }
        const id = nextId(next, 'opn');
        next.openings.push({
          ...original,
          id,
          uid: novoUid(),
          wallId: alvo.wallId,
          offsetMm: offset,
          ...(original.esquadria ? { esquadria: { ...original.esquadria } } : {}),
        });
        diff.created.push(id);
      }

      // O LOTE NÃO SE COLA (0.127.0): mesma regra do `DuplicateLevel` — um lote por estudo.
      for (const b of limites.filter((x) => x.kind !== 'TERRENO')) {
        const id = nextId(next, 'bnd');
        next.boundaries.push({
          ...b,
          id,
          uid: novoUid(),
          levelId: command.levelId,
          a: deslocar(b.a),
          b: deslocar(b.b),
        });
        diff.created.push(id);
      }

      for (const s of estruturas) {
        const id = nextId(next, 'str');
        next.structures.push({
          ...s,
          id,
          uid: novoUid(),
          levelId: command.levelId,
          pontos: s.pontos.map(deslocar),
        });
        diff.created.push(id);
      }

      for (const r of aguas) {
        const id = nextId(next, 'agu');
        next.roofs = [
          ...(next.roofs ?? []),
          { ...r, id, uid: novoUid(), levelId: command.levelId, pontos: r.pontos.map(deslocar), ...(r.extrusao ? { extrusao: { a: deslocar(r.extrusao.a), b: deslocar(r.extrusao.b) } } : {}) },
        ];
        diff.created.push(id);
      }

      // INSTALAÇÃO (E1.3): quadro, ponto e trecho deslocados; a cópia nasce SEM
      // circuito (ver o tipo do comando) e sem a marca de "sugerido" — quem
      // colou, decidiu a posição.
      for (const q of quadrosCopiados) {
        const id = nextId(next, 'qdr');
        // E3.1: a cópia vem SEM circuitos — e sem os DRs, que os citavam.
        next.quadros = [...(next.quadros ?? []), { ...q, id, uid: novoUid(), levelId: command.levelId, at: deslocar(q.at), drs: null, quadroPaiId: null }];
        diff.created.push(id);
      }
      const terminalCopiado = new Map<ObjectId, ObjectId>();
      for (const t of terminais) {
        const id = nextId(next, 'trm');
        terminalCopiado.set(t.id, id);
        const { circuitoId: _circuito, sugerida: _sugerida, ...resto } = t;
        void _circuito;
        void _sugerida;
        next.terminais = [...(next.terminais ?? []), { ...resto, id, uid: novoUid(), levelId: command.levelId, at: deslocar(t.at) }];
        diff.created.push(id);
      }
      // O SISTEMA da climatização (10/10/2026): a evaporadora copiada JUNTO com a
      // condensadora dela passa a apontar para a CÓPIA — senão a matriz de splits
      // penduraria N evaporadoras novas na condensadora do primeiro. Copiada
      // sozinha, continua no sistema de origem (é o caso do VRF: mais uma
      // evaporadora na mesma condensadora).
      for (const t of next.terminais ?? []) {
        if (!terminalCopiado.has(t.id) && t.condensadoraId != null && [...terminalCopiado.values()].includes(t.id)) {
          const daCopia = terminalCopiado.get(t.condensadoraId);
          if (daCopia) t.condensadoraId = daCopia;
        }
      }
      for (const t of trechosCopiados) {
        const id = nextId(next, 'trc');
        const { circuitoIds: _circuitos, sugerido: _sugerido, ...resto } = t;
        void _circuitos;
        void _sugerido;
        next.trechos = [...(next.trechos ?? []), { ...resto, id, uid: novoUid(), levelId: command.levelId, a: deslocar(t.a), b: deslocar(t.b) }];
        diff.created.push(id);
      }
      if (componentesCopiados.length > 0) {
        const uidCopiado = new Map<ElementUid, ElementUid>();
        const copias: NonNullable<typeof next.componentes>[number][] = [];
        for (const c of componentesCopiados) {
          const id = nextId(next, 'cmp');
          const uid = novoUid();
          uidCopiado.set(c.uid, uid);
          const { sugerido: _sugerido, ...resto } = c;
          void _sugerido;
          copias.push({ ...resto, id, uid, levelId: command.levelId, at: deslocar(c.at) });
          diff.created.push(id);
        }
        for (const c of copias) {
          if (!c.paiUid) continue;
          const pai = uidCopiado.get(c.paiUid);
          if (pai) c.paiUid = pai;
          else delete c.paiUid;
        }
        next.componentes = [...(next.componentes ?? []), ...copias];
      }
      break;
    }

    default: {
      const exhaustive: never = command;
      throw new KernelError('UNKNOWN_COMMAND', `Comando desconhecido: ${JSON.stringify(exhaustive)}`);
    }
  }
  };
  executar(command);

  // GRUPOS (E2.3): origem sem peça viva perde a peça; as instâncias se re-derivam da origem. PA5 do prédio (0.107.0): a
  // re-derivação só quando o comando tocou uma origem, um grupo ou um pavimento — ela marca as cópias das instâncias
  // (no tipo) como mudadas, e isso disparava a cópia viva dos andares a cada ponto elétrico (medido no RL: 77 s).
  diff.updated.push(...limparOrigensOrfasDosGrupos(next));
  if (tocouGrupo(model, next, diff, command)) sincronizarGrupos(next, diff, copiasAntes);
  // PAVIMENTO TIPO (E2.1): as cópias vivas se re-derivam do tipo (inclusive as cópias de grupo). As INSTALAÇÕES (0.106.0)
  // só quando o comando mexeu nas do tipo ou em pavimento — a cópia delas é a parte cara (medido: 78 ms por comando com
  // 301 pontos × 10 andares), e um comando que não as toca não as muda.
  // PA5 do prédio (0.107.0): e a re-derivação INTEIRA só quando o comando mexeu na arquitetura ou nas instalações de um
  // tipo (ou em pavimento) — medido no R8: 2,1 s de 3,1 s do kernel iam para re-derivar as 7 cópias a cada ponto
  // elétrico lançado no tipo, sem nada a copiar. O diff é lido ANTES da sincronização, que marca as cópias todas.
  // SEÇÃO POR ANDAR (0.138.0): andar excluído, desvinculado ou peça copiada para outro pavimento não leva a seção dele.
  diff.updated.push(...limparAndaresDosPilares(next).filter((id) => !diff.updated.includes(id) && !diff.created.includes(id)));
  const instalacoesDoTipo = tocouInstalacaoDeTipo(model, next, diff, command);
  if (instalacoesDoTipo || tocouArquiteturaDeTipo(model, next, diff, command)) sincronizarPavimentosVinculados(next, diff, { instalacoes: instalacoesDoTipo });
  // Restrição sem alvo ou referência viva some com o comando que os apagou.
  diff.deleted.push(...limparRestricoesOrfas(next));
  // Etiqueta apagada sai da unidade; a unidade fica (E2.2).
  diff.updated.push(...limparEtiquetasOrfasDasUnidades(next));
  diff.updated.push(...limparReferenciasNbr12721(next));
  diff.updated.push(...limparBombasOrfas(next));
  diff.updated.push(...limparPlacasOrfas(next));
  diff.updated.push(...limparLacosOrfos(next));
  diff.updated.push(...limparCondensadorasOrfas(next));
  // PAREDE CURVA (P2.12): faceta que saiu do círculo perde o metadado.
  retirarArcosDesfeitos(next, diff);
  // FAMÍLIAS ANINHADAS (P2.18): filho cujo conjunto sumiu fica solto.
  for (const c of next.componentes ?? []) {
    if (c.paiUid && !(next.componentes ?? []).some((x) => x.uid === c.paiUid)) {
      delete c.paiUid;
      if (!diff.updated.includes(c.id) && !diff.created.includes(c.id)) diff.updated.push(c.id);
    }
  }
  // PA5 do prédio (0.107.0): os ambientes só dependem de paredes, limites, estruturas (as pontes), etiquetas e
  // pavimentos — sem nada disso no diff, os do modelo anterior (clonados) valem; recalcular custava a montagem dos
  // segmentos de todos os pavimentos a cada comando (34 s no RL).
  if (tocouPlanta(model, next, diff, command)) recomputeSpaces(next);
  assertModelInvariants(next);

  return { model: next, diff };
}

/** Os comandos de grupo — criar, instanciar, mudar, desfazer — re-derivam as instâncias por si. */
const COMANDO_DE_GRUPO = /Grupo|Instancia/;

/** O comando mexeu em peça da ORIGEM de um grupo, num grupo, em grupo por comando de grupo, ou em pavimento. */
function tocouGrupo(model: BlueprintModel, next: BlueprintModel, diff: Diff, command: Command): boolean {
  const grupos = [...(next.grupos ?? []), ...(model.grupos ?? [])];
  if (grupos.length === 0) return false;
  if (COMANDO_DE_GRUPO.test(command.type) || COMANDOS_DE_PAVIMENTO.has(command.type)) return true;
  const ids = new Set([...diff.created, ...diff.updated, ...diff.deleted]);
  if (ids.size === 0) return false;
  if (grupos.some((g) => ids.has(g.id))) return true;
  const daOrigem = new Set(grupos.flatMap((g) => [...g.origem.walls, ...g.origem.structures, ...g.origem.labels]));
  for (const m of [next, model]) {
    const paredesDaOrigem = new Set<ObjectId>();
    for (const w of m.walls) {
      if (!daOrigem.has(w.uid)) continue;
      if (ids.has(w.id)) return true;
      paredesDaOrigem.add(w.id);
    }
    for (const o of m.openings) if (ids.has(o.id) && paredesDaOrigem.has(o.wallId)) return true;
    for (const x of [...m.structures, ...m.labels]) if (ids.has(x.id) && daOrigem.has(x.uid)) return true;
  }
  return false;
}

/** O comando mexeu no que os ambientes derivam: paredes, limites, estruturas, etiquetas, pavimentos. */
function tocouPlanta(model: BlueprintModel, next: BlueprintModel, diff: Diff, command: Command): boolean {
  if (COMANDOS_DE_PAVIMENTO.has(command.type)) return true;
  if (next.levels.length !== model.levels.length) return true;
  const ids = new Set([...diff.created, ...diff.updated, ...diff.deleted]);
  if (ids.size === 0) return false;
  for (const m of [next, model]) {
    // O guarda-corpo fecha ambiente desde 0.111.0 (05/12/2026) — ver `trechosDoGuardaCorpo` em `arrangement`.
    for (const lista of [m.walls, m.boundaries, m.structures, m.labels ?? [], m.levels, m.guardaCorpos ?? []] as { id: ObjectId }[][]) for (const x of lista) if (ids.has(x.id)) return true;
  }
  return false;
}

/**
 * Tira `arco` de toda faceta cujas pontas não estão mais sobre o círculo.
 *
 * É o que torna o metadado SEGURO: MoveVertex, ponta esticada/aparada por
 * `manterJuncoes`, SplitWall na corda — qualquer gesto que tire uma ponta do
 * círculo — deixam a parede reta e honesta, em vez de um arco desenhado que não
 * passa pelas pontas. Roda em todo comando porque é O(paredes) e porque é a
 * única forma de nenhum caminho novo esquecer de cuidar disto.
 */
/** O recorte da vista dependente em mm inteiros, com min/max na ordem certa. */
function recorteInteiro(r: { minX: number; minY: number; maxX: number; maxY: number }): { minX: number; minY: number; maxX: number; maxY: number } {
  const x0 = assertIntegerMm(roundToMm(Math.min(r.minX, r.maxX)), 'recorte.minX');
  const x1 = assertIntegerMm(roundToMm(Math.max(r.minX, r.maxX)), 'recorte.maxX');
  const y0 = assertIntegerMm(roundToMm(Math.min(r.minY, r.maxY)), 'recorte.minY');
  const y1 = assertIntegerMm(roundToMm(Math.max(r.minY, r.maxY)), 'recorte.maxY');
  return { minX: x0, minY: y0, maxX: x1, maxY: y1 };
}

function retirarArcosDesfeitos(next: BlueprintModel, diff: Diff): void {
  for (const w of next.walls) {
    if (w.arco && !arcoConsistente(w)) {
      delete w.arco;
      if (!diff.updated.includes(w.id) && !diff.created.includes(w.id)) diff.updated.push(w.id);
    }
  }
}

type ComandoAddWall = Extract<Command, { type: 'AddWall' }>;
type ComandoAddOpening = Extract<Command, { type: 'AddOpening' }>;
type ComandoPlaceSpaceLabel = Extract<Command, { type: 'PlaceSpaceLabel' }>;

/** O que uma instância nova pede — em `AddInstanciaDeGrupo` e nas iniciais de `AddGrupo`. */
export interface EspecificacaoDeInstancia {
  levelId?: ObjectId;
  translacao?: Point;
  rotacaoGraus?: RotacaoDoGrupo;
  espelho?: EspelhoDoGrupo;
  /** "Unidade tipo": as etiquetas copiadas já nascem numa unidade nova. */
  unidade?: { numero: string; tipologia?: string | null; pcd?: boolean };
}

function adicionarInstancia(next: BlueprintModel, diff: Diff, g: Grupo, spec: EspecificacaoDeInstancia, copiasAntes: ReadonlySet<ElementUid>): void {
  const levelId = spec.levelId ?? g.levelId;
  findLevel(next, levelId);
  const t = spec.translacao ?? { x: 0, y: 0 };
  const instancia: InstanciaDeGrupo = {
    uid: novoUid(),
    levelId,
    translacao: { x: assertIntegerMm(t.x, 'translacao.x'), y: assertIntegerMm(t.y, 'translacao.y') },
    rotacaoGraus: spec.rotacaoGraus ?? 0,
    espelho: spec.espelho ?? 'NENHUM',
  };
  if (instancia.rotacaoGraus === 0 && instancia.espelho === 'NENHUM' && instancia.translacao.x === 0 && instancia.translacao.y === 0 && levelId === g.levelId) {
    throw new KernelError('BAD_GROUP', 'A instância cairia exatamente sobre a origem: espelhe, gire ou desloque');
  }
  g.instancias.push(instancia);
  if (!diff.updated.includes(g.id)) diff.updated.push(g.id);
  // As cópias nascem AGORA (a sincronização é idempotente; a da cauda só confirma),
  // porque a unidade tipo precisa das etiquetas copiadas já existindo.
  sincronizarGrupos(next, diff, copiasAntes);
  if (spec.unidade) {
    const numero = spec.unidade.numero.trim();
    if (!numero || numero.length > MAX_NUMERO_DE_UNIDADE) throw new KernelError('BAD_UNIT', `Número da unidade vazio ou maior que ${MAX_NUMERO_DE_UNIDADE} caracteres`);
    if ((next.unidades ?? []).some((u) => u.numero === numero)) throw new KernelError('BAD_UNIT', `Já existe a unidade "${numero}"`);
    const etiquetasCopiadas = g.origem.labels.map((uid) => uidDaCopia(instancia.uid, uid)).filter((uid) => next.labels.some((l) => l.uid === uid));
    const id = nextId(next, 'und');
    next.unidades = next.unidades ?? [];
    next.unidades.push({ id, uid: novoUid(), numero, tipologia: tipologiaValida(spec.unidade.tipologia), pcd: spec.unidade.pcd ?? false, etiquetaUids: etiquetasCopiadas });
    diff.created.push(id);
  }
}

function findLabel(model: BlueprintModel, id: ObjectId): SpaceLabel {
  const l = model.labels.find((x) => x.id === id);
  if (!l) throw new KernelError('LABEL_NOT_FOUND', `Etiqueta inexistente: ${id}`);
  return l;
}

/** Nome do ambiente declarado: aparado, não vazio, até o limite. */
function nomeDeAmbienteDeclarado(n: string): string {
  const v = (n ?? '').trim();
  if (!v || v.length > MAX_NOME_DE_AMBIENTE_DECLARADO) throw new KernelError('BAD_DECLARED_SPACE', `Nome do ambiente declarado vazio ou maior que ${MAX_NOME_DE_AMBIENTE_DECLARADO} caracteres`);
  return v;
}

/** Área declarada: mm² inteiro positivo (a tela converte m² → mm² arredondando). */
function areaDeclaradaMm2(a: number): number {
  if (!Number.isFinite(a) || Math.round(a) <= 0) throw new KernelError('BAD_DECLARED_SPACE', `Área declarada tem de ser positiva (${a})`);
  return Math.round(a);
}

/** Tipologia aparada; vazia vira `null`. */
function tipologiaValida(t: string | null | undefined): string | null {
  const v = (t ?? '').trim();
  if (v.length > MAX_TIPOLOGIA_DE_UNIDADE) throw new KernelError('BAD_UNIT', `Tipologia maior que ${MAX_TIPOLOGIA_DE_UNIDADE} caracteres`);
  return v || null;
}

/**
 * Tira as etiquetas de qualquer OUTRA unidade que as tivesse (uma etiqueta,
 * uma unidade). `exceto` é a unidade que vai recebê-las — não é tocada.
 */
function transferirEtiquetas(model: BlueprintModel, uids: ElementUid[], exceto: ObjectId | null, diff: Diff): void {
  const conjunto = new Set(uids);
  for (const u of model.unidades ?? []) {
    if (u.id === exceto) continue;
    const antes = u.etiquetaUids.length;
    u.etiquetaUids = u.etiquetaUids.filter((x) => !conjunto.has(x));
    if (u.etiquetaUids.length !== antes) diff.updated.push(u.id);
  }
}

/** Os corpos de `AddWall`, `AddOpening` e `PlaceSpaceLabel` — usados pelo unitário e pelo lote atômico. */
/**
 * A ponta da parede em MILÍMETRO INTEIRO (14/12/2026). O ponto chegava como veio e o Importar, somando o deslocamento
 * fracionado da prancha, gravava 52542,0914…: o guarda-corpo (que arredonda) ficava a 0,09 mm da parede, as varandas
 * do Garden não fechavam e ambientes separados por parede viravam um só. Mesma regra dos outros comandos de ponto.
 */
function pontoDaParede(p: Point, campo: string): Point {
  return { x: assertIntegerMm(roundToMm(p.x), `${campo}.x`), y: assertIntegerMm(roundToMm(p.y), `${campo}.y`) };
}

function adicionarParede(next: BlueprintModel, diff: Diff, comandoCru: ComandoAddWall): void {
  const command = { ...comandoCru, a: pontoDaParede(comandoCru.a, 'a'), b: pontoDaParede(comandoCru.b, 'b') };
  if (pointsEqual(command.a, command.b)) {
    throw new KernelError('DEGENERATE_WALL', 'Parede de comprimento zero');
  }
  // `uid` fora de formato e lista de camadas vazia são recusados por
  // `assertModelInvariants`, que roda em todo `applyCommand` — repetir a
  // guarda aqui criaria uma segunda verdade sobre o que é válido.
  const id = nextId(next, 'wal');
  next.walls.push({
    id,
    uid: command.uid ?? novoUid(),
    levelId: command.levelId,
    a: { ...command.a },
    b: { ...command.b },
    // Com camadas, a espessura É a soma delas — a mesma regra de
    // `SetWallLayers`, que recusa `SetThickness` numa parede composta.
    thicknessMm: command.camadas ? somaDasCamadas(command.camadas) : command.thicknessMm,
    heightMm: command.heightMm,
    ...(command.camadas ? { camadas: clonarCamadas(command.camadas) } : {}),
    // MODELO (13/12/2026): só quando há nome (o hash de antes); sem camadas o invariante recusa (`BAD_WALL_MODEL`).
    ...comModelo(command.modelo),
    // `'EIXO'` não é gravado: é o padrão, e emitir a chave em toda parede
    // faria o payload canônico de TODO desenho antigo crescer sem que nada
    // no desenho tivesse mudado. Mesma razão de `areaEscrituraMm2`.
    ...(command.alinhamento && command.alinhamento !== 'EIXO'
      ? { alinhamento: command.alinhamento }
      : {}),
  });
  diff.created.push(id);
}

/**
 * CONFIGURAÇÃO (0.98.0, 0.110.0): ao trocar o tipo, as folhas ficam se COUBEREM no tipo novo
 * (`normalizarConfiguracao` aceita) — a janela de 2 de correr vira porta de correr de 2 folhas; a
 * porta de abrir que vira de correr perde a folha de abrir. Vão livre e a embutida não têm folhas
 * configuradas: guardá-las seria uma afirmação sobre folhas num vão que não tem.
 */
function semConfiguracaoSeNaoCabe(o: Opening, kind: Opening['kind'], embutida: boolean): Opening {
  if (!o.configuracao) return o;
  let cabe = !(kind === 'sliding' && embutida);
  if (cabe) {
    try {
      normalizarConfiguracao(o.configuracao, kind, o.heightMm, o.id);
    } catch (e) {
      if (!(e instanceof KernelError)) throw e;
      cabe = false;
    }
  }
  if (cabe) return o;
  const { configuracao: _descartada, ...resto } = o;
  return resto;
}

/** Troca a composição de uma parede — o corpo do `SetWallLayers` e de cada parede do `SetWallsLayers`. */
function trocarCamadas(next: BlueprintModel, diff: Diff, command: { wallId: ObjectId; camadas: CamadaParede[] | null; modelo?: string | null }): void {
  const wall = findWall(next, command.wallId);

  if (command.camadas === null) {
    // Volta a homogênea PRESERVANDO a espessura: as camadas somavam
    // `thicknessMm` (invariante), então largar a decomposição não muda nada
    // de geometria — nenhum canto se mexe, nenhum ambiente muda de área.
    delete wall.camadas;
    // Homogênea não tem modelo (`BAD_WALL_MODEL`).
    delete wall.modelo;
  } else {
    // Cópia profunda: o array vem de fora (da UI), e guardá-lo por
    // referência deixaria quem o montou capaz de reescrever o modelo por
    // baixo do histórico.
    acompanharPontasNaFace(next, diff, wall, somaDasCamadas(command.camadas));
    wall.camadas = clonarCamadas(command.camadas);
    // A soma MANDA. `assertModelInvariants` confere logo em seguida e
    // recusa camada de espessura zero ou negativa — aqui não se valida de
    // novo, para não haver duas cópias da mesma regra.
    wall.thicknessMm = somaDasCamadas(command.camadas);
    if (command.modelo !== undefined) {
      const nome = nomeDoModelo(command.modelo);
      if (nome) wall.modelo = nome;
      else delete wall.modelo;
    }
  }

  diff.updated.push(wall.id);
}

/**
 * F2-5: a espessura de `wall` vai mudar (eixo parado). As pontas de outras paredes e de separadores do pavimento que
 * morriam numa FACE dela (`faceOndeAPontaMorre`) vão para a face nova, pela própria reta — sem isso a parede que
 * afina abre uma fresta na ponta da vizinha, e o ambiente que ela fechava some. Chamado ANTES de gravar a espessura
 * nova (a face velha é a da espessura atual).
 *
 * A ponta `a` de uma parede que anda leva as aberturas junto no mundo (o `offsetMm` mede de `a`). Se alguma
 * sairia da parede, essa ponta fica — o gesto não falha por isso.
 */
function acompanharPontasNaFace(next: BlueprintModel, diff: Diff, wall: Wall, novaEspessuraMm: number): void {
  if (novaEspessuraMm === wall.thicknessMm) return;
  const segmentos = [...next.walls, ...next.boundaries].filter((x) => x.levelId === wall.levelId && x.id !== wall.id);
  for (const seg of segmentos) {
    // Faceta de parede curva não anda pela ponta: sairia do círculo.
    if ('arco' in seg && seg.arco) continue;
    for (const end of ['a', 'b'] as const) {
      const p = seg[end];
      const fixo = end === 'a' ? seg.b : seg.a;
      const lado = faceOndeAPontaMorre(p, fixo, wall);
      if (!lado) continue;
      const novo = pontaNaFaceNova(p, fixo, wall, novaEspessuraMm, lado);
      if (!novo || (novo.x === p.x && novo.y === p.y)) continue;
      const ehParede = next.walls.some((w) => w.id === seg.id);
      const aberturas = ehParede ? next.openings.filter((o) => o.wallId === seg.id) : [];
      const comp = Math.hypot(fixo.x - novo.x, fixo.y - novo.y);
      // Quanto `a` andou rumo a `b` (positivo = encurtou do lado de `a`): o offset anda o contrário.
      const L = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
      const andouA = end === 'a' ? ((novo.x - p.x) * (seg.b.x - seg.a.x) + (novo.y - p.y) * (seg.b.y - seg.a.y)) / L : 0;
      const offsets = aberturas.map((o) => roundToMm(o.offsetMm - andouA));
      if (aberturas.some((o, k) => offsets[k] < 0 || offsets[k] + o.widthMm > comp)) continue;
      aberturas.forEach((o, k) => {
        if (offsets[k] === o.offsetMm) return;
        o.offsetMm = assertIntegerMm(offsets[k], 'offsetMm');
        diff.updated.push(o.id);
      });
      seg[end] = { x: assertIntegerMm(novo.x, 'ponta na face'), y: assertIntegerMm(novo.y, 'ponta na face') };
      diff.updated.push(seg.id);
    }
  }
}

function adicionarAbertura(next: BlueprintModel, diff: Diff, command: ComandoAddOpening): void {
  const porUid = command.wallUid
    ? next.walls.find((w) => w.uid === command.wallUid)
    : undefined;
  if (command.wallUid && !porUid) {
    throw new KernelError('WALL_NOT_FOUND', `Nenhuma parede com uid ${command.wallUid}`);
  }
  const wall = porUid ?? findWall(next, command.wallId);
  const limit = wallLength(wall);
  if (command.offsetMm < 0 || command.offsetMm + command.widthMm > limit) {
    throw new KernelError(
      'OPENING_OUT_OF_BOUNDS',
      `Abertura ${command.offsetMm}+${command.widthMm} não cabe em ${limit} mm`,
    );
  }
  if (command.kind === 'sliding' && command.embutida && command.configuracao) {
    throw new KernelError('BAD_CONFIGURACAO', 'Porta de correr embutida não tem folhas configuradas: escolha embutida ou as folhas');
  }
  if (command.vidro && command.kind === 'passage') throw new KernelError('BAD_VIDRO', 'Vão livre não tem vidro');
  const id = nextId(next, 'opn');
  next.openings.push({
    id,
    uid: novoUid(),
    wallId: wall.id,
    kind: command.kind,
    offsetMm: command.offsetMm,
    widthMm: command.widthMm,
    heightMm: command.heightMm,
    sillMm: command.sillMm,
    hingeAtStart: command.hingeAtStart ?? true,
    swingReversed: command.swingReversed ?? false,
    // Por FORA é o padrão: é a forma comum, e o bolso exige parede
    // preparada — quem tem bolso sabe que tem, quem não pensou no assunto
    // não tem.
    embutida: command.embutida ?? false,
    ...(command.esquadria ? { esquadria: esquadriaComMateriais(command.esquadria, id) } : {}),
    ...(command.configuracao ? { configuracao: normalizarConfiguracao(command.configuracao, command.kind, command.heightMm, id) } : {}),
    ...(command.vidro ? { vidro: normalizarVidro(command.vidro, id) } : {}),
  });
  diff.created.push(id);
}

function colocarEtiqueta(next: BlueprintModel, diff: Diff, command: ComandoPlaceSpaceLabel): void {
  findLevel(next, command.levelId);
  const nome = command.name.trim();
  if (!nome) throw new KernelError('BAD_NAME', 'Nome de ambiente vazio');
  if (!Number.isFinite(command.at.x) || !Number.isFinite(command.at.y)) throw new KernelError('BAD_POINT', 'Ponto inválido para a etiqueta');
  const espaco = next.spaces.find((s) => s.levelId === command.levelId && pointInPolygon(s.ring, command.at) && !s.holes.some((h) => pointInPolygon(h, command.at)));
  const existente = espaco
    ? next.labels.find((l) => l.levelId === espaco.levelId && pointInPolygon(espaco.ring, l.at) && !espaco.holes.some((h) => pointInPolygon(h, l.at)))
    : undefined;
  if (existente) {
    next.labels = next.labels.map((l) => {
      if (l.id !== existente.id) return l;
      const atualizada: SpaceLabel = { ...l, name: nome };
      aplicarClassificacao(atualizada, command);
      return atualizada;
    });
    diff.updated.push(existente.id);
    return;
  }
  const id = nextId(next, 'lbl');
  const nova: SpaceLabel = { id, uid: novoUid(), levelId: command.levelId, at: { x: Math.round(command.at.x), y: Math.round(command.at.y) }, name: nome, tipoDeAmbiente: null };
  aplicarClassificacao(nova, command);
  next.labels.push(nova);
  diff.created.push(id);
}

/**
 * Aplica à etiqueta o tipo/uso pedido pelo comando — a regra é a de
 * `classificacaoDoAmbiente` (uso manda; tipo é derivado). Nada pedido, nada muda.
 * O uso ausente não vira chave `uso: null` na etiqueta.
 */
function aplicarClassificacao(label: SpaceLabel, pedido: { tipoDeAmbiente?: TipoDeAmbiente | null; uso?: UsoDoAmbiente | null; usoDoCatalogo?: string | null }): void {
  if (pedido.tipoDeAmbiente === undefined && pedido.uso === undefined && pedido.usoDoCatalogo === undefined) return;
  const usoAntes = label.uso ?? null;
  const c = classificacaoDoAmbiente(label, pedido);
  // USO DA ORGANIZAÇÃO (0.112.0): pedido → vale por cima do uso de base (que tem de existir); `null` → sai. Não
  // pedido → fica só se nada tocou no uso: pedir um uso (mesmo o atual) sem ele volta ao rótulo padrão do uso;
  // só tipo fica com ele se o uso de base sobreviveu.
  let doCatalogo: string | null = label.usoDoCatalogo ?? null;
  if (pedido.usoDoCatalogo !== undefined) {
    doCatalogo = pedido.usoDoCatalogo;
    if (doCatalogo !== null) {
      if (!c.uso) throw new KernelError('BAD_SPACE_KIND', 'Uso da organização sem o uso de base (Sala, Escritório…) que ele segue');
      if (doCatalogo.length === 0 || doCatalogo.length > MAX_CHARS_DO_USO_DO_CATALOGO) throw new KernelError('BAD_SPACE_KIND', 'Id do uso da organização inválido');
    }
  } else if (pedido.uso !== undefined || c.uso !== usoAntes) {
    doCatalogo = null;
  }
  label.tipoDeAmbiente = c.tipoDeAmbiente;
  if (c.uso) label.uso = c.uso;
  else delete label.uso;
  if (doCatalogo && c.uso) label.usoDoCatalogo = doCatalogo;
  else delete label.usoDoCatalogo;
}

/** Aplica UM comando. O hash sai daqui porque quem pede um comando só o usa. */
/**
 * Copia as medidas declaradas do comando para a peça.
 *
 * ⚠️ Três estados, e os três importam: **ausente** não mexe (é o `SetProps` que
 * só quer trocar o nome), **`null`** volta ao padrão da família, e um **número**
 * declara. Tratar `null` como "não mexe" tiraria do usuário o único jeito de
 * desfazer uma medida errada sem apagar a peça.
 *
 * A validação fica em `assertModelInvariants`, que roda em todo `applyCommand` —
 * repeti-la aqui criaria duas verdades sobre o que é medida válida.
 */
interface MedidasEditaveis {
  larguraMm?: number | null;
  alturaMm?: number | null;
  profundidadeMm?: number | null;
  rotacaoGraus?: number | null;
}

function aplicarMedidas(peca: MedidasEditaveis, command: MedidasEditaveis): void {
  for (const campo of ['larguraMm', 'alturaMm', 'profundidadeMm'] as const) {
    const v = command[campo];
    if (v === undefined) continue;
    peca[campo] = v == null ? null : assertIntegerMm(roundToMm(v), campo);
  }
  if (command.rotacaoGraus !== undefined) {
    // ⚠️ NORMALIZA para 0–359 antes de gravar. `-90` e `270` descrevem a mesma
    // peça, e `360` e `0` também: guardados como vieram, dariam hashes
    // diferentes para desenhos idênticos. O `+ 360` extra existe porque o `%`
    // do JavaScript devolve resto NEGATIVO para entrada negativa.
    const g = command.rotacaoGraus;
    peca.rotacaoGraus = g == null ? null : ((Math.round(g) % 360) + 360) % 360;
  }
}

/**
 * O trecho sem os circuitos apagados: os que sobram ficam; sem nenhum, `null`.
 * Antes o eletroduto perdia "o" circuito; agora perde só os que se foram — o
 * tronco compartilhado continua alimentando os outros.
 */
function semCircuitos(t: Trecho, apagados: ReadonlySet<ObjectId>): Trecho {
  const ids = t.circuitoIds ?? [];
  if (!ids.some((id) => apagados.has(id))) return t;
  const restantes = ids.filter((id) => !apagados.has(id));
  return { ...t, circuitoIds: restantes.length > 0 ? restantes : null };
}

/** E4.1: o pai existe, não é o próprio quadro e não fecha ciclo (subindo pelos pais até a entrada). */
function conferirPaiDoQuadro(model: BlueprintModel, quadroId: ObjectId, paiId: ObjectId): void {
  if (paiId === quadroId) throw new KernelError('BAD_BOARD_VALUE', 'Um quadro não pode alimentar a si mesmo');
  const porId = new Map((model.quadros ?? []).map((q) => [q.id, q]));
  if (!porId.has(paiId)) throw new KernelError('BOARD_NOT_FOUND', `Quadro não encontrado: ${paiId}`);
  let atual: ObjectId | null = paiId;
  const vistos = new Set<ObjectId>([quadroId]);
  while (atual) {
    if (vistos.has(atual)) throw new KernelError('BAD_BOARD_VALUE', `Ciclo de alimentação: ${paiId} já é alimentado por ${quadroId}`);
    vistos.add(atual);
    atual = porId.get(atual)?.quadroPaiId ?? null;
  }
}

/** E3.1: os circuitos de um DR são DESTE quadro — e existem. */
function conferirCircuitosDoDR(model: BlueprintModel, quadroId: ObjectId, circuitoIds: readonly ObjectId[]): void {
  for (const cid of circuitoIds) {
    const c = (model.circuitos ?? []).find((x) => x.id === cid);
    if (!c) throw new KernelError('CIRCUIT_NOT_FOUND', `Circuito não encontrado: ${cid}`);
    if (c.quadroId !== quadroId) throw new KernelError('BAD_BOARD_VALUE', `Circuito ${cid} não é do quadro ${quadroId}`);
  }
}

/** E3.1: tira o circuito da lista de todo DR — de todos os quadros, ou de todos menos `exceto`. */
function tirarCircuitoDosDrs(model: BlueprintModel, circuitoId: ObjectId, exceto: ObjectId | null): void {
  for (const q of model.quadros ?? []) {
    if (q.id === exceto || !(q.drs ?? []).some((d) => d.circuitoIds.includes(circuitoId))) continue;
    q.drs = (q.drs ?? []).map((d) => (d.circuitoIds.includes(circuitoId) ? { ...d, circuitoIds: d.circuitoIds.filter((x) => x !== circuitoId) } : d));
  }
}

/** A curva da bomba em inteiros (o kernel só guarda inteiros), na ordem dada. */
function curvaInteira(c: readonly PontoDaCurvaDaBomba[]): PontoDaCurvaDaBomba[] {
  return c.map((p) => ({ vazaoLmin: Math.round(p.vazaoLmin), alturaMm: Math.round(p.alturaMm) }));
}

export function applyCommand(model: BlueprintModel, command: Command): CommandResult {
  const r = aplicarSemHash(model, command);
  return { ...r, hash: snapshotHash(r.model) };
}

/**
 * Histórico com undo/redo.
 *
 * Guarda estados inteiros, não comandos inversos. Para um spike isso é o certo:
 * comando inverso exige uma prova de que cada operação é reversível, e é
 * exatamente essa prova que o caso 23 quer testar sem circularidade.
 */
/**
 * Ponto do desenho em MILIMETRO INTEIRO. O kernel nao guarda fracao: o mm e a
 * unidade, e arredondar na borda (e nao no calculo) e o que faz duas sessoes
 * que desenham o mesmo gesto produzirem o mesmo hash. Ver `roundToMm`.
 */
/** INCÊNDIO (0.84.0): a proteção da escada tem de ser uma da lista. */
function protecaoValida(p: ProtecaoDaEscada): ProtecaoDaEscada {
  if (!PROTECOES_DE_ESCADA.includes(p)) throw new KernelError('BAD_STAIR_PROTECTION', `Proteção de escada desconhecida: ${String(p)}`);
  return p;
}

/** MURO (0.104.0): os portões do comando em mm inteiros e em ordem de posição (a ordem é do percurso, não do clique). */
/** O nome do modelo como a peça guarda (0.117.0): aparado, cortado no limite; vazio/nulo = sem modelo. */
function nomeDoModelo(v: string | null | undefined): string | undefined {
  return v?.trim().slice(0, MAX_NOME_DO_MODELO).trim() || undefined;
}
/** Espalha `modelo` na peça nova só quando há um — sem modelo, o campo não existe (o hash de antes). */
/** MATERIAL POR PARTE (0.121.0): a chave só existe quando há materiais (o canônico de antes). */
function comMateriais<T>(m: T | undefined): { materiais?: T } {
  return m ? { materiais: m } : {};
}
/** Texto aparado na peça nova só quando há (13/12/2026: material do pilar/viga). */
function textoOuNada<K extends string>(k: K, v: string | null | undefined): Partial<Record<K, string>> {
  const t = v?.trim();
  return t ? ({ [k]: t } as Partial<Record<K, string>>) : {};
}
function comModelo(v: string | null | undefined): { modelo?: string } {
  const nome = nomeDoModelo(v);
  return nome ? { modelo: nome } : {};
}
function comPecas(v: readonly PecaDoGuardaCorpo[] | undefined, onde: string): { pecas?: PecaDoGuardaCorpo[] } {
  const pecas = normalizarPecasDoGuardaCorpo(v, onde);
  return pecas ? { pecas } : {};
}
function trocarModelo(peca: { modelo?: string }, v: string | null): void {
  const nome = nomeDoModelo(v);
  if (nome) peca.modelo = nome;
  else delete peca.modelo;
}
/** COMPONENTE (0.120.0): item e descrição aparados; vazio/nulo = a chave não existe (o hash de antes). */
function comTexto<K extends 'itemCode' | 'descricao'>(k: K, v: string | null | undefined): Partial<Record<K, string>> {
  const t = v?.trim();
  return t ? ({ [k]: t } as Partial<Record<K, string>>) : {};
}
function trocarTexto(peca: { itemCode?: string; descricao?: string }, k: 'itemCode' | 'descricao', v: string | null): void {
  const t = v?.trim();
  if (t) peca[k] = t;
  else delete peca[k];
}
/** ÁGUA QUENTE (0.123.0): a escolha da peça — só nos tipos com a escolha; `null`/ausente = o padrão (a chave some). */
function aguaQuenteDoComando(tipoId: TipoDeComponente, v: boolean | null | undefined): { aguaQuente?: boolean } {
  if (v == null) return {};
  if (typeof v !== 'boolean' || !temEscolhaDeAguaQuente(tipoId)) throw new KernelError('BAD_COMPONENT', `Só a banheira e o bidê escolhem a água quente (${tipoId})`);
  return { aguaQuente: v };
}
/** O ponto que a peça declara — só o tipo OUTRO declara; pedido noutro tipo é recusado. */
function pontosDoOutro(
  tipoId: TipoDeComponente,
  hidraulico: TipoDePontoHidraulico | null | undefined,
  eletrico: TipoDePontoEletrico | null | undefined,
): { ligaAoPonto?: TipoDePontoHidraulico; ligaAoPontoEletrico?: TipoDePontoEletrico } {
  if (!hidraulico && !eletrico) return {};
  if (tipoId !== 'OUTRO') throw new KernelError('BAD_COMPONENT', `Só o tipo Outro declara o ponto que pede (${tipoId})`);
  return { ...(hidraulico ? { ligaAoPonto: hidraulico } : {}), ...(eletrico ? { ligaAoPontoEletrico: eletrico } : {}) };
}

function portoesDoComando(portoes: readonly PortaoDoMuro[]): PortaoDoMuro[] {
  return portoes
    .map((g, i) => ({ tipo: g.tipo, offsetMm: assertIntegerMm(roundToMm(g.offsetMm), `portoes[${i}].offsetMm`), larguraMm: assertIntegerMm(roundToMm(g.larguraMm), `portoes[${i}].larguraMm`) }))
    .sort((a, b) => a.offsetMm - b.offsetMm);
}

function paraPontoMm(p: Point, i: number): Point {
  return { x: assertIntegerMm(roundToMm(p.x), `pontos[${i}].x`), y: assertIntegerMm(roundToMm(p.y), `pontos[${i}].y`) };
}

// ── Bloco de massa (0.90.0): o comando recusa, não corrige em silêncio ──────
// Pavimentos e piso a piso fora da faixa são recusados com a faixa no texto:
// "prender" 250 pavimentos em 200 devolveria um estudo que ninguém pediu.

function cotaDoBloco(v: number): number {
  return assertIntegerMm(roundToMm(v), 'cotaBaseMm');
}

function pavimentosDoBloco(v: number): number {
  if (!Number.isInteger(v) || v < 1 || v > MAX_PAVIMENTOS_DO_BLOCO) throw new KernelError('BAD_MASS', `Pavimentos tem de ser inteiro entre 1 e ${MAX_PAVIMENTOS_DO_BLOCO}; recebeu ${String(v)}`);
  return v;
}

function peDireitoDoBloco(v: number): number {
  const mm = roundToMm(v);
  if (!Number.isFinite(mm) || mm < PE_DIREITO_MIN_DO_BLOCO_MM || mm > PE_DIREITO_MAX_DO_BLOCO_MM) {
    throw new KernelError('BAD_MASS', `Piso a piso tem de ficar entre ${PE_DIREITO_MIN_DO_BLOCO_MM / 1000} e ${PE_DIREITO_MAX_DO_BLOCO_MM / 1000} m; recebeu ${String(v)} mm`);
  }
  return mm;
}

function usoDoBloco(u: UsoDoBloco): UsoDoBloco {
  if (!USOS_DO_BLOCO.includes(u)) throw new KernelError('BAD_MASS', `Uso de bloco desconhecido: ${String(u)}`);
  return u;
}

/** Os trechos a tirar de uma parede de `len` mm (cortados a ela, ordenados) e o que sobra — sem pedaço menor que 1 mm. */
/** Espessura do guarda-corpo (0.114.0): mm INTEIRO > 0 — sem arredondar, para meio milímetro não virar outro número calado. */
function espessuraDoGuardaCorpo(v: number): number {
  if (!Number.isInteger(v) || v <= 0) throw new KernelError('BAD_RAILING_THICKNESS', `Espessura do guarda-corpo inválida: ${v} (mm inteiro > 0)`);
  return v;
}

function sobraDoTrecho(len: number, trechos: readonly { deMm: number; ateMm: number }[]) {
  const tirar = trechos
    .map((t) => [Math.max(0, Math.min(t.deMm, t.ateMm)), Math.min(len, Math.max(t.deMm, t.ateMm))] as const)
    .filter(([de, ate]) => ate - de >= 1)
    .sort((x, y) => x[0] - y[0]);
  const sobra: [number, number][] = [];
  let cursor = 0;
  for (const [de, ate] of tirar) {
    if (de - cursor >= 1) sobra.push([cursor, de]);
    cursor = Math.max(cursor, ate);
  }
  if (len - cursor >= 1) sobra.push([cursor, len]);
  return { tirar, sobra };
}

/** A sobra em que a abertura cabe inteira (folga de 0,5 mm) — `-1`: nenhuma, ela sai com o trecho. */
function sobraQueGuarda(sobra: readonly (readonly [number, number])[], o: { offsetMm: number; widthMm: number }): number {
  return sobra.findIndex(([de, ate]) => o.offsetMm >= de - 0.5 && o.offsetMm + o.widthMm <= ate + 0.5);
}

/**
 * As aberturas que um `DeleteWallStretch` com estes trechos apagaria (revisão de 07/12/2026): a MESMA regra do comando,
 * para quem avisa antes (Unir, Excluir) não dizer "sai junto" de uma porta que fica.
 */
export function aberturasQueSaemDoTrecho(
  wallId: ObjectId,
  parede: { a: Point; b: Point },
  aberturas: readonly { id: ObjectId; wallId: ObjectId; offsetMm: number; widthMm: number }[],
  trechos: readonly { deMm: number; ateMm: number }[],
): ObjectId[] {
  const { tirar, sobra } = sobraDoTrecho(Math.hypot(parede.b.x - parede.a.x, parede.b.y - parede.a.y), trechos);
  if (tirar.length === 0) return [];
  return aberturas.filter((o) => o.wallId === wallId && sobraQueGuarda(sobra, o) < 0).map((o) => o.id);
}

export class ModelHistory {
  private readonly states: BlueprintModel[] = [];
  private cursor = -1;
  private readonly applied = new Map<string, string>();

  constructor(initial: BlueprintModel) {
    this.states.push(cloneModel(initial));
    this.cursor = 0;
  }

  get current(): BlueprintModel {
    return this.states[this.cursor];
  }

  get hash(): string {
    return snapshotHash(this.current);
  }

  get canUndo(): boolean {
    return this.cursor > 0;
  }

  /** Em que passo do histórico o desenho está (0 = o carregado). Desfazer volta um; editar e refazer andam um. */
  get posicao(): number {
    return this.cursor;
  }

  get canRedo(): boolean {
    return this.cursor < this.states.length - 1;
  }

  /**
   * Aplica um comando. `commandId` repetido devolve o hash já conhecido sem
   * reaplicar — idempotência do PRD §12.3.
   */
  apply(command: Command, commandId?: string): CommandResult {
    if (commandId && this.applied.has(commandId)) {
      return { model: this.current, diff: emptyDiff(), hash: this.applied.get(commandId)! };
    }

    const result = applyCommand(this.current, command);

    // Um novo comando descarta o ramo de redo.
    this.states.splice(this.cursor + 1);
    this.states.push(result.model);
    this.cursor = this.states.length - 1;

    if (commandId) this.applied.set(commandId, result.hash);
    return result;
  }

  /**
   * Aplica vários comandos como UM passo do histórico.
   *
   * Existe porque um gesto do usuário pode precisar de mais de um comando para
   * deixar o modelo coerente: desenhar um trecho encadeado pela face cria a
   * parede nova E corrige a ponta da anterior para o canto mitrado. Aplicados
   * separadamente, um "desfazer" desfaria só metade do gesto e deixaria o canto
   * pela metade — estado que o usuário nunca pediu e não sabe nomear.
   *
   * Aborta inteiro no primeiro erro (`applyBatch`), então o histórico nunca
   * recebe um lote parcial.
   */
  applyMany(commands: Command[]): CommandResult {
    const result = applyBatch(this.current, commands);

    this.states.splice(this.cursor + 1);
    this.states.push(result.model);
    this.cursor = this.states.length - 1;
    return result;
  }

  /**
   * Um lote JÁ APLICADO fora daqui (o prédio automático no Web Worker, PA5) vira UM passo do histórico sem reaplicar —
   * reaplicar o R8 (mil comandos) travava a tela segundos. Só quando o estado atual é o de onde o lote partiu: o
   * `snapshotHash` dele tem de ser `hashDaBase` (o kernel é determinístico — a mesma base e os mesmos comandos dão o
   * mesmo `resultado`). Diferente, recusa; nada entra no histórico.
   */
  applyPrecomputed(hashDaBase: string, resultado: CommandResult): CommandResult {
    if (snapshotHash(this.current) !== hashDaBase) throw new KernelError('STALE_BASE', 'O desenho mudou desde a prévia — gere de novo.');
    this.states.splice(this.cursor + 1);
    this.states.push(resultado.model);
    this.cursor = this.states.length - 1;
    return resultado;
  }

  undo(): BlueprintModel {
    if (!this.canUndo) throw new KernelError('NOTHING_TO_UNDO', 'Nada a desfazer');
    this.cursor -= 1;
    return this.current;
  }

  redo(): BlueprintModel {
    if (!this.canRedo) throw new KernelError('NOTHING_TO_REDO', 'Nada a refazer');
    this.cursor += 1;
    return this.current;
  }
}

/**
 * O registro do lançamento (0.105.0) só aceita um motor conhecido e um alvo que o payload canônico sabe gravar por
 * índice: `null` (a planta inteira), um QUADRO ou um PAVIMENTO existentes. Id de outra família, ou que não existe,
 * gravaria um registro que some na primeira releitura — e o aviso de escolhas mudadas nunca acenderia, calado.
 */
function assertMotorDeLancamento(model: BlueprintModel, motor: MotorDeLancamento, alvoId: ObjectId | null): void {
  if (!ehMotorDeLancamento(motor)) {
    throw new KernelError('BAD_REGISTRO', `Motor de lançamento desconhecido: ${String(motor)}`);
  }
  if (alvoId === null) return;
  if ((model.quadros ?? []).some((q) => q.id === alvoId) || model.levels.some((l) => l.id === alvoId)) return;
  throw new KernelError('BAD_REGISTRO', `Alvo do lançamento não é quadro nem pavimento existente: ${alvoId}`);
}

/** Aplica um lote na ordem dada, abortando inteiro no primeiro erro. */
/**
 * VAZIO — SEM PISO (0.132.0): `true` liga (e apaga o piso, o forro e o rodapé declarados — o buraco não tem), `false`
 * desliga, ausente não mexe.
 */
/** PAREDES INTEIRAS (0.134.0): `true` liga, `false` desliga, ausente não mexe. */
function aplicarParedesInteiras(label: SpaceLabel, paredesInteiras: boolean | undefined): void {
  if (paredesInteiras === undefined) return;
  if (paredesInteiras) label.paredesInteiras = true;
  else delete label.paredesInteiras;
}

function aplicarSemPiso(label: SpaceLabel, semPiso: boolean | undefined): void {
  if (semPiso === undefined) return;
  if (!semPiso) {
    delete label.semPiso;
    return;
  }
  label.semPiso = true;
  const a = acabamentosSemOPiso(label.acabamentos);
  if (a) label.acabamentos = a;
  else delete label.acabamentos;
}

export function applyBatch(model: BlueprintModel, commands: Command[]): CommandResult {
  const r = aplicarLote(model, commands);
  return { ...r, hash: snapshotHash(r.model) };
}

/**
 * O `applyBatch` SEM o hash do fim (PA10a do prédio automático, 15/11/2026): quem encadeia milhares de lotes e só quer o
 * modelo — o prédio automático, que calcula o hash do resultado uma vez — pagava ~18 ms de `snapshotHash` por lote num
 * modelo grande, descartado. A mesma aplicação: invariantes e arranjo a cada comando, como no `applyBatch`.
 */
export function aplicarLote(model: BlueprintModel, commands: Command[]): { model: BlueprintModel; diff: Diff } {
  let current = model;
  const merged = emptyDiff();

  for (const command of commands) {
    // SEM hash por comando — ver `aplicarSemHash`. O do lote sai uma vez, no
    // fim, que é o único que alguém lê.
    const result = aplicarSemHash(current, command);
    current = result.model;
    merged.created.push(...result.diff.created);
    merged.updated.push(...result.diff.updated);
    merged.deleted.push(...result.diff.deleted);
    Object.assign(merged.ancestry, result.diff.ancestry);
  }

  return { model: current, diff: merged };
}


// ─── PAVIMENTO TIPO (E2.1) ───────────────────────────────────────────────────

const FAMILIAS_SINCRONIZADAS = ['wall', 'opening', 'structural', 'roof', 'label', 'boundary (só DIVISA)', 'guardaCorpo', 'revestimento'] as const;

// `uidDaCopia` mora em `model.ts` desde a E2.3: grupos e pavimento tipo usam a mesma função.

/**
 * Recusa comandos que editam ARQUITETURA/ESTRUTURA de um pavimento vinculado:
 * a edição seria desfeita pela sincronização na cauda, e "não aconteceu nada"
 * é pior que uma mensagem. Instalações, pavimentos, eixos e restrições passam.
 */
/**
 * O que um comando de EDIÇÃO toca, por família de id — a base das duas recusas
 * (pavimento cópia, E2.1; instância de grupo, E2.3). Comando fora da lista não
 * toca peça nenhuma (pavimentos, eixos, unidades…).
 */
function alvosDoComando(command: Command): { levelIds: string[]; wallIds: string[]; openingIds: string[]; structuralIds: string[]; aguaIds: string[]; labelIds: string[]; spaceIds: string[]; boundaryIds: string[]; guardaCorpoIds: string[]; revestimentoIds: string[]; escadaIds: string[] } {
  const c = command as Record<string, unknown> & { type: string };
  const a = { levelIds: [] as string[], wallIds: [] as string[], openingIds: [] as string[], structuralIds: [] as string[], aguaIds: [] as string[], labelIds: [] as string[], spaceIds: [] as string[], boundaryIds: [] as string[], guardaCorpoIds: [] as string[], revestimentoIds: [] as string[], escadaIds: [] as string[] };
  const str = (v: unknown) => (typeof v === 'string' ? [v] : []);
  const lista = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
  switch (c.type) {
    case 'EditMany':
      for (const x of (c.edicoes as Command[]) ?? []) {
        const doX = alvosDoComando(x);
        for (const k of Object.keys(a) as (keyof typeof a)[]) a[k].push(...doX[k]);
      }
      break;
    case 'AddWall':
    case 'AddCurvedWall':
    case 'AddStructural':
    case 'AddAgua':
    // GUARDA-CORPO (13/12/2026): é do tipo, como a parede — traça-se no tipo e a cópia o recebe.
    case 'AddGuardaCorpo':
    case 'AddRoofByExtrusion':
    case 'DuplicateEntities':
    // REVESTIMENTO DE PAREDE (13/12/2026): é do tipo, como o guarda-corpo.
    case 'AddRevestimento':
      a.levelIds = str(c.levelId);
      break;
    case 'AddOpening':
      a.wallIds = str(c.wallId);
      break;
    case 'AddWalls':
      a.levelIds = [...new Set(((c.walls as { levelId?: unknown }[]) ?? []).flatMap((w) => str(w.levelId)))];
      break;
    case 'AddOpenings':
      a.wallIds = [...new Set(((c.openings as { wallId?: unknown }[]) ?? []).flatMap((o) => str(o.wallId)))];
      break;
    case 'MoveVertex':
    case 'SetThickness':
    case 'SetWallHeight':
    case 'FlipWallLayers':
    case 'SetWallLayers':
    case 'SplitWall':
    case 'DeleteWall':
    case 'DeleteWallStretch':
    case 'SetCedeSobreposicao':
    case 'CutWallAtStructural':
      a.wallIds = str(c.wallId);
      break;
    case 'SetWallsLayers':
      a.wallIds = ((c.paredes as { wallId?: unknown }[]) ?? []).flatMap((p) => str(p.wallId));
      break;
    case 'MergeWalls':
      a.wallIds = [...str(c.firstId), ...str(c.secondId)];
      break;
    case 'MoveOpening':
    case 'FlipOpening':
    case 'SetOpeningSize':
    case 'SetOpeningKind':
    case 'SetOpeningEsquadria':
    case 'SetOpeningVidro':
    case 'SetOpeningConfiguracao':
    case 'DeleteOpening':
      a.openingIds = str(c.openingId);
      break;
    case 'SetStructuralProps':
    case 'SetStructuralKind':
    case 'MoveStructuralVertex':
    case 'DeleteStructural':
      a.structuralIds = str(c.structuralId);
      break;
    case 'SetStructuralSections':
      a.structuralIds = ((c.pecas as { structuralId?: unknown }[]) ?? []).flatMap((p) => str(p.structuralId));
      break;
    case 'SetAguaProps':
    case 'MoveAguaVertex':
    case 'DeleteAgua':
      a.aguaIds = str(c.aguaId);
      break;
    case 'SetGuardaCorpoProps':
    case 'MoveGuardaCorpo':
    case 'DeleteGuardaCorpo':
      a.guardaCorpoIds = str(c.guardaCorpoId);
      break;
    case 'SetRevestimentoProps':
    case 'MoveRevestimento':
    case 'DeleteRevestimento':
      a.revestimentoIds = str(c.revestimentoId);
      break;
    // ESCADA (0.129.0): só a COPIADA do tipo se recusa na cópia — a recusa confere; a própria do andar segue editável.
    case 'SetEscadaProps':
    case 'MoveEscadaVertex':
    case 'DeleteEscada':
      a.escadaIds = str(c.escadaId);
      break;
    case 'NameSpace':
      a.spaceIds = str(c.spaceId);
      break;
    case 'SetSpaceLabelProps':
      a.labelIds = str(c.labelId);
      break;
    case 'TranslateEntities':
    case 'MirrorEntities':
    case 'RotateEntities':
      a.wallIds = lista(c.wallIds);
      a.structuralIds = lista(c.structuralIds);
      a.aguaIds = lista(c.aguaIds);
      a.boundaryIds = lista(c.boundaryIds);
      break;
    // SEPARADOR (07/12/2026): o `DIVISA` do tipo propaga para as cópias — o traçado é do tipo. O terreno e a faixa
    // restrita não propagam (são do pavimento); quem decide pelo tipo do limite é a recusa, que tem o modelo.
    case 'AddBoundary':
      // Sem `kind`, o `AddBoundary` grava DIVISA — a recusa tem de ler igual.
      if ((c.kind ?? 'DIVISA') === 'DIVISA') a.levelIds = str(c.levelId);
      break;
    case 'MoveBoundaryVertex':
    case 'DeleteBoundary':
    case 'SetBoundaryPapel':
    case 'SetBoundaryRestricao':
    case 'SetBoundaryEscritura':
    case 'SetBoundarySigef':
      a.boundaryIds = str(c.boundaryId);
      break;
    case 'SetParametros': {
      const f = c.familia as string;
      if (f === 'wall') a.wallIds = str(c.id);
      else if (f === 'opening') a.openingIds = str(c.id);
      else if (f === 'structural') a.structuralIds = str(c.id);
      else if (f === 'roof') a.aguaIds = str(c.id);
      else if (f === 'stair') a.escadaIds = str(c.id);
      break;
    }
    default:
      break;
  }
  return a;
}

/** O que o pavimento tem de instalação, em texto ("4 ponto(s), 2 trecho(s)"); `''` = nada. */
function instalacoesDoPavimento(model: BlueprintModel, levelId: ObjectId): string {
  const quadros = (model.quadros ?? []).filter((q) => q.levelId === levelId);
  const ids = new Set(quadros.map((q) => q.id));
  const partes: [number, string][] = [
    [(model.terminais ?? []).filter((t) => t.levelId === levelId).length, 'ponto(s)'],
    [(model.trechos ?? []).filter((t) => t.levelId === levelId).length, 'trecho(s)'],
    [quadros.length, 'quadro(s)'],
    [(model.circuitos ?? []).filter((c) => ids.has(c.quadroId)).length, 'circuito(s)'],
    [(model.componentes ?? []).filter((c) => c.levelId === levelId).length, 'componente(s)'],
  ];
  return partes.filter(([n]) => n > 0).map(([n, t]) => `${n} ${t}`).join(', ');
}

/**
 * O comando mexeu em instalação de um pavimento tipo que copia instalações (ou em pavimento)? Pelo diff ANTES da
 * sincronização: criado/alterado olha o modelo novo; apagado, o anterior. Circuito conta pelo quadro.
 */
function tocouInstalacaoDeTipo(model: BlueprintModel, next: BlueprintModel, diff: Diff, command: Command): boolean {
  const tipos = new Set(next.levels.filter((l) => l.copiaInstalacoes).map((l) => l.id));
  if (tipos.size === 0) return false;
  if (COMANDOS_DE_PAVIMENTO.has(command.type)) return true;
  const ids = new Set([...diff.created, ...diff.updated, ...diff.deleted]);
  if (ids.size === 0) return false;
  for (const m of [next, model]) {
    const quadrosDoTipo = new Set((m.quadros ?? []).filter((q) => tipos.has(q.levelId)).map((q) => q.id));
    for (const x of [...(m.terminais ?? []), ...(m.trechos ?? []), ...(m.quadros ?? []), ...(m.componentes ?? [])]) if (ids.has(x.id) && tipos.has(x.levelId)) return true;
    for (const c of m.circuitos ?? []) if (ids.has(c.id) && quadrosDoTipo.has(c.quadroId)) return true;
  }
  return false;
}

/**
 * PA5 do prédio (0.107.0): o comando mexeu em alguma peça que a cópia viva re-deriva (parede, abertura, estrutura, telhado,
 * etiqueta) num pavimento TIPO — ou em pavimento. Sem isso, a re-derivação não teria o que mudar: o tipo é a única fonte das
 * cópias, e editar uma cópia é recusado antes (`recusarEdicaoEmPavimentoVinculado`).
 */
function tocouArquiteturaDeTipo(model: BlueprintModel, next: BlueprintModel, diff: Diff, command: Command): boolean {
  const tipos = new Set([...next.levels, ...model.levels].filter((l) => l.tipoDeId !== undefined).map((l) => l.tipoDeId!));
  if (tipos.size === 0) return false;
  if (COMANDOS_DE_PAVIMENTO.has(command.type)) return true;
  const ids = new Set([...diff.created, ...diff.updated, ...diff.deleted]);
  if (ids.size === 0) return false;
  for (const m of [next, model]) {
    const paredesDoTipo = new Set<ObjectId>();
    for (const w of m.walls) {
      if (!tipos.has(w.levelId)) continue;
      if (ids.has(w.id)) return true;
      paredesDoTipo.add(w.id);
    }
    for (const o of m.openings) if (ids.has(o.id) && paredesDoTipo.has(o.wallId)) return true;
    for (const x of [...m.structures, ...(m.roofs ?? []), ...m.labels, ...(m.guardaCorpos ?? []), ...(m.revestimentos ?? []), ...(m.stairs ?? [])]) if (ids.has(x.id) && tipos.has(x.levelId)) return true;
    // O separador do tipo também se copia (07/12/2026) — mover a ponta dele não toca etiqueta nem parede.
    for (const x of m.boundaries) if (x.kind === 'DIVISA' && ids.has(x.id) && tipos.has(x.levelId)) return true;
  }
  return false;
}

/** Forma e medida em planta. Mudou por edição = vale em todos os andares: a seção por andar sai. */
const chaveDaSecao = (s: Structural) => `${s.larguraMm}|${s.profundidadeMm}|${s.circular}|${s.rotacaoDeg}`;

/** Os deslocamentos da seção por andar levados por um espelho ou giro (a parte linear de `T`). */
function andaresTransformados(andares: readonly SecaoNoAndar[], T: (p: Point) => Point): SecaoNoAndar[] {
  const o = T({ x: 0, y: 0 });
  return andares.map((a) => {
    const p = T({ x: a.dx, y: a.dy });
    return { ...a, dx: p.x - o.x, dy: p.y - o.y };
  });
}

/** Os comandos que mexem em pavimento (criar, remover, vincular) — eles cuidam das instalações do pavimento por si. */
const COMANDOS_DE_PAVIMENTO = new Set(['AddLevel', 'SetLevelProps', 'RemoveLevel', 'DuplicateLevel']);
/** Os comandos que CRIAM instalação num pavimento (pelo `levelId`). */
const COMANDOS_QUE_CRIAM_INSTALACAO = new Set(['AddTerminal', 'AddTrecho', 'AddQuadro', 'AddComponente']);

/**
 * 0.106.0 (prédio automático, PA1): com o tipo copiando as instalações, as das cópias são re-derivadas a cada comando —
 * editar uma delas seria desfeito na hora (e criar uma, apagado). Recusa com `LEVEL_LINKED`, como na arquitetura. A
 * varredura é pelos CAMPOS do comando (qualquer id de instalação de uma cópia; o `levelId` de uma cópia nos comandos que
 * criam instalação), não pelo diff: operação global sobre o tipo (renumerar, relançar) mexe nas cópias pela sincronização,
 * e isso é o esperado.
 */
function recusarInstalacaoEmCopia(model: BlueprintModel, command: Command): void {
  const tiposQueCopiam = new Set(model.levels.filter((l) => l.copiaInstalacoes).map((l) => l.id));
  if (tiposQueCopiam.size === 0 || COMANDOS_DE_PAVIMENTO.has(command.type)) return;
  const copias = new Map(model.levels.filter((l) => l.tipoDeId !== undefined && tiposQueCopiam.has(l.tipoDeId)).map((l) => [l.id, l]));
  if (copias.size === 0) return;
  const dono = new Map<string, Level>();
  for (const x of [...(model.terminais ?? []), ...(model.trechos ?? []), ...(model.quadros ?? []), ...(model.componentes ?? [])]) {
    const l = copias.get(x.levelId);
    if (l) dono.set(x.id, l);
  }
  for (const c of model.circuitos ?? []) {
    const l = dono.get(c.quadroId);
    if (l) dono.set(c.id, l);
  }
  let alvo: Level | null = null;
  const varrer = (v: unknown, chave: string | null, nivel: number): void => {
    if (alvo || nivel > 3) return;
    if (typeof v === 'string') {
      if (dono.has(v)) alvo = dono.get(v)!;
      else if (chave === 'levelId' && COMANDOS_QUE_CRIAM_INSTALACAO.has(command.type) && copias.has(v)) alvo = copias.get(v)!;
      return;
    }
    if (Array.isArray(v)) for (const x of v) varrer(x, chave, nivel + 1);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) varrer(x, k, nivel + 1);
  };
  varrer(command, null, 0);
  if (alvo) {
    const a = alvo as Level;
    const tipo = model.levels.find((l) => l.id === a.tipoDeId);
    throw new KernelError(
      'LEVEL_LINKED',
      `"${a.name}" é cópia do pavimento tipo "${tipo?.name ?? a.tipoDeId}", que copia as instalações: edite o tipo (a edição propaga) ou desligue a cópia das instalações`,
    );
  }
}

function recusarEdicaoEmPavimentoVinculado(model: BlueprintModel, command: Command): void {
  const vinculados = new Map(model.levels.filter((l) => l.tipoDeId !== undefined).map((l) => [l.id, l]));
  if (vinculados.size === 0) return;
  const al = alvosDoComando(command);
  const nivelDe = (levelId: string | undefined): Level | null => (levelId && vinculados.get(levelId)) || null;
  const daParede = (id: string) => nivelDe(model.walls.find((w) => w.id === id)?.levelId);
  const candidatos: (Level | null)[] = [
    ...al.levelIds.map(nivelDe),
    ...al.wallIds.map(daParede),
    ...al.openingIds.map((id) => daParede(model.openings.find((o) => o.id === id)?.wallId ?? '')),
    ...al.structuralIds.map((id) => nivelDe(model.structures.find((s) => s.id === id)?.levelId)),
    ...al.aguaIds.map((id) => nivelDe((model.roofs ?? []).find((r) => r.id === id)?.levelId)),
    ...al.labelIds.map((id) => nivelDe((model.labels ?? []).find((l) => l.id === id)?.levelId)),
    ...al.guardaCorpoIds.map((id) => nivelDe((model.guardaCorpos ?? []).find((g) => g.id === id)?.levelId)),
    ...al.revestimentoIds.map((id) => nivelDe((model.revestimentos ?? []).find((r) => r.id === id)?.levelId)),
    ...al.spaceIds.map((id) => nivelDe(model.spaces.find((x) => x.id === id)?.levelId)),
    ...al.escadaIds.map((id) => {
      const e = (model.stairs ?? []).find((x) => x.id === id);
      const nivel = nivelDe(e?.levelId);
      const copiada = nivel && (model.stairs ?? []).some((s) => s.levelId === nivel.tipoDeId && uidDaCopia(nivel.uid, s.uid) === e!.uid);
      return copiada ? nivel : null;
    }),
    ...al.boundaryIds.map((id) => {
      const b = model.boundaries.find((x) => x.id === id);
      return b?.kind === 'DIVISA' ? nivelDe(b.levelId) : null;
    }),
  ];
  const alvo = candidatos.find((x) => x !== null) ?? null;
  if (alvo) {
    const tipo = model.levels.find((l) => l.id === alvo.tipoDeId);
    throw new KernelError(
      'LEVEL_LINKED',
      `"${alvo.name}" é cópia do pavimento tipo "${tipo?.name ?? alvo.tipoDeId}": edite o tipo (a edição propaga) ou desvincule o pavimento`,
    );
  }
}

/** Cópia de instância de grupo não se edita: edita-se a origem (propaga) ou desagrupa-se. */
function recusarEdicaoEmInstanciaDeGrupo(model: BlueprintModel, command: Command): void {
  if (!(model.grupos ?? []).some((g) => g.instancias.length > 0)) return;
  const al = alvosDoComando(command);
  // PA5 do prédio: comando que não mira peça de arquitetura (ponto, circuito, quadro) não pode editar instância — sem
  // montar o mapa das cópias, que custava a cada comando num prédio com grupos de unidades iguais.
  if (!al.wallIds.length && !al.openingIds.length && !al.structuralIds.length && !al.labelIds.length && !al.spaceIds.length) return;
  const copias = copiasDeInstancia(model);
  const uids: (ElementUid | undefined)[] = [
    ...al.wallIds.map((id) => model.walls.find((w) => w.id === id)?.uid),
    ...al.openingIds.map((id) => model.openings.find((o) => o.id === id)?.uid),
    ...al.structuralIds.map((id) => model.structures.find((s) => s.id === id)?.uid),
    ...al.labelIds.map((id) => (model.labels ?? []).find((l) => l.id === id)?.uid),
    ...al.spaceIds.map((id) => model.spaces.find((x) => x.id === id)?.labelUid),
  ];
  for (const uid of uids) {
    const dono = uid ? copias.get(uid) : undefined;
    if (dono) {
      throw new KernelError('GROUP_INSTANCE', `É instância do grupo "${dono.grupo.nome}": edite a origem (a edição propaga) ou desagrupe`);
    }
  }
}

/**
 * "Toca" um id numa lista do diff sem repetir. Com um CONJUNTO ao lado da lista, montado no primeiro toque: as
 * sincronizações (grupos, pavimento tipo) tocam milhares de peças por comando, e o `includes` antigo era O(n²) —
 * 47 ms por comando num prédio de 8 pavimentos com o tipo montado (medido nas pendências de 03/10/2026). Vale dentro
 * de UMA chamada: quem cria o tocador não pode empurrar direto nas mesmas listas no meio.
 */
function tocadorDoDiff(): (lista: ObjectId[], id: ObjectId) => void {
  const conjuntos = new Map<ObjectId[], Set<ObjectId>>();
  return (lista, id) => {
    let c = conjuntos.get(lista);
    if (!c) {
      c = new Set(lista);
      conjuntos.set(lista, c);
    }
    if (!c.has(id)) {
      c.add(id);
      lista.push(id);
    }
  };
}

/**
 * Re-deriva as cópias de cada instância de grupo a partir da origem, com a
 * transformação da instância. Mesma reconciliação do pavimento tipo: uid
 * determinístico por (instância, peça), cópia existente ATUALIZADA com o
 * mesmo id, nova nasce, órfã some. Idempotente.
 */
export function sincronizarGrupos(next: BlueprintModel, diff: Diff, copiasAntes: ReadonlySet<ElementUid>): void {
  const grupos = next.grupos ?? [];
  if (grupos.length === 0) return;
  const tocar = tocadorDoDiff();
  // Cópias que DEVEM existir ao fim; toda cópia de grupo fora deste conjunto some.
  const esperadas = new Set<ElementUid>();
  const paredePorUid = new Map(next.walls.map((w) => [w.uid, w]));
  const estruturaPorUid = new Map(next.structures.map((s) => [s.uid, s]));
  const etiquetaPorUid = new Map((next.labels ?? []).map((l) => [l.uid, l]));
  for (const g of grupos) {
    const paredesDaOrigem = g.origem.walls.map((u) => paredePorUid.get(u)).filter((w): w is Wall => !!w);
    const idsDeParedeDaOrigem = new Set(paredesDaOrigem.map((w) => w.id));
    const aberturasDaOrigem = next.openings.filter((o) => idsDeParedeDaOrigem.has(o.wallId));
    const estruturasDaOrigem = g.origem.structures.map((u) => estruturaPorUid.get(u)).filter((s): s is Structural => !!s);
    const etiquetasDaOrigem = g.origem.labels.map((u) => etiquetaPorUid.get(u)).filter((l): l is SpaceLabel => !!l);
    for (const i of g.instancias) {
      const T = (p: Point) => transformarPontoDoGrupo(g, i, p);
      const espelhada = i.espelho !== 'NENHUM';
      const dePara = new Map<ObjectId, ObjectId>();
      // paredes
      for (const w of paredesDaOrigem) {
        const uid = uidDaCopia(i.uid, w.uid);
        esperadas.add(uid);
        const campos = {
          levelId: i.levelId,
          a: T(w.a),
          b: T(w.b),
          thicknessMm: w.thicknessMm,
          heightMm: w.heightMm,
          ...(w.alinhamento ? { alinhamento: w.alinhamento } : {}),
          ...(w.cedeSobreposicao ? { cedeSobreposicao: true } : {}),
          ...(w.fase ? { fase: w.fase } : {}),
          ...(w.camadas ? { camadas: clonarCamadas(w.camadas)! } : {}),
          ...(w.parametros ? { parametros: { ...w.parametros } } : {}),
          // PAREDE CURVA: a instância leva o centro transformado; espelho e giro
          // preservam o raio.
          ...(w.arco ? { arco: { centro: T(w.arco.centro), raioMm: w.arco.raioMm } } : {}),
          ...(w.cortina ? { cortina: { ...w.cortina } } : {}),
          ...(w.brise ? { brise: { ...w.brise } } : {}),
        };
        const existente = paredePorUid.get(uid);
        if (existente) {
          for (const k of ['alinhamento', 'cedeSobreposicao', 'fase', 'camadas', 'parametros', 'arco', 'cortina', 'brise'] as const) if (!(k in campos)) delete existente[k];
          Object.assign(existente, campos);
          dePara.set(w.id, existente.id);
          tocar(diff.updated, existente.id);
        } else {
          const id = nextId(next, 'wal');
          const nova: Wall = { id, uid, ...campos };
          next.walls.push(nova);
          paredePorUid.set(uid, nova);
          dePara.set(w.id, id);
          tocar(diff.created, id);
        }
      }
      // aberturas: offset conta da ponta `a`, que é a imagem de `a`; o lado de abrir troca no espelho.
      for (const o of aberturasDaOrigem) {
        const uid = uidDaCopia(i.uid, o.uid);
        esperadas.add(uid);
        const { id: _id, uid: _uid, wallId: _w, ...resto } = o;
        const campos = {
          ...resto,
          wallId: dePara.get(o.wallId)!,
          swingReversed: espelhada ? !o.swingReversed : o.swingReversed,
          ...(o.esquadria ? { esquadria: { ...o.esquadria } } : {}),
          ...(o.parametros ? { parametros: { ...o.parametros } } : {}),
        };
        const existente = next.openings.find((x) => x.uid === uid);
        if (existente) {
          Object.assign(existente, campos);
          if (!o.esquadria) delete existente.esquadria;
          if (!o.parametros) delete existente.parametros;
          tocar(diff.updated, existente.id);
        } else {
          const id = nextId(next, 'opn');
          next.openings.push({ id, uid, ...campos });
          tocar(diff.created, id);
        }
      }
      // estrutura
      for (const s of estruturasDaOrigem) {
        const uid = uidDaCopia(i.uid, s.uid);
        esperadas.add(uid);
        const { id: _i, uid: _u, levelId: _l, ...resto } = s;
        const campos = { ...resto, levelId: i.levelId, pontos: s.pontos.map(T), rotacaoDeg: giroTransformadoDoGrupo(i, s.rotacaoDeg), ...(s.parametros ? { parametros: { ...s.parametros } } : {}), ...(s.porAndar ? { porAndar: andaresTransformados(s.porAndar, T) } : {}) };
        const existente = estruturaPorUid.get(uid);
        if (existente) {
          for (const k of Object.keys(existente)) if (!['id', 'uid'].includes(k) && !(k in campos)) delete (existente as unknown as Record<string, unknown>)[k];
          Object.assign(existente, campos);
          tocar(diff.updated, existente.id);
        } else {
          const id = nextId(next, 'str');
          const nova = { id, uid, ...campos } as Structural;
          next.structures.push(nova);
          estruturaPorUid.set(uid, nova);
          tocar(diff.created, id);
        }
      }
      // etiquetas
      for (const l of etiquetasDaOrigem) {
        const uid = uidDaCopia(i.uid, l.uid);
        esperadas.add(uid);
        const campos = { levelId: i.levelId, at: T(l.at), name: l.name, tipoDeAmbiente: l.tipoDeAmbiente ?? null, uso: l.uso ?? null, usoDoCatalogo: l.usoDoCatalogo, departamento: l.departamento ?? null, nbr12721: l.nbr12721 ? { ...l.nbr12721 } : undefined, semPiso: l.semPiso, paredesInteiras: l.paredesInteiras };
        const existente = etiquetaPorUid.get(uid);
        if (existente) {
          Object.assign(existente, campos);
          tocar(diff.updated, existente.id);
        } else {
          const id = nextId(next, 'lbl');
          const nova: SpaceLabel = { id, uid, ...campos };
          next.labels.push(nova);
          etiquetaPorUid.set(uid, nova);
          tocar(diff.created, id);
        }
      }
    }
  }
  // Órfãs: cópia que existia ANTES do comando (uid derivado de uma instância) e não é mais esperada.
  apagarCopiasNaoEsperadas(next, diff, copiasAntes, esperadas);
}

/**
 * Apaga as cópias de instância que existiam antes do comando (`conhecidas`,
 * levantadas em `aplicarSemHash` antes de aplicar) e não são mais esperadas.
 * Uma cópia só é reconhecível pelo uid da instância que a gerou — por isso o
 * levantamento é ANTES: depois de `DeleteGrupo` ninguém mais sabe.
 */
function apagarCopiasNaoEsperadas(next: BlueprintModel, diff: Diff, conhecidas: ReadonlySet<ElementUid>, esperadas: Set<ElementUid>): void {
  const tocar = tocadorDoDiff();
  if (conhecidas.size === 0) return;
  const apagar = (uid: ElementUid) => conhecidas.has(uid) && !esperadas.has(uid);
  for (const w of next.walls.filter((x) => apagar(x.uid))) {
    next.walls = next.walls.filter((x) => x.id !== w.id);
    for (const o of next.openings.filter((o) => o.wallId === w.id)) tocar(diff.deleted, o.id);
    next.openings = next.openings.filter((o) => o.wallId !== w.id);
    tocar(diff.deleted, w.id);
  }
  for (const o of next.openings.filter((x) => apagar(x.uid))) {
    next.openings = next.openings.filter((x) => x.id !== o.id);
    tocar(diff.deleted, o.id);
  }
  for (const s of next.structures.filter((x) => apagar(x.uid))) {
    next.structures = next.structures.filter((x) => x.id !== s.id);
    tocar(diff.deleted, s.id);
  }
  for (const l of (next.labels ?? []).filter((x) => apagar(x.uid))) {
    next.labels = next.labels.filter((x) => x.id !== l.id);
    tocar(diff.deleted, l.id);
  }
}


/** Cópia profunda de um objeto de dados puro (sem `undefined`, sem função) — o que o kernel guarda. */
const copiaProfunda = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

type SincronizarLista = <T extends { id: ObjectId; uid: ElementUid; levelId: ObjectId }>(lista: T[], prefixo: string, copiar: (src: T) => Omit<T, 'id' | 'uid' | 'levelId'>) => T[];

/**
 * 0.106.0 (prédio automático, PA1 — plano docs/planos/2026-11-12-predio-automatico.md): as INSTALAÇÕES do tipo na cópia.
 * Pontos, trechos, quadros e componentes pela mesma reconciliação por uid das outras famílias; os CIRCUITOS (que não têm
 * pavimento) pelo quadro: o circuito de um quadro do tipo vira o circuito da cópia desse quadro. Depois, os ids que uma
 * peça guarda de OUTRA (circuito do ponto, quadro pai, DR, condensadora, bomba, central, alvo) são trocados pelos da cópia
 * quando apontam para dentro do tipo; o que aponta para FORA (o QGBT do térreo, a unidade) fica como está.
 */
function sincronizarInstalacoesDaCopia(
  next: BlueprintModel,
  tipo: Level,
  nivel: Level,
  paredes: Map<ObjectId, ObjectId>,
  sincronizarLista: SincronizarLista,
  tocar: (lista: ObjectId[], id: ObjectId) => void,
  diff: Diff,
): void {
  const semIds = <T extends { id: ObjectId; uid: ElementUid; levelId: ObjectId }>(x: T) => {
    const { id: _i, uid: _u, levelId: _l, ...resto } = x;
    return copiaProfunda(resto) as Omit<T, 'id' | 'uid' | 'levelId'>;
  };
  const quadrosDaCopiaAntes = new Set((next.quadros ?? []).filter((q) => q.levelId === nivel.id).map((q) => q.id));
  // PA5 (0.107.0): os DRs são peças DENTRO do quadro, com id próprio — a cópia não pode levar o id do DR do tipo (o
  // kernel recusa id repetido). Os da cópia de antes, por posição, ficam estáveis entre uma sincronização e outra.
  const drsAntes = new Map((next.quadros ?? []).filter((q) => q.levelId === nivel.id).map((q) => [q.id, (q.drs ?? []).map((d) => d.id)]));
  next.quadros = sincronizarLista(next.quadros ?? [], 'qdr', semIds);
  next.terminais = sincronizarLista(next.terminais ?? [], 'trm', semIds);
  next.trechos = sincronizarLista(next.trechos ?? [], 'trc', semIds);
  next.componentes = sincronizarLista(next.componentes ?? [], 'cmp', semIds);

  // id no tipo → id na cópia (as famílias com pavimento, pelo uid derivado; paredes pelo de/para da sincronização).
  const mapa = new Map<ObjectId, ObjectId>(paredes);
  const anotar = (lista: readonly { id: ObjectId; uid: ElementUid; levelId: ObjectId }[]) => {
    const daCopia = new Map(lista.filter((x) => x.levelId === nivel.id).map((x) => [x.uid, x.id]));
    for (const x of lista) {
      if (x.levelId !== tipo.id) continue;
      const c = daCopia.get(uidDaCopia(nivel.uid, x.uid));
      if (c) mapa.set(x.id, c);
    }
  };
  for (const lista of [next.quadros, next.terminais, next.trechos, next.componentes, next.structures, next.labels ?? []]) anotar(lista);
  const paredesDaCopia = new Set(paredes.values());
  const aberturasDaCopia = new Map(next.openings.filter((o) => paredesDaCopia.has(o.wallId)).map((o) => [o.uid, o.id]));
  for (const o of next.openings) {
    if (!paredes.has(o.wallId)) continue;
    const c = aberturasDaCopia.get(uidDaCopia(nivel.uid, o.uid));
    if (c) mapa.set(o.id, c);
  }

  // ── circuitos: o do quadro do tipo vira o da cópia do quadro ──
  const quadrosDoTipo = new Set(next.quadros.filter((q) => q.levelId === tipo.id).map((q) => q.id));
  const quadrosDaCopia = new Set(next.quadros.filter((q) => q.levelId === nivel.id).map((q) => q.id));
  const circuitosDaCopia = new Map(next.circuitos.filter((c) => quadrosDaCopia.has(c.quadroId)).map((c) => [c.uid, c]));
  const esperados = new Set<ElementUid>();
  const novos: Circuito[] = [];
  for (const c of next.circuitos) {
    if (!quadrosDoTipo.has(c.quadroId)) continue;
    const uid = uidDaCopia(nivel.uid, c.uid);
    esperados.add(uid);
    const { id: _i, uid: _u, ...resto } = c;
    const campos = { ...copiaProfunda(resto), quadroId: mapa.get(c.quadroId)! };
    const existente = circuitosDaCopia.get(uid);
    if (existente) {
      for (const k of Object.keys(existente)) if (!['id', 'uid'].includes(k) && !(k in campos)) delete (existente as unknown as Record<string, unknown>)[k];
      Object.assign(existente, campos);
      mapa.set(c.id, existente.id);
      tocar(diff.updated, existente.id);
    } else {
      const id = nextId(next, 'cir');
      novos.push({ id, uid, ...campos });
      mapa.set(c.id, id);
      tocar(diff.created, id);
    }
  }
  if (novos.length) next.circuitos = [...next.circuitos, ...novos];
  // Órfãos: o circuito de um quadro da cópia que não veio do tipo, e o de um quadro da cópia que sumiu.
  const sairam = next.circuitos.filter((c) => (quadrosDaCopia.has(c.quadroId) && !esperados.has(c.uid)) || (quadrosDaCopiaAntes.has(c.quadroId) && !quadrosDaCopia.has(c.quadroId)));
  if (sairam.length) {
    const fora = new Set(sairam.map((c) => c.id));
    next.circuitos = next.circuitos.filter((c) => !fora.has(c.id));
    for (const id of fora) tocar(diff.deleted, id);
  }

  // ── as referências entre peças, trocadas pelas da cópia ──
  const ref = (id: ObjectId | null | undefined) => (id != null && mapa.has(id) ? mapa.get(id)! : id);
  const idsDaCopia = new Set(mapa.values());
  for (const t of next.terminais) {
    if (t.levelId !== nivel.id || !idsDaCopia.has(t.id)) continue;
    for (const k of ['circuitoId', 'quadroId', 'alvoId', 'centralAlarmeId', 'bombaPrincipalId', 'condensadoraId'] as const) if (t[k] != null) t[k] = ref(t[k]);
  }
  for (const t of next.trechos) {
    if (t.levelId !== nivel.id || !idsDaCopia.has(t.id)) continue;
    if (t.circuitoIds) t.circuitoIds = t.circuitoIds.map((id) => ref(id)!);
  }
  for (const q of next.quadros) {
    if (q.levelId !== nivel.id || !idsDaCopia.has(q.id)) continue;
    if (q.quadroPaiId != null) q.quadroPaiId = ref(q.quadroPaiId);
    if (q.drs) {
      const antes = drsAntes.get(q.id) ?? [];
      q.drs = q.drs.map((d, i) => {
        const id = antes[i] ?? nextId(next, 'dif');
        if (!antes[i]) tocar(diff.created, id);
        return { ...d, id, circuitoIds: d.circuitoIds.map((c) => ref(c)!) };
      });
    }
  }
  const uidsDoTipo = new Set(next.componentes.filter((c) => c.levelId === tipo.id).map((c) => c.uid));
  for (const c of next.componentes) {
    if (c.levelId !== nivel.id || !idsDaCopia.has(c.id) || !c.paiUid || !uidsDoTipo.has(c.paiUid)) continue;
    c.paiUid = uidDaCopia(nivel.uid, c.paiUid);
  }
}

/**
 * Re-deriva paredes, aberturas, estrutura, telhado e etiquetas de cada
 * pavimento vinculado a partir do tipo. Reconciliação por uid determinístico:
 * a cópia que já existe é ATUALIZADA (mesmo id — seleção e histórico não
 * pulam), a nova nasce, a órfã some. Idempotente: rodar duas vezes não muda
 * nada, e o payload canônico é o mesmo em qualquer ordem de comandos.
 */
export function sincronizarPavimentosVinculados(next: BlueprintModel, diff: Diff, opcoes: { instalacoes?: boolean } = {}): void {
  const comInstalacoes = opcoes.instalacoes ?? true;
  const vinculados = next.levels.filter((l) => l.tipoDeId !== undefined);
  if (vinculados.length === 0) return;
  const tocar = tocadorDoDiff();
  for (const nivel of vinculados) {
    const tipo = next.levels.find((l) => l.id === nivel.tipoDeId);
    if (!tipo) continue;
    // ── paredes ──
    const paredesDoTipo = next.walls.filter((w) => w.levelId === tipo.id);
    const paredesDaCopia = new Map(next.walls.filter((w) => w.levelId === nivel.id).map((w) => [w.uid, w]));
    const dePara = new Map<ObjectId, ObjectId>();
    const uidsEsperados = new Set<ElementUid>();
    for (const w of paredesDoTipo) {
      const uid = uidDaCopia(nivel.uid, w.uid);
      uidsEsperados.add(uid);
      const existente = paredesDaCopia.get(uid);
      const campos = {
        a: { ...w.a },
        b: { ...w.b },
        thicknessMm: w.thicknessMm,
        heightMm: w.heightMm,
        ...(w.alinhamento ? { alinhamento: w.alinhamento } : {}),
        ...(w.cedeSobreposicao ? { cedeSobreposicao: true } : {}),
        ...(w.camadas ? { camadas: clonarCamadas(w.camadas)! } : {}),
        ...(w.modelo ? { modelo: w.modelo } : {}),
        ...(w.parametros ? { parametros: { ...w.parametros } } : {}),
        ...(w.arco ? { arco: { centro: { x: w.arco.centro.x, y: w.arco.centro.y }, raioMm: w.arco.raioMm } } : {}),
        ...(w.cortina ? { cortina: { ...w.cortina } } : {}),
        ...(w.brise ? { brise: { ...w.brise } } : {}),
      };
      if (existente) {
        Object.assign(existente, { ...campos, alinhamento: campos.alinhamento, cedeSobreposicao: campos.cedeSobreposicao, camadas: campos.camadas, modelo: campos.modelo, parametros: campos.parametros, arco: campos.arco, cortina: campos.cortina, brise: campos.brise });
        for (const k of ['alinhamento', 'cedeSobreposicao', 'camadas', 'modelo', 'parametros', 'arco', 'cortina', 'brise'] as const) if (existente[k] === undefined) delete existente[k];
        dePara.set(w.id, existente.id);
        tocar(diff.updated, existente.id);
      } else {
        const id = nextId(next, 'wal');
        next.walls.push({ id, uid, levelId: nivel.id, ...campos });
        dePara.set(w.id, id);
        tocar(diff.created, id);
      }
    }
    for (const w of [...paredesDaCopia.values()]) {
      if (uidsEsperados.has(w.uid)) continue;
      next.walls = next.walls.filter((x) => x.id !== w.id);
      const orfas = next.openings.filter((o) => o.wallId === w.id).map((o) => o.id);
      next.openings = next.openings.filter((o) => o.wallId !== w.id);
      tocar(diff.deleted, w.id);
      for (const id of orfas) tocar(diff.deleted, id);
    }
    // ── aberturas ──
    const idsDeParedeDoTipo = new Set(paredesDoTipo.map((w) => w.id));
    const idsDeParedeDaCopia = new Set([...dePara.values()]);
    const aberturasDaCopia = new Map(next.openings.filter((o) => idsDeParedeDaCopia.has(o.wallId)).map((o) => [o.uid, o]));
    const uidsAbertura = new Set<ElementUid>();
    for (const o of next.openings.filter((x) => idsDeParedeDoTipo.has(x.wallId))) {
      const uid = uidDaCopia(nivel.uid, o.uid);
      uidsAbertura.add(uid);
      const { id: _id, uid: _uid, wallId: _w, ...resto } = o;
      const campos = { ...resto, wallId: dePara.get(o.wallId)!, ...(o.esquadria ? { esquadria: { ...o.esquadria } } : {}), ...(o.parametros ? { parametros: { ...o.parametros } } : {}) };
      const existente = aberturasDaCopia.get(uid);
      if (existente) {
        Object.assign(existente, campos);
        if (!o.esquadria) delete existente.esquadria;
        if (!o.parametros) delete existente.parametros;
        tocar(diff.updated, existente.id);
      } else {
        const id = nextId(next, 'opn');
        next.openings.push({ id, uid, ...campos });
        tocar(diff.created, id);
      }
    }
    for (const o of [...aberturasDaCopia.values()]) {
      if (uidsAbertura.has(o.uid)) continue;
      next.openings = next.openings.filter((x) => x.id !== o.id);
      tocar(diff.deleted, o.id);
    }
    // ── estrutura, telhado, etiquetas: mesma reconciliação, por família ──
    const sincronizarLista = <T extends { id: ObjectId; uid: ElementUid; levelId: ObjectId }>(
      lista: T[],
      prefixo: string,
      copiar: (src: T) => Omit<T, 'id' | 'uid' | 'levelId'>,
      /** Só estes da lista se copiam (e só estes, na cópia, a reconciliação apaga); o resto fica como está. */
      entra: (x: T) => boolean = () => true,
    ): T[] => {
      const doTipo = lista.filter((x) => x.levelId === tipo.id && entra(x));
      const daCopia = new Map(lista.filter((x) => x.levelId === nivel.id && entra(x)).map((x) => [x.uid, x]));
      const esperados = new Set<ElementUid>();
      let saida = lista;
      for (const src of doTipo) {
        const uid = uidDaCopia(nivel.uid, src.uid);
        esperados.add(uid);
        const campos = copiar(src);
        const existente = daCopia.get(uid);
        if (existente) {
          for (const k of Object.keys(existente)) if (!['id', 'uid', 'levelId'].includes(k) && !(k in campos)) delete (existente as Record<string, unknown>)[k];
          Object.assign(existente, campos);
          tocar(diff.updated, existente.id);
        } else {
          const id = nextId(next, prefixo);
          saida = [...saida, { id, uid, levelId: nivel.id, ...campos } as T];
          tocar(diff.created, id);
        }
      }
      for (const x of [...daCopia.values()]) {
        if (esperados.has(x.uid)) continue;
        saida = saida.filter((y) => y.id !== x.id);
        tocar(diff.deleted, x.id);
      }
      return saida;
    };
    // SEÇÃO POR ANDAR (0.138.0): o pilar com seção declarada para este andar, e a viga que morre na face dele.
    const proprias = estruturaNoAndar(next.structures.filter((s) => s.levelId === tipo.id), nivel.id);
    next.structures = sincronizarLista(next.structures, 'str', (s) => {
      const { id: _i, uid: _u, levelId: _l, porAndar: _p, ...resto } = s;
      const daqui = { ...resto, ...proprias.get(s.id) };
      return { ...daqui, pontos: daqui.pontos.map((p) => ({ ...p })), ...(s.parametros ? { parametros: { ...s.parametros } } : {}) };
    });
    next.roofs = sincronizarLista(next.roofs ?? [], 'agu', (r) => {
      const { id: _i, uid: _u, levelId: _l, ...resto } = r;
      return { ...resto, pontos: r.pontos.map((p) => ({ ...p })), ...(r.parametros ? { parametros: { ...r.parametros } } : {}) };
    });
    next.labels = sincronizarLista(next.labels ?? [], 'lbl', (l) => {
      const { id: _i, uid: _u, levelId: _l, ...resto } = l;
      return { ...resto, at: { ...l.at } };
    });
    // SEPARADOR (07/12/2026): sem ele, o tipo dividido dava um cômodo só em cada cópia, com as duas etiquetas dentro.
    // Só o `DIVISA`: o terreno e a faixa restrita são do pavimento (o lote fica no térreo, que costuma ser o tipo).
    next.boundaries = sincronizarLista(
      next.boundaries,
      'bnd',
      (b) => {
        const { id: _i, uid: _u, levelId: _l, ...resto } = b;
        return { ...resto, a: { ...b.a }, b: { ...b.b } };
      },
      (b) => b.kind === 'DIVISA',
    );
    // GUARDA-CORPO (13/12/2026): desde o 0.111.0 ele FECHA a varanda — sem a cópia dele, a varanda do tipo sumia em cada
    // andar cópia (no Garden, 8 varandas por andar, e a área de cada unidade junto). Só mexe na lista quando há algum.
    if ((next.guardaCorpos ?? []).length > 0) {
      next.guardaCorpos = sincronizarLista(next.guardaCorpos ?? [], 'grc', (g) => {
        const { id: _i, uid: _u, levelId: _l, ...resto } = g;
        return {
          ...resto,
          pontos: g.pontos.map((p) => ({ ...p })),
          ...(g.parametros ? { parametros: { ...g.parametros } } : {}),
          ...(g.pecas ? { pecas: g.pecas.map((p) => ({ ...p, de: { ...p.de }, ate: { ...p.ate } })) } : {}),
        };
      });
    }
    // REVESTIMENTO DE PAREDE (13/12/2026): os trechos do tipo vão às cópias, presos à etiqueta copiada do mesmo
    // ambiente (`uidDaCopia`) — senão o ambiente da cópia somaria a declaração derivada E os trechos soltos.
    if ((next.revestimentos ?? []).length > 0) {
      next.revestimentos = sincronizarLista(next.revestimentos ?? [], 'rev', (r) => {
        const { id: _i, uid: _u, levelId: _l, spaceUid, ...resto } = r;
        return {
          ...resto,
          pontos: r.pontos.map((p) => ({ ...p })),
          camadas: clonarCamadas(r.camadas)!,
          ...(r.parametros ? { parametros: { ...r.parametros } } : {}),
          ...(spaceUid ? { spaceUid: uidDaCopia(nivel.uid, spaceUid) } : {}),
        };
      });
    }
    // ESCADA (0.129.0, F4c-1 do gerador de escadas): "uma por andar" — a do tipo vai a cada cópia e sobe do piso dela ao
    // de cima. Não se copia a que é única por natureza: a que declara outro destino (`ateLevelId`) e a de acesso
    // (`desdeCotaMm`). Na cópia, a reconciliação só toca as DERIVADAS (uid de cópia de qualquer escada do tipo): a escada
    // própria do andar fica; a derivada de uma escada que ganhou destino some.
    if ((next.stairs ?? []).length > 0) {
      const derivadas = new Set(next.stairs!.filter((e) => e.levelId === tipo.id).map((e) => uidDaCopia(nivel.uid, e.uid)));
      next.stairs = sincronizarLista(
        next.stairs!,
        'esc',
        (e) => {
          const { id: _i, uid: _u, levelId: _l, ...resto } = e;
          return {
            ...resto,
            pontos: e.pontos.map((p) => ({ ...p })),
            ...(e.parametros ? { parametros: { ...e.parametros } } : {}),
            ...(e.materiais ? { materiais: { ...e.materiais } } : {}),
          };
        },
        (e) => (e.levelId === tipo.id ? e.ateLevelId == null && e.desdeCotaMm === undefined : derivadas.has(e.uid)),
      );
    }
    // ── INSTALAÇÕES (0.106.0, prédio automático PA1): só com o tipo marcado (`copiaInstalacoes`) ──
    if (tipo.copiaInstalacoes && comInstalacoes) sincronizarInstalacoesDaCopia(next, tipo, nivel, dePara, sincronizarLista, tocar, diff);
  }
}
