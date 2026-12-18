/**
 * RF-127 — exportar IFC SOMENTE com declaração de cobertura semântica.
 *
 * ─── A CONDIÇÃO É O REQUISITO ───────────────────────────────────────────────
 *
 * O PRD não pede "exportar IFC". Pede IFC *somente com* declaração de cobertura.
 * A diferença é tudo: um IFC é lido como modelo de informação, e o que ele NÃO
 * contém é indistinguível do que não existe. Por isso a cobertura não é um
 * comentário no código: ela vai DENTRO do arquivo, no cabeçalho STEP e num
 * `IfcProject.Description`, onde qualquer visualizador mostra.
 *
 * ─── O QUE ESTE EXPORTADOR É (desde 04/09/2026) ─────────────────────────────
 *
 * Um IFC de COORDENAÇÃO com identidade, aberturas, propriedades e quantidades:
 *
 *   • cada elemento tem `GlobalId` derivado do `uid` persistente (`identity.ts`)
 *     — a MESMA parede tem o MESMO GUID na revisão seguinte, que é o que Revit,
 *     Solibri e BIMcollab precisam para dizer "esta parede mudou" em vez de
 *     "sumiu uma, apareceu outra";
 *   • porta e janela saem como `IfcDoor`/`IfcWindow`, cada uma com o seu
 *     `IfcOpeningElement` ligado à parede por `IfcRelVoidsElement` e preenchido
 *     por `IfcRelFillsElement` — o corpo da parede continua SÓLIDO, porque é
 *     assim que o IFC representa vão (o receptor faz o booleano);
 *   • `Pset_*Common` só com o que o desenho sabe derivar, mais `Pset_OpuraPlanta`
 *     com a procedência (uid, estudo, hash, versão do kernel, código de item);
 *   • `Qto_*BaseQuantities` a partir do MESMO `computeQuantities` da aba
 *     Quantitativos — não há segunda conta aqui.
 *
 * ─── O QUE ELE AINDA NÃO É ──────────────────────────────────────────────────
 *
 * Não há telhado, escada, forro, revestimento como elemento, instalações, tipos
 * (`IfcTypeObject`) nem armadura. A cobertura abaixo diz isso dentro do arquivo,
 * e a UI continua evitando a expressão "exportação BIM completa".
 *
 * ─── IFC4 EM STEP, ESCRITO À MÃO ────────────────────────────────────────────
 *
 * Sem biblioteca: o subconjunto necessário cabe em STEP previsível, e escrever à
 * mão mantém o resultado inspecionável e testável por conteúdo. O preço é a
 * CONTAGEM DE ATRIBUTOS: cada entidade tem de sair com exatamente os atributos
 * do schema IFC4, senão o arquivo abre num leitor e falha noutro — o pior modo
 * de erro. As contagens estão travadas em teste.
 *
 * ─── COORDENADAS ────────────────────────────────────────────────────────────
 *
 * O modelo é Y PARA CIMA (é o papel e a tela que invertem — ver `paraTela` e o
 * teste "o Y do papel cresce para baixo"). O IFC também é Y para cima, então as
 * coordenadas saem cruas: nada de espelhar.
 */

import { rotuloDaRevisao, sufixoDaRevisao, type RevisaoExportada } from './blueprintRevisao';
import { numeracaoDeIncendio } from './blueprintNumeracaoIncendio';
import { numeracaoDeClimatizacao } from './blueprintNumeracaoClimatizacao';
import {
  ehConjunto,
  ROTULO_DA_CONEXAO,
  materialDoTrecho,
  TIPOS_DE_CLIMATIZACAO,
  conexaoViraPeca,
  type ConexaoDerivada,
  CATALOGO_DE_COMPONENTES,
  type Componente,
  type GuardaCorpo,
  comprimentoDoGuardaCorpo,
  type Muro,
  comprimentoDoMuro,
  trechosDoMuro,
  areasDoMuro,
  FORMA_ESTRUTURAL,
  KERNEL_VERSION,
  POLITICA_PADRAO,
  computeQuantities,
  extensaoDeCanto,
  assinaturaDaEsquadria,
  nomeDaEsquadria,
  medirAgua,
  medirEscada,
  baseDaEscadaMm,
  fatiasDaEscada,
  nomeDaAbertura,
  nomeDoTipoEstrutural,
  normalDaAgua,
  paredeEhExterna,
  perfilDaAguaNoPlano,
  planoDaAgua,
  rotuloCurto,
  uidDeterministico,
  wallLength,
  type Agua,
  type BlueprintModel as ModeloIfc,
  type Escada,
  type BlueprintModel,
  type Level,
  type Opening,
  type QuantidadeAbertura,
  type QuantidadeAgua,
  type QuantidadeAmbiente,
  type QuantidadeEstrutural,
  type QuantidadeParede,
  type Point,
  type Space,
  type Structural,
  type Quadro,
  type Terminal,
  type TipoDePontoEletrico,
  type TipoDePontoHidraulico,
  type Trecho,
  type StructuralKind,
  type Wall,
  type Parametros,
} from './blueprintKernel';
import { contornoDaSecaoT, secaoTValida } from './blueprintKernel/secaoT';
import { ROTULO_DO_CONDUTOR, agruparPorCondutor, composicaoDaRede, condutoresDoCircuito, drDoCircuito, rotuloDoDPS, rotuloDoDR } from './blueprintKernel';
import { HIPOTESES_PADRAO, preDimensionarCircuito, preDimensionarQuadroCompleto, type HipotesesEletricas } from './blueprintEletricaDimensionamento';
import { rotuloDaFase } from './blueprintFasesEletricas';
import { ROTULO_DO_TIPO_DE_AMBIENTE } from './blueprintDistribuicao';
import {
  giroDaPeca,
  ladoDoEixo,
  medidasDoQuadro,
  medidasDoTerminal,
  parDaLinha,
  segmentosDoEletroduto,
} from './blueprintRede';

// C11 (10/10/2026): o par da linha mora em `blueprintRede` — o IFC, o 3D e a planta usam a mesma conta.
export { parDaLinha };

/**
 * O que este IFC representa, e o que não representa.
 *
 * Escrito para ser lido por quem RECEBE o arquivo, não por quem o gera.
 */
export const COBERTURA_IFC = [
  'CONTÉM: pavimentos (IfcBuildingStorey), paredes (IfcWall — eixo, espessura e altura; com IfcMaterialLayerSetUsage quando a composição em camadas foi declarada; IfcCurtainWall quando marcada como cortina de vidro) e ambientes (IfcSpace — contorno e área).',
  'NÃO CONTÉM brises (P2.20): ficam no quantitativo e no orçamento, não no modelo IFC.',
  'CONTÉM portas e janelas: IfcDoor e IfcWindow, cada uma com o próprio IfcOpeningElement (IfcRelVoidsElement na parede, IfcRelFillsElement no vão). Vão livre sai só como IfcOpeningElement, sem preenchimento. A folha é uma caixa simples na espessura da parede.',
  'CONTÉM estrutura de concreto: IfcColumn (pilar), IfcBeam (viga), IfcSlab (laje), IfcPile (estaca), IfcFooting (bloco de coroamento e viga de fundação).',
  'CONTÉM propriedades e quantidades: Pset_*Common só com o que o desenho sabe derivar (IsExternal, LoadBearing), Pset_OpuraPlanta com a identidade e a procedência de cada elemento, e Qto_*BaseQuantities calculadas pelo mesmo motor da aba Quantitativos.',
  'CUSTO: só quando a exportação foi marcada para incluí-lo. Vem como Pset_OpuraPlanta.Cost (IfcMonetaryMeasure, moeda BRL declarada em IfcMonetaryUnit) e só nos elementos com custo apurado — elemento sem linha de orçamento NÃO ganha a propriedade, porque "não orçado" e "custa zero" são coisas diferentes. Sem a marcação, o arquivo não menciona dinheiro em lugar nenhum.',
  'PISO e FORRO: saem como IfcCovering (.FLOORING. e .CEILING.) por ambiente, ligados a ele por IfcRelCoversSpaces, com a ÁREA em Qto_CoveringBaseQuantities. SEM GEOMETRIA, de propósito: o desenho sabe a área e, sem declaração, NÃO sabe a espessura — inventar uma poria volume de argamassa num arquivo de coordenação. Quando o ambiente DECLAROU as camadas (piso de baixo para cima, forro de cima para baixo), elas saem como IfcMaterialLayerSet associado ao IfcCovering, a espessura total em Qto_CoveringBaseQuantities.Width e o rebaixo do forro em Pset_OpuraAcabamento; o RODAPÉ declarado sai como IfcCovering .SKIRTINGBOARD. com Length (perímetro menos os vãos que chegam ao piso) e Height, e o material associado. Ambiente que declarou "sem rodapé" não emite rodapé. Continua sem sólido: a área e a espessura estão lá para quem quiser extrudar, e o arquivo não afirma uma laje de acabamento que ninguém modelou. NÃO CONTÉM revestimento de parede (CLADDING): dizer quais faces recebem acabamento exigiria uma informação que o desenho não tem.',
  'O GlobalId de cada elemento é ESTÁVEL entre versões publicadas do mesmo estudo: a mesma parede tem o mesmo GUID na revisão seguinte.',
  'CONTÉM telhado: um IfcRoof por pavimento agregando uma IfcSlab .ROOF. por água — sólido inclinado extrudado ao longo da normal do plano —, com Pset_RoofCommon (ProjectedArea e TotalArea), Pset_SlabCommon.PitchAngle e Qto_Roof/SlabBaseQuantities. A área TOTAL é a da superfície inclinada, não a projeção.',
  'CONTÉM escada e rampa: IfcStair e IfcRamp (PredefinedType STRAIGHT_RUN / QUARTER_TURN / HALF_TURN pela contagem de vértices do eixo), com um sólido por degrau (ou por trecho de rampa) — o perfil lateral extrudado pela largura —, Pset_StairCommon (NumberOfRiser, NumberOfTreads, RiserHeight, TreadLength), Pset_RampCommon.RequiredSlope e Qto_Stair/RampBaseQuantities. O número de degraus é o DERIVADO do desnível, o mesmo do desenho. O furo na laje NÃO é IfcOpeningElement: a laje sai inteira e o desconto fica no Qto.',
  'CONTÉM a CLASSIFICAÇÃO do catálogo: IfcClassification nomeando a fonte (SINAPI, salvo indicação), IfcClassificationReference por código distinto e IfcRelAssociatesClassification ligando os elementos que o carregam. Elemento sem código NÃO ganha referência vazia, e a parede com várias camadas aparece na referência de CADA código, porque eleger uma camada principal exigiria um critério que ninguém informou.',
  'GEORREFERÊNCIA: quando o desenho tem lugar informado, saem IfcSite.RefLatitude/RefLongitude/RefElevation e o norte verdadeiro no contexto geométrico. IfcMapConversion + IfcProjectedCRS só saem quando alguém informou a coordenada PROJETADA (leste, norte e o código do CRS) — ela NUNCA é calculada a partir de latitude e longitude, porque a conta depende do fuso e errar o fuso põe o modelo a centenas de quilômetros do lugar com a forma perfeita.',
  'PARÂMETROS PERSONALIZADOS: a peça que os carrega ganha Pset_OpuraPersonalizado com a chave de programa como nome da propriedade (número → IfcReal, sim/não → IfcBoolean, texto → IfcLabel). O nome legível e a unidade são da definição na organização e NÃO viajam.',
  'APROVAÇÃO: quando a revisão foi aprovada no sistema, Pset_OpuraPlanta traz ApprovalStatus, ApprovedBy e ApprovedAt em cada elemento, ao lado do SnapshotHash — é o par (o que foi aprovado, quem aprovou) que vale. Revisão que não passou por aprovação NÃO menciona o assunto: dizer "não aprovado" afirmaria que alguém olhou e recusou.',
  'CONTÉM instalações: cada trecho sai na classe da sua rede (28/09/2026) — IfcPipeSegment ' +
    '.RIGIDSEGMENT. em água fria, água quente e esgoto, IfcCableCarrierSegment .CONDUITSEGMENT. ' +
    'no eletroduto e IfcDuctSegment .RIGIDSEGMENT. no duto —, um cilindro na bitola ' +
    'declarada, ao longo do eixo, com as DUAS COTAS que o desenho tem (é o que distingue ' +
    'a prumada do trecho horizontal e o esgoto com caimento do sem) — e cada ponto como ' +
    'IfcFlowTerminal — e o ponto ELÉTRICO CLASSIFICADO sai na entidade que lhe cabe: ' +
    'IfcLightFixture para iluminação (.USERDEFINED. com o ObjectType dizendo se é teto, ' +
    'arandela ou piso, porque o enum da norma fala de fotometria e o desenho não a sabe) ' +
    'e IfcOutlet para tomadas e dados (.POWEROUTLET. para TUG e TUE, .TELEPHONEOUTLET., ' +
    '.AUDIOVISUALOUTLET. e .DATAOUTLET. para telefone, TV e rede). TUG e TUE são ' +
    'distinção da NBR 5410 e NÃO do enum: a diferença vive no ObjectType. Ponto sem ' +
    'classificação, e ponto de outra disciplina, seguem como IfcFlowTerminal. ' +
    'Um IfcDistributionSystem por disciplina PRESENTE (elétrica, água ' +
    'fria, água quente, esgoto, pluvial, incêndio, mecânica, linha frigorígena, dreno do ar-condicionado) agrupa a rede, e ele atravessa pavimentos: a coluna que ' +
    'desce três andares é UMA rede. As CONEXÕES DERIVADAS dos encontros de trechos (joelho, ' +
    'tê, junção 45°, cruzeta, luva, redução — as mesmas do quantitativo) saem como ' +
    'IfcPipeFitting (.BEND., .JUNCTION., .CONNECTOR., .TRANSITION.) com uma bolsa por boca — no DUTO, ' +
    'IfcDuctFitting com a bolsa retangular do duto retangular; na linha frigorígena a curva NÃO sai (o cobre é ' +
    'curvado, não leva joelho) —, ' +
    'no pavimento do trecho e no sistema da rede; a conexão lançada à mão continua saindo ' +
    'pelo ponto que a representa, e não em dobro. Pset_OpuraInstalacao traz as duas cotas e, ' +
    'no esgoto, a declividade. O comprimento em Qto_PipeSegmentBaseQuantities ' +
    '(Qto_CableCarrierSegment…/Qto_DuctSegment… nas outras redes) é o ' +
    'REAL do caminho em L: o eletroduto com desnível SOBE pela parede e CORRE pela laje ' +
    '(um segmento com dois sólidos), e o comprimento é planta + prumada — nunca a ' +
    'diagonal, que eletroduto embutido não faz. A prumada mede a altura que vence, não zero. ' +
    'As MEDIDAS de quadro e de terminal são as DECLARADAS no desenho. A peça que ninguém ' +
    'mediu sai no padrão — quadro 400 × 300 × 200 mm, terminal 100 mm cúbicos — e ali a ' +
    'caixa é MARCA DE LUGAR, não forma: o desenho sabe onde a peça está e não sabe o ' +
    'modelo dela. Em nenhum dos dois casos ela vira grandeza: quadro e terminal se contam ' +
    'por unidade. A COTA é o CENTRO da peça, não a base, e o quadro NÃO tem rotação — a ' +
    'caixa é girada pelo ângulo declarado (IfcAxis2Placement3D.RefDirection); sem giro ' +
    'declarado ela sai alinhada aos eixos e o arquivo NÃO menciona direção nenhuma. ' +
    'CONTÉM o QUADRO de distribuição, também como marca de lugar: no esquema IFC4 (o ' +
    'padrão) sai IfcFlowController — IfcDistributionBoard, o exato, não existe no IFC4 e os ' +
    'leitores não o leem —; exportado em IFC4X3 (IFC 4.3 ADD2), sai IfcDistributionBoard ' +
    '(.DISTRIBUTIONBOARD., QGBT .SWITCHBOARD.). E os CIRCUITOS (IfcDistributionCircuit), com ' +
    'o quadro, os pontos e os ELETRODUTOS de cada circuito agrupados nele — é o que liga o ' +
    'disjuntor ao que ele protege —, e os CABOS: um IfcCableSegment .CONDUCTORSEGMENT. por ' +
    'tipo (fase, neutro, retorno, terra) e seção de condutor do circuito, SEM geometria (o ' +
    'cabo corre dentro do eletroduto), com o comprimento total em ' +
    'Qto_CableSegmentBaseQuantities — o mesmo do quantitativo. Pset_OpuraEletrica separa pelo ' +
    'SUFIXO: _Declarado/_Declarada é o que o projetista escolheu (tensão, ligação, fase, ' +
    'disjuntor, curva, seção, DPS, Icn); _Calculada é conta do pré-dimensionamento com as ' +
    'hipóteses do estudo (IB, demanda do quadro); _Derivados é o que o motor de fiação deriva ' +
    '(a composição dos condutores). Nenhum deles sai em Pset normativo. Pset_ElectricalDeviceCommon ' +
    '(normativo) só leva FATO: RatedVoltage = a tensão declarada do circuito, e HasProtectiveEarth ' +
    'nas tomadas de uso geral e específico. NÃO CONTÉM registro, nem dimensionamento ' +
    'hidráulico: bitola e cota das redes de água e esgoto são o que alguém desenhou, e ' +
    'não resultado de cálculo de perda de carga.',
  'CONTÉM os muros (kernel 0.104.0): a alvenaria (o muro inteiro, ou a mureta no misto) como IfcWall e a grade como IfcRailing .BALUSTRADE., um sólido por trecho CHEIO (os portões são vãos), na espessura e na altura declaradas, a base na média do terreno das duas pontas do trecho; Qto_WallBaseQuantities.Length/NetSideArea e Pset_OpuraMuro (tipo, altura, mureta, portões). O portão não é peça no arquivo: é o vão.',
  'CONTÉM guarda-corpos e corrimãos (IfcRailing .GUARDRAIL. / .HANDRAIL.): um sólido por trecho da polilinha — 50 mm de espessura, na altura declarada, apoiado no piso do pavimento —, Qto_RailingBaseQuantities.Length (comprimento da polilinha) e Pset_OpuraGuardaCorpo (material, altura, item). A espessura é MARCA DE LUGAR, não perfil: o desenho sabe onde a proteção está e quanto mede, não o desenho do gradil.',
  // ⚠️ E9.3 (01/10/2026): esta linha dizia "NÃO CONTÉM os preventivos" desde a E1 — falsa desde a
  // E7, que passou a emitir extintor, placa, luminária, detecção e alarme (achado 5 do roadmap).
  'CONTÉM a segurança contra incêndio desenhada, no sistema .FIREPROTECTION.: tubulação como IfcPipeSegment; hidrante, mangotinho, registro de recalque e sprinkler como IfcFireSuppressionTerminal (.FIREHYDRANT., .HOSEREEL., .BREECHINGINLET., .SPRINKLER.); extintor e preventivo personalizado como IfcFireSuppressionTerminal .USERDEFINED.; placa de sinalização como IfcFireSuppressionTerminal .USERDEFINED. no IFC4 e IfcSign .PICTORAL. no IFC4X3; luminária de emergência como IfcLightFixture .SECURITYLIGHTING.; detectores como IfcSensor (.SMOKESENSOR., .HEATSENSOR.), chave de fluxo e pressostato como IfcSensor; acionador e avisador como IfcAlarm; central como IfcController; VGA como IfcValve; bombas como IfcPump. O ObjectType leva o tipo do sistema (é por ele que a importação reconhece a peça). Pset_OpuraIncendio separa pelo SUFIXO: _Declarado/_Declarada é o que o projetista informou (fator K, posição do sprinkler, agente, carga e capacidade do extintor, código da placa, autonomia da luminária); _Derivado é a numeração do desenho (H-1, SPK-3); _Calculada é o resultado do cálculo hidráulico com as premissas do estudo (vazão e pressão no bico das peças abertas no cenário de projeto) — só quando o arquivo é gerado com elas. NÃO CONTÉM a planilha de pressões nem a curva da bomba (estão no PDF e no XLSX).',
  // ⚠️ E0.4 do roadmap de climatização (04/10/2026): esta linha dizia "NÃO CONTÉM ar-condicionado nem
  // gás" — falsa desde 20/09 (E11.1/P2.2), quando o duto virou IfcDuctSegment e a condensadora,
  // a evaporadora e o exaustor passaram a sair como equipamento. O teste que a fixava foi corrigido junto.
  // ⚠️ E10.1 do roadmap de climatização (07/10/2026): esta linha dizia "NÃO CONTÉM linha frigorígena, dreno,
  // duto retangular, conexões de duto, terminal de ar classificado" — falsa desde a E3/E7. Corrigida no
  // mesmo commit que passou a emitir as conexões de duto e o Pset da climatização (e o teste que a fixava).
  'CONTÉM a climatização desenhada: o DUTO como IfcDuctSegment .RIGIDSEGMENT. no sistema .AIRCONDITIONING. (a rede SÓ de exaustão — exaustor e nenhum insuflamento — em sistema próprio .VENTILATION.) — redondo (IfcCircleProfileDef) ou RETANGULAR (IfcRectangleProfileDef, a largura deitada) —, e as conexões de duto como IfcDuctFitting; a LINHA FRIGORÍGENA como IfcPipeSegment no sistema .REFRIGERATION. com DOIS sólidos lado a lado (líquido e sucção) e o DRENO como IfcPipeSegment no sistema .DRAINAGE. — o sólido é o ENVELOPE com o isolamento declarado (é o que ocupa lugar), e os diâmetros reais e a espessura vão no Pset; o isolamento declarado também sai como IfcCovering .WRAPPING. ligado ao tubo (IfcRelCoversBldgElements, a espessura em Pset_OpuraIsolamento, sem geometria própria — o envelope já a ocupa); evaporadora e condensadora como IfcUnitaryEquipment (.SPLITSYSTEM., .AIRCONDITIONINGUNIT. na do VRF), derivador do VRF como IfcPipeFitting .JUNCTION., exaustor como IfcFan, bomba de dreno como IfcPump, ponto de dreno como IfcWasteTerminal, terminal de ar como IfcAirTerminal (.DIFFUSER., .GRILLE., .REGISTER., .LOUVRE.), damper como IfcDamper e plenum/caixa como IfcDuctFitting — o ObjectType leva o tipo do sistema (é por ele que a importação reconhece a peça). Pset_OpuraClimatizacao separa pelo SUFIXO: _Declarado/_Declarada é o que o projetista informou (capacidade, vazão, a condensadora do sistema; no trecho, sucção, isolamento e altura do duto); _Derivado é a numeração do desenho (EV-1, CD-2, DF-3); _Calculada é a carga do ambiente e o atende/não atende da evaporadora e a vazão derivada do terminal de ar, com as premissas do estudo — só quando o arquivo é gerado com elas. A reserva de lugar antiga (condensadora/evaporadora/exaustor/casa de máquinas como componente) continua saindo como antes. NÃO CONTÉM gás nem a memória da carga térmica (estão no memorial).',
  'NÃO CONTÉM ARMADURA. Nenhuma barra de aço, estribo ou cobrimento — a estrutura aqui é só a forma do concreto.',
  'CONTÉM tipos de porta e janela: um IfcDoorType/IfcWindowType por ASSINATURA (kind, largura, altura, nome de projeto e item de catálogo), com IfcRelDefinesByType ligando as instâncias — inclusive as SEM nome, agrupadas por medida, como o Revit pensa uma família. O nome do tipo é o de projeto ("P1"); o item de catálogo vai em Pset_OpuraPlanta.ItemCode do tipo.',
  // ⚠️ Esta linha dizia também "nem classificação (IfcClassificationReference)",
  // e passou a MENTIR quando a classificação do catálogo entrou (linha acima).
  // A cobertura é requisito do arquivo: uma negativa falsa aqui vale menos que
  // nenhuma cobertura, porque quem lê confia nela para saber o que NÃO procurar.
  'CONTÉM tipos de parede e de laje (IfcWallType, IfcSlabType): um por MODELO aplicado (13/12/2026), com o nome do modelo e IfcRelDefinesByType ligando as peças dele — como o Revit pensa uma família; o IfcMaterialLayerSet dessas paredes leva o nome do modelo. Peça sem modelo não ganha tipo: agrupar por medida inventaria uma família que ninguém declarou.',
  'Ambientes: o contorno do IfcSpace é o VAZIO entre as faces das paredes (o limite do ambiente, como o Revit exporta o room), com o núcleo e a parede solta como vazios do perfil; a GrossFloorArea é pelo EIXO das paredes; a NetFloorArea é a área útil (a do vazio, ~9% menor). O TIPO do ambiente (BANHEIRO, COZINHA_SERVICO, VARANDA, SALA_DORMITORIO, OUTRO — as classes da NBR 5410) vai no ObjectType do IfcSpace, em Pset_SpaceCommon.Reference e em Pset_OpuraPlanta.SpaceKind/SpaceKindLabel; ambiente sem tipo não recebe nenhum dos três.',
  'Geometria por extrusão simples; canto de parede fechado por avanço, mas peças estruturais se INTERPENETRAM no encontro. O corpo da parede é sólido: o vão vem da relação IfcRelVoidsElement.',
  'Uso pretendido: COORDENAÇÃO geométrica e de identidade. As quantidades são as do estudo preliminar e não substituem projeto executivo.',
];

/**
 * A classe IFC de cada tipo, e o `PredefinedType` dela.
 *
 * ─── POR QUE NÃO `IfcBuildingElementProxy` PARA TODOS ───────────────────────
 *
 * Proxy é o "não sei o que isto é" do IFC. Seria uma linha de código e mataria
 * o propósito do arquivo: quem federa no Revit/Navisworks filtra POR CLASSE —
 * "me dê todos os pilares" — e um modelo de proxies não responde a essa
 * pergunta. Sair com a classe certa é a diferença entre coordenação e um saco
 * de sólidos.
 *
 * `IfcPile` tem UM ATRIBUTO A MAIS que as outras (`ConstructionType`, depois de
 * `PredefinedType`). Emitir 9 atributos nela produz um arquivo que abre em uns
 * leitores e falha em outros — o pior modo de erro possível, porque parece
 * funcionar. Por isso a tabela carrega o `extra`.
 */
const CLASSE_IFC: Record<
  StructuralKind,
  { entidade: string; tipo: string; extra?: string; qto: string; superficie: string; loadBearing: boolean }
> = {
  PILAR: { entidade: 'IFCCOLUMN', tipo: '.COLUMN.', qto: 'Qto_ColumnBaseQuantities', superficie: 'OuterSurfaceArea', loadBearing: true },
  VIGA: { entidade: 'IFCBEAM', tipo: '.BEAM.', qto: 'Qto_BeamBaseQuantities', superficie: 'OuterSurfaceArea', loadBearing: true },
  LAJE: { entidade: 'IFCSLAB', tipo: '.FLOOR.', qto: 'Qto_SlabBaseQuantities', superficie: 'GrossArea', loadBearing: true },
  // BORED = escavada, que é a estaca comum na obra brasileira de porte médio.
  ESTACA: { entidade: 'IFCPILE', tipo: '.BORED.', extra: '$', qto: 'Qto_PileBaseQuantities', superficie: 'GrossSurfaceArea', loadBearing: false },
  BLOCO_COROAMENTO: { entidade: 'IFCFOOTING', tipo: '.PILE_CAP.', qto: 'Qto_FootingBaseQuantities', superficie: 'OuterSurfaceArea', loadBearing: false },
  VIGA_FUNDACAO: { entidade: 'IFCFOOTING', tipo: '.FOOTING_BEAM.', qto: 'Qto_FootingBaseQuantities', superficie: 'OuterSurfaceArea', loadBearing: false },
};

/** `Pset_*Common` por classe — só as que têm `LoadBearing` no schema. */
const PSET_COMMON_ESTRUTURA: Partial<Record<StructuralKind, string>> = {
  PILAR: 'Pset_ColumnCommon',
  VIGA: 'Pset_BeamCommon',
  LAJE: 'Pset_SlabCommon',
};

/**
 * Folga do vão para cada lado da face da parede, em mm.
 *
 * O `IfcOpeningElement` atravessa a parede inteira e um pouco mais: faces
 * exatamente coplanares deixam o booleano do receptor com resíduo (uma película
 * de alvenaria de espessura zero que aparece como ruído no Revit). 10 mm é
 * invisível e resolve.
 */
export const FOLGA_VAO_MM = 10;

/** Identificador global do IFC: 22 caracteres na base 64 própria do formato. */
const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/**
 * GUID determinístico a partir de uma semente — para RELAÇÕES e para o que não
 * tem uid (modelo de teste construído à mão, snapshot sem `studyId`).
 *
 * Aleatório seria mais fácil e estaria errado: reexportar a mesma versão
 * publicada tem que produzir o MESMO arquivo, senão duas exportações do mesmo
 * snapshot ficam impossíveis de comparar — e a comparação é metade do motivo de
 * exportar IFC.
 *
 * ⚠️ Não é a compressão padrão de UUID (o primeiro caractere pode ser qualquer
 * um). Para ELEMENTOS use `ifcGuidDeUid`, que é.
 */
export function ifcGuid(semente: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < semente.length; i++) {
    h1 = Math.imul(h1 ^ semente.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + semente.charCodeAt(i) + i, 0x85ebca6b) >>> 0;
  }
  let saida = '';
  for (let i = 0; i < 22; i++) {
    const misto = (h1 ^ Math.imul(h2, i + 1)) >>> 0;
    saida += B64[(misto >>> (i % 24)) % 64];
    h1 = Math.imul(h1 ^ (misto + i), 0x27d4eb2f) >>> 0;
  }
  return saida;
}

/**
 * A COMPRESSÃO PADRÃO de UUID para `IfcGloballyUniqueId`: 128 bits em 22
 * caracteres, MSB primeiro — 2 bits no primeiro caractere (por isso ele é
 * sempre `0`–`3`) e 6 bits em cada um dos outros 21. É reversível: quem recebe
 * o arquivo recupera o UUID do elemento, que é o mesmo `element_uid` de
 * `blueprint_objects`.
 */
/**
 * O `GlobalId` do `IfcProject` de um estudo — o mesmo que `gerarIfc` emite.
 *
 * Existe exportado porque o BCF precisa dele: o `Header/File` do markup declara
 * a qual modelo a pendência se refere, e o receptor casa os dois por este guid.
 * Recalculá-lo lá seria a segunda verdade de sempre.
 */
export function ifcGuidDoProjeto(studyId: string): string {
  return ifcGuidDeUid(uidDeterministico(`${studyId}:projeto`));
}

export function ifcGuidDeUid(uid: string): string {
  const hex = uid.replace(/-/g, '');
  if (!/^[0-9a-fA-F]{32}$/.test(hex)) {
    throw new Error(`uid fora do formato UUID: ${uid}`);
  }
  let n = BigInt(`0x${hex}`);
  const saida = new Array<string>(22);
  for (let i = 21; i >= 1; i--) {
    saida[i] = B64[Number(n & 63n)];
    n >>= 6n;
  }
  saida[0] = B64[Number(n & 3n)];
  return saida.join('');
}

/**
 * O CAMINHO DE VOLTA: o `GlobalId` de um arquivo de terceiro vira `uid`.
 *
 * ─── POR QUE ISTO DISPENSA UM CAMPO NOVO NO KERNEL ──────────────────────────
 *
 * Guardar a origem de uma parede importada parecia exigir um campo
 * `origemIfc.globalId` no modelo — com a pergunta de sempre sobre entrar ou não
 * no hash. Não exige: `IfcGloballyUniqueId` **é** um UUID de 128 bits
 * comprimido, e `ifcGuidDeUid` já implementa essa compressão padrão. Ela é
 * reversível, então o `uid` do kernel PODE ser o próprio identificador do
 * arquivo, escrito no outro formato.
 *
 * A consequência é o que a interoperabilidade precisa: importa do Revit, mexe
 * aqui, exporta de volta — e o `GlobalId` sai caractere por caractere igual ao
 * que entrou, então o Revit reconhece a MESMA parede em vez de criar outra.
 *
 * ⚠️ Recusa em vez de adivinhar. Um GUID com caractere fora do alfabeto (o `+`
 * e a `/` da base64 comum, por exemplo, que não são os do IFC) ou com tamanho
 * diferente de 22 devolve `null`, e quem chama trata como peça sem identidade
 * de origem. Aceitar "quase" produziria um uid que colide com outro elemento.
 */
export function uidDeIfcGuid(guid: string): string | null {
  if (guid.length !== 22) return null;
  let n = 0n;
  for (let i = 0; i < 22; i++) {
    const v = B64.indexOf(guid[i]);
    if (v < 0) return null;
    // O primeiro caractere carrega só 2 bits — é o que mantém o total em 128.
    if (i === 0 && v > 3) return null;
    n = (n << (i === 0 ? 2n : 6n)) | BigInt(v);
  }
  const hex = n.toString(16).padStart(32, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * `OperationType` de porta pela convenção do canvas.
 *
 * No IFC, "esquerda/direita" é vista OLHANDO NO SENTIDO DO +Y local da porta —
 * o lado para onde ela abre —, com o +X à direita. O placement da folha aqui é
 * montado com +Y = direção da folha (`swingReversed` gira o eixo 180°), então:
 *
 *   • dobradiça em `ini` e folha para +n  → dobradiça no −X → LEFT
 *   • dobradiça em `ini` e folha para −n  → o eixo girou, `ini` fica no +X → RIGHT
 *   • dobradiça em `fim`                  → o inverso de cada linha acima
 *
 * `n = (−uy, ux)` é a normal ESQUERDA do sentido `a → b` — a do canvas — e é o
 * +Y local da parede neste exportador. É o mesmo XOR que o canvas usa para o
 * sentido do arco (`antiHorario = hingeAtStart !== swingReversed`).
 *
 * Porta de CORRER: `swingReversed` diz sobre qual face ela corre, não para onde
 * abre; o eixo não gira, e "esquerda" é a ponta para onde a folha recolhe.
 */
export function operacaoIfcDaAbertura(o: Opening): string {
  // A de correr de duas folhas (0.110.0): 2+ folhas de CORRER = as duas correm — porta dupla de correr.
  if (o.kind === 'sliding' && (o.configuracao?.folhas.filter((f) => f.mecanismo === 'CORRER').length ?? 0) >= 2) return '.DOUBLE_DOOR_SLIDING.';
  if (o.kind === 'sliding') return o.hingeAtStart ? '.SLIDING_TO_LEFT.' : '.SLIDING_TO_RIGHT.';
  return o.hingeAtStart !== o.swingReversed ? '.SINGLE_SWING_LEFT.' : '.SINGLE_SWING_RIGHT.';
}

/**
 * Texto para STEP.
 *
 * ─── STRING DE STEP É ASCII, E NÓS ESCREVÍAMOS UTF-8 CRU ────────────────────
 *
 * Até 07/09/2026 esta função só dobrava a aspa simples e deixava o resto
 * literal — inclusive os bytes UTF-8 de qualquer acento. A ISO 10303-21 não
 * permite: dentro de uma string, tudo fora do ASCII imprimível vai como
 * `\X2\` seguido das unidades UTF-16 em hexadecimal e fechado por `\X0\`.
 *
 * ⚠️ O defeito foi visto num receptor de terceiro: a porta `Porta 900×2100`
 * chegou lá como **`Porta 90`** — ele engasgou no primeiro byte não-ASCII e
 * truncou o resto da string, sem erro nenhum. No arquivo de prova havia **34**
 * strings assim, entre elas o nome do pavimento (`Térreo`) e o material
 * (`Material não especificado`); no modelo real são os nomes de ambiente e as
 * descrições de item de orçamento. O modelo IFC4 de referência que abrimos bem
 * usa `\X2\` **1.526** vezes.
 *
 * A barra invertida também passa a ser dobrada: ela é o caractere de escape do
 * formato, e uma barra crua num nome faria o leitor interpretar o que vem
 * depois como comando.
 */
function s(texto: string): string {
  return `'${escaparParaStep(texto)}'`;
}

/**
 * O MIOLO da string de STEP, sem as aspas em volta.
 *
 * Exportado porque quem procura um trecho de texto DENTRO do arquivo gerado —
 * os testes de cobertura, por exemplo — tem de procurar na mesma moeda. Comparar
 * texto cru com arquivo escapado passaria a falhar sozinho, e a tentação seria
 * afrouxar a asserção em vez de escapar a busca.
 */
export function escaparParaStep(texto: string): string {
  let saida = '';
  let dentroDeEscape = false;
  for (let i = 0; i < texto.length; i++) {
    const codigo = texto.charCodeAt(i);
    if (codigo >= 0x20 && codigo <= 0x7e) {
      // Fechar o bloco antes de voltar ao ASCII: `\X0\` é o que o termina.
      if (dentroDeEscape) {
        saida += '\\X0\\';
        dentroDeEscape = false;
      }
      const caractere = texto[i];
      if (caractere === "'") saida += "''";
      else if (caractere === '\\') saida += '\\\\';
      else saida += caractere;
    } else {
      // Unidades UTF-16 seguidas cabem num bloco só — inclusive o par
      // substituto de um caractere fora do BMP, que assim atravessa inteiro.
      if (!dentroDeEscape) {
        saida += '\\X2\\';
        dentroDeEscape = true;
      }
      saida += codigo.toString(16).toUpperCase().padStart(4, '0');
    }
  }
  if (dentroDeEscape) saida += '\\X0\\';
  return saida;
}

/**
 * Grau decimal → `IfcCompoundPlaneAngleMeasure`: grau, minuto, segundo e
 * milionésimo de segundo.
 *
 * ⚠️ TODOS OS COMPONENTES CARREGAM O SINAL, e é isso que a norma exige. No
 * hemisfério sul e a oeste de Greenwich — que é onde este produto roda — todos
 * os quatro saem negativos. Um leitor que some componentes de sinais mistos põe
 * o modelo do outro lado do equador.
 */
export function grausCompostos(grausDecimais: number): [number, number, number, number] {
  const sinal = grausDecimais < 0 ? -1 : 1;
  const abs = Math.abs(grausDecimais);
  const grau = Math.floor(abs);
  const minutoDecimal = (abs - grau) * 60;
  const minuto = Math.floor(minutoDecimal);
  const segundoDecimal = (minutoDecimal - minuto) * 60;
  const segundo = Math.floor(segundoDecimal);
  // Arredondar aqui, e não truncar: truncar perde até um milionésimo de segundo
  // por conversão, e a ida e volta deixaria de fechar.
  const milionesimos = Math.round((segundoDecimal - segundo) * 1e6);
  // `|| 0` mata o ZERO NEGATIVO: `-1 * 0` é `-0` em JavaScript, e um grau
  // inteiro no hemisfério sul sairia como `[-23,-0,-0,-0]`. No texto do IFC não
  // muda nada, mas comparar componentes em teste ou em outra ferramenta passa a
  // depender de um detalhe de ponto flutuante.
  return [sinal * grau || 0, sinal * minuto || 0, sinal * segundo || 0, sinal * milionesimos || 0];
}

/** O caminho de volta de `grausCompostos` — usado na ida e volta e na leitura. */
export function grausDecimais(composto: number[]): number {
  const [g = 0, m = 0, seg = 0, mi = 0] = composto;
  const sinal = [g, m, seg, mi].some((v) => v < 0) ? -1 : 1;
  return (
    sinal *
    (Math.abs(g) + Math.abs(m) / 60 + Math.abs(seg) / 3600 + Math.abs(mi) / 3.6e9)
  );
}

function n(v: number): string {
  return Number.isInteger(v) ? `${v}.` : v.toFixed(6);
}

/** Valor tipado de um `IfcPropertySingleValue`. */
type ValorIfc =
  | { tipo: 'IFCBOOLEAN'; v: boolean }
  | { tipo: 'IFCLABEL' | 'IFCTEXT' | 'IFCIDENTIFIER'; v: string }
  | { tipo: 'IFCINTEGER'; v: number }
  /** Medidas reais. Área em m², ângulo em RADIANO — as unidades declaradas no projeto. */
  | {
      tipo:
        | 'IFCAREAMEASURE'
        | 'IFCPLANEANGLEMEASURE'
        | 'IFCREAL'
        | 'IFCPOSITIVELENGTHMEASURE'
        /** Valor monetário. A MOEDA não vai no valor — ver `custoPorUid`. */
        | 'IFCMONETARYMEASURE'
        /** E7.1: tensão, em VOLT — a unidade só é declarada quando o arquivo tem elétrica. */
        | 'IFCELECTRICVOLTAGEMEASURE';
      v: number;
    };

/** Uma grandeza de `IfcElementQuantity`. Comprimento em mm; área m²; volume m³. */
type GrandezaIfc = {
  classe: 'IFCQUANTITYLENGTH' | 'IFCQUANTITYAREA' | 'IFCQUANTITYVOLUME' | 'IFCQUANTITYCOUNT';
  nome: string;
  valor: number;
  formula?: string;
};

export interface OpcoesIfc {
  /**
   * O catálogo de onde vêm os `itemCode` — vira o nome da `IfcClassification`.
   *
   * Ausente = `SINAPI`, que é o caso comum. Quem usa base própria diz qual é:
   * chamar de SINAPI um código que não é dela faria quem recebe o arquivo
   * procurar o item na tabela errada.
   */
  fonteDaClassificacao?: string;
  /**
   * O carimbo de aprovação da revisão, quando ela tem um.
   *
   * ⚠️ Ausente = o arquivo NÃO fala de aprovação. Emitir "não aprovado" seria
   * afirmar que alguém olhou e recusou; ausência é ausência.
   */
  aprovacao?: { status: string; aprovadoPor: string | null; aprovadoEm: string | null };
  titulo: string;
  /** `null` = o desenho atual, não publicado (`blueprintRevisao`). */
  revisao: RevisaoExportada;
  hash: string;
  autor?: string;
  data?: Date;
  /**
   * Id do estudo. Com ele, projeto/terreno/edifício ganham GUID estável entre
   * revisões (derivado do estudo, não do hash). Sem ele, caem no hash — e
   * mudam a cada revisão, como antes.
   */
  studyId?: string;
  /** Versão do kernel para o `Pset_OpuraPlanta`. Padrão: a do módulo. */
  kernelVersion?: string;
  /**
   * Valores CALCULADOS por fórmula, por uid (E1.5) — entram no
   * `Pset_OpuraPersonalizado` ao lado dos gravados; em choque de chave, o
   * calculado vence (é a definição da organização falando).
   */
  parametrosCalculadosPorUid?: ReadonlyMap<string, Parametros>;
  /** Chaves de parâmetro NÃO compartilhadas (P2.5): ficam fora do `Pset_OpuraPersonalizado`. */
  chavesPrivadas?: ReadonlySet<string>;
  /**
   * Custo por `uid` de elemento. Ausente = o IFC sai SEM custo nenhum.
   *
   * ─── ⚠️ POR QUE ISTO É OPCIONAL, E POR QUE O PADRÃO É NÃO MANDAR ────────────
   *
   * Um IFC é um arquivo que SAI DA EMPRESA: vai para o calculista, para o
   * cliente, para quem for coordenar o modelo. Embutir custo nele é embutir
   * preço de venda num anexo de e-mail. Pode ser exatamente o que se quer numa
   * coordenação interna, e é um vazamento numa troca com terceiro — e a
   * diferença entre os dois casos não está no código, está em quem vai receber.
   *
   * Por isso quem exporta decide, exportação a exportação, e o padrão é não
   * mandar. Um default que embute preço seria a escolha errada nas duas vezes
   * em que alguém esquecer de olhar.
   *
   * ─── A MOEDA ───────────────────────────────────────────────────────────────
   *
   * `IfcMonetaryMeasure` carrega só o NÚMERO; a moeda é do projeto, declarada em
   * `IfcMonetaryUnit`. O sistema é todo em BRL, e é o que se declara.
   */
  custoPorUid?: ReadonlyMap<string, number>;
  /**
   * LOD (backlog P2): nível de desenvolvimento derivado por elemento
   * (`blueprintLod.lodPorUid`) → `LevelOfDevelopment` no `Pset_OpuraPlanta`.
   * Opcional: quem chama `gerarIfc` sem ele obtém o arquivo de sempre.
   */
  lodPorUid?: ReadonlyMap<string, number>;
  /**
   * E7.1 — O ESQUEMA declarado. `IFC4` (padrão): o arquivo de sempre, e o quadro
   * sai `IfcFlowController`. `IFC4X3` (IFC 4.3 ADD2, ISO 16739-1:2024): o quadro
   * sai `IfcDistributionBoard`, a classe exata — que NÃO existe no IFC4 (o
   * web-ifc a acha e não a lê; medido em 09/09 e de novo em 29/09/2026). O resto
   * do arquivo é o mesmo, e o web-ifc lê todas as linhas nos dois esquemas
   * (`ifcIdaEVoltaProprio.test.ts`).
   */
  esquema?: 'IFC4' | 'IFC4X3';
  /** E7.1: as hipóteses do pré-dimensionamento, para o IB e a demanda CALCULADOS no Pset elétrico. */
  hipotesesEletricas?: HipotesesEletricas;
  /**
   * E9.3 (incêndio): o resultado do cálculo hidráulico por peça aberta no cenário de projeto
   * (`calculoDoEstudo` com as premissas do estudo), para o `_Calculada` do Pset de incêndio.
   * Vem PRONTO de quem gera o arquivo — o cálculo não mora no gerador de IFC.
   */
  resultadosDeIncendio?: ReadonlyMap<string, { vazaoLmin: number; pressaoNoBicoKpa: number; atende: boolean }>;
  /** E10.1 (climatização): o calculado com as premissas do estudo, por peça — a carga do ambiente e o atende da evaporadora, a vazão derivada do terminal de ar. */
  resultadosDeClimatizacao?: ReadonlyMap<string, ResultadoDeClimatizacaoIfc>;
}

interface Ctx {
  emitir: (corpo: string) => string;
  /** GUID por semente + hash — relações e o que não tem identidade. */
  guid: (semente: string) => string;
  /** GUID de ELEMENTO: pelo uid quando há, senão pela semente. */
  guidDe: (uid: string | undefined, semente: string) => string;
  /** GUID de um FILHO do elemento (Pset, Qto): derivado do uid do pai. */
  guidFilho: (uidPai: string | undefined, papel: string, semente: string) => string;
  historico: string;
  dirZ: string;
  dirX: string;
  subContexto: string;
  /** Subcontexto do EIXO da parede — ver o comentário onde ele é criado. */
  subContextoEixo: string;
  /**
   * O `IfcAxis2Placement2D` na origem, para o `Position` dos perfis.
   *
   * ⚠️ `Position` é OPCIONAL no schema IFC4 — e mandar `$` mesmo assim quebra
   * leitores na prática. O `web-ifc` reclama `GetRefArgument() unexpected
   * token type, expected REF` em CADA perfil nosso, e nos dois modelos reais
   * que abrimos bem o `Position` é uma referência em 100% dos casos. O que o
   * schema permite e o que o ecossistema aceita não são a mesma coisa.
   */
  origem2d: string;
  /** E7.1: o esquema declarado — decide a classe do quadro. */
  esquema: 'IFC4' | 'IFC4X3';
}

export function gerarIfc(model: BlueprintModel, o: OpcoesIfc): string {
  const linhas: string[] = [];
  // E9.3: a numeração de incêndio do desenho INTEIRO (H-1, SPK-3) — a mesma das pranchas.
  const numerosDeIncendio = numeracaoDeIncendio(model);
  // E10.1: a numeração de climatização do desenho inteiro (EV-1, CD-1) — o Pset e o religar da importação.
  const numerosDeClimatizacao = numeracaoDeClimatizacao(model);
  let proximo = 1;
  /** Emite uma entidade e devolve a referência `#n`. */
  const emitir = (corpo: string): string => {
    const id = `#${proximo++}`;
    linhas.push(`${id}= ${corpo};`);
    return id;
  };

  const guid = (semente: string) => s(ifcGuid(`${o.hash}:${semente}`));
  const guidDe = (uid: string | undefined, semente: string) =>
    uid ? s(ifcGuidDeUid(uid)) : guid(semente);
  const guidFilho = (uidPai: string | undefined, papel: string, semente: string) =>
    uidPai ? s(ifcGuidDeUid(uidDeterministico(`${uidPai}:${papel}`))) : guid(`${papel}:${semente}`);
  const guidDoEstudo = (papel: string) =>
    o.studyId ? s(ifcGuidDeUid(uidDeterministico(`${o.studyId}:${papel}`))) : guid(papel);
  const data = o.data ?? new Date();
  const kernelVersion = o.kernelVersion ?? KERNEL_VERSION;

  // ── Quantidades: UMA vez, do mesmo motor da aba Quantitativos ─────────────
  const quant = computeQuantities(model, POLITICA_PADRAO, kernelVersion);
  const hipEl = o.hipotesesEletricas ?? HIPOTESES_PADRAO;
  const qParede = new Map(quant.paredes.map((q) => [q.wallId, q]));
  const qAbertura = new Map(quant.aberturas.map((q) => [q.openingId, q]));
  const qEstrutura = new Map(quant.estruturas.map((q) => [q.structuralId, q]));
  const qAmbiente = new Map(quant.ambientes.map((q) => [q.spaceId, q]));
  const qAgua = new Map(quant.telhados.map((q) => [q.aguaId, q]));
  const qTrecho = new Map(quant.trechos.map((q) => [q.trechoId, q]));
  // As conexões DERIVADAS (a manual já sai pelo ponto dela) — E0.3.
  // E10.1: a mudança de direção da LINHA FRIGORÍGENA é cobre curvado (E5.3), não joelho — não sai peça.
  const conexoesIfc = quant.conexoes.filter((c) => c.origem === 'DERIVADA' && (c.ramais?.length ?? 0) > 0 && conexaoViraPeca(c));
  const nivelDoTrecho = new Map((model.trechos ?? []).map((t) => [t.id, t.levelId]));
  // C14: as peças das redes SÓ de exaustão saem no sistema .VENTILATION.
  const daExaustao = idsDaRedeDeExaustao(model);
  const sistemaDe = (id: string, disciplina: string) => (daExaustao.has(id) ? 'MECANICA_VENTILACAO' : disciplina);

  /** Os produtos de cada disciplina, para o `IfcDistributionSystem` no fim. */
  const porSistema = new Map<string, string[]>();
  /** O produto IFC de cada quadro, para o circuito poder incluí-lo. */
  const porQuadro = new Map<string, string>();
  /** Os produtos de cada CIRCUITO — terminais, e o quadro que os alimenta. */
  const porCircuito = new Map<string, string[]>();
  /** Porta/janela emitidas, para os TIPOS depois do laço de pavimentos. */
  const aberturasEmitidas: { produto: string; o: Opening }[] = [];

  // ── Contexto geométrico ───────────────────────────────────────────────────
  const dirZ = emitir('IFCDIRECTION((0.,0.,1.))');
  const dirX = emitir('IFCDIRECTION((1.,0.,0.))');
  const origem = emitir('IFCCARTESIANPOINT((0.,0.,0.))');
  const eixos = emitir(`IFCAXIS2PLACEMENT3D(${origem},${dirZ},${dirX})`);
  // O NORTE VERDADEIRO, quando o desenho sabe onde ele fica.
  //
  // Sem isto, dois modelos georreferenciados se sobrepõem no lugar certo e
  // APONTANDO PARA DIREÇÕES DIFERENTES — e insolação, ventilação e sombra saem
  // todas erradas sem que a planta pareça errada.
  //
  // `rotacaoNorteDeg` é quanto o +Y do desenho está girado no anti-horário em
  // relação ao norte; então o norte, em coordenadas do desenho, é
  // (sen θ, cos θ). Com θ = 0 isso dá (0,1) — o +Y aponta para o norte.
  const geo = model.georreferencia ?? null;
  const thetaRad = ((geo?.rotacaoNorteDeg ?? 0) * Math.PI) / 180;
  const norte =
    geo && geo.rotacaoNorteDeg != null
      ? emitir(`IFCDIRECTION((${n(Math.sin(thetaRad))},${n(Math.cos(thetaRad))}))`)
      : '$';
  const contexto = emitir(
    `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${eixos},${norte})`,
  );
  const subContexto = emitir(
    `IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${contexto},$,.MODEL_VIEW.,$)`,
  );
  /**
   * O subcontexto do EIXO.
   *
   * ⚠️ Ele nasceu de um defeito MEDIDO em 07/09/2026: as nossas paredes saíam só
   * com `Body`, e o NOSSO PRÓPRIO importador — o da Etapa 4 — lia ZERO paredes
   * do nosso próprio arquivo, recusando as quatro com "a parede não tem eixo no
   * arquivo". Nos dois modelos reais que ele lê bem, o eixo está em 191 de 191
   * paredes: é por ele que um receptor reconstrói uma PAREDE, e não um sólido.
   */
  const subContextoEixo = emitir(
    `IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Axis','Model',*,*,*,*,${contexto},$,.GRAPH_VIEW.,$)`,
  );

  // ── Unidades: MILÍMETRO, explícito ────────────────────────────────────────
  const comprimento = emitir('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)');
  const area = emitir('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)');
  const volume = emitir('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)');
  const angulo = emitir('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)');
  // E7.1: o VOLT só entra quando há elétrica — o arquivo de quem não tem continua idêntico byte a byte.
  const temEletrica = (model.circuitos ?? []).length > 0 || (model.terminais ?? []).some((x) => x.disciplina === 'ELETRICA');
  const volt = temEletrica ? emitir('IFCSIUNIT(*,.ELECTRICVOLTAGEUNIT.,$,.VOLT.)') : null;
  // A MOEDA só é declarada quando há custo no arquivo. `IfcMonetaryMeasure`
  // carrega apenas o número; sem esta unidade, um leitor vê "1234" e não tem
  // como saber de que moeda se trata. Declará-la sempre seria afirmar que o
  // arquivo fala de dinheiro mesmo quando não fala.
  const moeda = o.custoPorUid?.size ? emitir("IFCMONETARYUNIT('BRL')") : null;
  const unidades = emitir(
    `IFCUNITASSIGNMENT((${[comprimento, area, volume, angulo, moeda, volt].filter(Boolean).join(',')}))`,
  );

  const pessoa = emitir(`IFCPERSON($,${s(o.autor ?? 'ORCACLOUD')},$,$,$,$,$,$)`);
  const organizacao = emitir(`IFCORGANIZATION($,${s('ORCACLOUD')},$,$,$)`);
  const pessoaOrg = emitir(`IFCPERSONANDORGANIZATION(${pessoa},${organizacao},$)`);
  const aplicacao = emitir(
    `IFCAPPLICATION(${organizacao},${s('2.0')},${s('OPURA Planta Inteligente')},${s('OPURA-PLANTA')})`,
  );
  const historico = emitir(
    `IFCOWNERHISTORY(${pessoaOrg},${aplicacao},$,.ADDED.,$,$,$,${Math.floor(data.getTime() / 1000)})`,
  );

  const origem2d = emitir(`IFCAXIS2PLACEMENT2D(${emitir('IFCCARTESIANPOINT((0.,0.))')},$)`);
  const ctx: Ctx = {
    emitir,
    guid,
    guidDe,
    guidFilho,
    historico,
    dirZ,
    dirX,
    subContexto,
    subContextoEixo,
    origem2d,
    esquema: o.esquema ?? 'IFC4',
  };

  // A COBERTURA VAI NA DESCRIÇÃO DO PROJETO. É o campo que todo visualizador
  // mostra nas propriedades — é onde quem recebe o arquivo vai olhar.
  const projeto = emitir(
    `IFCPROJECT(${guidDoEstudo('projeto')},${historico},${s(`${o.titulo} — ${rotuloDaRevisao(o.revisao)}`)},` +
      `${s(COBERTURA_IFC.join(' '))},$,$,$,(${contexto}),${unidades})`,
  );

  const local = emitir(`IFCLOCALPLACEMENT($,${eixos})`);
  // `RefLatitude`/`RefLongitude` são `IfcCompoundPlaneAngleMeasure` — grau,
  // minuto, segundo e MILIONÉSIMO de segundo, cada um com o próprio sinal.
  // Escrever o grau decimal direto ali seria um número plausível e errado por
  // um fator de 60.
  const refLat = geo ? `(${grausCompostos(geo.latitude).join(',')})` : '$';
  const refLon = geo ? `(${grausCompostos(geo.longitude).join(',')})` : '$';
  const refElev = geo && geo.elevacaoM != null ? n(geo.elevacaoM * 1000) : '$';
  const terreno = emitir(
    `IFCSITE(${guidDoEstudo('terreno')},${historico},${s('Terreno')},$,$,${local},$,$,.ELEMENT.,` +
      `${refLat},${refLon},${refElev},$,$)`,
  );
  const localEdificio = emitir(`IFCLOCALPLACEMENT(${local},${eixos})`);
  const edificio = emitir(
    `IFCBUILDING(${guidDoEstudo('edificio')},${historico},${s(o.titulo)},$,$,${localEdificio},$,$,.ELEMENT.,$,$,$)`,
  );

  emitir(`IFCRELAGGREGATES(${guid('agg-projeto')},${historico},$,$,${projeto},(${terreno}))`);
  emitir(`IFCRELAGGREGATES(${guid('agg-terreno')},${historico},$,$,${terreno},(${edificio}))`);

  /**
   * Que produtos carregam cada código de catálogo.
   *
   * Preenchido junto do `Pset_OpuraPlanta`, que é por onde os códigos já
   * passam — assim não existe um segundo lugar que precise lembrar de
   * classificar, e um elemento novo não nasce sem classificação por
   * esquecimento.
   */
  const produtosPorCodigo = new Map<string, string[]>();

  // PARÂMETROS PERSONALIZADOS (E1.2, kernel 0.33.0): `Pset_OpuraPersonalizado`
  // por peça que os carrega, com a chave de programa como nome da propriedade.
  // Número → IfcReal, sim/não → IfcBoolean, texto → IfcLabel. Sai por uid,
  // então só as famílias com uid entram — as oito do kernel têm.
  const parametrosPorUid = new Map<string, Parametros>();
  for (const lista of [model.walls, model.openings, model.structures ?? [], model.roofs ?? [], model.stairs ?? [], model.trechos ?? [], model.terminais ?? [], model.quadros ?? []]) {
    for (const x of lista as { uid?: string; parametros?: Parametros }[]) {
      if (x.uid && x.parametros && Object.keys(x.parametros).length > 0) parametrosPorUid.set(x.uid, { ...x.parametros });
    }
  }
  // Os calculados (E1.5) por cima dos gravados, quando quem exportou os trouxe.
  for (const [uid, calc] of o.parametrosCalculadosPorUid ?? []) {
    parametrosPorUid.set(uid, { ...(parametrosPorUid.get(uid) ?? {}), ...calc });
  }
  // O filtro `compartilhado` (P2.5): a chave privada não sai, gravada ou calculada.
  if (o.chavesPrivadas && o.chavesPrivadas.size > 0) {
    for (const [uid, p] of [...parametrosPorUid]) {
      const filtrado: Parametros = {};
      for (const k of Object.keys(p)) if (!o.chavesPrivadas.has(k)) filtrado[k] = p[k];
      if (Object.keys(filtrado).length > 0) parametrosPorUid.set(uid, filtrado);
      else parametrosPorUid.delete(uid);
    }
  }
  const psetPersonalizado = (produto: string, uid: string | undefined) => {
    const p = uid ? parametrosPorUid.get(uid) : undefined;
    if (!p) return;
    const props: [string, ValorIfc][] = Object.keys(p)
      .sort()
      .map((k) => {
        const v = p[k];
        if (typeof v === 'number') return [k, { tipo: 'IFCREAL', v }];
        if (typeof v === 'boolean') return [k, { tipo: 'IFCBOOLEAN', v }];
        return [k, { tipo: 'IFCLABEL', v: String(v) }];
      });
    emitirPset(ctx, produto, uid, 'Pset_OpuraPersonalizado', props);
  };

  /** Procedência comum a todo elemento — o `Pset_OpuraPlanta`. */
  const psetOpura = (
    produto: string,
    uid: string | undefined,
    rotulo: string | undefined,
    itemCodes: string[] = [],
    extras: [string, ValorIfc][] = [],
  ) => {
    const props: [string, ValorIfc][] = [...extras];
    if (uid) props.push(['ElementUid', { tipo: 'IFCIDENTIFIER', v: uid }]);
    if (rotulo) props.push(['ElementLabel', { tipo: 'IFCLABEL', v: rotulo }]);
    if (o.studyId) props.push(['StudyId', { tipo: 'IFCIDENTIFIER', v: o.studyId }]);
    props.push(['SnapshotHash', { tipo: 'IFCIDENTIFIER', v: o.hash }]);
    // O desenho atual (não publicado) não tem revisão: sem a propriedade, em vez de um número que não existe.
    if (o.revisao !== null) props.push(['SnapshotRevision', { tipo: 'IFCINTEGER', v: o.revisao }]);
    props.push(['KernelVersion', { tipo: 'IFCLABEL', v: kernelVersion }]);
    props.push(['QuantitiesVersion', { tipo: 'IFCLABEL', v: POLITICA_PADRAO.version }]);
    // O CARIMBO. Vai em todo elemento junto do `SnapshotHash`, de propósito: é o
    // par (o que foi aprovado, quem aprovou) que tem valor. O status sozinho,
    // solto no cabeçalho, não diz sobre QUAL desenho ele fala — e o arquivo
    // circula por gente que não tem acesso ao nosso sistema para conferir.
    if (o.aprovacao) {
      props.push(['ApprovalStatus', { tipo: 'IFCLABEL', v: o.aprovacao.status }]);
      if (o.aprovacao.aprovadoPor) {
        props.push(['ApprovedBy', { tipo: 'IFCLABEL', v: o.aprovacao.aprovadoPor }]);
      }
      if (o.aprovacao.aprovadoEm) {
        props.push(['ApprovedAt', { tipo: 'IFCLABEL', v: o.aprovacao.aprovadoEm }]);
      }
    }
    const codigos = [...new Set(itemCodes.map((c) => c.trim()).filter(Boolean))];
    if (codigos.length) props.push(['ItemCode', { tipo: 'IFCLABEL', v: codigos.join(';') }]);
    for (const codigo of codigos) {
      const lista = produtosPorCodigo.get(codigo);
      if (lista) lista.push(produto);
      else produtosPorCodigo.set(codigo, [produto]);
    }
    // O custo só entra quando quem exportou pediu — ver `custoPorUid`. Elemento
    // sem custo apurado não ganha a propriedade: um `Cost` zerado seria lido
    // como "custa zero", e não como "não foi orçado".
    if (uid) {
      const custo = o.custoPorUid?.get(uid);
      if (custo !== undefined) props.push(['Cost', { tipo: 'IFCMONETARYMEASURE', v: custo }]);
      const lod = o.lodPorUid?.get(uid);
      if (lod !== undefined) props.push(['LevelOfDevelopment', { tipo: 'IFCINTEGER', v: lod }]);
    }
    emitirPset(ctx, produto, uid, 'Pset_OpuraPlanta', props);
    psetPersonalizado(produto, uid);
  };

  // ── Pavimentos ────────────────────────────────────────────────────────────
  const pavimentos: string[] = [];
  const pavimentoDoNivel = new Map<string, string>();
  // MODELOS (13/12/2026): as peças com modelo, para o tipo de cada um no fim (`emitirTiposPorModelo`).
  const pecasComModelo: PecaComModelo[] = [];
  const produtosPorPavimento = new Map<string, string[]>();

  for (const nivel of model.levels) {
    const pontoNivel = emitir(`IFCCARTESIANPOINT((0.,0.,${n(nivel.elevationMm)}))`);
    const eixoNivel = emitir(`IFCAXIS2PLACEMENT3D(${pontoNivel},${dirZ},${dirX})`);
    const localNivel = emitir(`IFCLOCALPLACEMENT(${localEdificio},${eixoNivel})`);
    const pavimento = emitir(
      `IFCBUILDINGSTOREY(${guidDe(nivel.uid, `pav-${nivel.id}`)},${historico},${s(nivel.name)},$,$,` +
        `${localNivel},$,$,.ELEMENT.,${n(nivel.elevationMm)})`,
    );
    pavimentos.push(pavimento);
    pavimentoDoNivel.set(nivel.id, pavimento);
    const produtos: string[] = [];
    produtosPorPavimento.set(nivel.id, produtos);

    // ── Paredes do nível (e as aberturas de cada uma) ───────────────────────
    const paredesDoNivel = model.walls.filter((x) => x.levelId === nivel.id);
    for (const w of paredesDoNivel) {
      const { produto, localParede, avA, comp } = emitirParede(w, ctx, localNivel, paredesDoNivel);
      produtos.push(produto);
      emitirMaterialDaParede(w, produto, ctx);
      if (w.modelo) pecasComModelo.push({ entidade: 'IFCWALLTYPE', predefinido: '.STANDARD.', nome: w.modelo, produto });

      // Pset_WallCommon: só o que se sabe. `IsExternal` derivado dos ambientes;
      // `LoadBearing` só quando há composição declarada (é ela que diz se há
      // camada estrutural). Parede homogênea não afirma nada sobre isso.
      const externa = paredeEhExterna(model, w);
      const props: [string, ValorIfc][] = [];
      if (externa !== null) props.push(['IsExternal', { tipo: 'IFCBOOLEAN', v: externa }]);
      if (w.camadas?.length) {
        props.push([
          'LoadBearing',
          { tipo: 'IFCBOOLEAN', v: w.camadas.some((c) => c.funcao === 'ESTRUTURAL') },
        ]);
      }
      emitirPset(ctx, produto, w.uid, 'Pset_WallCommon', props);
      psetOpura(produto, w.uid, w.uid ? rotuloCurto(w.uid, 'wall') : undefined, (w.camadas ?? []).map((c) => c.itemCode));
      emitirQtoParede(ctx, produto, w, qParede.get(w.id));

      for (const abertura of model.openings.filter((x) => x.wallId === w.id)) {
        const preenchimento = emitirAbertura(abertura, w, { produto, localParede, avA, comp }, ctx, {
          externa,
          quant: qAbertura.get(abertura.id),
          psetOpura,
        });
        if (preenchimento) {
          produtos.push(preenchimento);
          aberturasEmitidas.push({ produto: preenchimento, o: abertura });
        }
      }
    }

    // ── Estrutura do nível ──────────────────────────────────────────────────
    for (const peca of (model.structures ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirEstrutura(peca, ctx, localNivel);
      produtos.push(produto);
      if (peca.kind === 'LAJE' && peca.modelo) pecasComModelo.push({ entidade: 'IFCSLABTYPE', predefinido: '.FLOOR.', nome: peca.modelo, produto });
      const classe = CLASSE_IFC[peca.kind];
      const pset = PSET_COMMON_ESTRUTURA[peca.kind];
      if (pset) emitirPset(ctx, produto, peca.uid, pset, [['LoadBearing', { tipo: 'IFCBOOLEAN', v: classe.loadBearing }]]);
      psetOpura(produto, peca.uid, peca.uid ? rotuloCurto(peca.uid, 'structural') : undefined);
      emitirQtoEstrutura(ctx, produto, peca, qEstrutura.get(peca.id));
    }

    // ── Ambientes do nível ──────────────────────────────────────────────────
    for (const espaco of model.spaces.filter((x) => x.levelId === nivel.id)) {
      // O tipo mora na ETIQUETA (o ambiente é derivado) — ver `SpaceLabel.tipoDeAmbiente`.
      const tipoDeAmbiente =
        (espaco.labelUid && model.labels.find((l) => l.uid === espaco.labelUid)?.tipoDeAmbiente) || null;
      const produto = emitirAmbiente(espaco, nivel.defaultHeightMm, ctx, localNivel, tipoDeAmbiente);
      produtos.push(produto);
      emitirPset(ctx, produto, espaco.labelUid, 'Pset_SpaceCommon', [
        ['IsExternal', { tipo: 'IFCBOOLEAN', v: false }],
        // `Reference` é "a referência do tipo deste espaço no projeto" — é
        // exatamente o que a classe da NBR 5410 é. Só quando declarada.
        ...(tipoDeAmbiente ? ([['Reference', { tipo: 'IFCIDENTIFIER', v: tipoDeAmbiente }]] as [string, ValorIfc][]) : []),
      ]);
      psetOpura(
        produto,
        espaco.labelUid,
        espaco.labelUid ? rotuloCurto(espaco.labelUid, 'label') : undefined,
        [],
        tipoDeAmbiente
          ? [
              ['SpaceKind', { tipo: 'IFCLABEL', v: tipoDeAmbiente }],
              ['SpaceKindLabel', { tipo: 'IFCLABEL', v: ROTULO_DO_TIPO_DE_AMBIENTE[tipoDeAmbiente] }],
            ]
          : [],
      );
      emitirQtoAmbiente(ctx, produto, espaco, nivel.defaultHeightMm, qAmbiente.get(espaco.id));
      emitirRevestimentos(ctx, produto, espaco, qAmbiente.get(espaco.id), psetOpura);
    }

    // ── Escadas e rampas do nível ───────────────────────────────────────────
    for (const escada of (model.stairs ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirEscada(model, escada, ctx, localNivel);
      if (!produto) continue;
      produtos.push(produto);
      psetOpura(produto, escada.uid, escada.uid ? rotuloCurto(escada.uid, 'stair') : undefined);
    }

    // ── Telhado do nível ────────────────────────────────────────────────────
    const aguasDoNivel = (model.roofs ?? []).filter((r) => r.levelId === nivel.id);
    if (aguasDoNivel.length > 0) {
      produtos.push(emitirTelhado(aguasDoNivel, nivel, ctx, localNivel, { qAgua, psetOpura }));
    }

    // ── Instalações do nível ────────────────────────────────────────────────
    for (const t of (model.trechos ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirTrecho(t, ctx, localNivel, nivel.defaultHeightMm);
      produtos.push(produto);
      const sistemaDoTrecho = sistemaDe(t.id, t.disciplina);
      porSistema.set(sistemaDoTrecho, [...(porSistema.get(sistemaDoTrecho) ?? []), produto]);
      psetOpura(produto, t.uid, rotuloCurto(t.uid, 'trecho'));
      const emPlanta = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y);
      emitirPset(ctx, produto, t.uid, 'Pset_OpuraInstalacao', [
        ['Disciplina', { tipo: 'IFCLABEL', v: t.disciplina }],
        ['BitolaMm', { tipo: 'IFCINTEGER', v: t.bitolaMm }],
        ...(materialDoTrecho(t) ? ([['Material', { tipo: 'IFCLABEL', v: materialDoTrecho(t)! }]] as [string, ValorIfc][]) : []),
        ['CotaAMm', { tipo: 'IFCINTEGER', v: t.cotaAMm }],
        ['CotaBMm', { tipo: 'IFCINTEGER', v: t.cotaBMm }],
        ...(t.disciplina === 'ESGOTO' && emPlanta > 0
          ? ([['DeclividadePct', { tipo: 'IFCREAL', v: Math.round((Math.abs(t.cotaBMm - t.cotaAMm) / emPlanta) * 10000) / 100 }]] as [string, ValorIfc][])
          : []),
        ['Sugerido', { tipo: 'IFCBOOLEAN', v: !!t.sugerido }],
      ]);
      if (t.disciplina === 'FRIGORIGENA' || t.disciplina === 'DRENO_AC' || t.disciplina === 'MECANICA') psetDoTrechoDeClimatizacao(ctx, produto, t);
      // C15 (10/10/2026): o ISOLAMENTO como peça — IfcCovering .WRAPPING. que cobre o tubo. Sem
      // geometria própria: o sólido do tubo já é o envelope com o isolamento (é ele que ocupa
      // lugar na coordenação); o covering diz O QUE é aquela casca, e quanto tem.
      if ((t.isolamentoMm ?? 0) > 0) {
        const cobertura = emitir(
          `IFCCOVERING(${guid(`isol-${t.id}`)},${historico},${s(`Isolamento ${t.isolamentoMm} mm`)},$,${s('ISOLAMENTO_TERMICO')},$,$,$,.WRAPPING.)`,
        );
        emitir(`IFCRELCOVERSBLDGELEMENTS(${guid(`rel-isol-${t.id}`)},${historico},$,$,${produto},(${cobertura}))`);
        emitirPset(ctx, cobertura, undefined, 'Pset_OpuraIsolamento', [
          ['EspessuraMm', { tipo: 'IFCINTEGER', v: t.isolamentoMm! }],
          ['Disciplina', { tipo: 'IFCLABEL', v: t.disciplina }],
        ]);
        produtos.push(cobertura);
      }
      // E7.1: o ELETRODUTO entra em cada circuito que passa por ele — o circuito é o sistema dele também.
      if (t.disciplina === 'ELETRICA') {
        for (const cid of t.circuitoIds ?? []) porCircuito.set(cid, [...(porCircuito.get(cid) ?? []), produto]);
      }
      const qt = qTrecho.get(t.id);
      if (qt) {
        emitirQto(ctx, produto, t.uid, classeDoTrecho(t.disciplina).qto, [
          {
            classe: 'IFCQUANTITYLENGTH',
            nome: 'Length',
            valor: qt.comprimentoM * M,
            formula: qt.formula,
          },
        ]);
      }
      if (t.itemCode) {
        produtosPorCodigo.set(t.itemCode, [...(produtosPorCodigo.get(t.itemCode) ?? []), produto]);
      }
    }
    // CONEXÕES DERIVADAS (28/09/2026, E0.3): `IfcPipeFitting` no pavimento do
    // TRECHO (o ramal sob o piso do andar tem o nó no teto do de baixo, mas a
    // peça é do andar), na cota relativa a ele, e no sistema da rede.
    for (const c of conexoesIfc.filter((x) => (x.trechoIds.length > 0 ? nivelDoTrecho.get(x.trechoIds[0]) : x.levelId) === nivel.id)) {
      const elevDaChave = model.levels.find((l) => l.id === c.levelId)?.elevationMm ?? nivel.elevationMm;
      const produto = emitirConexao(c, ctx, localNivel, c.cotaMm + elevDaChave - nivel.elevationMm);
      produtos.push(produto);
      const sistemaDaConexao = c.trechoIds.length > 0 ? sistemaDe(c.trechoIds[0], c.disciplina) : c.disciplina;
      porSistema.set(sistemaDaConexao, [...(porSistema.get(sistemaDaConexao) ?? []), produto]);
      emitirPset(ctx, produto, undefined, 'Pset_OpuraConexao', [
        ['Tipo', { tipo: 'IFCLABEL', v: c.tipo }],
        ['Disciplina', { tipo: 'IFCLABEL', v: c.disciplina }],
        ['BitolaMm', { tipo: 'IFCINTEGER', v: c.bitolaMm }],
        ...(c.paraMm != null ? ([['ParaMm', { tipo: 'IFCINTEGER', v: c.paraMm }]] as [string, ValorIfc][]) : []),
        ['Derivada', { tipo: 'IFCBOOLEAN', v: true }],
      ]);
    }
    // COMPONENTES (E7.1): louça → IfcSanitaryTerminal; o resto → IfcFurniture.
    // FAMÍLIAS ANINHADAS (P2.18): o conjunto-pai não é objeto — saem os filhos, cada um como o que é.
    for (const c of (model.componentes ?? []).filter((x) => x.levelId === nivel.id && !ehConjunto(x.tipoId))) {
      const produto = emitirComponente(c, ctx, localNivel);
      produtos.push(produto);
      psetOpura(produto, c.uid, rotuloCurto(c.uid, 'componente'));
      emitirPset(ctx, produto, c.uid, 'Pset_OpuraComponente', [
        ['TipoId', { tipo: 'IFCLABEL', v: c.tipoId }],
        ['Familia', { tipo: 'IFCLABEL', v: c.familia }],
        ['Sugerido', { tipo: 'IFCBOOLEAN', v: !!c.sugerido }],
      ]);
    }
    // GUARDA-CORPOS (E7.3): IfcRailing, um sólido por trecho.
    for (const g of (model.guardaCorpos ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirGuardaCorpo(g, ctx, localNivel);
      produtos.push(produto);
      psetOpura(produto, g.uid, rotuloCurto(g.uid, 'guardaCorpo'));
      emitirQto(ctx, produto, g.uid, 'Qto_RailingBaseQuantities', [
        { classe: 'IFCQUANTITYLENGTH', nome: 'Length', valor: comprimentoDoGuardaCorpo(g), formula: 'Σ comprimento dos trechos da polilinha' },
      ]);
      emitirPset(ctx, produto, g.uid, 'Pset_OpuraGuardaCorpo', [
        ['Tipo', { tipo: 'IFCLABEL', v: g.tipo }],
        ['Material', { tipo: 'IFCLABEL', v: g.material }],
        ['AlturaMm', { tipo: 'IFCREAL', v: g.alturaMm }],
        ['ItemCode', { tipo: 'IFCLABEL', v: g.itemCode }],
        ['Sugerido', { tipo: 'IFCBOOLEAN', v: !!g.sugerido }],
      ]);
      if (g.itemCode) produtosPorCodigo.set(g.itemCode, [...(produtosPorCodigo.get(g.itemCode) ?? []), produto]);
    }
    for (const m of (model.muros ?? []).filter((x) => x.levelId === nivel.id)) {
      const areas = areasDoMuro(model, m);
      for (const { produto, parte, uid } of emitirMuro(model, m, nivel.elevationMm, ctx, localNivel)) {
        produtos.push(produto);
        psetOpura(produto, uid, rotuloCurto(m.uid, 'muro'));
        emitirQto(ctx, produto, uid, parte === 'ALVENARIA' ? 'Qto_WallBaseQuantities' : 'Qto_RailingBaseQuantities', [
          { classe: 'IFCQUANTITYLENGTH', nome: 'Length', valor: areas.comprimentoCheioM * 1000, formula: 'Σ trechos cheios do percurso (sem os portões)' },
          ...(parte === 'ALVENARIA' ? [{ classe: 'IFCQUANTITYAREA' as const, nome: 'NetSideArea', valor: areas.alvenariaM2, formula: 'Σ trechos cheios × altura da alvenaria' }] : []),
        ]);
        emitirPset(ctx, produto, uid, 'Pset_OpuraMuro', [
          ['Tipo', { tipo: 'IFCLABEL', v: m.tipo }],
          ['AlturaMm', { tipo: 'IFCREAL', v: m.alturaMm }],
          ['EspessuraMm', { tipo: 'IFCREAL', v: m.espessuraMm }],
          ['AlturaDaMuretaMm', { tipo: 'IFCREAL', v: m.alturaDaMuretaMm ?? 0 }],
          ['ComprimentoMm', { tipo: 'IFCREAL', v: Math.round(comprimentoDoMuro(m)) }],
          ['PortoesDePedestre', { tipo: 'IFCINTEGER', v: m.portoes.filter((g) => g.tipo === 'PEDESTRE').length }],
          ['PortoesDeGaragem', { tipo: 'IFCINTEGER', v: m.portoes.filter((g) => g.tipo === 'GARAGEM').length }],
        ]);
      }
    }
    for (const t of (model.terminais ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirTerminal(t, ctx, localNivel);
      if (t.disciplina === 'INCENDIO') psetDeIncendio(ctx, produto, t, numerosDeIncendio.get(t.id)?.numero ?? null, o.resultadosDeIncendio?.get(t.id) ?? null);
      if (t.tipoHidraulico && (TIPOS_DE_CLIMATIZACAO as readonly string[]).includes(t.tipoHidraulico)) {
        psetDeClimatizacao(ctx, produto, t, numerosDeClimatizacao.get(t.id)?.numero ?? null, t.condensadoraId ? (numerosDeClimatizacao.get(t.condensadoraId)?.numero ?? null) : null, o.resultadosDeClimatizacao?.get(t.id) ?? null);
      }
      produtos.push(produto);
      const sistemaDoTerminal = sistemaDe(t.id, t.disciplina);
      porSistema.set(sistemaDoTerminal, [...(porSistema.get(sistemaDoTerminal) ?? []), produto]);
      psetOpura(produto, t.uid, rotuloCurto(t.uid, 'terminal'));
      emitirPset(ctx, produto, t.uid, 'Pset_OpuraInstalacao', [
        ['Disciplina', { tipo: 'IFCLABEL', v: t.disciplina }],
        ['Tipo', { tipo: 'IFCLABEL', v: t.tipo }],
        // A carga DECLARADA. Ausente quando ninguém informou — e ausente é
        // diferente de zero, então a propriedade simplesmente não sai.
        ...(t.potenciaW != null
          ? ([['PotenciaW', { tipo: 'IFCINTEGER', v: t.potenciaW }]] as [string, ValorIfc][])
          : []),
      ]);
      if (t.circuitoId) {
        porCircuito.set(t.circuitoId, [...(porCircuito.get(t.circuitoId) ?? []), produto]);
      }
      // E7.1 — `Pset_ElectricalDeviceCommon` (Pset NORMATIVO do IFC): só o que é
      // FATO. A tensão é a DECLARADA no circuito (ou no quadro dele); a terra é a
      // da tomada de uso geral/específico — o padrão NBR 14136 tem o pino de
      // terra, e o circuito o leva (5410 5.1.2.2.4.2). Sem nada disso, não sai.
      if (t.disciplina === 'ELETRICA') {
        const cir = t.circuitoId ? (model.circuitos ?? []).find((c) => c.id === t.circuitoId) : undefined;
        const tensao = cir?.tensaoV ?? (cir ? (model.quadros ?? []).find((q) => q.id === cir.quadroId)?.tensaoV : null) ?? null;
        const comTerra = t.tipoEletrico === 'TUG' || t.tipoEletrico === 'TUE';
        emitirPset(ctx, produto, t.uid, 'Pset_ElectricalDeviceCommon', [
          ...(tensao != null ? ([['RatedVoltage', { tipo: 'IFCELECTRICVOLTAGEMEASURE', v: tensao }]] as [string, ValorIfc][]) : []),
          ...(comTerra ? ([['HasProtectiveEarth', { tipo: 'IFCBOOLEAN', v: true }]] as [string, ValorIfc][]) : []),
        ]);
      }
      if (t.itemCode) {
        produtosPorCodigo.set(t.itemCode, [...(produtosPorCodigo.get(t.itemCode) ?? []), produto]);
      }
    }

    for (const q of (model.quadros ?? []).filter((x) => x.levelId === nivel.id)) {
      const produto = emitirQuadro(q, ctx, localNivel);
      produtos.push(produto);
      porQuadro.set(q.id, produto);
      porSistema.set('ELETRICA', [...(porSistema.get('ELETRICA') ?? []), produto]);
      psetOpura(produto, q.uid, rotuloCurto(q.uid, 'quadro'));
      // E7.1: o QUADRO também diz o que é — DECLARADO (sufixo) e CALCULADO (sufixo), nunca misturados.
      const pq = preDimensionarQuadroCompleto(model, q.id, hipEl);
      const pai = q.quadroPaiId ? (model.quadros ?? []).find((x) => x.id === q.quadroPaiId) : undefined;
      emitirPset(ctx, produto, q.uid, 'Pset_OpuraEletrica', [
        ['TipoDeQuadro', { tipo: 'IFCLABEL', v: q.tipo ?? 'QD' }],
        ...(q.ligacao ? ([['Ligacao_Declarada', { tipo: 'IFCLABEL', v: q.ligacao }]] as [string, ValorIfc][]) : []),
        ...(q.tensaoV != null ? ([['TensaoV_Declarada', { tipo: 'IFCINTEGER', v: q.tensaoV }]] as [string, ValorIfc][]) : []),
        ...(pai ? ([['QuadroPai', { tipo: 'IFCLABEL', v: pai.nome }]] as [string, ValorIfc][]) : []),
        ...(q.dps ? ([['DPS_Declarado', { tipo: 'IFCLABEL', v: rotuloDoDPS(q.dps) }]] as [string, ValorIfc][]) : []),
        ...(q.icnKa != null ? ([['Icn_kA_Declarada', { tipo: 'IFCREAL', v: q.icnKa }]] as [string, ValorIfc][]) : []),
        ...(pq && pq.sDemandadaVA > 0 ? ([['DemandaVA_Calculada', { tipo: 'IFCREAL', v: Math.round(pq.sDemandadaVA) }]] as [string, ValorIfc][]) : []),
        ...(pq?.ibA != null ? ([['IB_A_Calculada', { tipo: 'IFCREAL', v: Math.round(pq.ibA * 10) / 10 }]] as [string, ValorIfc][]) : []),
      ]);
    }

    if (produtos.length > 0) {
      emitir(
        `IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid(`cont-${nivel.id}`)},${historico},$,$,` +
          `(${produtos.join(',')}),${pavimento})`,
      );
    }
  }

  if (pavimentos.length > 0) {
    emitir(
      `IFCRELAGGREGATES(${guid('agg-edificio')},${historico},$,$,${edificio},(${pavimentos.join(',')}))`,
    );
  }

  // ── OS SISTEMAS ───────────────────────────────────────────────────────────
  //
  // Um `IfcDistributionSystem` por disciplina PRESENTE — e nenhum para as que
  // não têm nada. Um sistema vazio é o mesmo erro do Pset vazio: parece
  // informação, e diz que a disciplina foi projetada quando ela não foi.
  //
  // ⚠️ E o sistema atravessa PAVIMENTOS de propósito: a coluna de esgoto que
  // desce três andares é UMA rede. Um sistema por pavimento a partiria em três,
  // e quem recebe perderia justamente a ligação entre eles.
  for (const [disciplina, membros] of porSistema) {
    if (membros.length === 0) continue;
    const sistema = emitir(
      `IFCDISTRIBUTIONSYSTEM(${guid(`sist-${disciplina}`)},${historico},` +
        `${s(disciplina === 'MECANICA_VENTILACAO' ? 'MECANICA (exaustão)' : disciplina)},$,$,$,${SISTEMA_IFC[disciplina] ?? '$'})`,
    );
    emitir(
      `IFCRELASSIGNSTOGROUP(${guid(`rel-sist-${disciplina}`)},${historico},$,$,` +
        `(${membros.join(',')}),$,${sistema})`,
    );
  }

  // ── OS CIRCUITOS ──────────────────────────────────────────────────────────
  //
  // `IfcDistributionCircuit` é subtipo de `IfcDistributionSystem`: um circuito
  // É um sistema, mais fino. Por isso um ponto pode estar nos DOIS — no sistema
  // ELETRICA do arquivo inteiro e no circuito C1 —, e isso não é duplicação: é
  // a hierarquia que o IFC prevê.
  //
  // ⚠️ O QUADRO entra como membro do circuito, e não numa relação própria. É o
  // que liga o disjuntor ao que ele protege, e sem isso o circuito chegaria do
  // outro lado como um grupo de tomadas sem origem.
  const fiacao = (model.circuitos ?? []).length > 0 ? composicaoDaRede(model) : null;
  const membrosCabo: string[] = [];
  const cabosPorPavimento = new Map<string, string[]>();
  for (const c of model.circuitos ?? []) {
    const membros = [...(porCircuito.get(c.id) ?? [])];
    const quadro = porQuadro.get(c.quadroId);
    if (quadro) membros.push(quadro);
    if (membros.length === 0) continue;

    const circuito = emitir(
      `IFCDISTRIBUTIONCIRCUIT(${guidDe(c.uid, `circuito-${c.id}`)},${historico},` +
        `${s(c.nome)},$,$,$,.ELECTRICAL.)`,
    );
    emitir(
      `IFCRELASSIGNSTOGROUP(${guidDe(uidDeterministico(`${c.uid}:rel`), `rel-cir-${c.id}`)},` +
        `${historico},$,$,(${membros.join(',')}),$,${circuito})`,
    );
    // ⚠️ Os valores são os DECLARADOS. `Pset_OpuraEletrica` e não um Pset
    // normativo: emiti-los sob um nome de norma diria que passaram por
    // dimensionamento, e eles não passaram — somar é registro, decidir é
    // projeto. Propriedade sem valor informado simplesmente não sai.
    emitirPset(ctx, circuito, c.uid, 'Pset_OpuraEletrica', [
      ...(c.tipo ? ([['Tipo', { tipo: 'IFCLABEL', v: c.tipo }]] as [string, ValorIfc][]) : []),
      ...(c.tensaoV != null
        ? ([['TensaoV', { tipo: 'IFCINTEGER', v: c.tensaoV }]] as [string, ValorIfc][])
        : []),
      ...(c.disjuntorA != null
        ? ([['DisjuntorA_Declarado', { tipo: 'IFCINTEGER', v: c.disjuntorA }]] as [
            string,
            ValorIfc,
          ][])
        : []),
      ...(c.secaoMm2 != null
        ? ([['SecaoMm2_Declarada', { tipo: 'IFCREAL', v: c.secaoMm2 }]] as [string, ValorIfc][])
        : []),
      // E7.1 — o resto do que o circuito É. Declarado com sufixo; o que o motor
      // deriva, com "_Calculado"/"_Derivado" — quem recebe sabe quem decidiu.
      ...(c.ligacao ? ([['Ligacao_Declarada', { tipo: 'IFCLABEL', v: c.ligacao }]] as [string, ValorIfc][]) : []),
      ...(rotuloDaFase(c.ligacao, c.fase) && c.ligacao !== 'FFF' ? ([['Fase_Declarada', { tipo: 'IFCLABEL', v: rotuloDaFase(c.ligacao, c.fase) as string }]] as [string, ValorIfc][]) : []),
      ...(c.curva ? ([['Curva_Declarada', { tipo: 'IFCLABEL', v: c.curva }]] as [string, ValorIfc][]) : []),
      ...(c.reserva ? ([['Reserva', { tipo: 'IFCBOOLEAN', v: true }]] as [string, ValorIfc][]) : []),
      ...((() => {
        const dr = drDoCircuito(model, c);
        return dr ? ([['DR', { tipo: 'IFCLABEL', v: `${rotuloDoDR(dr)}${dr.geral ? ' (geral)' : dr.circuitoIds.length > 1 ? ' (grupo)' : ''}` }]] as [string, ValorIfc][]) : [];
      })()),
      ...((() => {
        const pd = preDimensionarCircuito(model, c, hipEl);
        const secao = c.secaoMm2 ?? pd.secaoCalculada?.secaoMm2 ?? null;
        return [
          ...(pd.ibA != null && pd.sVA > 0 ? ([['IB_A_Calculada', { tipo: 'IFCREAL', v: Math.round(pd.ibA * 10) / 10 }]] as [string, ValorIfc][]) : []),
          ['Condutores_Derivados', { tipo: 'IFCLABEL', v: condutoresDoCircuito(c, secao, fiacao).texto }],
        ] as [string, ValorIfc][];
      })()),
    ]);
    // E7.1 — os CABOS: um `IfcCableSegment` por tipo e seção de condutor do
    // circuito (fase, neutro, retorno, terra), com o comprimento total — a MESMA
    // conta do quantitativo (`agruparPorCondutor` sobre os trechos, só o fio
    // deste circuito). Sem geometria: o cabo corre dentro do eletroduto, e o
    // eletroduto já está desenhado; o que se entrega é o metro de fio. Contido no
    // pavimento do quadro, membro do circuito.
    const soDesteCircuito = quant.trechos.map((qt) => ({ ...qt, condutoresPorSecao: qt.condutoresPorSecao.filter((x) => x.circuitoId === c.id) }));
    const quadroDoCircuito = (model.quadros ?? []).find((q) => q.id === c.quadroId);
    for (const cabo of agruparPorCondutor(soDesteCircuito)) {
      if (!(cabo.comprimentoM > 0)) continue;
      const sec = cabo.secaoMm2 != null ? `${String(cabo.secaoMm2).replace('.', ',')} mm²` : 'sem seção';
      const semente = `${c.uid}:cabo:${cabo.tipo}:${cabo.secaoMm2 ?? 'x'}`;
      const produtoCabo = emitir(
        `IFCCABLESEGMENT(${guidDe(uidDeterministico(semente), `cabo-${c.id}-${cabo.tipo}-${cabo.secaoMm2 ?? 'x'}`)},${historico},` +
          `${s(`${c.nome} · ${ROTULO_DO_CONDUTOR[cabo.tipo]} ${sec}`)},$,$,$,$,$,.CONDUCTORSEGMENT.)`,
      );
      emitirPset(ctx, produtoCabo, uidDeterministico(semente), 'Pset_OpuraEletrica', [
        ['Circuito', { tipo: 'IFCLABEL', v: c.nome }],
        ['TipoDeCondutor', { tipo: 'IFCLABEL', v: ROTULO_DO_CONDUTOR[cabo.tipo] }],
        ...(cabo.secaoMm2 != null ? ([['SecaoMm2', { tipo: 'IFCREAL', v: cabo.secaoMm2 }]] as [string, ValorIfc][]) : []),
      ]);
      emitirQto(ctx, produtoCabo, uidDeterministico(semente), 'Qto_CableSegmentBaseQuantities', [
        { classe: 'IFCQUANTITYLENGTH', nome: 'Length', valor: cabo.comprimentoM * M, formula: 'Σ comprimento do eletroduto × condutores deste tipo e seção do circuito' },
      ]);
      membrosCabo.push(produtoCabo);
      const pav = quadroDoCircuito ? pavimentoDoNivel.get(quadroDoCircuito.levelId) : undefined;
      if (pav) cabosPorPavimento.set(pav, [...(cabosPorPavimento.get(pav) ?? []), produtoCabo]);
    }
    if (membrosCabo.length > 0) {
      emitir(
        `IFCRELASSIGNSTOGROUP(${guidDe(uidDeterministico(`${c.uid}:rel-cabos`), `rel-cabos-${c.id}`)},` +
          `${historico},$,$,(${membrosCabo.join(',')}),$,${circuito})`,
      );
      membrosCabo.length = 0;
    }
  }
  for (const [pav, cabos] of cabosPorPavimento) {
    emitir(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid(`cont-cabos-${pav}`)},${historico},${s('Cabos')},$,(${cabos.join(',')}),${pav})`);
  }

  emitirTiposDeEsquadria(aberturasEmitidas, ctx, psetOpura);
  emitirTiposPorModelo(pecasComModelo, ctx);
  emitirClassificacao(ctx, produtosPorCodigo, o.fonteDaClassificacao ?? 'SINAPI');

  // ── A CONVERSÃO PARA O MAPA ───────────────────────────────────────────────
  //
  // ⚠️ SÓ SAI COM COORDENADA PROJETADA E CRS INFORMADOS — nunca calculada a
  // partir de lat/long. A conta depende do fuso e do hemisfério, e errar o fuso
  // põe o modelo a centenas de quilômetros do lugar COM A FORMA PERFEITA, que é
  // pior que não georreferenciar. Quem tem E/N tem porque um topógrafo mediu.
  if (geo?.projetada) {
    const crs = emitir(
      `IFCPROJECTEDCRS(${s(geo.projetada.crs)},$,$,$,$,$,${comprimento})`,
    );
    // `XAxisAbscissa`/`XAxisOrdinate` dizem para onde aponta o +X do desenho
    // dentro do mapa. Com o norte em (sen θ, cos θ) no desenho, a rotação que
    // leva desenho → mapa é de +θ, e o +X vai para (cos θ, sen θ).
    //
    // `Scale` é 0,001 porque o desenho está em MILÍMETRO e o mapa, em metro —
    // é o mesmo fator do `IFCSIUNIT(.MILLI.)` lá em cima, e omiti-lo faria o
    // prédio nascer mil vezes maior no lugar certo.
    emitir(
      `IFCMAPCONVERSION(${contexto},${crs},${n(geo.projetada.lesteM)},${n(geo.projetada.norteM)},` +
        `${geo.elevacaoM != null ? n(geo.elevacaoM) : '0.'},` +
        `${n(Math.cos(thetaRad))},${n(Math.sin(thetaRad))},0.001)`,
    );
  }

  // ── Cabeçalho STEP ────────────────────────────────────────────────────────
  //
  // A cobertura aparece DUAS vezes de propósito: aqui, onde um editor de texto a
  // mostra na primeira tela, e no IfcProject, onde o visualizador a mostra nas
  // propriedades. Quem abre o arquivo de um jeito não vê o outro.
  const carimbo = data.toISOString().replace(/\.\d{3}Z$/, '');
  const cabecalho =
    `ISO-10303-21;\nHEADER;\n` +
    `FILE_DESCRIPTION((${s('ViewDefinition [CoordinationView]')},` +
    `${s(`COBERTURA PARCIAL: ${COBERTURA_IFC.join(' | ')}`)}),${s('2;1')});\n` +
    `FILE_NAME(${s(`${o.titulo} ${sufixoDaRevisao(o.revisao)}`)},${s(carimbo)},(${s(o.autor ?? 'ORCACLOUD')}),` +
    `(${s('ORCACLOUD')}),${s('OPURA Planta Inteligente')},${s('OPURA')},${s(o.hash)});\n` +
    `FILE_SCHEMA((${s(o.esquema ?? 'IFC4')}));\nENDSEC;\nDATA;\n`;

  return `${cabecalho}${linhas.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

/**
 * A CLASSIFICAÇÃO — o código de catálogo saindo como semântica, e não só como
 * texto numa propriedade.
 *
 * ─── POR QUE ISTO NÃO É O `Pset_OpuraPlanta.ItemCode` DE NOVO ───────────────
 *
 * Aquela propriedade é uma etiqueta nossa: quem abre o arquivo lê "ItemCode:
 * 87879" e não sabe de que catálogo é nem o que significa. `IfcClassification`
 * declara a FONTE (SINAPI) e `IfcClassificationReference`, o item dentro dela —
 * é o que faz um Solibri ou um Navisworks conseguir agrupar, filtrar e cruzar
 * com a planilha de orçamento de quem recebe o arquivo.
 *
 * ─── UMA RELAÇÃO POR CÓDIGO, E NÃO POR ELEMENTO ─────────────────────────────
 *
 * `IfcRelAssociatesClassification` tem `RelatedObjects` como conjunto: uma
 * relação carrega todos os elementos que compartilham o código. Num prédio com
 * 800 paredes do mesmo bloco isso é uma linha em vez de 800.
 *
 * ⚠️ NADA VAZIO. Sem código não há referência: uma classificação sem item é
 * pior que ausência, porque parece informação. Mesma regra do Pset vazio.
 *
 * ⚠️ E a parede com camadas tem VÁRIOS códigos — um por camada. Ela aparece em
 * todas as referências que tiver, e não numa "principal": eleger uma exigiria
 * um critério que ninguém informou.
 */
function emitirClassificacao(
  ctx: Ctx,
  produtosPorCodigo: Map<string, string[]>,
  fonte: string,
): void {
  if (produtosPorCodigo.size === 0) return;
  const { emitir, guid, historico } = ctx;

  const classificacao = emitir(
    `IFCCLASSIFICATION(${s('ORCACLOUD')},$,$,${s(fonte)},$,$,$)`,
  );

  // Ordenado para o arquivo ser byte a byte igual entre duas exportações da
  // mesma versão — a comparação é metade do motivo de exportar IFC.
  for (const codigo of [...produtosPorCodigo.keys()].sort()) {
    const produtos = [...new Set(produtosPorCodigo.get(codigo))];
    const referencia = emitir(
      `IFCCLASSIFICATIONREFERENCE($,${s(codigo)},${s(codigo)},${classificacao},$,$)`,
    );
    emitir(
      `IFCRELASSOCIATESCLASSIFICATION(${guid(`class-${fonte}-${codigo}`)},${historico},$,$,` +
        `(${produtos.join(',')}),${referencia})`,
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Propriedades e quantidades
// ─────────────────────────────────────────────────────────────────────────────

function valorIfc(v: ValorIfc): string {
  switch (v.tipo) {
    case 'IFCBOOLEAN':
      return `IFCBOOLEAN(${v.v ? '.T.' : '.F.'})`;
    case 'IFCINTEGER':
      return `IFCINTEGER(${Math.trunc(v.v)})`;
    case 'IFCAREAMEASURE':
    case 'IFCPLANEANGLEMEASURE':
    case 'IFCREAL':
    case 'IFCPOSITIVELENGTHMEASURE':
    case 'IFCMONETARYMEASURE':
    case 'IFCELECTRICVOLTAGEMEASURE':
      return `${v.tipo}(${n(v.v)})`;
    default:
      return `${v.tipo}(${s(v.v)})`;
  }
}

/**
 * E9.3 — `Pset_OpuraIncendio`: o que o projetista DECLAROU (sufixo _Declarado/_Declarada), a
 * numeração do desenho (_Derivado) e, quando o arquivo vem com as premissas do estudo, o
 * resultado do cálculo hidráulico da peça aberta no cenário de projeto (_Calculada). O que
 * ninguém informou não sai (ausente ≠ zero).
 */
function psetDeIncendio(ctx: Ctx, produto: string, t: Terminal, numero: string | null, calc: { vazaoLmin: number; pressaoNoBicoKpa: number; atende: boolean } | null): void {
  const p: [string, ValorIfc][] = [];
  if (numero) p.push(['Numero_Derivado', { tipo: 'IFCLABEL', v: numero }]);
  if (t.fatorK != null) p.push(['FatorK_Declarado', { tipo: 'IFCREAL', v: t.fatorK }]);
  if (t.posicaoSprinkler) p.push(['PosicaoSprinkler_Declarada', { tipo: 'IFCLABEL', v: t.posicaoSprinkler }]);
  if (t.agenteExtintor) p.push(['AgenteExtintor_Declarado', { tipo: 'IFCLABEL', v: t.agenteExtintor }]);
  if (t.cargaExtintorKg != null) p.push(['CargaExtintorKg_Declarada', { tipo: 'IFCREAL', v: t.cargaExtintorKg }]);
  if (t.capacidadeExtintora) p.push(['CapacidadeExtintora_Declarada', { tipo: 'IFCLABEL', v: t.capacidadeExtintora }]);
  if (t.codigoPlaca) p.push(['CodigoPlaca_Declarado', { tipo: 'IFCLABEL', v: t.codigoPlaca }]);
  if (t.autonomiaMin != null) p.push(['AutonomiaMin_Declarada', { tipo: 'IFCREAL', v: t.autonomiaMin }]);
  if (calc) {
    p.push(['VazaoLmin_Calculada', { tipo: 'IFCREAL', v: Math.round(calc.vazaoLmin * 10) / 10 }]);
    p.push(['PressaoNoBicoKpa_Calculada', { tipo: 'IFCREAL', v: Math.round(calc.pressaoNoBicoKpa * 10) / 10 }]);
    p.push(['Atende_Calculada', { tipo: 'IFCBOOLEAN', v: calc.atende }]);
  }
  emitirPset(ctx, produto, t.uid, 'Pset_OpuraIncendio', p);
}

/** E10.1 — o que o export de climatização recebe de fora (como o incêndio): o calculado com as premissas do estudo. */
export interface ResultadoDeClimatizacaoIfc {
  cargaDoAmbienteBtuH?: number;
  atende?: boolean;
  vazaoM3h?: number;
}

/**
 * E10.1 — `Pset_OpuraClimatizacao` da PEÇA: o declarado (capacidade, vazão, a condensadora
 * do sistema pelo NÚMERO dela — é por ele que a importação religa o sistema), o número do
 * desenho e o calculado com as premissas (só quando o arquivo vem com elas). Ausente ≠ zero.
 */
function psetDeClimatizacao(ctx: Ctx, produto: string, t: Terminal, numero: string | null, numeroDaCondensadora: string | null, calc: ResultadoDeClimatizacaoIfc | null): void {
  const p: [string, ValorIfc][] = [];
  if (numero) p.push(['Numero_Derivado', { tipo: 'IFCLABEL', v: numero }]);
  if (t.capacidadeBtuH != null) p.push(['CapacidadeBtuH_Declarada', { tipo: 'IFCINTEGER', v: t.capacidadeBtuH }]);
  if (t.vazaoM3h != null) p.push(['VazaoM3h_Declarada', { tipo: 'IFCREAL', v: t.vazaoM3h }]);
  if (numeroDaCondensadora) p.push(['Condensadora_Declarada', { tipo: 'IFCLABEL', v: numeroDaCondensadora }]);
  if (calc?.cargaDoAmbienteBtuH != null) p.push(['CargaDoAmbienteBtuH_Calculada', { tipo: 'IFCINTEGER', v: Math.round(calc.cargaDoAmbienteBtuH) }]);
  if (calc?.atende != null) p.push(['Atende_Calculada', { tipo: 'IFCBOOLEAN', v: calc.atende }]);
  if (calc?.vazaoM3h != null) p.push(['VazaoM3h_Calculada', { tipo: 'IFCREAL', v: Math.round(calc.vazaoM3h) }]);
  emitirPset(ctx, produto, t.uid, 'Pset_OpuraClimatizacao', p);
}

/** E10.1 — `Pset_OpuraClimatizacao` do TRECHO: a sucção, o isolamento e a altura do duto declarados. */
function psetDoTrechoDeClimatizacao(ctx: Ctx, produto: string, t: Trecho): void {
  const p: [string, ValorIfc][] = [];
  if (t.bitolaSuccaoMm != null) p.push(['BitolaSuccaoMm_Declarada', { tipo: 'IFCINTEGER', v: t.bitolaSuccaoMm }]);
  if (t.isolamentoMm != null) p.push(['IsolamentoMm_Declarado', { tipo: 'IFCINTEGER', v: t.isolamentoMm }]);
  if (t.alturaDutoMm != null) p.push(['AlturaDutoMm_Declarada', { tipo: 'IFCINTEGER', v: t.alturaDutoMm }]);
  emitirPset(ctx, produto, t.uid, 'Pset_OpuraClimatizacao', p);
}

/**
 * `IfcPropertySet` + `IfcRelDefinesByProperties`. NUNCA vazio: `HasProperties`
 * é SET [1:?] no schema, e um Pset sem propriedade é arquivo inválido — quando
 * não há o que afirmar, não se emite nada.
 */
function emitirPset(
  ctx: Ctx,
  produto: string,
  uidPai: string | undefined,
  nome: string,
  props: [string, ValorIfc][],
): void {
  if (props.length === 0) return;
  const { emitir, guidFilho, historico } = ctx;
  const refs = props.map(([nomeProp, v]) =>
    emitir(`IFCPROPERTYSINGLEVALUE(${s(nomeProp)},$,${valorIfc(v)},$)`),
  );
  const pset = emitir(
    `IFCPROPERTYSET(${guidFilho(uidPai, nome, produto)},${historico},${s(nome)},$,(${refs.join(',')}))`,
  );
  emitir(
    `IFCRELDEFINESBYPROPERTIES(${guidFilho(uidPai, `rel-${nome}`, produto)},${historico},$,$,(${produto}),${pset})`,
  );
}

/** `IfcElementQuantity` + relação. Grandeza não finita é descartada, não zerada. */
function emitirQto(
  ctx: Ctx,
  produto: string,
  uidPai: string | undefined,
  nome: string,
  grandezas: GrandezaIfc[],
): void {
  const validas = grandezas.filter((g) => Number.isFinite(g.valor));
  if (validas.length === 0) return;
  const { emitir, guidFilho, historico } = ctx;
  const refs = validas.map((g) =>
    emitir(`${g.classe}(${s(g.nome)},$,$,${n(g.valor)},${g.formula ? s(g.formula) : '$'})`),
  );
  const qto = emitir(
    `IFCELEMENTQUANTITY(${guidFilho(uidPai, nome, produto)},${historico},${s(nome)},$,$,(${refs.join(',')}))`,
  );
  emitir(
    `IFCRELDEFINESBYPROPERTIES(${guidFilho(uidPai, `rel-${nome}`, produto)},${historico},$,$,(${produto}),${qto})`,
  );
}

const M = 1000;

function emitirQtoParede(ctx: Ctx, produto: string, w: Wall, q: QuantidadeParede | undefined): void {
  if (!q) return;
  emitirQto(ctx, produto, w.uid, 'Qto_WallBaseQuantities', [
    // quant-1.33.0: o comprimento REAL (corpo recortado nas junções) — o ramo de um T termina na face da hospedeira.
    // O eixo de ponta a ponta continua no desenho (a geometria do IfcWall), não na quantidade.
    { classe: 'IFCQUANTITYLENGTH', nome: 'Length', valor: q.comprimentoM * M },
    { classe: 'IFCQUANTITYLENGTH', nome: 'Width', valor: w.thicknessMm },
    { classe: 'IFCQUANTITYLENGTH', nome: 'Height', valor: w.heightMm },
    { classe: 'IFCQUANTITYAREA', nome: 'GrossSideArea', valor: q.areaFaceBrutaM2 },
    { classe: 'IFCQUANTITYAREA', nome: 'NetSideArea', valor: q.areaFaceLiquidaM2 },
    { classe: 'IFCQUANTITYVOLUME', nome: 'GrossVolume', valor: q.areaFaceBrutaM2 * q.espessuraM },
    { classe: 'IFCQUANTITYVOLUME', nome: 'NetVolume', valor: q.volumeM3 },
  ]);
}

function emitirQtoAbertura(ctx: Ctx, produto: string, o: Opening, q: QuantidadeAbertura | undefined): void {
  emitirQto(ctx, produto, o.uid, o.kind === 'window' ? 'Qto_WindowBaseQuantities' : 'Qto_DoorBaseQuantities', [
    { classe: 'IFCQUANTITYLENGTH', nome: 'Width', valor: o.widthMm },
    { classe: 'IFCQUANTITYLENGTH', nome: 'Height', valor: o.heightMm },
    { classe: 'IFCQUANTITYAREA', nome: 'Area', valor: q?.areaM2 ?? (o.widthMm * o.heightMm) / (M * M) },
  ]);
}

function emitirQtoEstrutura(ctx: Ctx, produto: string, peca: Structural, q: QuantidadeEstrutural | undefined): void {
  if (!q) return;
  const classe = CLASSE_IFC[peca.kind];
  const forma = FORMA_ESTRUTURAL[peca.kind];
  const grandezas: GrandezaIfc[] = [];
  if (forma === 'AREA') {
    grandezas.push({ classe: 'IFCQUANTITYLENGTH', nome: 'Depth', valor: peca.alturaMm });
    grandezas.push({ classe: 'IFCQUANTITYAREA', nome: 'GrossArea', valor: q.areaPlantaM2 });
  } else {
    // Viga/baldrame: comprimento do eixo. Pilar/estaca/bloco: a extensão
    // vertical — é o que `Length` significa em Column/Pile.
    grandezas.push({
      classe: 'IFCQUANTITYLENGTH',
      nome: 'Length',
      valor: forma === 'LINHA' ? q.comprimentoM * M : peca.alturaMm,
    });
    grandezas.push({ classe: 'IFCQUANTITYAREA', nome: classe.superficie, valor: q.areaFormaM2 });
  }
  grandezas.push(
    { classe: 'IFCQUANTITYVOLUME', nome: 'GrossVolume', valor: q.volumeConcretoM3 + q.volumeCedidoM3, formula: q.formula },
    { classe: 'IFCQUANTITYVOLUME', nome: 'NetVolume', valor: q.volumeConcretoM3, formula: q.formula },
  );
  emitirQto(ctx, produto, peca.uid, classe.qto, grandezas);
}

function emitirQtoAmbiente(
  ctx: Ctx,
  produto: string,
  espaco: Space,
  peDireitoMm: number,
  q: QuantidadeAmbiente | undefined,
): void {
  if (!q) return;
  emitirQto(ctx, produto, espaco.labelUid, 'Qto_SpaceBaseQuantities', [
    { classe: 'IFCQUANTITYLENGTH', nome: 'Height', valor: peDireitoMm },
    { classe: 'IFCQUANTITYLENGTH', nome: 'GrossPerimeter', valor: q.perimetroEixoM * M },
    // EIXO × PISO — a distinção que decide o orçamento (ver `quantities.ts`).
    { classe: 'IFCQUANTITYAREA', nome: 'GrossFloorArea', valor: q.areaEixoM2 },
    { classe: 'IFCQUANTITYAREA', nome: 'NetFloorArea', valor: q.areaPisoM2, formula: q.formulaAreaPiso },
  ]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Elementos
// ─────────────────────────────────────────────────────────────────────────────

/**
 * ESCADA E RAMPA: `IfcStair` ou `IfcRamp`, com um sólido por FATIA.
 *
 * ─── O SÓLIDO É O PERFIL LATERAL, EXTRUDADO PELA LARGURA ────────────────────
 *
 * Cada fatia (`fatiasDaEscada`) é um prisma convexo: no degrau, um retângulo
 * de lado; na rampa, um trapézio. Esse perfil é desenhado no plano vertical
 * que contém o eixo e extrudado pela largura. É a única forma que serve às duas
 * sem caso especial — uma extrusão VERTICAL do retângulo em planta desenharia
 * um degrau plano onde a rampa sobe.
 *
 * ─── A BASE DO PLACEMENT, E O SINAL DA NORMAL ───────────────────────────────
 *
 * `Axis` (Z local, direção da extrusão) é a normal DIREITA do trecho, e a
 * origem fica na borda ESQUERDA: o sólido cresce da esquerda para a direita e
 * cobre a largura. `RefDirection` (X local) é a direção do trecho. O IFC deriva
 * o Y local como `Axis × RefDirection`, e com a normal direita esse produto
 * aponta PARA CIMA — com a esquerda apontaria para baixo e o perfil sairia
 * enterrado. É a mesma armadilha do `eixoX` do telhado, do outro lado.
 *
 * ─── O FURO NA LAJE NÃO É `IfcOpeningElement` ───────────────────────────────
 *
 * Seria o caminho "certo" do IFC, mas a laje deste kernel é uma `IfcSlab`
 * emitida por `emitirEstrutura`, que não sabe da escada, e o furo é derivado
 * (pode mudar sem ninguém tocar na laje). O desconto vai no Qto da laje, que é
 * onde o número importa; a geometria da laje sai inteira, e a cobertura diz.
 *
 * Devolve `null` quando a escada não tem fatia (percurso degenerado): melhor
 * nenhum produto do que um `IfcStair` sem representação.
 */
function emitirEscada(model: ModeloIfc, e: Escada, ctx: Ctx, localNivel: string): string | null {
  const { emitir, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  const fatias = fatiasDaEscada(model, e);
  if (fatias.length === 0) return null;
  const med = medirEscada(model, e);
  const rampa = e.tipo === 'RAMPA';

  const solidos: string[] = [];
  let volumeMm3 = 0;
  for (const f of fatias) {
    // Direção do trecho: dos cantos de partida (0 e 3) aos de chegada (1 e 2).
    const p0 = f.cantos[0];
    const p1 = f.cantos[1];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const comp = Math.hypot(dx, dy);
    if (comp === 0) continue;
    const dir = { x: dx / comp, y: dy / comp };
    // Normal DIREITA (ver o cabeçalho). `cantos[0]` é a borda esquerda.
    const nrm = { x: dir.y, y: -dir.x };
    const largura = Math.hypot(f.cantos[3].x - p0.x, f.cantos[3].y - p0.y);
    if (largura === 0) continue;

    const xs = f.cantos.map((c) => (c.x - p0.x) * dir.x + (c.y - p0.y) * dir.y);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const cotaA = f.cotasMm[0];
    const cotaB = f.cotasMm[1];
    if (xMax - xMin <= 0) continue;

    // Perfil lateral (x ao longo do trecho, y para cima), em mm.
    const perfil = [
      { x: xMin, y: 0 },
      { x: xMax, y: 0 },
      { x: xMax, y: cotaB },
      { x: xMin, y: cotaA },
    ];
    volumeMm3 += ((xMax - xMin) * (cotaA + cotaB)) / 2 * largura;

    const pontos = perfil.map((q) => emitir(`IFCCARTESIANPOINT((${n(q.x)},${n(q.y)}))`));
    const contorno = emitir(`IFCPOLYLINE((${pontos.join(',')},${pontos[0]}))`);
    const perfilDef = emitir(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${contorno})`);
    // A escada de acesso (0.103.0) começa na calçada, abaixo do piso quando ela está abaixo.
    const origem = emitir(`IFCCARTESIANPOINT((${n(p0.x)},${n(p0.y)},${n(baseDaEscadaMm(model, e))}))`);
    const eixoZ = emitir(`IFCDIRECTION((${n(nrm.x)},${n(nrm.y)},0.))`);
    const eixoX = emitir(`IFCDIRECTION((${n(dir.x)},${n(dir.y)},0.))`);
    const placement = emitir(`IFCAXIS2PLACEMENT3D(${origem},${eixoZ},${eixoX})`);
    // A `Position` do sólido É o placement do trecho. Vários sólidos numa
    // mesma representação têm de estar no sistema do PRODUTO, e é a Position
    // de cada um que os leva para lá — ao contrário do telhado, que tem um
    // sólido por produto e põe o placement no IfcLocalPlacement.
    const solido = emitir(`IFCEXTRUDEDAREASOLID(${perfilDef},${placement},${dirZ},${n(largura)})`);
    solidos.push(solido);
  }
  if (solidos.length === 0) return null;

  const forma = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solidos.join(',')}))`);
  const pds = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const eixo = emitir(`IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},${dirZ},${dirX})`);
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixo})`);

  // O tipo pela CONTAGEM de vértices do eixo, como a forma da escada no kernel.
  const voltas = e.pontos.length - 2;
  const tipo =
    voltas <= 0
      ? rampa ? '.STRAIGHT_RUN_RAMP.' : '.STRAIGHT_RUN_STAIR.'
      : voltas === 1
        ? rampa ? '.QUARTER_TURN_RAMP.' : '.QUARTER_TURN_STAIR.'
        : voltas === 2
          ? rampa ? '.HALF_TURN_RAMP.' : '.HALF_TURN_STAIR.'
          : '.NOTDEFINED.';
  const nome = e.rotulo || (rampa ? 'Rampa' : `Escada ${med.degraus} degraus`);
  const rotulo = e.uid ? rotuloCurto(e.uid, 'stair') : undefined;
  // 9 atributos no IFC4, os mesmos de IfcSlab.
  const produto = emitir(
    `${rampa ? 'IFCRAMP' : 'IFCSTAIR'}(${guidDe(e.uid, `escada-${e.id}`)},${historico},${s(nome)},$,$,` +
      `${local},${pds},${rotulo ? s(rotulo) : '$'},${tipo})`,
  );

  if (rampa) {
    // `RequiredSlope` é a propriedade padrão de inclinação da rampa. Num estudo
    // preliminar a inclinação desenhada É a de projeto, então é ela que vai.
    emitirPset(ctx, produto, e.uid, 'Pset_RampCommon', [
      ['IsExternal', { tipo: 'IFCBOOLEAN', v: false }],
      ['RequiredSlope', { tipo: 'IFCPLANEANGLEMEASURE', v: Math.atan(med.inclinacaoPct / 100) }],
    ]);
    emitirQto(ctx, produto, e.uid, 'Qto_RampBaseQuantities', [
      { classe: 'IFCQUANTITYLENGTH', nome: 'Length', valor: med.comprimentoInclinadoMm },
      { classe: 'IFCQUANTITYLENGTH', nome: 'Width', valor: e.larguraMm },
      { classe: 'IFCQUANTITYAREA', nome: 'GrossArea', valor: med.areaPlantaMm2 / 1_000_000 },
      { classe: 'IFCQUANTITYAREA', nome: 'NetArea', valor: med.areaPlantaMm2 / 1_000_000 },
      { classe: 'IFCQUANTITYVOLUME', nome: 'GrossVolume', valor: volumeMm3 / 1e9 },
      { classe: 'IFCQUANTITYVOLUME', nome: 'NetVolume', valor: volumeMm3 / 1e9 },
    ]);
  } else {
    emitirPset(ctx, produto, e.uid, 'Pset_StairCommon', [
      ['IsExternal', { tipo: 'IFCBOOLEAN', v: false }],
      ['NumberOfRiser', { tipo: 'IFCINTEGER', v: med.degraus }],
      ['NumberOfTreads', { tipo: 'IFCINTEGER', v: Math.max(0, med.degraus - 1) }],
      ['RiserHeight', { tipo: 'IFCPOSITIVELENGTHMEASURE', v: med.espelhoMm }],
      ['TreadLength', { tipo: 'IFCPOSITIVELENGTHMEASURE', v: med.pisoMm }],
    ]);
    emitirQto(ctx, produto, e.uid, 'Qto_StairBaseQuantities', [
      { classe: 'IFCQUANTITYLENGTH', nome: 'Length', valor: med.comprimentoInclinadoMm },
      { classe: 'IFCQUANTITYVOLUME', nome: 'GrossVolume', valor: volumeMm3 / 1e9 },
      { classe: 'IFCQUANTITYVOLUME', nome: 'NetVolume', valor: volumeMm3 / 1e9 },
    ]);
  }
  return produto;
}

/**
 * TELHADO: um `IfcRoof` por pavimento, agregando uma `IfcSlab` `.ROOF.` por água.
 *
 * ─── POR QUE ROOF + SLABS, E NÃO UMA SLAB SOLTA POR ÁGUA ────────────────────
 *
 * É a forma que o IFC tem para "telhado": `IfcRoof` é o AGREGADO (o que se
 * seleciona como "o telhado" no Revit, o que recebe `Pset_RoofCommon` com a
 * área total), e cada água é uma `IfcSlab` com `PredefinedType = .ROOF.` dentro
 * dele. Slabs soltas seriam quatro lajes inclinadas sem nada dizendo que formam
 * uma cobertura — e o receptor filtra POR CLASSE.
 *
 * ─── O SÓLIDO É O PERFIL NO PLANO, EXTRUDADO PELA NORMAL ────────────────────
 *
 * `perfilDaAguaNoPlano` dá a forma VERDADEIRA da água (sem encurtamento), e o
 * placement a põe de pé: `Axis = normal do plano`, `RefDirection = eixoX`. O IFC
 * deriva o Y local como `Axis × RefDirection`, que com esses dois vetores cai
 * exatamente na direção de subida da rampa — é a razão de `eixoX` existir em
 * `PlanoDaAgua`. A origem é a primeira ponta do beiral, na cota do beiral,
 * DESCIDA de uma espessura ao longo da normal: assim a face de CIMA do sólido é
 * o plano da água, que é o que o desenho define.
 *
 * O `IfcRoof` fica no pavimento (`IfcRelContainedInSpatialStructure`); as slabs
 * NÃO — elas estão agregadas ao roof, e contê-las também as duplicaria na
 * árvore espacial de todo visualizador.
 */
function emitirTelhado(
  aguas: Agua[],
  nivel: Level,
  ctx: Ctx,
  localNivel: string,
  extras: {
    qAgua: Map<string, QuantidadeAgua>;
    psetOpura: (produto: string, uid: string | undefined, rotulo: string | undefined) => void;
  },
): string {
  const { emitir, guid, guidDe, guidFilho, historico, dirZ, dirX, subContexto } = ctx;

  const lajes: string[] = [];
  let projetadaM2 = 0;
  let realM2 = 0;

  for (const r of aguas) {
    const plano = planoDaAgua(r);
    const nrm = normalDaAgua(r);
    const med = extras.qAgua.get(r.id) ?? medirAgua(r);
    projetadaM2 += med.areaProjetadaM2;
    realM2 += med.areaRealM2;

    const perfil = perfilDaAguaNoPlano(r);
    const pontos = perfil.map((p) => emitir(`IFCCARTESIANPOINT((${n(p.x)},${n(p.y)}))`));
    const contorno = emitir(`IFCPOLYLINE((${pontos.join(',')},${pontos[0]}))`);
    const perfilDef = emitir(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${contorno})`);

    const o = plano.origem;
    const origem = emitir(
      `IFCCARTESIANPOINT((${n(o.x - nrm.x * r.espessuraMm)},${n(o.y - nrm.y * r.espessuraMm)},${n(r.baseMm - nrm.z * r.espessuraMm)}))`,
    );
    const eixoZ = emitir(`IFCDIRECTION((${n(nrm.x)},${n(nrm.y)},${n(nrm.z)}))`);
    const eixoX = emitir(`IFCDIRECTION((${n(plano.eixoX.x)},${n(plano.eixoX.y)},0.))`);
    const placement = emitir(`IFCAXIS2PLACEMENT3D(${origem},${eixoZ},${eixoX})`);
    const eixoPerfil = emitir(
      `IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},${dirZ},${dirX})`,
    );
    const solido = emitir(`IFCEXTRUDEDAREASOLID(${perfilDef},${eixoPerfil},${dirZ},${n(r.espessuraMm)})`);
    const forma = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solido}))`);
    const pds = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
    const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${placement})`);

    const rotulo = r.uid ? rotuloCurto(r.uid, 'roof') : undefined;
    // 9 atributos no IFC4; `.ROOF.` é o PredefinedType que diz "isto é cobertura".
    const laje = emitir(
      `IFCSLAB(${guidDe(r.uid, `agua-${r.id}`)},${historico},${s(`Água ${r.inclinacaoPct}%`)},$,$,` +
        `${local},${pds},${rotulo ? s(rotulo) : '$'},.ROOF.)`,
    );
    lajes.push(laje);

    // PitchAngle em RADIANO — a unidade de ângulo declarada no projeto.
    emitirPset(ctx, laje, r.uid, 'Pset_SlabCommon', [
      ['IsExternal', { tipo: 'IFCBOOLEAN', v: true }],
      ['PitchAngle', { tipo: 'IFCPLANEANGLEMEASURE', v: Math.atan(plano.tg) }],
    ]);
    extras.psetOpura(laje, r.uid, rotulo);
    emitirQto(ctx, laje, r.uid, 'Qto_SlabBaseQuantities', [
      { classe: 'IFCQUANTITYLENGTH', nome: 'Depth', valor: r.espessuraMm },
      { classe: 'IFCQUANTITYLENGTH', nome: 'Perimeter', valor: med.comprimentoBeiralM * 1000 * 0 + perimetroMm(r) },
      // ÁREA REAL, não projetada: é a superfície da laje inclinada.
      { classe: 'IFCQUANTITYAREA', nome: 'GrossArea', valor: med.areaRealM2, formula: med.formula },
      { classe: 'IFCQUANTITYAREA', nome: 'NetArea', valor: med.areaRealM2 },
      { classe: 'IFCQUANTITYVOLUME', nome: 'GrossVolume', valor: (med.areaRealM2 * r.espessuraMm) / 1000 },
      { classe: 'IFCQUANTITYVOLUME', nome: 'NetVolume', valor: (med.areaRealM2 * r.espessuraMm) / 1000 },
    ]);
  }

  // O tipo do telhado só quando é inequívoco: uma água plana é FLAT, uma água só
  // inclinada é SHED. Com duas ou mais, não se adivinha (duas águas podem ser
  // GABLE ou duas SHED separadas) — NOTDEFINED é honesto.
  const tipo =
    aguas.length === 1
      ? aguas[0].inclinacaoPct === 0
        ? '.FLAT_ROOF.'
        : '.SHED_ROOF.'
      : '.NOTDEFINED.';

  const eixoTelhado = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},${dirZ},${dirX})`,
  );
  const localTelhado = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixoTelhado})`);
  const telhado = emitir(
    `IFCROOF(${guidFilho(nivel.uid, 'telhado', `telhado-${nivel.id}`)},${historico},` +
      `${s(`Telhado — ${nivel.name}`)},$,$,${localTelhado},$,$,${tipo})`,
  );
  emitir(`IFCRELAGGREGATES(${guid(`agg-telhado-${nivel.id}`)},${historico},$,$,${telhado},(${lajes.join(',')}))`);

  // As DUAS áreas no Pset padrão — o IFC tem campo para cada uma, e é aqui que
  // quem recebe vê que 24 m² de planta são 25 de telha.
  emitirPset(ctx, telhado, undefined, 'Pset_RoofCommon', [
    ['IsExternal', { tipo: 'IFCBOOLEAN', v: true }],
    ['ProjectedArea', { tipo: 'IFCAREAMEASURE', v: projetadaM2 }],
    ['TotalArea', { tipo: 'IFCAREAMEASURE', v: realM2 }],
  ]);
  emitirQto(ctx, telhado, undefined, 'Qto_RoofBaseQuantities', [
    { classe: 'IFCQUANTITYAREA', nome: 'GrossArea', valor: realM2 },
    { classe: 'IFCQUANTITYAREA', nome: 'NetArea', valor: realM2 },
    { classe: 'IFCQUANTITYAREA', nome: 'ProjectedArea', valor: projetadaM2 },
  ]);

  return telhado;
}

/** Perímetro do polígono da água em planta, em mm. */
function perimetroMm(r: Agua): number {
  let total = 0;
  for (let i = 0; i < r.pontos.length; i++) {
    const a = r.pontos[i];
    const b = r.pontos[(i + 1) % r.pontos.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

/**
 * Parede como sólido extrudado a partir do eixo.
 *
 * `IfcWallStandardCase` exigiria um eixo material com camadas declaradas; sem
 * material, o correto é `IfcWall` mesmo. Declarar StandardCase sem a camada
 * seria dizer ao receptor que existe uma composição construtiva que não existe.
 *
 * ─── O CANTO ────────────────────────────────────────────────────────────────
 *
 * O comprimento do perfil NÃO é `wallLength`. A parede vai de eixo a eixo, mas
 * o CORPO precisa avançar além do vértice para fechar a junção — senão o canto
 * chega ao Revit com um entalhe de meia espessura na face externa. O avanço é
 * `extensaoDeCanto`, a régua do kernel, a MESMA da planta baixa e do PDF.
 *
 * Como o `IFCRECTANGLEPROFILEDEF` é CENTRADO, esticar as duas pontas por
 * valores diferentes desloca o centro: ele deixa de ser o meio do eixo e passa
 * a ser o meio do trecho estendido. Sem esse deslocamento a parede sai com o
 * comprimento certo e a posição errada — pior que o defeito original.
 *
 * ─── O CORPO É SÓLIDO, COM PORTA E TUDO ─────────────────────────────────────
 *
 * O vão NÃO é furado aqui. O IFC representa abertura como `IfcOpeningElement`
 * ligado por `IfcRelVoidsElement`, e é o receptor quem subtrai — é isso que
 * permite ao Revit mover a porta sem reconstruir a parede. Furar o sólido e
 * AINDA emitir o vão subtrairia duas vezes.
 *
 * Devolve também o placement e o avanço `avA`: é a partir deles que a abertura
 * se posiciona no sistema local da parede.
 */
function emitirParede(
  w: Wall,
  ctx: Ctx,
  localNivel: string,
  /** Vizinhança para o avanço de canto — só o MESMO pavimento (ver abaixo). */
  paredesDoNivel: Wall[],
): { produto: string; localParede: string; avA: number; comp: number } {
  const { emitir, guidDe, historico, dirZ, dirX, subContexto } = ctx;

  // Recorte por nível porque `extensaoDeCanto`/`isFreeWallEnd` comparam
  // coordenada e não `levelId`: uma parede do pavimento de cima, no mesmo
  // vértice, viraria vizinha e daria avanço numa ponta livre.
  const avA = extensaoDeCanto(paredesDoNivel, w, 'a');
  const avB = extensaoDeCanto(paredesDoNivel, w, 'b');
  const comp = wallLength(w) + avA + avB;

  // Perfil retangular centrado, extrudado ao longo do eixo da parede.
  const perfil = emitir(
    `IFCRECTANGLEPROFILEDEF(.AREA.,$,${ctx.origem2d},${n(comp)},${n(w.thicknessMm)})`,
  );

  const angulo = Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
  // O centro anda `(avB − avA)/2` ao longo do versor do eixo: com avanços
  // iguais ele fica onde estava, e com um só (ponta livre do outro lado) ele
  // acompanha metade do que a parede cresceu.
  const desloc = (avB - avA) / 2;
  const meioX = (w.a.x + w.b.x) / 2 + Math.cos(angulo) * desloc;
  const meioY = (w.a.y + w.b.y) / 2 + Math.sin(angulo) * desloc;

  const direcao = emitir(
    `IFCDIRECTION((${n(Math.cos(angulo))},${n(Math.sin(angulo))},0.))`,
  );
  const centro = emitir(`IFCCARTESIANPOINT((${n(meioX)},${n(meioY)},0.))`);
  const eixoParede = emitir(`IFCAXIS2PLACEMENT3D(${centro},${dirZ},${direcao})`);
  const eixoPerfil = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},${dirZ},${dirX})`,
  );

  const solido = emitir(
    `IFCEXTRUDEDAREASOLID(${perfil},${eixoPerfil},${dirZ},${n(w.heightMm)})`,
  );
  const forma = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solido}))`);

  // ── O EIXO ────────────────────────────────────────────────────────────────
  //
  // No sistema local da parede o corpo vai de `−comp/2` a `+comp/2` em x, e as
  // pontas do eixo VERDADEIRO ficam recuadas dos avanços de mitra: `a` em
  // `−comp/2 + avA`, `b` em `+comp/2 − avB`.
  //
  // ⚠️ Sai o eixo de a→b, e NÃO o vão do corpo. Emitir o corpo faria a parede
  // chegar ao receptor mais longa do que é — pelo tanto que ela cresceu para
  // fechar o canto —, e comprimento é o que vira quantitativo do outro lado.
  const eixoA = emitir(`IFCCARTESIANPOINT((${n(-comp / 2 + avA)},0.))`);
  const eixoB = emitir(`IFCCARTESIANPOINT((${n(comp / 2 - avB)},0.))`);
  const linhaDoEixo = emitir(`IFCPOLYLINE((${eixoA},${eixoB}))`);
  const formaEixo = emitir(
    `IFCSHAPEREPRESENTATION(${ctx.subContextoEixo},'Axis','Curve2D',(${linhaDoEixo}))`,
  );

  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${formaEixo},${forma}))`);
  const localParede = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixoParede})`);

  // `Tag` recebe o rótulo curto (P-1A2B): é o que a lista do visualizador mostra
  // e o que o painel de propriedades da planta exibe — o mesmo nome nos dois.
  const tag = w.uid ? s(rotuloCurto(w.uid, 'wall')) : '$';

  const produto = emitir(
    // CORTINA DE VIDRO (P2.20): a pele de vidro é IfcCurtainWall, com a mesma
    // geometria (o volume é o do plano dos montantes). O brise não sai no IFC.
    (w.cortina ? `IFCCURTAINWALL(` : `IFCWALL(`) +
      `${guidDe(w.uid, `par-${w.id}`)},${historico},` +
      `${s(
        w.cortina
          ? `Cortina de ${w.cortina.painel.toLowerCase()} · módulo ${w.cortina.moduloMm} mm`
          : w.camadas?.length
            ? `Parede ${w.thicknessMm} mm (${w.camadas.length} camadas)`
            : `Parede ${w.thicknessMm} mm`,
      )},$,$,` +
      `${localParede},${produtoForma},${tag},.NOTDEFINED.)`,
  );

  return { produto, localParede, avA, comp };
}

/**
 * Abertura: o VÃO (`IfcOpeningElement` + `IfcRelVoidsElement`) e, quando há
 * esquadria, a FOLHA (`IfcDoor`/`IfcWindow` + `IfcRelFillsElement`).
 *
 * ─── ONDE FICA O VÃO ────────────────────────────────────────────────────────
 *
 * Tudo no sistema LOCAL da parede: origem no centro do trecho ESTENDIDO, +X ao
 * longo do eixo `a → b`, +Y = normal esquerda, +Z para cima. A ponta `a` está
 * em `x = −comp/2 + avA` (o avanço de canto empurrou o centro), e `offsetMm` é
 * medido a partir dela. Errar isto por `avA` põe a porta 75 mm fora do lugar em
 * TODA parede de canto — e o desenho da planta não mostra, porque a planta
 * desenha o vão pelo eixo, sem avanço.
 *
 * O vão é uma caixa `largura × (espessura + 2·folga) × altura` a partir do
 * peitoril. Vai fora de `IfcRelContainedInSpatialStructure`: vão não é produto
 * do pavimento, é subtração de um produto.
 *
 * ─── A FOLHA ────────────────────────────────────────────────────────────────
 *
 * Caixa `largura × espessura × altura`, no mesmo lugar do vão. A espessura é a
 * da parede porque é o que o modelo SABE — inventar 45 mm de folha declararia
 * uma posição de batente que ninguém desenhou. O placement da folha gira 180°
 * quando a porta abre para o lado `−n` (`swingReversed`), para que o +Y local
 * dela seja SEMPRE o lado para onde abre — é a convenção que dá sentido ao
 * `OperationType` (ver `operacaoIfcDaAbertura`).
 *
 * `passage` (vão livre) é só o vão: não há esquadria a preencher, e emitir uma
 * `IfcDoor` ali poria no orçamento do receptor uma porta que não se compra.
 */
function emitirAbertura(
  o: Opening,
  w: Wall,
  parede: { produto: string; localParede: string; avA: number; comp: number },
  ctx: Ctx,
  extras: {
    externa: boolean | null;
    quant: QuantidadeAbertura | undefined;
    psetOpura: (produto: string, uid: string | undefined, rotulo: string | undefined) => void;
  },
): string | null {
  const { emitir, guid, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  const nome = nomeDaAbertura(o);
  const rotulo = o.uid ? rotuloCurto(o.uid, 'opening') : undefined;

  // ── O vão ─────────────────────────────────────────────────────────────────
  const xVao = -parede.comp / 2 + parede.avA + o.offsetMm + o.widthMm / 2;
  const pontoVao = emitir(`IFCCARTESIANPOINT((${n(xVao)},0.,${n(o.sillMm)}))`);
  const eixoVao = emitir(`IFCAXIS2PLACEMENT3D(${pontoVao},${dirZ},${dirX})`);
  const localVao = emitir(`IFCLOCALPLACEMENT(${parede.localParede},${eixoVao})`);

  const perfilVao = emitir(
    `IFCRECTANGLEPROFILEDEF(.AREA.,$,${ctx.origem2d},${n(o.widthMm)},${n(w.thicknessMm + 2 * FOLGA_VAO_MM)})`,
  );
  const eixoPerfilVao = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},${dirZ},${dirX})`,
  );
  const solidoVao = emitir(`IFCEXTRUDEDAREASOLID(${perfilVao},${eixoPerfilVao},${dirZ},${n(o.heightMm)})`);
  const formaVao = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solidoVao}))`);
  const pdsVao = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${formaVao}))`);

  // 9 atributos no IFC4 (o último é `PredefinedType`).
  const vao = emitir(
    `IFCOPENINGELEMENT(${ctx.guidFilho(o.uid, 'vao', `vao-${o.id}`)},${historico},${s(`Vão — ${nome}`)},$,$,` +
      `${localVao},${pdsVao},$,.OPENING.)`,
  );
  emitir(`IFCRELVOIDSELEMENT(${guid(`voids-${o.uid ?? o.id}`)},${historico},$,$,${parede.produto},${vao})`);

  if (o.kind === 'passage') return null;

  // ── A folha ───────────────────────────────────────────────────────────────
  const gira = o.kind !== 'sliding' && o.swingReversed;
  const dirFolha = gira ? emitir('IFCDIRECTION((-1.,0.,0.))') : dirX;
  const eixoFolha = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},${dirZ},${dirFolha})`,
  );
  const localFolha = emitir(`IFCLOCALPLACEMENT(${localVao},${eixoFolha})`);

  const perfilFolha = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ctx.origem2d},${n(o.widthMm)},${n(w.thicknessMm)})`);
  const eixoPerfilFolha = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},${dirZ},${dirX})`,
  );
  const solidoFolha = emitir(
    `IFCEXTRUDEDAREASOLID(${perfilFolha},${eixoPerfilFolha},${dirZ},${n(o.heightMm)})`,
  );
  const formaFolha = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solidoFolha}))`);
  const pdsFolha = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${formaFolha}))`);
  const tag = rotulo ? s(rotulo) : '$';

  // IfcDoor e IfcWindow: 13 atributos no IFC4 (…, Tag, OverallHeight,
  // OverallWidth, PredefinedType, OperationType|PartitioningType, UserDefined…).
  const produto =
    o.kind === 'window'
      ? emitir(
          `IFCWINDOW(${guidDe(o.uid, `abr-${o.id}`)},${historico},${s(`${nome} ${o.widthMm}×${o.heightMm}`)},$,$,` +
            `${localFolha},${pdsFolha},${tag},${n(o.heightMm)},${n(o.widthMm)},.WINDOW.,.NOTDEFINED.,$)`,
        )
      : emitir(
          `IFCDOOR(${guidDe(o.uid, `abr-${o.id}`)},${historico},${s(`${nome} ${o.widthMm}×${o.heightMm}`)},$,$,` +
            `${localFolha},${pdsFolha},${tag},${n(o.heightMm)},${n(o.widthMm)},.DOOR.,${operacaoIfcDaAbertura(o)},$)`,
        );
  emitir(`IFCRELFILLSELEMENT(${guid(`fills-${o.uid ?? o.id}`)},${historico},$,$,${vao},${produto})`);

  // Pset_DoorCommon / Pset_WindowCommon: `IsExternal` herdado da parede, quando
  // a parede sabe.
  if (extras.externa !== null) {
    emitirPset(ctx, produto, o.uid, o.kind === 'window' ? 'Pset_WindowCommon' : 'Pset_DoorCommon', [
      ['IsExternal', { tipo: 'IFCBOOLEAN', v: extras.externa }],
    ]);
  }
  extras.psetOpura(produto, o.uid, rotulo);
  emitirQtoAbertura(ctx, produto, o, extras.quant);

  return produto;
}

/**
 * TIPOS DE ESQUADRIA: um `IfcDoorType`/`IfcWindowType` por ASSINATURA, com
 * `IfcRelDefinesByType` ligando as instâncias.
 *
 * ─── POR QUE PARA TODAS, E NÃO SÓ PARA AS NOMEADAS ──────────────────────────
 *
 * O receptor filtra por tipo. Um arquivo em que metade das portas tem tipo e a
 * outra metade não é pior do que um sem tipo nenhum: quem seleciona "P1" acha
 * oito e não sabe que faltam quatro. Duas portas 80×210 sem nome formam o tipo
 * "Porta 800×2100" — é assim que o Revit pensa uma família.
 *
 * ─── O GUID DO TIPO É DA ASSINATURA, NÃO DE UMA INSTÂNCIA ───────────────────
 *
 * Derivado de `studyId + assinatura`: estável entre revisões enquanto o tipo
 * existir, e o MESMO tipo mesmo que a primeira porta dele seja apagada. Um GUID
 * tirado do uid da primeira instância mudaria de identidade quando ela saísse.
 *
 * Sem representação própria (`RepresentationMaps = $`): a geometria mora nas
 * instâncias, que é o caso normal de tipo derivado de desenho.
 */
function emitirTiposDeEsquadria(
  aberturas: { produto: string; o: Opening }[],
  ctx: Ctx,
  psetOpura: (produto: string, uid: string | undefined, rotulo: string | undefined, itemCodes?: string[]) => void,
): void {
  const { emitir, guid, historico } = ctx;
  const grupos = new Map<string, { o: Opening; produtos: string[] }>();
  for (const { produto, o } of aberturas) {
    const chave = assinaturaDaEsquadria(o);
    const g = grupos.get(chave);
    if (g) g.produtos.push(produto);
    else grupos.set(chave, { o, produtos: [produto] });
  }

  // Ordem determinística: a assinatura, não a ordem de emissão das paredes.
  for (const [chave, g] of [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const o = g.o;
    const nome = nomeDaEsquadria(o);
    const janela = o.kind === 'window';
    const item = o.esquadria?.itemCode ?? '';
    // 13 atributos no IFC4, nas duas classes. `PredefinedType` DOOR/WINDOW;
    // `OperationType`/`PartitioningType` NOTDEFINED — o tipo agrupa por
    // medida e item, e a mão da porta é da INSTÂNCIA (`IfcDoor.OperationType`).
    const tipo = emitir(
      `${janela ? 'IFCWINDOWTYPE' : 'IFCDOORTYPE'}(${guid(`tipo-esquadria:${chave}`)},${historico},${s(nome)},` +
        `${o.esquadria?.descricao ? s(o.esquadria.descricao) : '$'},$,$,$,${item ? s(item) : '$'},$,` +
        `${janela ? '.WINDOW.' : '.DOOR.'},.NOTDEFINED.,.F.,$)`,
    );
    // 6 atributos: quem é definido pelo tipo.
    emitir(
      `IFCRELDEFINESBYTYPE(${guid(`deftipo:${chave}`)},${historico},$,$,(${g.produtos.join(',')}),${tipo})`,
    );
    psetOpura(tipo, undefined, nome, item ? [item] : []);
  }
}

interface PecaComModelo {
  entidade: 'IFCWALLTYPE' | 'IFCSLABTYPE';
  predefinido: '.STANDARD.' | '.FLOOR.';
  nome: string;
  produto: string;
}

/**
 * O MODELO VIRA O TIPO (13/12/2026, modelos de parede): um `IfcWallType`/`IfcSlabType` por (entidade, nome do modelo),
 * ligado às peças por `IfcRelDefinesByType`. O GUID sai do NOME (estável entre revisões enquanto o modelo existir), e
 * a ordem é a do nome — não a de emissão. 10 atributos nas duas classes, no IFC2X3 e no IFC4; sem representação
 * própria (a geometria mora nas instâncias).
 */
function emitirTiposPorModelo(pecas: readonly PecaComModelo[], ctx: Ctx): void {
  const { emitir, guid, historico } = ctx;
  const grupos = new Map<string, { p: PecaComModelo; produtos: string[] }>();
  for (const p of pecas) {
    const chave = `${p.entidade}:${p.nome}`;
    const g = grupos.get(chave);
    if (g) g.produtos.push(p.produto);
    else grupos.set(chave, { p, produtos: [p.produto] });
  }
  for (const [chave, { p, produtos }] of [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const tipo = emitir(`${p.entidade}(${guid(`tipo-modelo:${chave}`)},${historico},${s(p.nome)},$,$,$,$,$,$,${p.predefinido})`);
    emitir(`IFCRELDEFINESBYTYPE(${guid(`deftipo-modelo:${chave}`)},${historico},$,$,(${produtos.join(',')}),${tipo})`);
  }
}

/**
 * A COMPOSIÇÃO da parede, na forma que o IFC tem para isso.
 *
 * ─── O SÓLIDO NÃO MUDA ──────────────────────────────────────────────────────
 *
 * A tentação é emitir um `IfcExtrudedAreaSolid` por camada. Seria errado duas
 * vezes: o IFC já tem uma representação própria para parede multicamada —
 * `IfcMaterialLayerSetUsage` sobre o eixo — e é ela que Revit e ArchiCAD leem
 * para mostrar a composição, medir e trocar material. Fatiar o sólido produziria
 * N paredes finas onde o projeto tem UMA parede de três camadas, e quem abrisse
 * o arquivo perderia justamente a informação que este bloco existe para levar.
 *
 * ─── A ORIENTAÇÃO ───────────────────────────────────────────────────────────
 *
 * `.AXIS2.` é a direção transversal ao eixo da parede em planta — a espessura.
 * `OffsetFromReferenceLine` é `−t/2` porque o eixo do modelo passa pelo MEIO da
 * parede, e o IFC mede o conjunto de camadas a partir da linha de referência.
 * `.POSITIVE.` com a ordem da lista como está: a composição é gravada da face
 * esquerda para a direita do sentido `a → b`, que é a mesma direção em que o
 * offset cresce a partir de `−t/2`.
 *
 * ─── PAREDE HOMOGÊNEA TAMBÉM SAI, E ISSO MUDOU EM 07/09/2026 ────────────────
 *
 * Antes, parede sem composição declarada não emitia nada — "não há composição a
 * declarar". Era uma leitura correta do schema e ERRADA na prática, e foi o
 * NOSSO PRÓPRIO importador que mostrou: apontado para o nosso export, ele
 * recusou as quatro paredes com *"a parede não declara composição, e a
 * espessura sairia de estimativa"*. Do lado de lá do arquivo, "sem camadas" não
 * quer dizer "espessura t"; quer dizer espessura NENHUMA, e quem não quiser
 * chutar tem de recusar.
 *
 * Uma camada única da espessura inteira não inventa nada: a espessura está
 * declarada no modelo. O que não sabemos é o MATERIAL, e é só ele que sai como
 * "não especificado".
 */
/**
 * O `PredefinedType` de `IfcDistributionSystem` por disciplina.
 *
 * São valores do `IfcDistributionSystemEnum` do IFC4 — não são invenção nossa,
 * e é por eles que um receptor agrupa a rede e a acende ou apaga por sistema.
 */
const SISTEMA_IFC: Record<string, string> = {
  ELETRICA: '.ELECTRICAL.',
  AGUA_FRIA: '.DOMESTICCOLDWATER.',
  AGUA_QUENTE: '.DOMESTICHOTWATER.',
  ESGOTO: '.SEWAGE.',
  PLUVIAL: '.STORMWATER.',
  INCENDIO: '.FIREPROTECTION.',
  // E0.4 do roadmap de climatização (04/10/2026): sem esta entrada o sistema do duto saía com
  // PredefinedType `$`. É .AIRCONDITIONING. (e não .VENTILATION.) porque a disciplina mecânica
  // de hoje nasce dos equipamentos de ar-condicionado; a rede só de ventilação/exaustão ganha o
  // seu tipo quando existir como tal (E7).
  MECANICA: '.AIRCONDITIONING.',
  // C14 (10/10/2026): a rede de duto SÓ de exaustão (exaustor e nenhum insuflamento) é ventilação.
  MECANICA_VENTILACAO: '.VENTILATION.',
  // Climatização E3.2 (0.92.0): a linha é refrigeração; o dreno é drenagem.
  FRIGORIGENA: '.REFRIGERATION.',
  DRENO_AC: '.DRAINAGE.',
};

/** Terminais que INSUFLAM ar (ou o equipamento que o faz): uma rede com qualquer um deles é ar-condicionado. */
const INSUFLAM_AR = new Set(['DIFUSOR', 'GRELHA_INSUFLAMENTO', 'BOCAL_AR', 'EVAPORADORA_DUTADA', 'CAIXA_DISTRIBUICAO_AR']);

/**
 * C14 (10/10/2026): os trechos e os terminais MECANICA das redes SÓ de exaustão —
 * as componentes conexas de duto (ponta com ponta no mesmo pavimento; o terminal
 * entra pela ponta onde está) que têm EXAUSTOR e nenhum terminal de insuflamento.
 * Elas saem no sistema `.VENTILATION.`; o resto da mecânica segue `.AIRCONDITIONING.`.
 */
export function idsDaRedeDeExaustao(model: BlueprintModel): Set<string> {
  const trechos = (model.trechos ?? []).filter((t) => t.disciplina === 'MECANICA');
  const terminais = (model.terminais ?? []).filter((t) => t.disciplina === 'MECANICA');
  if (!terminais.some((t) => t.tipoHidraulico === 'EXAUSTOR_AR')) return new Set();
  const pai = new Map<string, string>();
  const raiz = (k: string): string => {
    let r = k;
    while (pai.get(r) !== r) r = pai.get(r)!;
    pai.set(k, r);
    return r;
  };
  const no = (k: string) => {
    if (!pai.has(k)) pai.set(k, k);
    return k;
  };
  const unir = (a: string, b: string) => pai.set(raiz(no(a)), raiz(no(b)));
  const chave = (levelId: string, p: { x: number; y: number }) => `${levelId}|${p.x},${p.y}`;
  for (const t of trechos) {
    unir(`trc:${t.id}`, chave(t.levelId, t.a));
    unir(`trc:${t.id}`, chave(t.levelId, t.b));
  }
  for (const t of terminais) unir(`trm:${t.id}`, chave(t.levelId, t.at));
  const grupos = new Map<string, { exaustor: boolean; insufla: boolean; ids: string[] }>();
  const grupo = (k: string) => {
    const r = raiz(k);
    let g = grupos.get(r);
    if (!g) grupos.set(r, (g = { exaustor: false, insufla: false, ids: [] }));
    return g;
  };
  for (const t of trechos) grupo(`trc:${t.id}`).ids.push(t.id);
  for (const t of terminais) {
    const g = grupo(`trm:${t.id}`);
    g.ids.push(t.id);
    if (t.tipoHidraulico === 'EXAUSTOR_AR') g.exaustor = true;
    if (t.tipoHidraulico && INSUFLAM_AR.has(t.tipoHidraulico)) g.insufla = true;
  }
  const saida = new Set<string>();
  for (const g of grupos.values()) if (g.exaustor && !g.insufla && g.ids.length > 1) g.ids.forEach((id) => saida.add(id));
  return saida;
}

/**
 * A CLASSE IFC do trecho pela disciplina (28/09/2026, E0.3 do roadmap
 * hidrossanitário). Antes todo trecho saía `IfcFlowSegment`, o supertipo
 * genérico: o receptor não sabia se era cano, eletroduto ou duto e não o
 * filtrava como tal. As três são IFC4 (não ADD2) e têm 9 atributos — os 8 do
 * `IfcFlowSegment` mais o `PredefinedType`.
 */
const CLASSE_DO_TRECHO: Record<string, { entidade: string; predefinido: string; qto: string }> = {
  AGUA_FRIA: { entidade: 'IFCPIPESEGMENT', predefinido: '.RIGIDSEGMENT.', qto: 'Qto_PipeSegmentBaseQuantities' },
  AGUA_QUENTE: { entidade: 'IFCPIPESEGMENT', predefinido: '.RIGIDSEGMENT.', qto: 'Qto_PipeSegmentBaseQuantities' },
  ESGOTO: { entidade: 'IFCPIPESEGMENT', predefinido: '.RIGIDSEGMENT.', qto: 'Qto_PipeSegmentBaseQuantities' },
  PLUVIAL: { entidade: 'IFCPIPESEGMENT', predefinido: '.RIGIDSEGMENT.', qto: 'Qto_PipeSegmentBaseQuantities' },
  INCENDIO: { entidade: 'IFCPIPESEGMENT', predefinido: '.RIGIDSEGMENT.', qto: 'Qto_PipeSegmentBaseQuantities' },
  ELETRICA: { entidade: 'IFCCABLECARRIERSEGMENT', predefinido: '.CONDUITSEGMENT.', qto: 'Qto_CableCarrierSegmentBaseQuantities' },
  MECANICA: { entidade: 'IFCDUCTSEGMENT', predefinido: '.RIGIDSEGMENT.', qto: 'Qto_DuctSegmentBaseQuantities' },
  FRIGORIGENA: { entidade: 'IFCPIPESEGMENT', predefinido: '.RIGIDSEGMENT.', qto: 'Qto_PipeSegmentBaseQuantities' },
  DRENO_AC: { entidade: 'IFCPIPESEGMENT', predefinido: '.RIGIDSEGMENT.', qto: 'Qto_PipeSegmentBaseQuantities' },
};
const classeDoTrecho = (disciplina: string) =>
  CLASSE_DO_TRECHO[disciplina] ?? { entidade: 'IFCPIPESEGMENT', predefinido: '.RIGIDSEGMENT.', qto: 'Qto_PipeSegmentBaseQuantities' };

/**
 * Um CILINDRO de `comprimento` ao longo de `eixo` (unitário, mm do modelo),
 * começando em `inicio` (relativo ao placement do elemento). O eixo é o Z local
 * do sólido e a `RefDirection` é uma perpendicular escolhida longe dele — ver o
 * comentário de `emitirTrecho`. Compartilhado pelo trecho e pela conexão.
 */
function solidoAoLongo(
  ctx: Ctx,
  perfil: string,
  inicio: [number, number, number],
  eixo: [number, number, number],
  comprimento: number,
): string {
  const { emitir } = ctx;
  const auxiliar: [number, number, number] = Math.abs(eixo[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const perp: [number, number, number] = [
    eixo[1] * auxiliar[2] - eixo[2] * auxiliar[1],
    eixo[2] * auxiliar[0] - eixo[0] * auxiliar[2],
    eixo[0] * auxiliar[1] - eixo[1] * auxiliar[0],
  ];
  const normaPerp = Math.hypot(perp[0], perp[1], perp[2]);
  const pInicio = emitir(`IFCCARTESIANPOINT((${n(inicio[0])},${n(inicio[1])},${n(inicio[2])}))`);
  const dirEixo = emitir(`IFCDIRECTION((${n(eixo[0])},${n(eixo[1])},${n(eixo[2])}))`);
  const dirRef = emitir(
    `IFCDIRECTION((${n(perp[0] / normaPerp)},${n(perp[1] / normaPerp)},${n(perp[2] / normaPerp)}))`,
  );
  const posicao = emitir(`IFCAXIS2PLACEMENT3D(${pInicio},${dirEixo},${dirRef})`);
  return emitir(`IFCEXTRUDEDAREASOLID(${perfil},${posicao},${ctx.dirZ},${n(comprimento)})`);
}

/**
 * O TRECHO como segmento da sua rede — um cilindro ao longo do eixo.
 *
 * ─── O EIXO É O Z LOCAL, E ISSO NÃO É DETALHE ───────────────────────────────
 *
 * O `IfcExtrudedAreaSolid` extruda ao longo de uma direção do sistema da
 * própria peça. Pondo o Z local do trecho NA DIREÇÃO dele, a extrusão é sempre
 * `(0,0,1)` e o comprimento é a profundidade — a PRUMADA vira o caso trivial,
 * exatamente como no 3D da tela. A alternativa (Z sempre para cima e uma
 * direção de extrusão inclinada) faria o cano vertical ser o caso especial, que
 * é o mais comum de uma instalação.
 *
 * ⚠️ O `RefDirection` é escolhido PERPENDICULAR ao eixo, e a escolha muda com a
 * direção: usar sempre `(1,0,0)` colapsaria a base num cano horizontal em x, e
 * o receptor teria um sistema de coordenadas degenerado para orientar o perfil.
 */
function emitirTrecho(t: Trecho, ctx: Ctx, localNivel: string, peDireitoMm: number): string {
  const { emitir, guidDe, historico } = ctx;

  // ─── UM ELEMENTO, UM OU DOIS SÓLIDOS (10/09/2026) ─────────────────────────
  //
  // O eletroduto embutido não anda em diagonal: sobe pela parede e corre pela
  // laje. `segmentosDoEletroduto` devolve o "L" — e cada pedaço vira um sólido
  // DENTRO DA MESMA representação, porque o trecho é UMA peça com UM GlobalId.
  // Emitir dois IfcFlowSegment partiria a identidade que sustenta BCF, diff e
  // orçamento; a norma permite N itens numa IfcShapeRepresentation justamente
  // para isso.
  //
  // O placement do ELEMENTO fica na ponta A, sem giro; cada sólido carrega o
  // próprio `Position`, com o eixo do seu pedaço. Antes o placement do elemento
  // é que girava, e um único sólido subia pelo Z local — o que só funciona com
  // um pedaço.
  const origem = emitir(`IFCCARTESIANPOINT((${n(t.a.x)},${n(t.a.y)},${n(t.cotaAMm)}))`);
  const local = emitir(
    `IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,$)`)})`,
  );

  const centroPerfil = emitir('IFCCARTESIANPOINT((0.,0.))');
  const posPerfil = emitir(`IFCAXIS2PLACEMENT2D(${centroPerfil},$)`);
  // E7.1 (05/10/2026): o duto retangular sai com o perfil retangular — X local é horizontal e
  // perpendicular ao eixo (`solidoAoLongo`), então a largura fica deitada e a altura em pé.
  // E10.1 (climatização): o sólido é o ENVELOPE — o isolamento declarado ocupa lugar (é com ele que se coordena).
  const iso = t.isolamentoMm ?? 0;
  const perfil = t.alturaDutoMm != null
    ? emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(t.bitolaMm + 2 * iso)},${n(t.alturaDutoMm + 2 * iso)})`)
    : emitir(`IFCCIRCLEPROFILEDEF(.AREA.,$,${posPerfil},${n(t.bitolaMm / 2 + iso)})`);
  // A LINHA FRIGORÍGENA: dois tubos lado a lado (líquido e sucção), simétricos em torno do eixo — o
  // meio dos dois É o eixo do trecho (é por ele que a importação volta ao trecho único).
  const par = t.disciplina === 'FRIGORIGENA' && t.bitolaSuccaoMm != null ? parDaLinha(t.bitolaMm, t.bitolaSuccaoMm, iso) : null;
  const perfisDoPar = par ? par.raios.map((r) => emitir(`IFCCIRCLEPROFILEDEF(.AREA.,$,${posPerfil},${n(r)})`)) : [];

  const solidos = segmentosDoEletroduto(t, peDireitoMm).flatMap((seg) => {
    const dx = seg.b.x - seg.a.x;
    const dy = seg.b.y - seg.a.y;
    const dz = seg.cotaBMm - seg.cotaAMm;
    const comprimento = Math.hypot(dx, dy, dz);
    const eixo: [number, number, number] = [dx / comprimento, dy / comprimento, dz / comprimento];
    // Início do pedaço, RELATIVO à ponta A do elemento.
    const inicio: [number, number, number] = [seg.a.x - t.a.x, seg.a.y - t.a.y, seg.cotaAMm - t.cotaAMm];
    if (!par) return [solidoAoLongo(ctx, perfil, inicio, eixo, comprimento)];
    const lado = ladoDoEixo(eixo);
    return par.deslocamentos.map((d, i) => solidoAoLongo(ctx, perfisDoPar[i], [inicio[0] + lado[0] * d, inicio[1] + lado[1] * d, inicio[2] + lado[2] * d], eixo, comprimento));
  });

  const forma = emitir(
    `IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solidos.join(',')}))`,
  );
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);

  const classe = classeDoTrecho(t.disciplina);
  return emitir(
    `${classe.entidade}(${guidDe(t.uid, `trecho-${t.id}`)},${historico},` +
      `${s(t.rotulo || `Trecho ${t.disciplina}`)},$,$,${local},${produtoForma},` +
      `${s(rotuloCurto(t.uid, 'trecho'))},${classe.predefinido})`,
  );
}


/** O `PredefinedType` do `IfcPipeFitting` pelo tipo da conexão derivada — o mesmo da conexão lançada à mão. */
const PREDEFINIDO_DA_CONEXAO: Record<string, string> = {
  JOELHO_90: '.BEND.',
  JOELHO_45: '.BEND.',
  TE: '.JUNCTION.',
  JUNCAO_45: '.JUNCTION.',
  CRUZETA: '.JUNCTION.',
  LUVA: '.CONNECTOR.',
  REDUCAO: '.TRANSITION.',
  // F2 (10/10/2026): a transição de seção do duto e o colarinho do ramal.
  TRANSICAO: '.TRANSITION.',
  COLARINHO: '.JUNCTION.',
};

/**
 * A CONEXÃO DERIVADA como `IfcPipeFitting` (28/09/2026, E0.3): uma BOLSA por
 * boca — cilindro de 1,3 × o raio do tubo e comprimento de um diâmetro (mín.
 * 50 mm), saindo do nó na direção do ramal —, a mesma forma do 3D da tela
 * (`blueprintIsometrico.pecasDasConexoes3D`). `cotaNoNivelMm` já é a cota no
 * pavimento em que ela sai (o do trecho), não a da chave do nó.
 */
function emitirConexao(c: ConexaoDerivada, ctx: Ctx, localNivel: string, cotaNoNivelMm: number): string {
  const { emitir, guid, historico } = ctx;
  const semente = `conexao-${c.disciplina}-${c.levelId}-${c.no.x}-${c.no.y}-${c.cotaMm}`;
  const origem = emitir(`IFCCARTESIANPOINT((${n(c.no.x)},${n(c.no.y)},${n(cotaNoNivelMm)}))`);
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,$)`)})`);
  const centroPerfil = emitir('IFCCARTESIANPOINT((0.,0.))');
  const posPerfil = emitir(`IFCAXIS2PLACEMENT2D(${centroPerfil},$)`);
  // E10.1 (climatização): no DUTO a conexão é IfcDuctFitting, e a bolsa do duto retangular é retangular
  // (antes saía IfcPipeFitting com uma bolsa redonda de 1,3 × a LARGURA — um Ø780 num duto de 600×300).
  const duto = c.disciplina === 'MECANICA';
  const solidos = (c.ramais ?? []).map((r) => {
    const perfil = r.alturaDutoMm != null
      ? emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(Math.round(r.bitolaMm * 11) / 10)},${n(Math.round(r.alturaDutoMm * 11) / 10)})`)
      : emitir(`IFCCIRCLEPROFILEDEF(.AREA.,$,${posPerfil},${n((r.bitolaMm / 2) * (duto ? 1.1 : 1.3))})`);
    return solidoAoLongo(ctx, perfil, [0, 0, 0], r.u, Math.max(duto ? Math.min(r.alturaDutoMm ?? r.bitolaMm, 300) : r.bitolaMm, 50));
  });
  const forma = emitir(`IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solidos.join(',')}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const ramal = (c.ramais ?? []).find((r) => r.bitolaMm === c.bitolaMm && r.alturaDutoMm != null);
  const medida = duto && ramal ? `${ramal.bitolaMm}×${ramal.alturaDutoMm}` : `DN ${c.bitolaMm}`;
  const nome = `${ROTULO_DA_CONEXAO[c.tipo]} ${medida}${c.paraMm != null ? `→${c.paraMm}` : ''}`;
  return emitir(
    `${duto ? 'IFCDUCTFITTING' : 'IFCPIPEFITTING'}(${guid(semente)},${historico},${s(nome)},$,$,${local},${produtoForma},$,${PREDEFINIDO_DA_CONEXAO[c.tipo] ?? '.NOTDEFINED.'})`,
  );
}

/**
 * O TERMINAL como `IfcFlowTerminal` — uma caixa de 100 mm marcando o lugar.
 *
 * ⚠️ A caixa é MARCA, não forma: o desenho sabe onde a tomada está e não sabe
 * como ela é. Diferente do revestimento, que sai sem geometria justamente para
 * não inventar volume, aqui a marca não cria grandeza nenhuma — terminal se
 * conta por unidade —, e sem ela o ponto seria invisível num arquivo cuja
 * finalidade é COORDENAÇÃO. A cobertura diz isso com todas as letras.
 */
/**
 * A `RefDirection` de uma peça girada — o eixo X LOCAL dela no referencial do pai.
 *
 * ⚠️ Devolve `$` quando o giro é zero, e não `IFCDIRECTION((1.,0.,0.))`. `$` é o
 * padrão da norma e é o que este arquivo sempre emitiu: emitir a direção
 * explícita mudaria o IFC de TODO desenho já publicado, e todos eles têm giro
 * zero. Menos linhas dizendo a mesma coisa também é menos superfície para um
 * leitor divergir.
 */
function direcaoDaPeca(graus: number, ctx: Ctx): string {
  if (graus === 0) return '$';
  const a = (graus * Math.PI) / 180;
  // ⚠️ Arredondado a 9 casas antes de formatar: `Math.cos(Math.PI/2)` é
  // 6,12e-17, e sem isto um quadro a 90° sairia com uma componente de
  // `0.000000` em vez de `0.` — um número que diz "quase zero" onde a norma
  // permite dizer zero, e que faz dois arquivos do MESMO desenho diferirem
  // conforme o caminho de arredondamento do processador.
  const limpo = (v: number) => Math.round(v * 1e9) / 1e9;
  return ctx.emitir(`IFCDIRECTION((${n(limpo(Math.cos(a)))},${n(limpo(Math.sin(a)))},0.))`);
}

/**
 * A ENTIDADE IFC de um ponto elétrico, pela classificação dele.
 *
 * ─── ⚠️ POR QUE ISTO IMPORTA PARA QUEM RECEBE ──────────────────────────────
 *
 * Até aqui todo ponto saía como `IfcFlowTerminal` genérico: uma luminária, uma
 * tomada e um ponto de rede chegavam indistinguíveis no modelo do calculista.
 * Com a taxonomia, cada um tem entidade própria na norma, e filtrar "todas as
 * luminárias" passa a ser uma consulta em vez de uma leitura de nomes.
 *
 * ─── ⚠️ SÃO DUAS ENTIDADES, NÃO TRÊS ───────────────────────────────────────
 *
 * Eu havia dito que dados/telefone/TV virariam `IfcCommunicationsAppliance`.
 * Está errado: `IfcCommunicationsAppliance` é o APARELHO — o roteador, o modem,
 * a impressora de rede. O ponto na parede é uma TOMADA, e o `IfcOutlet` tem
 * `.TELEPHONEOUTLET.`, `.DATAOUTLET.` e `.AUDIOVISUALOUTLET.` exatamente para
 * isso.
 *
 * ─── ⚠️ `PredefinedType` SÓ AFIRMA O QUE A NORMA SABE DIZER ────────────────
 *
 * TUG e TUE são distinção da NBR 5410 — "uso geral" e "uso específico" —, e o
 * `IfcOutletTypeEnum` não tem os dois: tem `.POWEROUTLET.`, que é verdade para
 * ambos. A diferença fica no `ObjectType`, que é o campo que a norma reserva
 * para o tipo particular, e no Pset. Emitir um enum que não existe seria mentir
 * com aparência de padrão.
 *
 * Teto, arandela e piso, idem: o enum de luminária fala de fotometria
 * (`.POINTSOURCE.`, `.DIRECTIONSOURCE.`), não de onde a peça está montada — e o
 * desenho não sabe a fotometria. Vai `.USERDEFINED.` com o `ObjectType`, que é o
 * caminho que a própria norma indica para o que o enum não alcança.
 */
function entidadeDoPontoEletrico(
  tipo: TipoDePontoEletrico,
): { entidade: string; predefinido: string; objectType: string } {
  const OUTLET = (predefinido: string, objectType: string) => ({
    entidade: 'IFCOUTLET',
    predefinido,
    objectType,
  });
  switch (tipo) {
    case 'ILUMINACAO_TETO':
    case 'ILUMINACAO_PAREDE':
    case 'ILUMINACAO_PISO':
      return { entidade: 'IFCLIGHTFIXTURE', predefinido: '.USERDEFINED.', objectType: tipo };
    case 'TUG':
    case 'TUE':
      return OUTLET('.POWEROUTLET.', tipo);
    case 'DADOS_TELEFONE':
      return OUTLET('.TELEPHONEOUTLET.', tipo);
    case 'DADOS_TV':
      return OUTLET('.AUDIOVISUALOUTLET.', tipo);
    case 'DADOS_REDE':
      return OUTLET('.DATAOUTLET.', tipo);
    case 'DADOS_USB':
      // O enum não tem USB — é tomada de energia e de dados ao mesmo tempo, e
      // escolher um dos dois afirmaria o que ninguém sabe.
      return OUTLET('.USERDEFINED.', tipo);
    case 'LIGACAO_DIRETA':
      // Sem tomada de corrente (NBR 5410 9.5.2.3): o que há na parede é a
      // CAIXA onde o chuveiro é ligado — `IfcJunctionBox.POWER`, e não um
      // `IfcOutlet`, que afirmaria uma tomada que a norma proíbe ali. Nove
      // atributos, os mesmos do IfcOutlet; lido de volta pelo web-ifc em
      // `ifcIdaEVoltaProprio.test.ts`.
      return { entidade: 'IFCJUNCTIONBOX', predefinido: '.POWER.', objectType: tipo };
    case 'INTERRUPTOR':
      // O comando do ponto de luz: `IfcSwitchingDevice.TOGGLESWITCH`, IFC4 de
      // origem, nove atributos — lido de volta pelo web-ifc como os demais.
      return { entidade: 'IFCSWITCHINGDEVICE', predefinido: '.TOGGLESWITCH.', objectType: tipo };
    // E1.1 (29/09/2026) — os EQUIPAMENTOS. O que está na parede é o PONTO de
    // ligação do equipamento, não o equipamento (a evaporadora é um
    // IfcUnitaryEquipment, já emitido pelo Componente). Ar-condicionado e
    // carregador de veículo se ligam por tomada dedicada → IfcOutlet; motor,
    // bomba, ventilador, portão e espera se ligam em caixa → IfcJunctionBox;
    // campainha é sinalização sonora → IfcAudioVisualAppliance (IFC4, nove
    // atributos, mesmo formato). Nenhum enum do IFC4 nomeia VE, espera ou
    // aterramento: `.USERDEFINED.` com o `ObjectType` dizendo o tipo do kernel.
    case 'AR_CONDICIONADO':
      return OUTLET('.POWEROUTLET.', tipo);
    case 'CARREGADOR_VE':
      return OUTLET('.USERDEFINED.', tipo);
    case 'MOTOR_BOMBA':
    case 'VENTILADOR_EXAUSTOR':
    case 'PORTAO':
      return { entidade: 'IFCJUNCTIONBOX', predefinido: '.POWER.', objectType: tipo };
    case 'PONTO_ESPERA':
    case 'ATERRAMENTO':
      return { entidade: 'IFCJUNCTIONBOX', predefinido: '.USERDEFINED.', objectType: tipo };
    case 'CAMPAINHA':
      return { entidade: 'IFCAUDIOVISUALAPPLIANCE', predefinido: '.USERDEFINED.', objectType: tipo };
    case 'CAIXA_PASSAGEM':
      // A caixa de passagem É uma IfcJunctionBox — o enum tem POWER e DATA; a
      // caixa da elétrica de força e luz é .POWER.
      return { entidade: 'IFCJUNCTIONBOX', predefinido: '.POWER.', objectType: tipo };
    // E4.3 — a ENTRADA de energia: o medidor É um IfcFlowMeter.ENERGYMETER (IFC4,
    // mesmos nove atributos); a entrada de serviço não tem enum — caixa
    // .USERDEFINED. com o tipo do kernel.
    case 'MEDIDOR':
      return { entidade: 'IFCFLOWMETER', predefinido: '.ENERGYMETER.', objectType: tipo };
    case 'ENTRADA_SERVICO':
      return { entidade: 'IFCJUNCTIONBOX', predefinido: '.USERDEFINED.', objectType: tipo };
  }
}

/**
 * A entidade IFC do ponto HIDRÁULICO classificado (18/09/2026). Todas são
 * subtipos de IfcDistributionElement com os mesmos nove atributos do
 * IfcFlowTerminal, e o `PredefinedType` é o do enum IFC4 quando ele tem o
 * valor; `.USERDEFINED.` com o `ObjectType` dizendo o tipo do kernel quando não.
 */
/** O `PredefinedType` (IFC4, IfcSanitaryTerminalTypeEnum) de cada louça do catálogo; o resto sai `.USERDEFINED.`. */
const PREDEFINIDO_DA_LOUCA: Partial<Record<Componente['tipoId'], string>> = {
  VASO: '.TOILETPAN.',
  LAVATORIO: '.WASHHANDBASIN.',
  BOX: '.SHOWER.',
  TANQUE: '.SINK.',
  // 0.122.0: os tipos novos.
  BANHEIRA: '.BATH.',
  BIDE: '.BIDET.',
  CUBA_APOIO: '.WASHHANDBASIN.',
};

function entidadeDoPontoHidraulico(
  tipo: TipoDePontoHidraulico,
): { entidade: string; predefinido: string } {
  switch (tipo) {
    case 'LAVATORIO':
      return { entidade: 'IFCSANITARYTERMINAL', predefinido: '.WASHHANDBASIN.' };
    case 'PIA_COZINHA':
    case 'TANQUE':
      return { entidade: 'IFCSANITARYTERMINAL', predefinido: '.SINK.' };
    case 'CHUVEIRO':
      return { entidade: 'IFCSANITARYTERMINAL', predefinido: '.SHOWER.' };
    case 'VASO_SANITARIO':
      return { entidade: 'IFCSANITARYTERMINAL', predefinido: '.TOILETPAN.' };
    // 28/09/2026 (E0.4): as peças novas, cada uma no enum da norma.
    case 'BIDE':
      return { entidade: 'IFCSANITARYTERMINAL', predefinido: '.BIDET.' };
    case 'BANHEIRA':
      return { entidade: 'IFCSANITARYTERMINAL', predefinido: '.BATH.' };
    case 'MICTORIO':
      return { entidade: 'IFCSANITARYTERMINAL', predefinido: '.URINAL.' };
    case 'VALVULA_DESCARGA':
      return { entidade: 'IFCVALVE', predefinido: '.FLUSHING.' };
    case 'PONTO_ESPERA':
      return { entidade: 'IFCSANITARYTERMINAL', predefinido: '.USERDEFINED.' };
    case 'TORNEIRA_BOIA':
      return { entidade: 'IFCVALVE', predefinido: '.USERDEFINED.' };
    case 'RALO_LINEAR':
      return { entidade: 'IFCWASTETERMINAL', predefinido: '.FLOORTRAP.' };
    case 'REGISTRO_ESFERA':
      return { entidade: 'IFCVALVE', predefinido: '.ISOLATING.' };
    case 'VRP':
      return { entidade: 'IFCVALVE', predefinido: '.PRESSUREREDUCING.' };
    case 'DUCHA_HIGIENICA':
    case 'MAQUINA_LAVAR':
      return { entidade: 'IFCSANITARYTERMINAL', predefinido: '.USERDEFINED.' };
    case 'TORNEIRA':
    case 'TORNEIRA_JARDIM':
      return { entidade: 'IFCVALVE', predefinido: '.FAUCET.' };
    case 'RESERVATORIO':
      return { entidade: 'IFCTANK', predefinido: '.STORAGE.' };
    case 'BOMBA':
      return { entidade: 'IFCPUMP', predefinido: '.USERDEFINED.' };
    // Incêndio E1.1 (30/09/2026): IfcFireSuppressionTerminal é IFC4 de origem (nove
    // atributos, como os demais terminais) e o enum tem os quatro: hidrante,
    // carretel (o mangotinho), registro de recalque (BREECHINGINLET) e sprinkler.
    case 'HIDRANTE_SIMPLES':
    case 'HIDRANTE_DUPLO':
      return { entidade: 'IFCFIRESUPPRESSIONTERMINAL', predefinido: '.FIREHYDRANT.' };
    case 'MANGOTINHO':
      return { entidade: 'IFCFIRESUPPRESSIONTERMINAL', predefinido: '.HOSEREEL.' };
    case 'HIDRANTE_RECALQUE':
      return { entidade: 'IFCFIRESUPPRESSIONTERMINAL', predefinido: '.BREECHINGINLET.' };
    case 'SPRINKLER':
      return { entidade: 'IFCFIRESUPPRESSIONTERMINAL', predefinido: '.SPRINKLER.' };
    // A VGA não tem valor no IfcValveTypeEnum; a chave de fluxo e o pressostato são sensores.
    case 'VGA':
      return { entidade: 'IFCVALVE', predefinido: '.USERDEFINED.' };
    case 'CHAVE_FLUXO':
      return { entidade: 'IFCSENSOR', predefinido: '.FLOWSENSOR.' };
    case 'PRESSOSTATO':
      return { entidade: 'IFCSENSOR', predefinido: '.PRESSURESENSOR.' };
    // E7.1: o enum de IfcFireSuppressionTerminal não tem extintor — USERDEFINED, e o ObjectType diz.
    case 'EXTINTOR':
      return { entidade: 'IFCFIRESUPPRESSIONTERMINAL', predefinido: '.USERDEFINED.' };
    // E7.2: o IFC4 não tem placa com tipo predefinido (IfcSign é IFC4X3 — fica para a E9.3); USERDEFINED.
    case 'PLACA':
      return { entidade: 'IFCFIRESUPPRESSIONTERMINAL', predefinido: '.USERDEFINED.' };
    // E7.3: IfcLightFixture tem o valor de iluminação de segurança no enum do IFC4.
    case 'LUMINARIA_EMERGENCIA':
      return { entidade: 'IFCLIGHTFIXTURE', predefinido: '.SECURITYLIGHTING.' };
    // E7.4: detecção e alarme — os enums do IFC4 têm os quatro.
    case 'DETECTOR_FUMACA':
      return { entidade: 'IFCSENSOR', predefinido: '.SMOKESENSOR.' };
    case 'DETECTOR_TEMPERATURA':
      return { entidade: 'IFCSENSOR', predefinido: '.HEATSENSOR.' };
    // Fase F (0.89.0): o enum do IFC4 não tem "chama" — FIRESENSOR é o detector de fogo;
    // o manômetro é instrumento de vazão/pressão.
    case 'DETECTOR_CHAMA':
      return { entidade: 'IFCSENSOR', predefinido: '.FIRESENSOR.' };
    case 'MANOMETRO':
      return { entidade: 'IFCFLOWINSTRUMENT', predefinido: '.PRESSUREGAUGE.' };
    case 'ACIONADOR_MANUAL':
      return { entidade: 'IFCALARM', predefinido: '.MANUALPULLBOX.' };
    case 'AVISADOR':
      return { entidade: 'IFCALARM', predefinido: '.SIREN.' };
    case 'CENTRAL_ALARME':
      return { entidade: 'IFCCONTROLLER', predefinido: '.USERDEFINED.' };
    case 'PREVENTIVO_PERSONALIZADO':
      return { entidade: 'IFCFIRESUPPRESSIONTERMINAL', predefinido: '.USERDEFINED.' };
    case 'BOMBA_INCENDIO':
    case 'BOMBA_JOCKEY':
      return { entidade: 'IFCPUMP', predefinido: '.USERDEFINED.' };
    case 'AQUECEDOR':
      return { entidade: 'IFCBOILER', predefinido: '.WATER.' };
    case 'RALO_SECO':
    case 'RALO_SIFONADO':
      return { entidade: 'IFCWASTETERMINAL', predefinido: '.FLOORTRAP.' };
    case 'CAIXA_SIFONADA':
      return { entidade: 'IFCWASTETERMINAL', predefinido: '.FLOORWASTE.' };
    case 'CAIXA_INSPECAO':
      return { entidade: 'IFCDISTRIBUTIONCHAMBERELEMENT', predefinido: '.INSPECTIONCHAMBER.' };
    case 'CAIXA_GORDURA':
      return { entidade: 'IFCINTERCEPTOR', predefinido: '.GREASE.' };
    case 'LIGACAO_ESGOTO':
      return { entidade: 'IFCWASTETERMINAL', predefinido: '.USERDEFINED.' };
    case 'RALO_PLUVIAL':
      return { entidade: 'IFCWASTETERMINAL', predefinido: '.ROOFDRAIN.' };
    case 'CAIXA_AREIA':
      return { entidade: 'IFCINTERCEPTOR', predefinido: '.USERDEFINED.' };
    case 'LIGACAO_PLUVIAL':
      return { entidade: 'IFCWASTETERMINAL', predefinido: '.USERDEFINED.' };
    case 'TANQUE_SEPTICO':
    case 'FILTRO_ANAEROBIO':
      return { entidade: 'IFCTANK', predefinido: '.USERDEFINED.' };
    case 'SUMIDOURO':
    case 'POCO_DE_RECALQUE':
      return { entidade: 'IFCDISTRIBUTIONCHAMBERELEMENT', predefinido: '.SUMP.' };
    case 'CAIXA_SEPARADORA':
      return { entidade: 'IFCINTERCEPTOR', predefinido: '.OIL.' };
    case 'REGISTRO_GAVETA':
      return { entidade: 'IFCVALVE', predefinido: '.ISOLATING.' };
    case 'REGISTRO_PRESSAO':
      return { entidade: 'IFCVALVE', predefinido: '.REGULATING.' };
    case 'VALVULA_RETENCAO':
      return { entidade: 'IFCVALVE', predefinido: '.CHECK.' };
    case 'HIDROMETRO':
      return { entidade: 'IFCFLOWMETER', predefinido: '.WATERMETER.' };
    // 04/10/2026 (climatização E3.1/E3.3, kernel 0.92.0): o equipamento como peça da
    // rede. Evaporadora/condensadora = IfcUnitaryEquipment (como a reserva já saía);
    // exaustor = IfcFan; terminais de ar = IfcAirTerminal; damper = IfcDamper.
    case 'EVAPORADORA_HI_WALL':
    case 'EVAPORADORA_PISO_TETO':
    case 'EVAPORADORA_CASSETE':
    case 'EVAPORADORA_DUTADA':
    case 'CONDENSADORA_SPLIT':
      return { entidade: 'IFCUNITARYEQUIPMENT', predefinido: '.SPLITSYSTEM.' };
    case 'CONDENSADORA_VRF':
      return { entidade: 'IFCUNITARYEQUIPMENT', predefinido: '.AIRCONDITIONINGUNIT.' };
    case 'DERIVADOR_VRF':
    case 'COLETOR_VRF':
      return { entidade: 'IFCPIPEFITTING', predefinido: '.JUNCTION.' };
    case 'EXAUSTOR_AR':
      return { entidade: 'IFCFAN', predefinido: '.CENTRIFUGALFORWARDCURVED.' };
    case 'BOMBA_DRENO':
      return { entidade: 'IFCPUMP', predefinido: '.SUBMERSIBLEPUMP.' };
    case 'PONTO_DRENO':
      return { entidade: 'IFCWASTETERMINAL', predefinido: '.USERDEFINED.' };
    // 0.94.0: o sifão é o WASTETRAP da norma.
    case 'SIFAO_DRENO':
      return { entidade: 'IFCWASTETERMINAL', predefinido: '.WASTETRAP.' };
    case 'CAIXA_DISTRIBUICAO_AR':
    case 'CAIXA_PLENUM':
      return { entidade: 'IFCDUCTFITTING', predefinido: '.JUNCTION.' };
    case 'DIFUSOR':
      return { entidade: 'IFCAIRTERMINAL', predefinido: '.DIFFUSER.' };
    case 'GRELHA_INSUFLAMENTO':
    case 'GRELHA_RETORNO':
      return { entidade: 'IFCAIRTERMINAL', predefinido: '.GRILLE.' };
    case 'BOCAL_AR':
      return { entidade: 'IFCAIRTERMINAL', predefinido: '.REGISTER.' };
    case 'TOMADA_AR_EXTERIOR':
    case 'VENEZIANA_AR':
      return { entidade: 'IFCAIRTERMINAL', predefinido: '.LOUVRE.' };
    case 'DAMPER':
      return { entidade: 'IFCDAMPER', predefinido: '.USERDEFINED.' };
    case 'EQUIPAMENTO_CLIMATIZACAO':
      return { entidade: 'IFCUNITARYEQUIPMENT', predefinido: '.USERDEFINED.' };
    case 'CONEXAO_JOELHO_90':
    case 'CONEXAO_JOELHO_45':
      return { entidade: 'IFCPIPEFITTING', predefinido: '.BEND.' };
    case 'CONEXAO_TE':
      return { entidade: 'IFCPIPEFITTING', predefinido: '.JUNCTION.' };
    case 'CONEXAO_LUVA':
      return { entidade: 'IFCPIPEFITTING', predefinido: '.CONNECTOR.' };
    case 'CONEXAO_REDUCAO':
      return { entidade: 'IFCPIPEFITTING', predefinido: '.TRANSITION.' };
  }
}

/**
 * O COMPONENTE (E7.1) como caixa: louça sai `IfcSanitaryTerminal` com o
 * PredefinedType da peça (bacia, lavatório, chuveiro, pia, tanque); o resto
 * `IfcFurniture` (IFC4: 8 atributos + PredefinedType). Mesma caixa do terminal,
 * apoiada no piso (base em z = 0 do pavimento).
 */
/**
 * O GUARDA-CORPO (E7.3) como IfcRailing: um sólido por trecho da polilinha —
 * retângulo comprimento × 50 mm no centro do trecho, girado pelo azimute do
 * trecho, extrudado na altura declarada a partir do piso do pavimento.
 */
function emitirGuardaCorpo(g: GuardaCorpo, ctx: Ctx, localNivel: string): string {
  const { emitir, guidDe, historico } = ctx;
  const ESPESSURA = 50;
  const solidos: string[] = [];
  for (let i = 1; i < g.pontos.length; i++) {
    const a = g.pontos[i - 1];
    const b = g.pontos[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1) continue;
    const graus = Math.round(((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) * 1e6) / 1e6;
    const centro = emitir(`IFCCARTESIANPOINT((${n((a.x + b.x) / 2)},${n((a.y + b.y) / 2)},0.))`);
    const posPerfil = emitir(`IFCAXIS2PLACEMENT2D(${emitir('IFCCARTESIANPOINT((0.,0.))')},$)`);
    const perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(L)},${n(ESPESSURA)})`);
    const posicao = emitir(`IFCAXIS2PLACEMENT3D(${centro},$,${direcaoDaPeca(graus, ctx)})`);
    solidos.push(emitir(`IFCEXTRUDEDAREASOLID(${perfil},${posicao},${ctx.dirZ},${n(g.alturaMm)})`));
  }
  const origem = emitir('IFCCARTESIANPOINT((0.,0.,0.))');
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,$)`)})`);
  const forma = emitir(`IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solidos.join(',')}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const nome = g.rotulo || (g.tipo === 'CORRIMAO' ? 'Corrimão' : 'Guarda-corpo');
  const predefinido = g.tipo === 'CORRIMAO' ? '.HANDRAIL.' : '.GUARDRAIL.';
  return emitir(`IFCRAILING(${guidDe(g.uid, `guarda-corpo-${g.id}`)},${historico},${s(nome)},$,${s(g.material)},${local},${produtoForma},${s(rotuloCurto(g.uid, 'guardaCorpo'))},${predefinido})`);
}

/**
 * MURO (0.104.0): a alvenaria (o muro, ou a mureta) como IfcWall e a grade como IfcRailing — um sólido por trecho
 * cheio, na média do terreno das duas pontas (relativa ao piso do pavimento). O degrau do terreno ao longo de um
 * trecho longo fica na média: o desenho sabe a base em cada vértice, e a casa automática já os põe a cada poucos metros.
 */
function emitirMuro(model: BlueprintModel, m: Muro, pisoMm: number, ctx: Ctx, localNivel: string): { produto: string; parte: 'ALVENARIA' | 'GRADE'; uid: string }[] {
  const { emitir, guidDe, historico } = ctx;
  const trechos = trechosDoMuro(model, m).filter((t) => t.comprimentoMm >= 1);
  const solidosDe = (z0: (t: (typeof trechos)[number]) => number, altura: number) =>
    trechos.map((t) => {
      const graus = Math.round(((Math.atan2(t.b.y - t.a.y, t.b.x - t.a.x) * 180) / Math.PI) * 1e6) / 1e6;
      const centro = emitir(`IFCCARTESIANPOINT((${n((t.a.x + t.b.x) / 2)},${n((t.a.y + t.b.y) / 2)},${n(z0(t))}))`);
      const posPerfil = emitir(`IFCAXIS2PLACEMENT2D(${emitir('IFCCARTESIANPOINT((0.,0.))')},$)`);
      const perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(t.comprimentoMm)},${n(m.espessuraMm)})`);
      const posicao = emitir(`IFCAXIS2PLACEMENT3D(${centro},$,${direcaoDaPeca(graus, ctx)})`);
      return emitir(`IFCEXTRUDEDAREASOLID(${perfil},${posicao},${ctx.dirZ},${n(altura)})`);
    });
  const base = (t: (typeof trechos)[number]) => (t.baseAMm + t.baseBMm) / 2 - pisoMm;
  // A peça principal leva o uid do muro; a grade do misto, um derivado (dois produtos não dividem GUID nem Pset).
  const produto = (solidos: string[], entidade: 'IFCWALL' | 'IFCRAILING', uid: string, nome: string) => {
    const origem = emitir('IFCCARTESIANPOINT((0.,0.,0.))');
    const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,$)`)})`);
    const forma = emitir(`IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solidos.join(',')}))`);
    const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
    const predefinido = entidade === 'IFCWALL' ? '.SOLIDWALL.' : '.BALUSTRADE.';
    return emitir(`${entidade}(${guidDe(uid, `muro-${m.id}-${entidade}`)},${historico},${s(nome)},$,${s(m.tipo)},${local},${produtoForma},${s(rotuloCurto(m.uid, 'muro'))},${predefinido})`);
  };
  if (!trechos.length) return [];
  const nome = m.rotulo || 'Muro';
  if (m.tipo === 'ALVENARIA') return [{ produto: produto(solidosDe(base, m.alturaMm), 'IFCWALL', m.uid, nome), parte: 'ALVENARIA', uid: m.uid }];
  if (m.tipo === 'GRADE') return [{ produto: produto(solidosDe(base, m.alturaMm), 'IFCRAILING', m.uid, nome), parte: 'GRADE', uid: m.uid }];
  const mureta = m.alturaDaMuretaMm ?? 0;
  const uidDaGrade = uidDeterministico(`${m.uid}:grade`);
  return [
    { produto: produto(solidosDe(base, mureta), 'IFCWALL', m.uid, `${nome} - mureta`), parte: 'ALVENARIA', uid: m.uid },
    { produto: produto(solidosDe((t) => base(t) + mureta, m.alturaMm - mureta), 'IFCRAILING', uidDaGrade, `${nome} - grade`), parte: 'GRADE', uid: uidDaGrade },
  ];
}

function emitirComponente(c: Componente, ctx: Ctx, localNivel: string): string {
  const { emitir, guidDe, historico } = ctx;
  const L = c.larguraMm;
  const P = c.profundidadeMm;
  const A = c.alturaMm;
  // E11.1: a base na cota (evaporadora, exaustor); zero para o resto — o mesmo texto de antes.
  const origem = emitir(`IFCCARTESIANPOINT((${n(c.at.x)},${n(c.at.y)},${c.cotaMm ? n(c.cotaMm) : '0.'}))`);
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,${direcaoDaPeca(c.rotacaoGraus, ctx)})`)})`);
  const posPerfil = emitir(`IFCAXIS2PLACEMENT2D(${emitir('IFCCARTESIANPOINT((0.,0.))')},$)`);
  const perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(L)},${n(P)})`);
  const solido = emitir(`IFCEXTRUDEDAREASOLID(${perfil},${emitir(`IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`)},${ctx.dirZ},${n(A)})`);
  const forma = emitir(`IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solido}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const nome = c.rotulo || CATALOGO_DE_COMPONENTES[c.tipoId]?.rotulo || c.tipoId;
  const tag = rotuloCurto(c.uid, 'componente');
  if (c.familia === 'LOUCA') {
    const predefinido = PREDEFINIDO_DA_LOUCA[c.tipoId] ?? '.USERDEFINED.';
    return emitir(`IFCSANITARYTERMINAL(${guidDe(c.uid, `componente-${c.id}`)},${historico},${s(nome)},$,${s(c.tipoId)},${local},${produtoForma},${s(tag)},${predefinido})`);
  }
  // HVAC (E11.1): a reserva de climatização é EQUIPAMENTO, não mobiliário —
  // split → IfcUnitaryEquipment .SPLITSYSTEM., exaustor → IfcFan, casa de
  // máquinas → IfcBuildingElementProxy .PROVISIONFORSPACE. (é reserva de espaço).
  if (c.familia === 'CLIMATIZACAO') {
    const guid = guidDe(c.uid, `componente-${c.id}`);
    if (c.tipoId === 'EXAUSTOR') return emitir(`IFCFAN(${guid},${historico},${s(nome)},$,${s(c.tipoId)},${local},${produtoForma},${s(tag)},.PROPELLORAXIAL.)`);
    if (c.tipoId === 'CASA_DE_MAQUINAS') return emitir(`IFCBUILDINGELEMENTPROXY(${guid},${historico},${s(nome)},$,${s(c.tipoId)},${local},${produtoForma},${s(tag)},.PROVISIONFORSPACE.)`);
    return emitir(`IFCUNITARYEQUIPMENT(${guid},${historico},${s(nome)},$,${s(c.tipoId)},${local},${produtoForma},${s(tag)},.SPLITSYSTEM.)`);
  }
  const predefinido = c.familia === 'ARMARIO' ? '.SHELF.' : c.tipoId.startsWith('CAMA') ? '.BED.' : c.tipoId === 'MESA_JANTAR' || c.tipoId === 'ESCRIVANINHA' ? '.TABLE.' : c.tipoId === 'CADEIRA' || c.tipoId === 'SOFA' || c.tipoId === 'POLTRONA' ? '.CHAIR.' : '.USERDEFINED.';
  return emitir(`IFCFURNITURE(${guidDe(c.uid, `componente-${c.id}`)},${historico},${s(nome)},$,${s(c.tipoId)},${local},${produtoForma},${s(tag)},${predefinido})`);
}

function emitirTerminal(t: Terminal, ctx: Ctx, localNivel: string): string {
  const { emitir, guidDe, historico } = ctx;
  const medidas = medidasDoTerminal(t);
  const giro = giroDaPeca(t);
  const L = medidas.larguraMm;
  const P = medidas.profundidadeMm;
  const A = medidas.alturaMm;
  const origem = emitir(
    `IFCCARTESIANPOINT((${n(t.at.x)},${n(t.at.y)},${n(t.cotaMm - A / 2)}))`,
  );
  const local = emitir(
    `IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,${direcaoDaPeca(giro, ctx)})`)})`,
  );
  const posPerfil = emitir(
    `IFCAXIS2PLACEMENT2D(${emitir('IFCCARTESIANPOINT((0.,0.))')},$)`,
  );
  const perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(L)},${n(P)})`);
  const solido = emitir(
    `IFCEXTRUDEDAREASOLID(${perfil},${emitir(`IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`)},${ctx.dirZ},${n(A)})`,
  );
  const forma = emitir(
    `IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solido}))`,
  );
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);

  // ⚠️ Ponto SEM classificação, e ponto de outra disciplina, seguem saindo como
  // `IfcFlowTerminal`: é o que o desenho sabe dizer deles. Promovê-los a uma
  // entidade específica seria escolher por quem não escolheu.
  const eletrico = t.disciplina === 'ELETRICA' && t.tipoEletrico ? t.tipoEletrico : null;
  if (!eletrico && t.tipoHidraulico) {
    // E9.3: a placa é IfcSign no IFC4X3 (a classe não existe no IFC4, que segue com o terminal .USERDEFINED.).
    const { entidade, predefinido } = t.tipoHidraulico === 'PLACA' && ctx.esquema === 'IFC4X3' ? { entidade: 'IFCSIGN', predefinido: '.PICTORAL.' } : entidadeDoPontoHidraulico(t.tipoHidraulico);
    // O ObjectType leva o tipo do kernel e, no reservatório, o volume ("RESERVATORIO:1000L").
    const objectType = t.tipoHidraulico === 'RESERVATORIO' && t.volumeL != null ? `${t.tipoHidraulico}:${t.volumeL}L` : t.tipoHidraulico;
    return emitir(
      `${entidade}(${guidDe(t.uid, `terminal-${t.id}`)},${historico},${s(t.tipo)},$,${s(objectType)},` +
        `${local},${produtoForma},${s(rotuloCurto(t.uid, 'terminal'))},${predefinido})`,
    );
  }
  if (!eletrico) {
    return emitir(
      `IFCFLOWTERMINAL(${guidDe(t.uid, `terminal-${t.id}`)},${historico},${s(t.tipo)},$,$,` +
        `${local},${produtoForma},${s(rotuloCurto(t.uid, 'terminal'))})`,
    );
  }
  const { entidade, predefinido, objectType: tipoBase } = entidadeDoPontoEletrico(eletrico);
  // A variante do interruptor viaja no ObjectType ("INTERRUPTOR:PARALELO"):
  // o enum do IFC não distingue three-way de uma seção, e é isso que se lê.
  const objectType = t.interruptor ? `${tipoBase}:${t.interruptor}` : tipoBase;
  return emitir(
    `${entidade}(${guidDe(t.uid, `terminal-${t.id}`)},${historico},${s(t.tipo)},$,${s(objectType)},` +
      `${local},${produtoForma},${s(rotuloCurto(t.uid, 'terminal'))},${predefinido})`,
  );
}

/**
 * O QUADRO como `IfcFlowController` — uma caixa de 400 × 200 × 300 mm.
 *
 * ─── ⚠️ POR QUE NÃO `IfcDistributionBoard`, QUE SERIA O EXATO ───────────────
 *
 * Porque ele **não existe no IFC4 que declaramos**: entrou no IFC4 **ADD2**, e o
 * nosso `FILE_SCHEMA` diz `IFC4`. Medido em 09/09/2026: emitindo
 * `IFCDISTRIBUTIONBOARD`, o `web-ifc` ENCONTRA a linha e falha ao desserializá-la
 * — *"FromRawLineData[...] is not a function"* —, porque a constante existe na
 * lista de tipos e o desserializador do IFC4 não. `IFCDISTRIBUTIONCIRCUIT`, na
 * mesma prova, lê perfeitamente.
 *
 * É a mesma lição do `Position` do perfil: **legal pela norma mais nova e
 * ilegível pelo parser que todo mundo usa**. `IfcFlowController` é o PAI de
 * `IfcDistributionBoard` na taxonomia do IFC — usar o pai quando o subtipo não
 * está no schema declarado diz menos, e não diz errado.
 *
 * ⚠️ E são OITO atributos, não nove: o `PredefinedType` vive no
 * `IfcFlowControllerType`, não na ocorrência. O parser aceitou os dois na
 * medição, e ser aceito não é licença para emitir o que a norma não tem.
 *
 * ⚠️ A caixa é MARCA DE LUGAR, como a do terminal: o desenho sabe ONDE o quadro
 * está e não sabe o modelo dele. Ela não vira grandeza nenhuma — quadro se
 * conta por unidade —, e sem ela a peça seria invisível num arquivo cuja
 * finalidade é coordenação. A cobertura diz isso com todas as letras.
 */
function emitirQuadro(q: Quadro, ctx: Ctx, localNivel: string): string {
  const { emitir, guidDe, historico } = ctx;
  // As medidas DECLARADAS, ou as de sempre. ⚠️ `MEDIDAS_PADRAO_QUADRO` vale
  // exatamente 400 × 300 × 200 justamente para que o arquivo de quem nunca
  // declarou nada continue idêntico byte a byte ao de antes.
  const medidas = medidasDoQuadro(q);
  const giro = giroDaPeca(q);
  const L = medidas.larguraMm;
  const P = medidas.profundidadeMm;
  const A = medidas.alturaMm;
  const origem = emitir(
    `IFCCARTESIANPOINT((${n(q.at.x)},${n(q.at.y)},${n(q.cotaMm - A / 2)}))`,
  );
  const local = emitir(
    `IFCLOCALPLACEMENT(${localNivel},${emitir(`IFCAXIS2PLACEMENT3D(${origem},$,${direcaoDaPeca(giro, ctx)})`)})`,
  );
  const posPerfil = emitir(
    `IFCAXIS2PLACEMENT2D(${emitir('IFCCARTESIANPOINT((0.,0.))')},$)`,
  );
  const perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${posPerfil},${n(L)},${n(P)})`);
  const solido = emitir(
    `IFCEXTRUDEDAREASOLID(${perfil},${emitir(`IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`)},${ctx.dirZ},${n(A)})`,
  );
  const forma = emitir(
    `IFCSHAPEREPRESENTATION(${ctx.subContexto},'Body','SweptSolid',(${solido}))`,
  );
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);

  // E7.1: no IFC4X3 (4.3 ADD2) a classe EXATA existe — `IfcDistributionBoard`,
  // nove atributos, o tipo no `PredefinedType` (QGBT = SWITCHBOARD; centro de
  // medição não tem enum: USERDEFINED com o ObjectType dizendo).
  if (ctx.esquema === 'IFC4X3') {
    const tipo = q.tipo ?? 'QD';
    const predef = tipo === 'QGBT' ? '.SWITCHBOARD.' : tipo === 'MEDICAO' ? '.USERDEFINED.' : '.DISTRIBUTIONBOARD.';
    const objectType = tipo === 'MEDICAO' ? s('CENTRO DE MEDICAO') : '$';
    return emitir(
      `IFCDISTRIBUTIONBOARD(${guidDe(q.uid, `quadro-${q.id}`)},${historico},${s(q.nome)},$,${objectType},` +
        `${local},${produtoForma},${s(rotuloCurto(q.uid, 'quadro'))},${predef})`,
    );
  }
  return emitir(
    `IFCFLOWCONTROLLER(${guidDe(q.uid, `quadro-${q.id}`)},${historico},${s(q.nome)},$,$,` +
      `${local},${produtoForma},${s(rotuloCurto(q.uid, 'quadro'))})`,
  );
}

function emitirMaterialDaParede(w: Wall, produtoParede: string, ctx: Ctx): void {
  const { emitir, guid, historico } = ctx;

  const declaradas =
    w.camadas && w.camadas.length > 0
      ? w.camadas
      : [{ espessuraMm: w.thicknessMm, descricao: undefined, itemCode: undefined }];

  const camadas = declaradas.map((c) => {
    // O nome do material é o que o receptor mostra. A descrição em cache é o
    // rótulo que o usuário escolheu ver; o código entra junto quando existe,
    // porque é ele que liga a camada de volta ao orçamento.
    const nome = c.descricao || c.itemCode || 'Material não especificado';
    const material = emitir(`IFCMATERIAL(${s(nome)},$,$)`);
    return emitir(`IFCMATERIALLAYER(${material},${n(c.espessuraMm)},$,${s(nome)},$,$,$)`);
  });

  const conjunto = emitir(
    // Com modelo (13/12/2026): o nome do conjunto é o do modelo — é o que Revit e ArchiCAD mostram como "tipo".
    `IFCMATERIALLAYERSET((${camadas.join(',')}),${s(w.modelo || `Parede ${w.thicknessMm} mm`)},$)`,
  );
  const uso = emitir(
    `IFCMATERIALLAYERSETUSAGE(${conjunto},.AXIS2.,.POSITIVE.,${n(-w.thicknessMm / 2)},$)`,
  );

  emitir(
    `IFCRELASSOCIATESMATERIAL(${guid(`mat-${w.uid ?? w.id}`)},${historico},$,$,` +
      `(${produtoParede}),${uso})`,
  );
}

/** Ambiente: prisma do anel do EIXO até o pé-direito do nível. */
/**
 * PISO e FORRO do ambiente, como `IfcCovering`.
 *
 * ─── ⚠️ SEM GEOMETRIA, E ISSO É A PARTE HONESTA ─────────────────────────────
 *
 * O desenho sabe a ÁREA do piso e do forro — é o contorno do ambiente. Não sabe
 * a ESPESSURA de nenhum dos dois: não há campo para ela, e ninguém a informou.
 * Emitir um sólido exigiria inventar uma, e um revestimento de 5 cm que
 * ninguém pediu é volume de argamassa saindo num arquivo de coordenação — o
 * número plausível e errado que este módulo recusa em toda parte.
 *
 * Então o revestimento sai como PRODUTO SEM CORPO, carregando o que se sabe: a
 * área, em `Qto_CoveringBaseQuantities`, e a ligação com o ambiente por
 * `IfcRelCoversSpaces`. Um leitor de coordenação vê "há piso de 21,9 m² na
 * Sala"; não vê uma laje de acabamento que não existe no projeto.
 *
 * ─── E POR QUE SÓ PISO E FORRO ──────────────────────────────────────────────
 *
 * Revestimento de PAREDE (`CLADDING`) exigiria dizer QUAIS faces recebem
 * acabamento, e o desenho não diz. Emitir todas seria inventar; escolher
 * algumas, mais ainda. Fica de fora, declarado na cobertura.
 */
function emitirRevestimentos(
  ctx: Ctx,
  espacoProduto: string,
  espaco: Space,
  q: Pick<QuantidadeAmbiente, 'areaPisoM2' | 'perimetroEixoM'> & Partial<Pick<QuantidadeAmbiente, 'piso' | 'forro' | 'rodapeDeclarado' | 'comprimentoRodapeM' | 'areaRodapeM2'>> | undefined,
  psetOpura: (produto: string, uid: string | undefined, rotulo: string | undefined) => void,
): void {
  const { emitir, guidDe, guid, historico } = ctx;
  const areaM2 = q?.areaPisoM2;
  if (!areaM2 || areaM2 <= 0) return;

  // CAMADAS DECLARADAS (E7.2): o mesmo IfcMaterialLayerSet da parede, sem
  // "usage" porque o revestimento não tem corpo — o receptor lê o material e a
  // espessura de cada camada e a espessura total em Width.
  const associarCamadas = (produto: string, camadas: { espessuraM: number; descricao: string; itemCode: string }[], rotulo: string, semente: string) => {
    if (camadas.length === 0) return 0;
    const layers = camadas.map((c) => {
      const nome = c.descricao || c.itemCode || 'Material não especificado';
      const material = emitir(`IFCMATERIAL(${s(nome)},$,$)`);
      return emitir(`IFCMATERIALLAYER(${material},${n(Math.round(c.espessuraM * 1000))},$,${s(nome)},$,$,$)`);
    });
    const total = camadas.reduce((acc, c) => acc + Math.round(c.espessuraM * 1000), 0);
    const conjunto = emitir(`IFCMATERIALLAYERSET((${layers.join(',')}),${s(`${rotulo} ${total} mm`)},$)`);
    emitir(`IFCRELASSOCIATESMATERIAL(${guid(semente)},${historico},$,$,(${produto}),${conjunto})`);
    return total;
  };

  for (const [tipo, sufixo, nome] of [
    ['.FLOORING.', 'piso', 'Piso'],
    ['.CEILING.', 'forro', 'Forro'],
  ] as const) {
    // ⚠️ O uid é DERIVADO, não concatenado. A primeira versão passava
    // `${labelUid}:piso` para `guidDe`, e a guarda de formato o recusou — uid é
    // UUID, não texto livre. `uidDeterministico` gera um UUID de verdade a
    // partir da semente, o que dá o que se queria: piso e forro com identidades
    // DISTINTAS entre si e ESTÁVEIS entre revisões, ambas ancoradas na etiqueta.
    const uidDoRevestimento = espaco.labelUid
      ? uidDeterministico(`${espaco.labelUid}:${sufixo}`)
      : undefined;
    const produto = emitir(
      `IFCCOVERING(${guidDe(uidDoRevestimento, `cov-${sufixo}-${espaco.id}`)},` +
        `${historico},${s(`${nome} — ${espaco.name ?? 'Ambiente'}`)},$,$,$,$,$,${tipo})`,
    );
    const camadas = sufixo === 'piso' ? q?.piso?.camadas ?? [] : q?.forro?.camadas ?? [];
    const espessuraMm = associarCamadas(produto, camadas, nome, `mat-${sufixo}-${espaco.labelUid ?? espaco.id}`);
    emitirQto(ctx, produto, undefined, 'Qto_CoveringBaseQuantities', [
      { classe: 'IFCQUANTITYAREA', nome: 'GrossArea', valor: areaM2, formula: 'área do ambiente' },
      { classe: 'IFCQUANTITYAREA', nome: 'NetArea', valor: areaM2, formula: 'área do ambiente' },
      ...(espessuraMm > 0 ? [{ classe: 'IFCQUANTITYLENGTH' as const, nome: 'Width', valor: espessuraMm, formula: 'soma das camadas declaradas' }] : []),
    ]);
    psetOpura(produto, undefined, undefined);
    if (sufixo === 'forro' && q?.forro) {
      emitirPset(ctx, produto, undefined, 'Pset_OpuraAcabamento', [
        ['RebaixoMm', { tipo: 'IFCREAL', v: Math.round(q.forro.rebaixoM * 1000) }],
        ['Camadas', { tipo: 'IFCLABEL', v: q.forro.camadas.map((c) => `${c.descricao || c.funcao} ${Math.round(c.espessuraM * 1000)}`).join(' + ') }],
      ]);
    }
    emitir(
      `IFCRELCOVERSSPACES(${guidDe(undefined, `cobre-${sufixo}-${espaco.id}`)},${historico},$,$,` +
        `${espacoProduto},(${produto}))`,
    );
  }

  // RODAPÉ DECLARADO (E7.2): comprimento derivado (perímetro − vãos que chegam
  // ao piso), altura e material declarados. `null` = o ambiente não tem.
  const r = q?.rodapeDeclarado;
  if (r && (q?.comprimentoRodapeM ?? 0) > 0) {
    const uidDoRodape = espaco.labelUid ? uidDeterministico(`${espaco.labelUid}:rodape`) : undefined;
    const produto = emitir(
      `IFCCOVERING(${guidDe(uidDoRodape, `cov-rodape-${espaco.id}`)},` +
        `${historico},${s(`Rodapé — ${espaco.name ?? 'Ambiente'}`)},$,${s(r.descricao || r.itemCode || 'Rodapé')},$,$,$,.SKIRTINGBOARD.)`,
    );
    emitirQto(ctx, produto, undefined, 'Qto_CoveringBaseQuantities', [
      { classe: 'IFCQUANTITYLENGTH', nome: 'Length', valor: (q?.comprimentoRodapeM ?? 0) * 1000, formula: 'perímetro − vãos que chegam ao piso' },
      { classe: 'IFCQUANTITYLENGTH', nome: 'Height', valor: r.alturaMm, formula: 'altura declarada' },
      { classe: 'IFCQUANTITYAREA', nome: 'NetArea', valor: q?.areaRodapeM2 ?? 0, formula: 'comprimento × altura' },
    ]);
    const material = emitir(`IFCMATERIAL(${s(r.descricao || r.itemCode || 'Rodapé')},$,$)`);
    emitir(`IFCRELASSOCIATESMATERIAL(${guid(`mat-rodape-${espaco.labelUid ?? espaco.id}`)},${historico},$,$,(${produto}),${material})`);
    psetOpura(produto, undefined, undefined);
    emitir(
      `IFCRELCOVERSSPACES(${guidDe(undefined, `cobre-rodape-${espaco.id}`)},${historico},$,$,` +
        `${espacoProduto},(${produto}))`,
    );
  }
}

function emitirAmbiente(
  espaco: Space,
  peDireitoMm: number,
  ctx: Ctx,
  localNivel: string,
  tipoDeAmbiente: string | null = null,
): string {
  const { emitir, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  // F2-3 (17/12/2026, opção B): o sólido sai do VAZIO — o ambiente no limite, como o Revit exporta o room —, com os
  // furos do vazio (núcleo, parede solta) como vazios do perfil. Sem vazio, o anel de eixo, como sempre.
  const polilinha = (anel: readonly Point[]) => {
    const pontos = anel.map((p) => emitir(`IFCCARTESIANPOINT((${n(p.x)},${n(p.y)}))`));
    return emitir(`IFCPOLYLINE((${pontos.join(',')},${pontos[0]}))`);
  };
  const contorno = polilinha(espaco.vazio?.ring ?? espaco.ring);
  const furos = (espaco.vazio?.holes ?? []).filter((h) => h.length >= 3).map(polilinha);
  const perfil = furos.length
    ? emitir(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,${contorno},(${furos.join(',')}))`)
    : emitir(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${contorno})`);
  const pontoBase = emitir('IFCCARTESIANPOINT((0.,0.,0.))');
  const eixoBase = emitir(`IFCAXIS2PLACEMENT3D(${pontoBase},${dirZ},${dirX})`);
  const solido = emitir(`IFCEXTRUDEDAREASOLID(${perfil},${eixoBase},${dirZ},${n(peDireitoMm)})`);
  const forma = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solido}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma}))`);
  const localEspaco = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixoBase})`);

  // Identidade do ambiente = a da ETIQUETA que o nomeia (ver `Space.labelUid`).
  // Sem etiqueta, cai no GUID por hash — muda a cada revisão, e é honesto que
  // mude: um ambiente sem nome não tem como ser "o mesmo" na versão seguinte.
  //
  // O TIPO do ambiente (banheiro, cozinha…, NBR 5410) vai no `ObjectType`: é o
  // atributo que o IFC reserva para a classificação do usuário, e o Revit o
  // mostra como "Tipo" do ambiente. `PredefinedType` fica `.INTERNAL.` — a
  // regra do schema só EXIGE ObjectType com USERDEFINED, não o proíbe fora.
  // Sem tipo, `$`: "a classificar" não vira um valor inventado.
  return emitir(
    `IFCSPACE(${guidDe(espaco.labelUid, `esp-${espaco.id}`)},${historico},` +
      `${s(espaco.name ?? 'Ambiente')},$,${tipoDeAmbiente ? s(tipoDeAmbiente) : '$'},${localEspaco},${produtoForma},$,.ELEMENT.,.INTERNAL.,$)`,
  );
}

/**
 * Peça estrutural como sólido extrudado, na classe IFC que lhe cabe.
 *
 * ─── EXTRUDADAS PARA CIMA, MENOS A VIGA DE SEÇÃO T ─────────────────────────
 *
 * O perfil é a PEGADA EM PLANTA e a extrusão é vertical, ao longo de
 * `alturaMm`. Numa viga retangular o "correto de manual" seria o oposto — seção
 * transversal varrida ao longo do eixo — mas o sólido resultante é exatamente o
 * mesmo prisma, e este caminho reusa a colocação já provada da parede.
 *
 * ⚠️ A viga de SEÇÃO T é a exceção, e não por gosto: a T varia na ALTURA, não
 * na planta, e não existe pegada que a descreva. Ela sai por `emitirVigaT`, com
 * a seção varrida ao longo do eixo. Ver o cabeçalho daquela função.
 *
 * ─── A COTA ENTRA NO PLACEMENT, NÃO NO PERFIL ───────────────────────────────
 *
 * O `IfcLocalPlacement` do pavimento já está em `elevationMm`; aqui só entra o
 * `baseMm`, que é relativo ao piso. É isso que põe a estaca abaixo do térreo
 * sem inventar um pavimento "Fundação" — e é a mesma decisão do modelo.
 */
/**
 * A viga de SEÇÃO T — uma representação diferente, não um perfil diferente.
 *
 * A viga comum sai como PEGADA EM PLANTA extrudada para cima: perfil
 * (comprimento × largura), extrusão vertical pela altura. Uma T não cabe nesse
 * formato — ela varia na ALTURA, não na planta —, e escrevê-la assim exportaria
 * a caixa cheia: três vezes o concreto, num arquivo que vai justamente para o
 * calculista conferir.
 *
 * Aqui o perfil é o CONTORNO DA SEÇÃO e a extrusão anda ao longo do eixo. A
 * viga retangular continua exatamente como estava: mudar as duas mexeria na
 * representação de todo o acervo por um caso que não a exige.
 *
 * O contorno é centrado na origem, então o placement da peça fica no MEIO da
 * viga e à meia altura — e não na base, como no extrudado para cima.
 */
function emitirVigaT(
  peca: Structural,
  ctx: Ctx,
  localNivel: string,
  t: { mesaAlturaMm: number; almaLarguraMm: number },
  eixo: { cx: number; cy: number; comp: number; anguloDeg: number },
): string {
  const { emitir, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  const classe = CLASSE_IFC[peca.kind];

  const c = contornoDaSecaoT(peca.larguraMm, peca.alturaMm, t);
  const pts = c.map((q) => emitir(`IFCCARTESIANPOINT((${n(q.x)},${n(q.y)}))`));
  const anel = emitir(`IFCPOLYLINE((${pts.join(',')},${pts[0]}))`);
  const perfil = emitir(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${anel})`);

  const rad = (eixo.anguloDeg * Math.PI) / 180;
  const direcao = emitir(`IFCDIRECTION((${n(Math.cos(rad))},${n(Math.sin(rad))},0.))`);
  const centro = emitir(
    `IFCCARTESIANPOINT((${n(eixo.cx)},${n(eixo.cy)},${n(peca.baseMm + peca.alturaMm / 2)}))`,
  );
  const eixoPeca = emitir(`IFCAXIS2PLACEMENT3D(${centro},${dirZ},${direcao})`);

  // O plano do perfil fica DE PÉ e de frente para o eixo: Z do placement na
  // direção da viga (o X local da peça) e X do placement na transversal. Assim
  // o contorno desenha (largura, altura) e a extrusão anda no comprimento.
  const origem = emitir(`IFCCARTESIANPOINT((${n(-eixo.comp / 2)},0.,0.))`);
  const eixoPerfil = emitir(
    `IFCAXIS2PLACEMENT3D(${origem},${dirX},${emitir('IFCDIRECTION((0.,1.,0.))')})`,
  );
  const solido = emitir(
    `IFCEXTRUDEDAREASOLID(${perfil},${eixoPerfil},${dirZ},${n(eixo.comp)})`,
  );
  const forma3d = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solido}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma3d}))`);
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixoPeca})`);

  const nome = peca.rotulo
    ? `${peca.rotulo} — ${nomeDoTipoEstrutural(peca.kind)}`
    : nomeDoTipoEstrutural(peca.kind);
  const tag = peca.rotulo ? s(peca.rotulo) : peca.uid ? s(rotuloCurto(peca.uid, 'structural')) : '$';
  const extra = classe.extra ? `,${classe.extra}` : '';

  return emitir(
    `${classe.entidade}(${guidDe(peca.uid, `est-${peca.id}`)},${historico},${s(nome)},$,$,` +
      `${local},${produtoForma},${tag},${classe.tipo}${extra})`,
  );
}

function emitirEstrutura(peca: Structural, ctx: Ctx, localNivel: string): string {
  const { emitir, guidDe, historico, dirZ, dirX, subContexto } = ctx;
  const forma = FORMA_ESTRUTURAL[peca.kind];
  const classe = CLASSE_IFC[peca.kind];

  let perfil: string;
  let cx = 0;
  let cy = 0;
  let anguloDeg = 0;

  if (forma === 'AREA') {
    // Anel arbitrário, como o ambiente. As coordenadas vão no PERFIL, então o
    // placement fica na origem do nível — só a cota Z entra.
    const pontos = peca.pontos.map((p) => emitir(`IFCCARTESIANPOINT((${n(p.x)},${n(p.y)}))`));
    const contorno = emitir(`IFCPOLYLINE((${pontos.join(',')},${pontos[0]}))`);
    perfil = emitir(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${contorno})`);
  } else if (forma === 'LINHA') {
    const [a, b] = peca.pontos;
    const comp = Math.hypot(b.x - a.x, b.y - a.y);
    cx = (a.x + b.x) / 2;
    cy = (a.y + b.y) / 2;
    anguloDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

    // ── SEÇÃO T: outra REPRESENTAÇÃO, não outro perfil ──────────────────────
    //
    // A viga sai daqui como PEGADA EM PLANTA extrudada para cima: perfil
    // (comprimento × largura), extrusão vertical pela altura. Uma T não cabe
    // nesse formato — ela varia na ALTURA, não na planta —, e escrevê-la assim
    // exportaria a caixa cheia: três vezes o concreto, num arquivo que vai para
    // o calculista conferir.
    //
    // Então a T (e só ela) vira uma seção VARRIDA ao longo do eixo. A viga
    // retangular continua exatamente como estava: mudar as duas mexeria na
    // representação de todo o acervo por um caso que não a exige.
    const t = secaoTValida(peca);
    if (t) return emitirVigaT(peca, ctx, localNivel, t, { cx, cy, comp, anguloDeg });
    perfil = emitir(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ctx.origem2d},${n(comp)},${n(peca.larguraMm)})`);
  } else if (peca.circular) {
    // Círculo de verdade — a mesma razão do `CIRCLE` no DXF: aqui a geometria
    // é o produto, e o quadrado envolvente daria 27% de concreto a mais.
    perfil = emitir(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${n(peca.larguraMm / 2)})`);
    cx = peca.pontos[0].x;
    cy = peca.pontos[0].y;
  } else {
    perfil = emitir(
      `IFCRECTANGLEPROFILEDEF(.AREA.,$,${ctx.origem2d},${n(peca.larguraMm)},${n(peca.profundidadeMm)})`,
    );
    cx = peca.pontos[0].x;
    cy = peca.pontos[0].y;
    anguloDeg = peca.rotacaoDeg;
  }

  const rad = (anguloDeg * Math.PI) / 180;
  const direcao = emitir(`IFCDIRECTION((${n(Math.cos(rad))},${n(Math.sin(rad))},0.))`);

  const centro = emitir(`IFCCARTESIANPOINT((${n(cx)},${n(cy)},${n(peca.baseMm)}))`);
  const eixoPeca = emitir(`IFCAXIS2PLACEMENT3D(${centro},${dirZ},${direcao})`);
  const eixoPerfil = emitir(
    `IFCAXIS2PLACEMENT3D(${emitir('IFCCARTESIANPOINT((0.,0.,0.))')},${dirZ},${dirX})`,
  );

  const solido = emitir(
    `IFCEXTRUDEDAREASOLID(${perfil},${eixoPerfil},${dirZ},${n(peca.alturaMm)})`,
  );
  const forma3d = emitir(`IFCSHAPEREPRESENTATION(${subContexto},'Body','SweptSolid',(${solido}))`);
  const produtoForma = emitir(`IFCPRODUCTDEFINITIONSHAPE($,$,(${forma3d}))`);
  const local = emitir(`IFCLOCALPLACEMENT(${localNivel},${eixoPeca})`);

  const nome = peca.rotulo
    ? `${peca.rotulo} — ${nomeDoTipoEstrutural(peca.kind)}`
    : nomeDoTipoEstrutural(peca.kind);
  // `Tag` recebe o rótulo da prancha: é o campo que os visualizadores mostram
  // na lista, e é por ele que se casa a peça com o projeto estrutural. Sem
  // rótulo, entra o rótulo curto do uid, para a peça não sair anônima.
  const tag = peca.rotulo ? s(peca.rotulo) : peca.uid ? s(rotuloCurto(peca.uid, 'structural')) : '$';
  const extra = classe.extra ? `,${classe.extra}` : '';

  return emitir(
    `${classe.entidade}(${guidDe(peca.uid, `est-${peca.id}`)},${historico},${s(nome)},$,$,` +
      `${local},${produtoForma},${tag},${classe.tipo}${extra})`,
  );
}
