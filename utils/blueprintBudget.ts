/**
 * RF-122 — de-para entre a geometria e o orçamento.
 *
 * É o último trecho do caminho que faz a planta valer alguma coisa: sem ele o
 * quantitativo fica bonito numa tela que ninguém usa para comprar material.
 *
 * ─── A TRAVA QUE JUSTIFICA O MÓDULO: A UNIDADE ──────────────────────────────
 *
 * O erro perigoso aqui não é o de-para vazio — esse aparece na hora. É o de-para
 * ERRADO: apontar a área de piso (m²) para um item cotado por metro linear
 * (rodapé). Nada quebra, nenhuma tela reclama, e sai uma linha de orçamento com
 * número plausível e errado por um fator de 4 ou 5. Só se descobre na obra.
 *
 * Por isso cada medida declara a DIMENSÃO que produz, e um mapeamento cuja
 * unidade do item não bate é **recusado**, não gerado com aviso. Aviso se ignora;
 * linha que não existe, não.
 *
 * ─── PROCEDÊNCIA (RF-121 → §22.1) ───────────────────────────────────────────
 *
 * Toda linha gerada carrega `calculationMemory` com a fórmula que produziu o
 * número, as variáveis de entrada e a versão publicada que a originou. Número de
 * orçamento sem procedência não pode ser conferido, e o PRD exige que a
 * importação continue ligada ao snapshot.
 *
 * ─── REENVIAR NÃO PODE DUPLICAR ─────────────────────────────────────────────
 *
 * O id de cada linha é determinístico e prefixado por estudo. Regerar a partir
 * de uma versão nova SUBSTITUI as linhas daquela planta em vez de empilhar —
 * é a disciplina do CA-08 aplicada na fronteira do orçamento.
 */

import type { BudgetEntry, SinapiItem } from '../types/budget';
import { equivalenciasValidas, type EquivalenciasPorItem, type UnidadeInformada } from './equivalenciaUnidades';
import type { BlueprintModel, DisciplinaDeRede, ParteDaEsquadria, Quantitativos, StructuralKind, TipoDePontoEletrico, TipoDePontoHidraulico } from './blueprintKernel';
import { CATALOGO_DE_COMPONENTES, PARTES_DA_ESQUADRIA, ehConjunto, faseDe, nomeDaEsquadria, nomeDoTipoDeAbertura } from './blueprintKernel';
import { medidasDasPartes, type MedidaDaParte } from './blueprintPartesDaEsquadria';
import { medidasDasPecas } from './blueprintGuardaCorpoPecas';
import type { ArranjoDePeca, ParteDaEscada } from './blueprintKernel';
import { PARTES_DA_ESCADA } from './blueprintKernel';
import { nomeDaCalha } from './blueprintCalhas';
import { ROTULO_DA_CONEXAO, ROTULO_DO_CONDUTOR, TIPOS_DE_CLIMATIZACAO, TIPOS_DE_TERMINAL_DE_AR, materialPadraoDaDisciplina, medidaDaBitola, type MaterialDeTubo, type QuantidadePorBitola } from './blueprintKernel';
import { FICHA_DO_MATERIAL } from './blueprintHidraulicaPressao';
import {
  nomeDoTipoDeAbertura as nomeDoTipo,
  nomeDoTipoEstrutural,
} from './blueprintKernel';
import { familiaDaPeca, type ArmaduraQuantificada } from './blueprintArmadura';
import { ROTULO_DA_DISCIPLINA, ROTULO_DO_PONTO_ELETRICO } from './blueprintRede';
import { ROTULO_DO_PONTO_HIDRAULICO } from './blueprintHidraulica';

/**
 * Dimensão física de uma medida. É o que a unidade do item tem que respeitar.
 * `KG` entrou com a armadura esquemática (16/09/2026): o aço se compra por peso.
 */
export type Dimensao = 'M2' | 'M' | 'M3' | 'UN' | 'KG';

/**
 * `EDIFICACAO` é o escopo do TODO — um valor por nível, não por elemento.
 *
 * Existe porque área construída não é atributo de ambiente, de parede nem de
 * abertura: é do contorno externo. Encaixá-la em `AMBIENTE` produziria uma
 * linha por cômodo com o mesmo número repetido, que somaria errado no
 * orçamento.
 */
export type EscopoMedida = 'AMBIENTE' | 'PAREDE' | 'ABERTURA' | 'EDIFICACAO' | 'ESTRUTURA' | 'TELHADO' | 'ESCADA' | 'INSTALACAO' | 'GUARDA_CORPO' | 'DEMOLICAO' | 'TERRENO';

export interface DefinicaoMedida {
  id: string;
  rotulo: string;
  escopo: EscopoMedida;
  dimensao: Dimensao;
  /** Ajuda a escolher: diz o que a medida É, não como se chama. */
  descricao: string;
}

/**
 * Catálogo de medidas que a geometria sabe produzir.
 *
 * Deliberadamente fechado: o de-para escolhe DENTRE estas, e não uma expressão
 * livre sobre o payload. Expressão livre traria de volta exatamente o problema
 * que a trava de unidade resolve — daria para escrever qualquer coisa e o
 * sistema não teria como saber o que ela significa.
 */
export const MEDIDAS: DefinicaoMedida[] = [
  {
    id: 'AREA_PISO',
    rotulo: 'Área de piso',
    escopo: 'AMBIENTE',
    dimensao: 'M2',
    descricao: 'Contorno recuado em meia espessura de parede. NÃO é a área de eixo.',
  },
  {
    id: 'AREA_CONSTRUIDA',
    rotulo: 'Área construída',
    escopo: 'EDIFICACAO',
    dimensao: 'M2',
    descricao:
      'Contorno externo pela FACE das paredes. Maior que a soma dos pisos — ' +
      'entre os cômodos está a alvenaria. É o número de laje e cobertura.',
  },
  {
    id: 'AREA_PISO_COM_PERDA',
    rotulo: 'Área de piso com perda',
    escopo: 'AMBIENTE',
    dimensao: 'M2',
    descricao: 'Área de piso acrescida da perda da política. Para compra, não para projeto.',
  },
  {
    id: 'COMPRIMENTO_RODAPE',
    rotulo: 'Comprimento de rodapé',
    escopo: 'AMBIENTE',
    dimensao: 'M',
    descricao: 'Perímetro menos os vãos de porta. Janela não interrompe rodapé.',
  },
  {
    id: 'AREA_RODAPE',
    rotulo: 'Área de rodapé',
    escopo: 'AMBIENTE',
    dimensao: 'M2',
    descricao: 'Comprimento de rodapé × altura da política.',
  },
  {
    id: 'PERIMETRO',
    rotulo: 'Perímetro do ambiente',
    escopo: 'AMBIENTE',
    dimensao: 'M',
    descricao: 'Perímetro de eixo, sem desconto de vão.',
  },
  {
    id: 'AREA_PAREDE_UMA_FACE',
    rotulo: 'Área de parede (uma face)',
    escopo: 'PAREDE',
    dimensao: 'M2',
    descricao: 'Face líquida, já descontadas as aberturas.',
  },
  {
    id: 'AREA_PAREDE_DUAS_FACES',
    rotulo: 'Área de parede (duas faces)',
    escopo: 'PAREDE',
    dimensao: 'M2',
    descricao: 'O que se reveste e se pinta dos dois lados. Uma face subestima pela metade.',
  },
  // CORTINA DE VIDRO e BRISE (P2.20): a pele da fachada, à parte da alvenaria.
  {
    id: 'AREA_CORTINA',
    rotulo: 'Cortina de vidro (painéis)',
    escopo: 'PAREDE',
    dimensao: 'M2',
    descricao: 'm² de painel das paredes marcadas como cortina de vidro (face líquida), uma linha por parede; o filtro casa com o painel (vidro, ACM, policarbonato).',
  },
  {
    id: 'COMPRIMENTO_MONTANTE',
    rotulo: 'Montantes e travessas da cortina',
    escopo: 'PAREDE',
    dimensao: 'M',
    descricao: 'Metros de perfil da cortina de vidro: um montante por módulo mais os das pontas, e duas travessas (base e topo).',
  },
  {
    id: 'AREA_BRISE',
    rotulo: 'Brise (fachada sombreada)',
    escopo: 'PAREDE',
    dimensao: 'M2',
    descricao: 'm² de fachada com brise (comprimento × altura da parede), uma linha por parede; as lâminas ficam nas variáveis.',
  },
  {
    id: 'COMPRIMENTO_PAREDE',
    rotulo: 'Comprimento de parede',
    escopo: 'PAREDE',
    dimensao: 'M',
    descricao: 'Eixo a eixo. Serve para verga, contraverga e cinta.',
  },
  {
    id: 'VOLUME_ALVENARIA',
    rotulo: 'Volume de alvenaria',
    escopo: 'PAREDE',
    dimensao: 'M3',
    descricao: 'Face líquida × espessura. O vazio das aberturas já saiu.',
  },
  {
    id: 'CONTAGEM_PORTAS',
    rotulo: 'Portas (unidades)',
    escopo: 'ABERTURA',
    dimensao: 'UN',
    descricao: 'Uma unidade por porta lançada na planta.',
  },
  {
    id: 'CONTAGEM_JANELAS',
    rotulo: 'Janelas (unidades)',
    escopo: 'ABERTURA',
    dimensao: 'UN',
    descricao: 'Uma unidade por janela lançada na planta.',
  },
  {
    id: 'AREA_ESQUADRIAS',
    rotulo: 'Área de esquadrias',
    escopo: 'ABERTURA',
    dimensao: 'M2',
    descricao: 'Largura × altura de cada abertura.',
  },

  // ── Estrutura ────────────────────────────────────────────────────────────
  //
  // SEPARADAS POR FAMÍLIA, e não uma medida "volume de concreto" só. Concreto
  // de pilar, de viga, de laje e de fundação são itens de catálogo diferentes:
  // fck diferente, bombeamento diferente, produtividade de lançamento
  // diferente. Um total único forçaria o usuário a mapear tudo para um item só
  // e o orçamento sairia com um número plausível e errado — exatamente o modo
  // de falha que o cabeçalho deste arquivo descreve.
  {
    id: 'VOLUME_CONCRETO_PILAR',
    rotulo: 'Concreto — pilares',
    escopo: 'ESTRUTURA',
    dimensao: 'M3',
    descricao: 'Seção × altura de cada pilar. Seção redonda usa π, não o quadrado envolvente.',
  },
  {
    id: 'VOLUME_CONCRETO_VIGA',
    rotulo: 'Concreto — vigas',
    escopo: 'ESTRUTURA',
    dimensao: 'M3',
    descricao: 'Comprimento do eixo × base × altura da seção. Não inclui viga de fundação.',
  },
  {
    id: 'VOLUME_CONCRETO_LAJE',
    rotulo: 'Concreto — lajes',
    escopo: 'ESTRUTURA',
    dimensao: 'M3',
    descricao: 'Área do contorno desenhado × espessura.',
  },
  {
    id: 'VOLUME_CONCRETO_FUNDACAO',
    rotulo: 'Concreto — fundação',
    escopo: 'ESTRUTURA',
    dimensao: 'M3',
    descricao: 'Estacas, blocos de coroamento e vigas de fundação somados — tudo abaixo do piso.',
  },
  {
    id: 'AREA_FORMA_PILAR',
    rotulo: 'Fôrma — pilares',
    escopo: 'ESTRUTURA',
    dimensao: 'M2',
    descricao: 'Perímetro da seção × altura. Topo e base não são cofrados.',
  },
  {
    id: 'AREA_FORMA_VIGA',
    rotulo: 'Fôrma — vigas',
    escopo: 'ESTRUTURA',
    dimensao: 'M2',
    descricao: 'Duas laterais mais o fundo: (2 × altura + base) × comprimento.',
  },
  {
    id: 'AREA_FORMA_LAJE',
    rotulo: 'Fôrma — lajes',
    escopo: 'ESTRUTURA',
    dimensao: 'M2',
    descricao: 'Só o fundo. A borda depende de onde a laje encosta em viga, e o desenho não diz.',
  },
  {
    id: 'AREA_FORMA_FUNDACAO',
    rotulo: 'Fôrma — fundação',
    escopo: 'ESTRUTURA',
    dimensao: 'M2',
    descricao:
      'Blocos e vigas de fundação. Estaca escavada normalmente não usa fôrma — ' +
      'não mapeie esta medida se for o caso.',
  },
  {
    id: 'COMPRIMENTO_ESTACA',
    rotulo: 'Estacas (metro perfurado)',
    escopo: 'ESTRUTURA',
    dimensao: 'M',
    descricao: 'Profundidade somada. É como a estaca é cotada — por metro, não por volume.',
  },
  {
    id: 'CONTAGEM_PILARES',
    rotulo: 'Pilares (unidades)',
    escopo: 'ESTRUTURA',
    dimensao: 'UN',
    descricao: 'Uma unidade por pilar lançado na planta.',
  },
  {
    id: 'CONTAGEM_ESTACAS',
    rotulo: 'Estacas (unidades)',
    escopo: 'ESTRUTURA',
    dimensao: 'UN',
    descricao: 'Uma unidade por estaca. Serve para mobilização e arrasamento, cotados por peça.',
  },
  // ── Aço — armadura esquemática (16/09/2026) ──────────────────────────────
  // Pré-quantitativo: mínimos da NBR 6118 por peça + piso pela taxa de
  // referência do estudo (hipóteses em `blueprint_study_armadura`). Não é
  // detalhamento; a descrição de cada medida diz isso a quem mapeia.
  {
    id: 'PESO_ACO_PILAR',
    rotulo: 'Peso de aço — pilares',
    escopo: 'ESTRUTURA',
    dimensao: 'KG',
    descricao: 'kg de aço dos pilares pela armadura esquemática (mínimos NBR 6118 + taxa de referência do estudo). Pré-quantitativo, não detalhamento.',
  },
  {
    id: 'PESO_ACO_VIGA',
    rotulo: 'Peso de aço — vigas',
    escopo: 'ESTRUTURA',
    dimensao: 'KG',
    descricao: 'kg de aço das vigas (as de fundação contam em fundação) pela armadura esquemática.',
  },
  {
    id: 'PESO_ACO_LAJE',
    rotulo: 'Peso de aço — lajes',
    escopo: 'ESTRUTURA',
    dimensao: 'KG',
    descricao: 'kg de aço das lajes pela armadura esquemática (malha inferior nas duas direções + taxa de referência).',
  },
  {
    id: 'PESO_ACO_FUNDACAO',
    rotulo: 'Peso de aço — fundação',
    escopo: 'ESTRUTURA',
    dimensao: 'KG',
    descricao: 'kg de aço de estacas, blocos de coroamento e vigas de fundação pela armadura esquemática.',
  },
  {
    id: 'PESO_ACO_TOTAL',
    rotulo: 'Peso de aço — toda a estrutura',
    escopo: 'ESTRUTURA',
    dimensao: 'KG',
    descricao: 'kg de aço de todas as peças estruturais da planta. Não combine com as medidas por família — contaria duas vezes.',
  },

  // ── Instalações hidráulicas (18/09/2026) ─────────────────────────────────
  //
  // Até aqui NENHUMA medida de instalação chegava ao orçamento: o quantitativo
  // já somava tubo por bitola e ponto por tipo, mas o de-para não tinha como
  // escolher. Uma linha por DN (é assim que se compra tubo) e uma por
  // classificação de ponto (chuveiro, vaso, ralo…). O filtro por texto casa
  // com o rótulo ("Água fria DN 25", "Chuveiro") para o de-para pegar só o DN
  // ou só a peça que quer.
  {
    id: 'COMPRIMENTO_TUBO_AGUA_FRIA',
    rotulo: 'Tubulação de água fria',
    escopo: 'INSTALACAO',
    dimensao: 'M',
    descricao: 'Metros de tubo de água fria, uma linha por diâmetro (DN). O comprimento é o real, com prumadas.',
  },
  {
    id: 'COMPRIMENTO_TUBO_AGUA_QUENTE',
    rotulo: 'Tubulação de água quente',
    escopo: 'INSTALACAO',
    dimensao: 'M',
    descricao: 'Metros de tubo de água quente, uma linha por diâmetro (DN).',
  },
  {
    id: 'COMPRIMENTO_TUBO_ESGOTO',
    rotulo: 'Tubulação de esgoto',
    escopo: 'INSTALACAO',
    dimensao: 'M',
    descricao: 'Metros de tubo de esgoto, uma linha por diâmetro (DN), com o caimento e as prumadas.',
  },
  // ÁGUAS PLUVIAIS (E8.2 do roadmap hidrossanitário): o tubo e a calha são compras diferentes.
  {
    id: 'COMPRIMENTO_TUBO_PLUVIAL',
    rotulo: 'Tubulação de águas pluviais',
    escopo: 'INSTALACAO',
    dimensao: 'M',
    descricao: 'Metros de condutor pluvial (vertical e horizontal), uma linha por diâmetro (DN). A calha fica na medida dela.',
  },
  {
    id: 'COMPRIMENTO_CALHA',
    rotulo: 'Calha',
    escopo: 'INSTALACAO',
    dimensao: 'M',
    descricao: 'Metros de calha, uma linha por seção e medida ("Calha meia-cana ø150", "Calha retangular 200 mm").',
  },
  {
    id: 'COMPRIMENTO_ELETRODUTO',
    rotulo: 'Eletroduto',
    escopo: 'INSTALACAO',
    dimensao: 'M',
    descricao: 'Metros de eletroduto, uma linha por bitola.',
  },
  // F25 da casa automática: a TERRAPLENAGEM do estudo (o platô, os taludes e os muros de arrimo) vem pelos extras —
  // recalculada da topografia publicada no snapshot e da premissa do estudo; não está no quantitativo.
  {
    id: 'VOLUME_CORTE',
    rotulo: 'Corte (terraplenagem)',
    escopo: 'TERRENO',
    dimensao: 'M3',
    descricao: 'Volume de corte em banco do platô e dos taludes (a premissa de terraplenagem do estudo contra a topografia publicada).',
  },
  {
    id: 'VOLUME_ATERRO',
    rotulo: 'Aterro (terraplenagem)',
    escopo: 'TERRENO',
    dimensao: 'M3',
    descricao: 'Volume de aterro compactado do platô e dos taludes (a premissa de terraplenagem do estudo contra a topografia publicada).',
  },
  {
    id: 'AREA_MURO_ARRIMO',
    rotulo: 'Muro de arrimo (face)',
    escopo: 'TERRENO',
    dimensao: 'M2',
    descricao: 'Área de face de cada muro de arrimo das bordas do platô (∫ |terreno − platô| ao longo dele), uma linha por muro.',
  },
  // SUB-REGIÕES DO TERRENO (P2.19): as áreas externas por material vêm pelos extras (não estão no quantitativo).
  {
    id: 'AREA_SUBREGIAO',
    rotulo: 'Sub-região do terreno (por material)',
    escopo: 'TERRENO',
    dimensao: 'M2',
    descricao: 'Área em planta de cada sub-região do terreno (grama, intertravado, concreto…), uma linha por sub-região; o filtro casa com o material ou o nome.',
  },
  {
    id: 'COMPRIMENTO_DUTO',
    rotulo: 'Duto de ar (mecânica)',
    escopo: 'INSTALACAO',
    dimensao: 'M',
    descricao: 'Metros de duto da disciplina mecânica (P2.2), uma linha por diâmetro equivalente.',
  },
  // E9.2 do roadmap de climatização (07/10/2026): a linha, o dreno, a chapa do duto e os equipamentos.
  {
    id: 'COMPRIMENTO_TUBO_FRIGORIGENA',
    rotulo: 'Linha frigorígena (cobre)',
    escopo: 'INSTALACAO',
    dimensao: 'M',
    descricao: 'Metros de linha frigorígena, uma linha por par de diâmetros (Ø líquido/sucção) e isolamento — o par corre junto e se compra junto.',
  },
  {
    id: 'COMPRIMENTO_TUBO_DRENO_AC',
    rotulo: 'Dreno de condensado',
    escopo: 'INSTALACAO',
    dimensao: 'M',
    descricao: 'Metros de tubo de dreno do ar-condicionado, uma linha por diâmetro (DN).',
  },
  {
    id: 'AREA_CHAPA_DUTO',
    rotulo: 'Chapa de duto (m²)',
    escopo: 'INSTALACAO',
    dimensao: 'M2',
    descricao: 'Área de chapa dos dutos rígidos (galvanizada ou painel), uma linha por seção: perímetro × comprimento real, sem perdas. O duto flexível fica na medida de comprimento.',
  },
  {
    id: 'CONTAGEM_EQUIPAMENTOS_CLIMATIZACAO',
    rotulo: 'Equipamentos de climatização',
    escopo: 'INSTALACAO',
    dimensao: 'UN',
    descricao: 'Evaporadoras, condensadoras, derivadores VRF, exaustores, bombas e pontos de dreno — uma linha por tipo e especificação (capacidade em BTU/h, vazão).',
  },
  // E0.4 do roadmap de climatização (04/10/2026): até aqui o difusor entrava em
  // `CONTAGEM_PONTOS_HIDRAULICOS`, que filtrava só "não elétrica". A medida mentia pelo nome.
  {
    id: 'CONTAGEM_TERMINAIS_DE_AR',
    rotulo: 'Terminais de ar (mecânica)',
    escopo: 'INSTALACAO',
    dimensao: 'UN',
    descricao: 'Difusores, grelhas e tomadas de ar da disciplina mecânica, uma linha por nome do terminal; o filtro casa com o nome.',
  },
  {
    id: 'CONTAGEM_CONEXOES',
    rotulo: 'Conexões hidráulicas',
    escopo: 'INSTALACAO',
    dimensao: 'UN',
    descricao: 'Joelhos, tês, junções 45°, luvas e reduções por disciplina, tipo e diâmetro — deduzidas dos encontros de trechos, mais as lançadas à mão.',
  },
  {
    id: 'CONTAGEM_PONTOS_HIDRAULICOS',
    rotulo: 'Pontos hidráulicos',
    escopo: 'INSTALACAO',
    dimensao: 'UN',
    descricao: 'Peças hidráulicas por tipo — chuveiro, vaso, lavatório, ralo, caixa sifonada, caixa d\'água, registro… Uma linha por tipo e disciplina.',
  },

  // ── Instalações elétricas (29/09/2026, E0.3 do roadmap elétrico) ─────────
  //
  // Até aqui só o ELETRODUTO chegava ao orçamento: nenhum fio, quadro,
  // disjuntor, DR ou ponto elétrico tinha medida — e o metro de condutor é a
  // maior verba da elétrica residencial. Uma linha por seção de fio (é assim
  // que se compra), por In de disjuntor, por tipo de ponto.
  {
    id: 'COMPRIMENTO_CONDUTOR',
    rotulo: 'Condutor elétrico (fio)',
    escopo: 'INSTALACAO',
    dimensao: 'M',
    descricao: 'Metros de condutor por seção (mm²): condutores declarados em cada eletroduto × comprimento real, repartidos pelos circuitos. Sem retorno modelado — a contagem é a do eletroduto. Circuito sem seção declarada sai numa linha "sem seção".',
  },
  {
    id: 'CONTAGEM_PONTOS_ELETRICOS',
    rotulo: 'Pontos elétricos',
    escopo: 'INSTALACAO',
    dimensao: 'UN',
    descricao: 'Tomadas (TUG/TUE), pontos de luz, interruptores, pontos de dados e ligações diretas por tipo — uma linha por tipo (e código, quando a peça tem).',
  },
  {
    id: 'CONTAGEM_QUADROS',
    rotulo: 'Quadros de distribuição',
    escopo: 'INSTALACAO',
    dimensao: 'UN',
    descricao: 'Um por quadro do desenho; o rótulo é o nome do quadro (filtre pelo nome para orçar um só).',
  },
  {
    id: 'CONTAGEM_DISJUNTORES',
    rotulo: 'Disjuntores',
    escopo: 'INSTALACAO',
    dimensao: 'UN',
    descricao: 'Disjuntores dos circuitos por In e curva declarados e Icn do quadro (uma linha por combinação). O disjuntor geral do quadro não entra: é calculado, não declarado (E4).',
  },
  {
    id: 'CONTAGEM_DR',
    rotulo: 'Dispositivos DR',
    escopo: 'INSTALACAO',
    dimensao: 'UN',
    descricao: 'Dispositivos DR por corrente nominal, sensibilidade e polos (uma linha por combinação). Os declarados no circuito (legado) saem como "30 mA, In não declarado".',
  },
  {
    id: 'CONTAGEM_DPS',
    rotulo: 'DPS (proteção contra surtos)',
    escopo: 'INSTALACAO',
    dimensao: 'UN',
    descricao: 'Dispositivos de proteção contra surtos declarados nos quadros, por classe, In (kA) e Up (kV) — uma linha por combinação.',
  },

  // ── Telhado ──────────────────────────────────────────────────────────────
  //
  // DUAS medidas, e a primeira é a que compra. Telha, manta e madeiramento são
  // cotados pela superfície INCLINADA; a área em planta existe para conferir o
  // desenho e para o raro item cotado por projeção (calha por metro não é este
  // caso). Oferecer só a projetada faria o orçamento comprar 4,4% a menos a
  // 30% de inclinação — e 41% a menos a 45° — sem nenhuma tela avisar.
  {
    id: 'AREA_TELHADO',
    rotulo: 'Telhado — área real (inclinada)',
    escopo: 'TELHADO',
    dimensao: 'M2',
    descricao: 'Superfície inclinada de cada água: área projetada × √(1 + inclinação²). É a área que compra telha.',
  },
  {
    // F27-D5 da casa automática (19/10/2026): a laje que fica ao tempo — o terraço do 2º recuado, a laje sem telhado —
    // leva impermeabilização, proteção mecânica e caimento; é por esta área que se cotam.
    id: 'AREA_LAJE_DESCOBERTA',
    rotulo: 'Laje descoberta (terraço) — área a impermeabilizar',
    escopo: 'TELHADO',
    dimensao: 'M2',
    descricao: 'A parte de cada laje que não fica sob telhado nem sob cômodo do pavimento de cima: o terraço e a laje ao tempo. É a área da impermeabilização.',
  },
  {
    id: 'AREA_TELHADO_PROJETADA',
    rotulo: 'Telhado — área projetada (em planta)',
    escopo: 'TELHADO',
    dimensao: 'M2',
    descricao: 'A sombra da água em planta. Serve à conferência; para telha, use a área real.',
  },
  // ── Escada e rampa ───────────────────────────────────────────────────────
  //
  // O DEGRAU é a unidade da escada no orçamento: revestimento, rodapé de
  // degrau e a própria execução em concreto são cotados por espelho, não por
  // metro quadrado. A pegada existe para o que se cota por área — o piso da
  // rampa, a forma da laje inclinada.
  {
    id: 'DEGRAUS',
    rotulo: 'Escada — degraus (espelhos)',
    escopo: 'ESCADA',
    dimensao: 'UN',
    descricao: 'Número de espelhos de cada escada, derivado do desnível até o pavimento de cima. Rampa conta zero.',
  },
  {
    id: 'AREA_ESCADA',
    rotulo: 'Escada/rampa — pegada em planta',
    escopo: 'ESCADA',
    dimensao: 'M2',
    descricao: 'Área da pegada de cada escada ou rampa em planta. É o que sai do piso e o que se reveste na rampa.',
  },
  // GUARDA-CORPO E CORRIMÃO (E7.3): metro linear é como se compra; a área
  // (comprimento × altura) serve ao vidro e ao gradil cotados por m². Peça com
  // item de catálogo declarado também sai direto por `gerarLancamentosDeGuardaCorpos`.
  {
    id: 'COMPRIMENTO_GUARDA_CORPO',
    rotulo: 'Guarda-corpo — comprimento',
    escopo: 'GUARDA_CORPO',
    dimensao: 'M',
    descricao: 'Comprimento da polilinha de cada guarda-corpo (não inclui corrimão).',
  },
  {
    id: 'AREA_GUARDA_CORPO',
    rotulo: 'Guarda-corpo — área (comprimento × altura)',
    escopo: 'GUARDA_CORPO',
    dimensao: 'M2',
    descricao: 'Para vidro e gradil cotados por m².',
  },
  {
    id: 'COMPRIMENTO_CORRIMAO',
    rotulo: 'Corrimão — comprimento',
    escopo: 'GUARDA_CORPO',
    dimensao: 'M',
    descricao: 'Comprimento da polilinha de cada corrimão.',
  },
  // MURO (kernel 0.104.0, F26 da casa automática): a alvenaria e a grade por m² de face nos trechos cheios, o percurso
  // em metro (fundação, chapim) e os portões por peça. Escopo do TERRENO: o muro é do lote, não da edificação.
  {
    id: 'AREA_MURO_ALVENARIA',
    rotulo: 'Muro — alvenaria (face)',
    escopo: 'TERRENO',
    dimensao: 'M2',
    descricao: 'Face de alvenaria de cada muro nos trechos cheios (sem os portões): o muro inteiro, ou a mureta no misto.',
  },
  {
    id: 'AREA_MURO_GRADE',
    rotulo: 'Muro — grade (face)',
    escopo: 'TERRENO',
    dimensao: 'M2',
    descricao: 'Face de grade de cada muro nos trechos cheios: a grade inteira, ou acima da mureta no misto.',
  },
  {
    id: 'COMPRIMENTO_MURO',
    rotulo: 'Muro — comprimento',
    escopo: 'TERRENO',
    dimensao: 'M',
    descricao: 'Trechos cheios de cada muro (sem os portões) — a fundação corrida e o chapim.',
  },
  {
    id: 'PORTAO_PEDESTRE',
    rotulo: 'Portão de pedestre',
    escopo: 'TERRENO',
    dimensao: 'UN',
    descricao: 'Cada portão de pedestre dos muros, com a largura do vão.',
  },
  {
    id: 'PORTAO_GARAGEM',
    rotulo: 'Portão de garagem',
    escopo: 'TERRENO',
    dimensao: 'UN',
    descricao: 'Cada portão de garagem dos muros, com a largura do vão.',
  },
  // DEMOLIÇÃO (E10.2): o que está marcado A DEMOLIR. Sai por peça, como as
  // medidas de construção, e NÃO entra nas medidas acima — parede a demolir não
  // é parede que se compra. A existente (que fica) não sai em lugar nenhum.
  {
    id: 'DEMOLICAO_AREA_PAREDE',
    rotulo: 'Demolição — área de parede',
    escopo: 'DEMOLICAO',
    dimensao: 'M2',
    descricao: 'Área de face líquida (uma face) de cada parede marcada A DEMOLIR.',
  },
  {
    id: 'DEMOLICAO_VOLUME_ALVENARIA',
    rotulo: 'Demolição — volume de alvenaria',
    escopo: 'DEMOLICAO',
    dimensao: 'M3',
    descricao: 'Volume de cada parede marcada A DEMOLIR (comprimento × altura × espessura, menos vãos). É também o entulho a remover.',
  },
  {
    id: 'DEMOLICAO_ABERTURAS',
    rotulo: 'Demolição — esquadrias a remover',
    escopo: 'DEMOLICAO',
    dimensao: 'UN',
    descricao: 'Uma por porta, janela ou vão marcado A DEMOLIR.',
  },
  {
    id: 'DEMOLICAO_VOLUME_CONCRETO',
    rotulo: 'Demolição — volume de concreto',
    escopo: 'DEMOLICAO',
    dimensao: 'M3',
    descricao: 'Volume de cada peça estrutural marcada A DEMOLIR.',
  },
];

export const MEDIDA_POR_ID = new Map(MEDIDAS.map((m) => [m.id, m]));

/** Uma linha do de-para. Configuração da organização — mutável, versionada não. */
export interface MapeamentoOrcamento {
  id: string;
  organization_id: string;
  /** Id de `MEDIDAS`. */
  medida: string;
  /** Código no catálogo — SINAPI ou base própria, é o mesmo espaço de códigos. */
  item_code: string;
  /** Onde a linha cai na EAP do orçamento. */
  phase: string;
  budget_group: string;
  /**
   * `TOTAL` soma tudo numa linha; `POR_ELEMENTO` gera uma por ambiente/parede.
   *
   * Não há default óbvio: por elemento preserva a medição por ambiente e o
   * `location.room` do orçamento, mas uma planta de 40 ambientes × 3 medidas
   * vira 120 linhas. Quem monta o orçamento decide, mapeamento a mapeamento.
   */
  agrupamento: 'TOTAL' | 'POR_ELEMENTO';
  /**
   * Opcional: só aplica a ambientes cujo nome contenha um destes termos.
   * Existe porque revestimento de parede é de área molhada, não da casa inteira.
   * Vazio = todos.
   */
  filtro_ambiente: string[];
  active: boolean;
}

/** Mapeamento com o item já resolvido no catálogo. */
export interface MapeamentoResolvido {
  mapeamento: MapeamentoOrcamento;
  item: SinapiItem | null;
}

export interface Divergencia {
  mapeamentoId: string;
  medida: string;
  itemCode: string;
  motivo: string;
  /**
   * A linha SAIU, só parte das medidas ficou fora (a rampa numa linha de degrau em un/m — 12/12/2026). O painel mostra
   * à parte, sem contar como linha recusada. Ausente = recusa: nenhuma linha foi gerada.
   */
  parcial?: true;
}

export interface ResultadoGeracao {
  entries: BudgetEntry[];
  divergencias: Divergencia[];
}

/**
 * Normaliza a unidade escrita no catálogo para uma dimensão.
 *
 * O SINAPI é irregular: 'M2', 'M²', 'm2', 'UN', 'UND', 'VB'. Comparar string
 * crua reprovaria mapeamento correto, o que empurraria o usuário a desligar a
 * trava — e uma trava desligada é pior do que trava nenhuma, porque dá a
 * impressão de que alguém conferiu.
 */
export function dimensaoDaUnidade(unidade: string | undefined | null): Dimensao | null {
  if (!unidade) return null;
  const u = unidade
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[\s.]/g, '');

  if (['M2', 'M²', 'MT2', 'METROQUADRADO'].includes(u)) return 'M2';
  if (['M3', 'M³', 'MT3', 'METROCUBICO'].includes(u)) return 'M3';
  if (['M', 'ML', 'MT', 'METRO', 'METROLINEAR'].includes(u)) return 'M';
  if (['UN', 'UND', 'UNID', 'UNIDADE', 'PC', 'PÇ', 'CJ', 'CONJ'].includes(u)) return 'UN';
  if (['KG', 'KGF', 'QUILO', 'QUILOGRAMA'].includes(u)) return 'KG';
  return null;
}

/**
 * EQUIVALÊNCIA DE UNIDADES (21/11/2026): a medida sai numa grandeza e o item é cotado
 * noutra (ex.: medida em M, aço em KG). Com equivalência cadastrada (1 M = 0,245 KG), a
 * linha é gerada na unidade do item: quantidade = valor medido × fator. Sem equivalência,
 * `null` — e a TRAVA continua recusando, como sempre. Plano 2026-11-21-equivalencia-unidades.
 */
export interface UnidadeResolvida {
  dimensao: Dimensao;
  /** Quanto da unidade do item vale 1 unidade medida (1 = a própria unidade do item). */
  fator: number;
  unidadeInformada?: UnidadeInformada;
}

export function resolverUnidadeDaMedida(
  item: { code: string; unit?: string | null },
  aceitas: readonly Dimensao[],
  equivalencias: EquivalenciasPorItem = new Map(),
): UnidadeResolvida | null {
  const propria = dimensaoDaUnidade(item.unit);
  if (propria && aceitas.includes(propria)) return { dimensao: propria, fator: 1 };
  for (const e of equivalenciasValidas(item.code, item.unit, equivalencias)) {
    const d = dimensaoDaUnidade(e.unidade);
    if (d && aceitas.includes(d)) {
      return { dimensao: d, fator: e.fator, unidadeInformada: { unidade: e.unidade, unidadeBase: e.unidadeBase, fator: e.fator } };
    }
  }
  return null;
}

/** Os campos que a conversão acrescenta à linha (só a quantidade, sem conversão). */
export const comFator = (res: UnidadeResolvida | null | undefined, valor: number) =>
  res && res.unidadeInformada
    ? { quantity: valor * res.fator, unidadeInformada: res.unidadeInformada }
    : { quantity: valor };

/**
 * A memória de cálculo da linha com conversão de unidade (pequenos adiados da 3c, 11/12/2026): o `result` é a
 * quantidade da linha (já convertida), a fórmula diz "× fator" e as variáveis registram a equivalência — a regra que
 * `gerarLancamentos` já seguia. Sem conversão, a memória fica como veio.
 */
function memoriaComFator<M extends { formula: string; variables: Record<string, unknown>; result: number }>(res: UnidadeResolvida | null | undefined, mem: M): M {
  if (!res || !res.unidadeInformada) return mem;
  const u = res.unidadeInformada;
  return { ...mem, formula: `(${mem.formula}) × fator`, variables: { ...mem.variables, fator: res.fator, equivalencia: `1 ${u.unidade} = ${res.fator} ${u.unidadeBase}` }, result: mem.result * res.fator };
}

const DICA_EQUIVALENCIA = ' Se o item puder ser medido nesta grandeza, cadastre a equivalência em Engenharia › Composições.';

export interface ValorMedido {
  /**
   * Identificador ESTÁVEL do elemento — entra no id da linha.
   *
   * ⚠️ É o `uid` (Etapa 1), e não o `id` do kernel. Até 06/09/2026 era o id, que
   * é POSICIONAL: `modelFromCanonicalPayload` renumera na ordem canônica a cada
   * publicação, então inserir uma parede antes das outras trocava o id de todas
   * as seguintes — e com ele o id da linha de orçamento de paredes que ninguém
   * tocou. Quem tivesse anotação ou vínculo preso ao id perdia, em silêncio.
   *
   * O ambiente é o único que pode cair de volta no id: ele é derivado e sem
   * etiqueta não tem uid. Nesse caso a linha É instável, e isso é o fato — não
   * um detalhe a esconder atrás de um id que parece identidade.
   */
  ref: string;
  /** Nome legível para `location.room` e para a memória de cálculo. */
  rotulo: string;
  valor: number;
  formula?: string;
  variaveis: Record<string, number | string>;
}

/**
 * O que acompanha o quantitativo sem estar nele: a armadura esquemática, que
 * depende das hipóteses do ESTUDO (e por isso não entra em `computeQuantities`,
 * cujo cache é por snapshot e versão da política).
 */
export interface ExtrasDaGeracao {
  armadura?: ArmaduraQuantificada;
  /** SUB-REGIÕES DO TERRENO (P2.19): `medirSubRegioes(model)`. */
  subRegioes?: { uid: string; nome: string; rotuloDoMaterial: string; material: string; permeavel: boolean; areaM2: number }[];
  /** Equivalência de unidades (21/11/2026): a medida converte para a unidade do item. */
  equivalencias?: EquivalenciasPorItem;
  /** F25: a terraplenagem do estudo, recalculada da topografia do snapshot (`terraplenagemDoOrcamento`). */
  terraplenagem?: TerraplenagemDoOrcamento | null;
  /** F27-D5: as lajes descobertas (o terraço e a laje sem telhado do último pavimento) — `lajesDescobertas(model)`. */
  lajesDescobertas?: { uid: string; rotulo: string; areaM2: number }[];
}

/** F25: o que o orçamento lê da terraplenagem do estudo. */
export interface TerraplenagemDoOrcamento {
  base: string;
  cotaPlatoM: number;
  /** A versão da topografia (a publicada no snapshot) que deu os volumes. */
  versaoDaTopografia: number | null;
  corteM3: number;
  aterroM3: number;
  muros: { aresta: number; comprimentoM: number; alturaMaxM: number; areaDeFaceM2: number }[];
}

/**
 * Extrai da leitura do quantitativo os valores de uma medida, elemento a elemento. Exportada para o levantamento por
 * nível (`utils/blueprintLevantamento.ts`): a mesma conta do envio ao orçamento, nunca uma segunda.
 */
export function medir(quant: Quantitativos, medidaId: string, filtro: string[], extras: ExtrasDaGeracao = {}): ValorMedido[] {
  const combina = (nome: string | undefined) => {
    if (filtro.length === 0) return true;
    const n = (nome ?? '').toLowerCase();
    return filtro.some((f) => n.includes(f.trim().toLowerCase()));
  };

  switch (medidaId) {
    case 'AREA_PISO':
    case 'AREA_PISO_COM_PERDA':
    case 'COMPRIMENTO_RODAPE':
    case 'AREA_RODAPE':
      // RODAPÉ COMO ELEMENTO (P2.21): com trechos desenhados, uma linha por trecho (o filtro casa com item ou descrição); sem trecho, o derivado por ambiente abaixo.
      if ((medidaId === 'COMPRIMENTO_RODAPE' || medidaId === 'AREA_RODAPE') && (quant.rodapes ?? []).length > 0) {
        return quant.rodapes
          .filter((r) => combina(r.descricao) || combina(r.itemCode))
          .map((r) => ({
            ref: r.uid,
            rotulo: `Rodapé ${r.descricao || r.itemCode || ''} ${r.comprimentoM.toFixed(2)} m · ${r.alturaMm} mm${r.sugerido ? ' (sugerido)' : ''}`,
            valor: medidaId === 'COMPRIMENTO_RODAPE' ? r.comprimentoM : r.areaM2,
            formula: medidaId === 'COMPRIMENTO_RODAPE' ? 'comprimento do trecho desenhado' : 'comprimento do trecho × altura',
            variaveis: { itemCode: r.itemCode, alturaMm: r.alturaMm, comprimentoM: r.comprimentoM, areaM2: r.areaM2 },
          }));
      }
    case 'PERIMETRO':
      return quant.ambientes
        .filter((a) => combina(a.nome))
        .map((a) => ({
          ref: a.uid ?? a.spaceId,
          rotulo: a.nome ?? 'Ambiente sem nome',
          valor:
            medidaId === 'AREA_PISO' ? a.areaPisoM2
              : medidaId === 'AREA_PISO_COM_PERDA' ? a.areaPisoComPerdaM2
              : medidaId === 'COMPRIMENTO_RODAPE' ? a.comprimentoRodapeM
              : medidaId === 'AREA_RODAPE' ? a.areaRodapeM2
              : a.perimetroEixoM,
          formula: a.formulaAreaPiso,
          variaveis: {
            ambiente: a.nome ?? a.spaceId,
            areaEixoM2: a.areaEixoM2,
            areaPisoM2: a.areaPisoM2,
            perimetroEixoM: a.perimetroEixoM,
          },
        }));

    case 'AREA_CORTINA':
    case 'COMPRIMENTO_MONTANTE':
      return quant.paredes
        .filter((p) => p.cortina && combina(p.cortina.painel))
        .map((p) => ({
          ref: p.uid,
          rotulo: `Cortina ${p.cortina!.painel.toLowerCase()} ${p.comprimentoM.toFixed(2)} m · ${p.cortina!.paineis} painel(is)`,
          valor: medidaId === 'AREA_CORTINA' ? p.cortina!.areaM2 : p.cortina!.montantesM,
          formula: medidaId === 'AREA_CORTINA' ? 'comprimento × altura − aberturas' : '(painéis + 1) × altura + 2 × comprimento',
          variaveis: { painel: p.cortina!.painel, paineis: p.cortina!.paineis, comprimentoM: p.comprimentoM, alturaM: p.alturaM, areaM2: p.cortina!.areaM2, montantesM: p.cortina!.montantesM },
        }));
    case 'AREA_BRISE':
      return quant.paredes
        .filter((p) => p.brise)
        .map((p) => ({
          ref: p.uid,
          rotulo: `Brise ${p.brise!.orientacao.toLowerCase()} ${p.comprimentoM.toFixed(2)} m · ${p.brise!.laminas} lâmina(s)`,
          valor: p.brise!.areaM2,
          formula: 'comprimento × altura',
          variaveis: { orientacao: p.brise!.orientacao, laminas: p.brise!.laminas, comprimentoLaminasM: p.brise!.comprimentoLaminasM, areaM2: p.brise!.areaM2 },
        }));
    case 'AREA_PAREDE_UMA_FACE':
    case 'AREA_PAREDE_DUAS_FACES':
    case 'COMPRIMENTO_PAREDE':
    case 'VOLUME_ALVENARIA':
      return quant.paredes.map((p) => ({
        ref: p.uid,
        rotulo: `Parede ${p.comprimentoM.toFixed(2)} m`,
        valor:
          medidaId === 'AREA_PAREDE_UMA_FACE' ? p.areaFaceLiquidaM2
            // quant-1.33.0: as DUAS faces medidas, cada uma até onde chega (corpo recortado nas junções) — não
            // 2 × "uma face", que é a área de alvenaria e leva o miolo das junções, sem face para rebocar.
            : medidaId === 'AREA_PAREDE_DUAS_FACES' ? p.areaFaceEsquerdaLiquidaM2 + p.areaFaceDireitaLiquidaM2
            : medidaId === 'COMPRIMENTO_PAREDE' ? p.comprimentoM
            : p.volumeM3,
        formula:
          medidaId === 'VOLUME_ALVENARIA'
            ? '(comprimento × altura − aberturas) × espessura'
            : medidaId === 'AREA_PAREDE_DUAS_FACES'
              ? '(face esquerda × altura − aberturas) + (face direita × altura − aberturas)'
              : 'comprimento × altura − aberturas',
        variaveis: {
          comprimentoM: p.comprimentoM,
          faceEsquerdaM: p.faceEsquerdaM,
          faceDireitaM: p.faceDireitaM,
          alturaM: p.alturaM,
          espessuraM: p.espessuraM,
          areaAberturasM2: p.areaAberturasM2,
        },
      }));

    case 'CONTAGEM_PORTAS':
    case 'CONTAGEM_JANELAS':
    case 'AREA_ESQUADRIAS': {
      const tipo = medidaId === 'CONTAGEM_PORTAS' ? 'door' : 'window';
      const alvo =
        medidaId === 'AREA_ESQUADRIAS'
          ? // VÃO LIVRE FICA DE FORA: esquadria é o caixilho que se compra, e um
            // vão sem esquadria não tem o que orçar aqui. Ele já aparece no
            // quantitativo por outro caminho — desconta área de parede e
            // interrompe rodapé.
            quant.aberturas.filter((o) => o.tipo !== 'passage')
          : quant.aberturas.filter((o) => o.tipo === tipo);

      return alvo.map((o) => ({
        ref: o.uid,
        rotulo: `${nomeDoTipo(o.tipo)} ${o.larguraM.toFixed(2)} × ${o.alturaM.toFixed(2)} m`,
        valor: medidaId === 'AREA_ESQUADRIAS' ? o.areaM2 : 1,
        formula: medidaId === 'AREA_ESQUADRIAS' ? 'largura × altura' : 'contagem',
        variaveis: { larguraM: o.larguraM, alturaM: o.alturaM },
      }));
    }

    case 'VOLUME_CONCRETO_PILAR':
    case 'VOLUME_CONCRETO_VIGA':
    case 'VOLUME_CONCRETO_LAJE':
    case 'VOLUME_CONCRETO_FUNDACAO':
    case 'AREA_FORMA_PILAR':
    case 'AREA_FORMA_VIGA':
    case 'AREA_FORMA_LAJE':
    case 'AREA_FORMA_FUNDACAO':
    case 'COMPRIMENTO_ESTACA':
    case 'CONTAGEM_PILARES':
    case 'CONTAGEM_ESTACAS': {
      const FUNDACAO: StructuralKind[] = ['ESTACA', 'BLOCO_COROAMENTO', 'VIGA_FUNDACAO'];
      const tipos: StructuralKind[] = medidaId.endsWith('_PILAR') || medidaId === 'CONTAGEM_PILARES'
        ? ['PILAR']
        : medidaId.endsWith('_VIGA')
          ? ['VIGA']
          : medidaId.endsWith('_LAJE')
            ? ['LAJE']
            : medidaId.endsWith('_FUNDACAO')
              ? FUNDACAO
              : ['ESTACA'];

      // O FILTRO POR NOME NÃO SE APLICA. Ele existe para recortar ambientes
      // ("só área molhada"), e peça estrutural não tem nome de ambiente — o
      // rótulo dela é "P1", que ninguém filtra por termo. Aplicá-lo aqui
      // esvaziaria a medida em silêncio sempre que houvesse um filtro montado
      // para outra coisa.
      // MATERIAL DA PEÇA (13/12/2026): a peça nova com código já é linha pelo código (`gerarLancamentosDeEstruturas`) —
      // no VOLUME do de-para ela entraria de novo. Fôrma, comprimento e contagem seguem valendo para ela.
      const pelaPeca = (e: { itemCode?: string; fase: string }) => medidaId.startsWith('VOLUME_CONCRETO') && !!e.itemCode && e.fase === 'NOVO';
      return (quant.estruturas ?? [])
        .filter((e) => tipos.includes(e.kind) && !pelaPeca(e))
        .map((e) => ({
          ref: e.uid,
          rotulo: e.rotulo
            ? `${e.rotulo} · ${nomeDoTipoEstrutural(e.kind)}`
            : nomeDoTipoEstrutural(e.kind),
          valor: medidaId.startsWith('VOLUME_CONCRETO')
            ? e.volumeConcretoM3
            : medidaId.startsWith('AREA_FORMA')
              ? e.areaFormaM2
              : medidaId === 'COMPRIMENTO_ESTACA'
                ? e.comprimentoM
                : 1,
          formula: medidaId.startsWith('CONTAGEM') ? 'contagem' : e.formula,
          variaveis: {
            tipo: nomeDoTipoEstrutural(e.kind),
            rotulo: e.rotulo || e.structuralId,
            comprimentoM: e.comprimentoM,
            volumeConcretoM3: e.volumeConcretoM3,
            areaFormaM2: e.areaFormaM2,
          },
        }));
    }

    case 'PESO_ACO_PILAR':
    case 'PESO_ACO_VIGA':
    case 'PESO_ACO_LAJE':
    case 'PESO_ACO_FUNDACAO':
    case 'PESO_ACO_TOTAL': {
      // Sem a armadura calculada não há o que medir — quem gera sem ela (uma
      // chamada antiga) recebe lista vazia, e o de-para fica sem lançamento em
      // vez de ganhar um zero que pareceria medido.
      const pecas = extras.armadura?.pecas ?? [];
      const familia = medidaId.replace('PESO_ACO_', '');
      return pecas
        .filter((p) => familia === 'TOTAL' || familiaDaPeca(p.kind) === familia)
        .map((p) => ({
          ref: p.uid,
          rotulo: p.rotulo ? `${p.rotulo} · ${nomeDoTipoEstrutural(p.kind)}` : nomeDoTipoEstrutural(p.kind),
          valor: p.kg,
          formula:
            p.origem === 'TAXA'
              ? 'taxa de referência × volume de concreto'
              : p.origem === 'MANUAL'
                ? `armadura lançada manualmente (${p.descricao}) × (1 + perda)`
                : p.origem === 'CALCULO'
                  ? `pré-dimensionamento NBR 6118 (${p.descricao}) × (1 + perda)`
                  : `esquema mínimo NBR 6118 (${p.descricao}) × (1 + perda)`,
          variaveis: {
            tipo: nomeDoTipoEstrutural(p.kind),
            rotulo: p.rotulo || p.structuralId,
            volumeConcretoM3: p.volumeConcretoM3,
            kg: p.kg,
            taxaKgM3: p.taxaEfetivaKgM3,
            descricao: p.descricao,
            origem: p.origem,
          },
        }));
    }

    case 'COMPRIMENTO_GUARDA_CORPO':
    case 'AREA_GUARDA_CORPO':
    case 'COMPRIMENTO_CORRIMAO':
      return (quant.guardaCorpos ?? [])
        .filter((g) => (medidaId === 'COMPRIMENTO_CORRIMAO' ? g.tipo === 'CORRIMAO' : g.tipo === 'GUARDA_CORPO'))
        .map((g, i) => ({
          ref: g.uid,
          rotulo: `${g.rotulo || `${g.tipo === 'CORRIMAO' ? 'Corrimão' : 'Guarda-corpo'} ${i + 1}`} · ${g.material.toLowerCase()} · h ${Math.round(g.alturaM * 100)} cm`,
          valor: medidaId === 'AREA_GUARDA_CORPO' ? g.areaM2 : g.comprimentoM,
          formula: medidaId === 'AREA_GUARDA_CORPO' ? 'Σ comprimento dos trechos × altura' : 'Σ comprimento dos trechos da polilinha',
          variaveis: { comprimentoM: g.comprimentoM, alturaM: g.alturaM, areaM2: g.areaM2, trechos: g.trechos, material: g.material },
        }));

    case 'AREA_MURO_ALVENARIA':
    case 'AREA_MURO_GRADE':
    case 'COMPRIMENTO_MURO':
      return (quant.muros ?? [])
        .map((m, i) => ({ m, rotulo: `${m.rotulo || `Muro ${i + 1}`} · ${m.tipo === 'ALVENARIA' ? 'alvenaria' : m.tipo === 'GRADE' ? 'grade' : 'mureta com grade'} · h ${Math.round(m.alturaM * 100)} cm` }))
        .map(({ m, rotulo }) => ({ m, rotulo, valor: medidaId === 'AREA_MURO_ALVENARIA' ? m.areaAlvenariaM2 : medidaId === 'AREA_MURO_GRADE' ? m.areaGradeM2 : m.comprimentoCheioM }))
        .filter(({ valor, rotulo }) => valor > 0 && combina(rotulo))
        .map(({ m, rotulo, valor }) => ({
          ref: m.uid,
          rotulo,
          valor,
          formula: medidaId === 'COMPRIMENTO_MURO' ? 'Σ trechos cheios do percurso (sem os portões)' : 'Σ trechos cheios × altura da parte',
          variaveis: { comprimentoCheioM: m.comprimentoCheioM, alturaM: m.alturaM, tipo: m.tipo },
        }));

    case 'PORTAO_PEDESTRE':
    case 'PORTAO_GARAGEM': {
      const tipo = medidaId === 'PORTAO_PEDESTRE' ? 'PEDESTRE' : 'GARAGEM';
      return (quant.muros ?? []).flatMap((m, i) =>
        m.portoes
          .map((g, k) => ({ g, k, rotulo: `${tipo === 'PEDESTRE' ? 'Portão de pedestre' : 'Portão de garagem'} ${g.larguraM.toLocaleString('pt-BR')} m · ${m.rotulo || `Muro ${i + 1}`}` }))
          .filter(({ g, rotulo }) => g.tipo === tipo && combina(rotulo))
          .map(({ g, k, rotulo }) => ({ ref: `${m.uid}:portao-${k}`, rotulo, valor: 1, formula: '1 por portão', variaveis: { larguraM: g.larguraM } })),
      );
    }

    case 'DEMOLICAO_AREA_PAREDE':
    case 'DEMOLICAO_VOLUME_ALVENARIA':
      return quant.paredes
        .filter((p) => p.fase === 'DEMOLIR')
        .map((p, i) => ({
          ref: p.uid,
          rotulo: `Parede a demolir ${i + 1} · ${p.comprimentoM.toFixed(2)} m × ${p.alturaM.toFixed(2)} m × ${(p.espessuraM * 1000).toFixed(0)} mm`,
          valor: medidaId === 'DEMOLICAO_AREA_PAREDE' ? p.areaFaceLiquidaM2 : p.volumeM3,
          formula: medidaId === 'DEMOLICAO_AREA_PAREDE' ? 'comprimento × altura − vãos' : '(comprimento × altura − vãos) × espessura',
          variaveis: { comprimentoM: p.comprimentoM, alturaM: p.alturaM, espessuraM: p.espessuraM, areaAberturasM2: p.areaAberturasM2 },
        }));

    case 'DEMOLICAO_ABERTURAS':
      return quant.aberturas
        .filter((a) => a.fase === 'DEMOLIR')
        .map((a) => ({ ref: a.uid, rotulo: `${a.nome} · a remover`, valor: 1, formula: '1 por esquadria marcada a demolir', variaveis: { larguraM: a.larguraM, alturaM: a.alturaM } }));

    case 'DEMOLICAO_VOLUME_CONCRETO':
      return quant.estruturas
        .filter((e) => e.fase === 'DEMOLIR')
        .map((e) => ({ ref: e.uid, rotulo: `${e.rotulo || e.kind} · a demolir`, valor: e.volumeConcretoM3, formula: 'volume da peça', variaveis: { volumeConcretoM3: e.volumeConcretoM3 } }));

    case 'DEGRAUS':
    case 'AREA_ESCADA': {
      return (quant.escadas ?? []).map((e, i) => ({
        ref: e.uid,
        rotulo: `${e.rotulo || `${e.tipo === 'RAMPA' ? 'Rampa' : 'Escada'} ${i + 1}`}${e.tipo === 'ESCADA' ? ` · ${e.degraus} degraus` : ` · ${e.inclinacaoPct.toFixed(1)}%`}`,
        valor: medidaId === 'DEGRAUS' ? e.degraus : e.areaPlantaM2,
        formula: medidaId === 'DEGRAUS' ? e.formula : 'área da pegada em planta',
        variaveis: {
          degraus: e.degraus,
          espelhoM: e.espelhoM,
          pisoM: e.pisoM,
          desnivelM: e.desnivelM,
          areaPlantaM2: e.areaPlantaM2,
        },
      }));
    }

    case 'AREA_LAJE_DESCOBERTA':
      return (extras.lajesDescobertas ?? [])
        .filter((l) => l.areaM2 > 0 && combina(l.rotulo))
        .map((l) => ({ ref: l.uid, rotulo: l.rotulo, valor: l.areaM2, formula: 'área da laje fora do telhado e dos cômodos de cima', variaveis: { areaM2: l.areaM2 } }));

    case 'AREA_TELHADO':
    case 'AREA_TELHADO_PROJETADA': {
      // Uma linha por água. O filtro por nome não se aplica pela razão da
      // estrutura: água não tem nome de ambiente.
      return (quant.telhados ?? []).map((a, i) => ({
        ref: a.uid,
        rotulo: `Água ${i + 1} · ${a.inclinacaoPct}%`,
        valor: medidaId === 'AREA_TELHADO' ? a.areaRealM2 : a.areaProjetadaM2,
        formula: medidaId === 'AREA_TELHADO' ? a.formula : 'área do polígono em planta',
        variaveis: {
          inclinacaoPct: a.inclinacaoPct,
          areaProjetadaM2: a.areaProjetadaM2,
          areaRealM2: a.areaRealM2,
        },
      }));
    }

    case 'VOLUME_CORTE':
    case 'VOLUME_ATERRO': {
      const t = extras.terraplenagem;
      if (!t) return [];
      const corte = medidaId === 'VOLUME_CORTE';
      const valor = corte ? t.corteM3 : t.aterroM3;
      if (!(valor > 0)) return [];
      const rotulo = `${corte ? 'Corte' : 'Aterro'} do platô a ${t.cotaPlatoM.toLocaleString('pt-BR')} m${t.versaoDaTopografia != null ? ` (topografia v${t.versaoDaTopografia})` : ''}`;
      if (!combina(rotulo)) return [];
      return [
        {
          ref: `terraplenagem-${corte ? 'corte' : 'aterro'}`,
          rotulo,
          valor,
          formula: corte ? 'Σ (terreno − platô) das células acima do platô, com os taludes de corte' : 'Σ (platô − terreno) das células abaixo do platô, com os taludes de aterro',
          variaveis: { base: t.base, cotaPlatoM: t.cotaPlatoM, ...(t.versaoDaTopografia != null ? { versaoDaTopografia: t.versaoDaTopografia } : {}) },
        },
      ];
    }

    case 'AREA_MURO_ARRIMO': {
      const t = extras.terraplenagem;
      if (!t) return [];
      return t.muros
        .filter((m) => m.areaDeFaceM2 > 0)
        .map((m) => ({ m, rotulo: `Muro de arrimo da borda ${m.aresta + 1} · ${m.comprimentoM.toLocaleString('pt-BR')} m, até ${m.alturaMaxM.toLocaleString('pt-BR')} m` }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ m, rotulo }) => ({
          ref: `terraplenagem-muro-${m.aresta}`,
          rotulo,
          valor: m.areaDeFaceM2,
          formula: '∫ |terreno − platô| ao longo da borda',
          variaveis: { comprimentoM: m.comprimentoM, alturaMaxM: m.alturaMaxM, areaDeFaceM2: m.areaDeFaceM2 },
        }));
    }

    case 'AREA_SUBREGIAO': {
      return (extras.subRegioes ?? [])
        .filter((s) => s.areaM2 > 0 && (combina(s.rotuloDoMaterial) || combina(s.nome)))
        .map((s) => ({
          ref: s.uid,
          rotulo: `${s.nome} · ${s.rotuloDoMaterial}${s.permeavel ? ' (permeável)' : ''}`,
          valor: s.areaM2,
          formula: 'área do polígono em planta',
          variaveis: { material: s.material, permeavel: s.permeavel ? 'sim' : 'não', areaM2: s.areaM2 },
        }));
    }

    case 'COMPRIMENTO_CALHA': {
      return (quant.totais.porBitola ?? [])
        .filter((b) => b.secaoCalha && b.comprimentoM > 0)
        .map((b) => ({ b, rotulo: `${nomeDaCalha(b.secaoCalha!, b.bitolaMm)}${b.itemCode ? ` · ${b.itemCode}` : ''}` }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ b, rotulo }) => ({
          ref: `calha-${b.secaoCalha}-${b.bitolaMm}${b.itemCode ? `-${b.itemCode}` : ''}`,
          rotulo,
          valor: b.comprimentoM,
          formula: `Σ comprimento real dos ${b.trechos} trecho(s) de calha, com o caimento`,
          variaveis: { secao: b.secaoCalha!, larguraMm: b.bitolaMm, trechos: b.trechos, comprimentoM: b.comprimentoM },
        }));
    }

    case 'COMPRIMENTO_TUBO_AGUA_FRIA':
    case 'COMPRIMENTO_TUBO_AGUA_QUENTE':
    case 'COMPRIMENTO_TUBO_ESGOTO':
    case 'COMPRIMENTO_TUBO_PLUVIAL':
    case 'COMPRIMENTO_ELETRODUTO':
    case 'COMPRIMENTO_TUBO_FRIGORIGENA':
    case 'COMPRIMENTO_TUBO_DRENO_AC':
    case 'COMPRIMENTO_DUTO': {
      const disciplina =
        medidaId === 'COMPRIMENTO_ELETRODUTO' ? 'ELETRICA' : medidaId === 'COMPRIMENTO_DUTO' ? 'MECANICA' : medidaId.replace('COMPRIMENTO_TUBO_', '');
      const nome = ROTULO_DA_DISCIPLINA[disciplina as DisciplinaDeRede] ?? disciplina;
      // O `ref` é a linha de compra (disciplina + DN + item): estável entre
      // publicações enquanto existir tubo daquele DN.
      return (quant.totais.porBitola ?? [])
        // A calha (E6.2) não é tubo: tem a medida dela, `COMPRIMENTO_CALHA`.
        .filter((b) => b.disciplina === disciplina && !b.secaoCalha && b.comprimentoM > 0)
        // E1.1: o MATERIAL entra no FIM do rótulo (o filtro que procura "Água fria
        // DN 25" continua casando) e no `ref` só quando foge do padrão da
        // disciplina — a linha de compra já lançada não muda de identidade.
        .map((b) => {
          const foraDoPadrao = b.material != null && b.material !== materialPadraoDaDisciplina(b.disciplina as DisciplinaDeRede);
          const nomeDoMaterial = b.material && b.material in FICHA_DO_MATERIAL ? ` · ${FICHA_DO_MATERIAL[b.material as MaterialDeTubo].rotulo}` : '';
          // E7.1: o duto retangular é LxA (a linha de compra é outra que a do redondo de mesma largura).
          // E9.2 (climatização): a linha frigorígena é Ø líquido/sucção, e o isolamento vem no fim.
          const medida = medidaDaBitola(b);
          return { b, foraDoPadrao, rotulo: `${nome} ${medida}${b.itemCode ? ` · ${b.itemCode}` : ''}${nomeDoMaterial}` };
        })
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ b, foraDoPadrao, rotulo }) => ({
          ref: `${b.disciplina}-dn${b.bitolaMm}${sufixoDaBitola(b)}${b.itemCode ? `-${b.itemCode}` : ''}${foraDoPadrao ? `-${b.material}` : ''}`,
          rotulo,
          valor: b.comprimentoM,
          formula: `Σ comprimento real dos ${b.trechos} trecho(s) DN ${b.bitolaMm}`,
          variaveis: { disciplina: b.disciplina, bitolaMm: b.bitolaMm, trechos: b.trechos, comprimentoM: b.comprimentoM },
        }));
    }

    case 'AREA_CHAPA_DUTO': {
      return (quant.totais.porBitola ?? [])
        .filter((b) => b.disciplina === 'MECANICA' && b.material !== 'DUTO_FLEXIVEL' && b.comprimentoM > 0)
        .map((b) => ({ b, rotulo: `Chapa de duto ${medidaDaBitola(b)}${b.itemCode ? ` · ${b.itemCode}` : ''}${b.material && b.material in FICHA_DO_MATERIAL ? ` · ${FICHA_DO_MATERIAL[b.material as MaterialDeTubo].rotulo}` : ''}` }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ b, rotulo }) => {
          const perimetroM = perimetroDoDutoM(b);
          return {
            ref: `chapa-${b.material ?? ''}-${b.bitolaMm}${sufixoDaBitola(b)}${b.itemCode ? `-${b.itemCode}` : ''}`,
            rotulo,
            valor: perimetroM * b.comprimentoM,
            formula: b.alturaDutoMm != null ? `2 × (${b.bitolaMm} + ${b.alturaDutoMm}) mm × ${b.comprimentoM.toFixed(2)} m` : `π × ${b.bitolaMm} mm × ${b.comprimentoM.toFixed(2)} m`,
            variaveis: { larguraMm: b.bitolaMm, alturaMm: b.alturaDutoMm ?? 0, perimetroM, comprimentoM: b.comprimentoM, trechos: b.trechos },
          };
        });
    }

    case 'CONTAGEM_EQUIPAMENTOS_CLIMATIZACAO': {
      return (quant.totais.porTerminal ?? [])
        .filter((t) => ehEquipamentoDeClimatizacao(t.classificacao) && t.quantidade > 0)
        .map((t) => ({
          t,
          rotulo: `${ROTULO_DO_PONTO_HIDRAULICO[t.classificacao as TipoDePontoHidraulico] ?? t.tipo}${t.especificacao ? ` · ${t.especificacao}` : ''}${t.itemCode ? ` · ${t.itemCode}` : ''}`,
        }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ t, rotulo }) => ({
          ref: `${t.disciplina}-${t.classificacao}${t.especificacao ? `-${t.especificacao}` : ''}${t.itemCode ? `-${t.itemCode}` : ''}`,
          rotulo,
          valor: t.quantidade,
          formula: 'contagem dos equipamentos do tipo e da especificação',
          variaveis: { disciplina: t.disciplina, classificacao: t.classificacao!, quantidade: t.quantidade },
        }));
    }

    case 'CONTAGEM_CONEXOES': {
      return (quant.totais.porConexao ?? [])
        .filter((c) => c.quantidade > 0)
        .map((c) => ({
          c,
          rotulo: `${ROTULO_DA_CONEXAO[c.tipo]} DN ${c.bitolaMm}${c.paraMm != null ? `→${c.paraMm}` : ''} · ${ROTULO_DA_DISCIPLINA[c.disciplina as DisciplinaDeRede] ?? c.disciplina}`,
        }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ c, rotulo }) => ({
          ref: `${c.disciplina}-${c.tipo}-dn${c.bitolaMm}${c.paraMm != null ? `-${c.paraMm}` : ''}`,
          rotulo,
          valor: c.quantidade,
          formula: `${c.derivadas} deduzida(s) dos encontros de trechos + ${c.manuais} lançada(s) à mão`,
          variaveis: { disciplina: c.disciplina, tipo: c.tipo, bitolaMm: c.bitolaMm, derivadas: c.derivadas, manuais: c.manuais },
        }));
    }

    case 'COMPRIMENTO_CONDUTOR': {
      // E2.3: uma linha por TIPO (fase, neutro, retorno, terra) e seção — é assim que se compra o fio.
      return (quant.totais.porCondutor ?? [])
        .filter((c) => c.comprimentoM > 0)
        .map((c) => ({ c, rotulo: `Condutor ${ROTULO_DO_CONDUTOR[c.tipo]}${c.secaoMm2 != null ? ` ${String(c.secaoMm2).replace('.', ',')} mm²` : ' (circuito sem seção declarada)'}` }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ c, rotulo }) => ({
          ref: `ELETRICA-condutor-${c.tipo}-${c.secaoMm2 ?? 'sem-secao'}`,
          rotulo,
          valor: c.comprimentoM,
          formula: `Σ condutores (${ROTULO_DO_CONDUTOR[c.tipo]}) × comprimento real em ${c.trechos} eletroduto(s), pela fiação derivada`,
          variaveis: { tipo: c.tipo, secaoMm2: c.secaoMm2 ?? 'sem seção', trechos: c.trechos, comprimentoM: c.comprimentoM },
        }));
    }

    case 'CONTAGEM_PONTOS_ELETRICOS': {
      return (quant.totais.porTerminal ?? [])
        .filter((t) => t.disciplina === 'ELETRICA' && t.quantidade > 0)
        .map((t) => ({
          t,
          rotulo: `${t.classificacao ? (ROTULO_DO_PONTO_ELETRICO[t.classificacao as TipoDePontoEletrico] ?? t.tipo) : `${t.tipo} (sem tipo)`}${t.itemCode ? ` · ${t.itemCode}` : ''}`,
        }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ t, rotulo }) => ({
          ref: `ELETRICA-${t.classificacao ?? t.tipo}${t.itemCode ? `-${t.itemCode}` : ''}`,
          rotulo,
          valor: t.quantidade,
          formula: `contagem dos pontos ${t.classificacao ?? 'sem tipo'}`,
          variaveis: { classificacao: t.classificacao ?? 'sem tipo', quantidade: t.quantidade },
        }));
    }

    case 'CONTAGEM_QUADROS': {
      return (quant.totais.porQuadro ?? [])
        .filter((q) => combina(q.nome))
        .map((q) => ({
          ref: `quadro-${q.uid}`,
          rotulo: `Quadro ${q.nome}`,
          valor: 1,
          formula: `${q.circuitos} circuito(s), ${q.pontos} ponto(s)`,
          variaveis: { nome: q.nome, circuitos: q.circuitos, pontos: q.pontos, drs: q.drs },
        }));
    }

    case 'CONTAGEM_DISJUNTORES': {
      return (quant.totais.porDisjuntor ?? [])
        .filter((d) => d.quantidade > 0)
        // E3.3: In, curva e Icn — é assim que se compra o disjuntor.
        .map((d) => ({ d, rotulo: `Disjuntor ${d.inA != null ? `${d.inA} A` : '(In não declarado)'}${d.curva ? ` curva ${d.curva}` : ''}${d.icnKa != null ? ` · ${String(d.icnKa).replace('.', ',')} kA` : ''}` }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ d, rotulo }) => ({
          ref: `disjuntor-${d.inA ?? 'sem-in'}-${d.curva ?? 'x'}-${d.icnKa ?? 'x'}`,
          rotulo,
          valor: d.quantidade,
          formula: 'um por circuito, pelo In e curva declarados e a Icn do quadro',
          variaveis: { inA: d.inA ?? 'não declarado', curva: d.curva ?? 'não declarada', icnKa: d.icnKa ?? 'não declarada', quantidade: d.quantidade },
        }));
    }

    case 'CONTAGEM_DR': {
      // E3.1: uma linha por (In, IΔn, polos) — é assim que se compra.
      return (quant.totais.porDR ?? [])
        .filter((d) => d.quantidade > 0)
        .map((d) => ({ d, rotulo: `DR ${d.inA != null ? `${d.inA} A / ` : ''}${d.idnMa} mA${d.polos ? ` ${d.polos}P` : ''}${d.inA == null ? ' (In não declarado)' : ''}` }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ d, rotulo }) => ({
          ref: `dr-${d.inA ?? 'sem-in'}-${d.idnMa}-${d.polos ?? 'p'}`,
          rotulo,
          valor: d.quantidade,
          formula: 'um por dispositivo DR do quadro (peça declarada ou legado do circuito)',
          variaveis: { inA: d.inA ?? 'não declarado', idnMa: d.idnMa, polos: d.polos ?? 'não declarados', quantidade: d.quantidade },
        }));
    }

    case 'CONTAGEM_DPS': {
      return (quant.totais.porDPS ?? [])
        .filter((d) => d.quantidade > 0)
        .map((d) => ({ d, rotulo: `DPS classe ${d.classe}${d.inKa != null ? ` ${String(d.inKa).replace('.', ',')} kA` : ''}${d.upKv != null ? ` Up ${String(d.upKv).replace('.', ',')} kV` : ''}` }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ d, rotulo }) => ({
          ref: `dps-${d.classe}-${d.inKa ?? 'sem-in'}-${d.upKv ?? 'sem-up'}`,
          rotulo,
          valor: d.quantidade,
          formula: 'um por quadro com DPS declarado',
          variaveis: { classe: d.classe, inKa: d.inKa ?? 'não declarado', upKv: d.upKv ?? 'não declarado', quantidade: d.quantidade },
        }));
    }

    // E0.4 (04/10/2026): o terminal de ar tem medida própria abaixo — aqui só as redes hidráulicas.
    case 'CONTAGEM_TERMINAIS_DE_AR': {
      return (quant.totais.porTerminal ?? [])
        // E9.2 (climatização): o equipamento da mecânica (evaporadora dutada, exaustor) tem a medida dele.
        .filter((t) => t.disciplina === 'MECANICA' && !ehEquipamentoDeClimatizacao(t.classificacao) && t.quantidade > 0)
        .map((t) => ({ t, rotulo: `${t.tipo}${t.especificacao ? ` · ${t.especificacao}` : ''} · ${ROTULO_DA_DISCIPLINA.MECANICA}${t.itemCode ? ` · ${t.itemCode}` : ''}` }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ t, rotulo }) => ({
          // A especificação (vazão, medida) entra no `ref` só quando existe: a linha antiga não muda de identidade.
          ref: `${t.disciplina}-${t.tipo}${t.especificacao ? `-${t.especificacao}` : ''}${t.itemCode ? `-${t.itemCode}` : ''}`,
          rotulo,
          valor: t.quantidade,
          formula: 'contagem de terminais de ar pelo nome',
          variaveis: { disciplina: t.disciplina, tipo: t.tipo, quantidade: t.quantidade },
        }));
    }

    case 'CONTAGEM_PONTOS_HIDRAULICOS': {
      return (quant.totais.porTerminal ?? [])
        // E9.2 (climatização): a evaporadora, a condensadora e o dreno do AC não são "ponto hidráulico".
        .filter((t) => t.disciplina !== 'ELETRICA' && t.disciplina !== 'MECANICA' && t.disciplina !== 'FRIGORIGENA' && t.disciplina !== 'DRENO_AC' && !ehDaClimatizacao(t.classificacao) && t.quantidade > 0)
        .map((t) => ({
          t,
          rotulo: `${t.classificacao ? (ROTULO_DO_PONTO_HIDRAULICO[t.classificacao as TipoDePontoHidraulico] ?? t.tipo) : t.tipo} · ${ROTULO_DA_DISCIPLINA[t.disciplina as DisciplinaDeRede] ?? t.disciplina}${t.itemCode ? ` · ${t.itemCode}` : ''}`,
        }))
        .filter(({ rotulo }) => combina(rotulo))
        .map(({ t, rotulo }) => ({
          ref: `${t.disciplina}-${t.classificacao ?? t.tipo}${t.itemCode ? `-${t.itemCode}` : ''}`,
          rotulo,
          valor: t.quantidade,
          formula: 'contagem de pontos da classificação',
          variaveis: { disciplina: t.disciplina, classificacao: t.classificacao ?? t.tipo, quantidade: t.quantidade },
        }));
    }

    case 'AREA_CONSTRUIDA': {
      // UMA linha só: o escopo é a edificação, não o elemento. O filtro por
      // nome não se aplica — não há nome de elemento para casar.
      if (quant.totais.areaConstruidaM2 <= 0) return [];
      return [
        {
          ref: 'edificacao',
          rotulo: 'Edificação',
          valor: quant.totais.areaConstruidaM2,
          formula: 'contorno externo expandido em meia espessura de parede',
          variaveis: { areaConstruidaM2: quant.totais.areaConstruidaM2 },
        },
      ];
    }

    default:
      return [];
  }
}

/**
 * Quanto a planta MEDE de cada medida do catálogo — independente de de-para.
 *
 * ⚠️ Usa o MESMO `medir` que gera as linhas, de propósito: a cobertura
 * (`blueprintCoberturaOrcamento`) diz "a planta tem 1.240 m² de alvenaria sem
 * item", e se ela contasse por outro caminho poderia discordar do orçamento na
 * própria tela que os mostra lado a lado.
 *
 * Medida sem elemento no desenho volta com `quantidade: 0` em vez de sumir: a
 * tela precisa saber a diferença entre "não tem no desenho" e "tem e está fora
 * do orçamento".
 */
export function resumoDasMedidas(
  quant: Quantitativos,
  extras: ExtrasDaGeracao = {},
): { medidaId: string; rotulo: string; dimensao: Dimensao; quantidade: number; elementos: number }[] {
  return MEDIDAS.map((def) => {
    const valores = medir(quant, def.id, [], extras);
    return {
      medidaId: def.id,
      rotulo: def.rotulo,
      dimensao: def.dimensao,
      quantidade: valores.reduce((soma, v) => soma + v.valor, 0),
      elementos: valores.length,
    };
  });
}

export interface ContextoGeracao {
  studyId: string;
  studyName: string;
  snapshotId: string;
  snapshotHash: string;
  revision: number;
}

/** O texto de procedência de toda linha gerada da planta (vai em `notes` e na justificativa da memória). */
export function procedenciaDaGeracao(quant: Pick<Quantitativos, 'policy' | 'kernelVersion'>, ctx: ContextoGeracao): string {
  return (
    `Gerado da planta "${ctx.studyName}", versão ${ctx.revision} ` +
    `(hash ${ctx.snapshotHash.slice(0, 12)}). Política ${quant.policy.version}, ` +
    `kernel ${quant.kernelVersion || '—'}.`
  );
}

/**
 * Gera as linhas de orçamento a partir de um quantitativo e do de-para.
 *
 * Função PURA: recebe o quantitativo e os itens já resolvidos, devolve linhas e
 * divergências. Não fala com o banco, o que é o que a torna testável — o erro
 * que interessa (unidade incompatível, medida inexistente) não precisa de rede
 * para aparecer.
 */
export function gerarLancamentos(
  quant: Quantitativos,
  resolvidos: MapeamentoResolvido[],
  ctx: ContextoGeracao,
  extras: ExtrasDaGeracao = {},
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];

  const procedencia = procedenciaDaGeracao(quant, ctx);

  for (const { mapeamento: m, item } of resolvidos) {
    if (!m.active) continue;

    const def = MEDIDA_POR_ID.get(m.medida);
    if (!def) {
      divergencias.push({
        mapeamentoId: m.id,
        medida: m.medida,
        itemCode: m.item_code,
        motivo: `Medida "${m.medida}" não existe no catálogo de medidas.`,
      });
      continue;
    }

    if (!item) {
      divergencias.push({
        mapeamentoId: m.id,
        medida: m.medida,
        itemCode: m.item_code,
        motivo: `Item ${m.item_code} não encontrado no catálogo (SINAPI nem base própria).`,
      });
      continue;
    }

    // A TRAVA. Recusa, não avisa.
    const dimItem = dimensaoDaUnidade(item.unit);
    const conv = resolverUnidadeDaMedida(item, [def.dimensao], extras.equivalencias);
    if (!conv) {
      divergencias.push({
        mapeamentoId: m.id,
        medida: m.medida,
        itemCode: m.item_code,
        motivo:
          `"${def.rotulo}" produz ${def.dimensao}, mas o item ${m.item_code} é cotado ` +
          `em "${item.unit}"${dimItem ? ` (${dimItem})` : ' (unidade não reconhecida)'}. ` +
          `Nenhuma linha foi gerada — o número sairia plausível e errado.` + DICA_EQUIVALENCIA,
      });
      continue;
    }

    const medidos = medir(quant, m.medida, m.filtro_ambiente ?? [], extras);
    if (medidos.length === 0) continue;

    const base = {
      sinapiItem: item,
      phase: m.phase,
      group: m.budget_group,
      discipline: 'Planta Inteligente',
    };

    if (m.agrupamento === 'TOTAL') {
      const total = medidos.reduce((s, v) => s + v.valor, 0);
      entries.push({
        ...base,
        id: `bp:${ctx.studyId}:${m.id}:total`,
        ...comFator(conv, total),
        notes: procedencia,
        calculationMemory: {
          formula: conv.unidadeInformada ? `(${medidos[0].formula}) × fator` : medidos[0].formula,
          variables: {
            medida: def.rotulo,
            elementos: medidos.length,
            snapshot: ctx.snapshotId,
            ...(conv.unidadeInformada ? { fator: conv.fator, equivalencia: `1 ${conv.unidadeInformada.unidade} = ${conv.fator} ${conv.unidadeInformada.unidadeBase}` } : {}),
          },
          result: comFator(conv, total).quantity,
          justification: procedencia,
        },
      });
    } else {
      for (const v of medidos) {
        entries.push({
          ...base,
          id: `bp:${ctx.studyId}:${m.id}:${v.ref}`,
          ...comFator(conv, v.valor),
          location: { room: v.rotulo },
          notes: procedencia,
          calculationMemory: {
            formula: conv.unidadeInformada ? `(${v.formula}) × fator` : v.formula,
            variables: {
              ...v.variaveis, medida: def.rotulo, snapshot: ctx.snapshotId,
              ...(conv.unidadeInformada ? { fator: conv.fator, equivalencia: `1 ${conv.unidadeInformada.unidade} = ${conv.fator} ${conv.unidadeInformada.unidadeBase}` } : {}),
            },
            result: comFator(conv, v.valor).quantity,
            justification: procedencia,
          },
        });
      }
    }
  }

  return { entries, divergencias };
}

/** Prefixo que marca uma linha como originada de uma planta. */
export function prefixoDoEstudo(studyId: string): string {
  return `bp:${studyId}:`;
}

/**
 * O elemento a que uma linha se refere, ou `null` quando ela não é de um.
 *
 * ─── POR QUE A LEITURA MORA JUNTO DA ESCRITA ────────────────────────────────
 *
 * Os quatro formatos de id são montados neste arquivo, poucas linhas acima:
 *
 *   bp:<estudo>:<mapeamento>:<uid>       uma linha POR ELEMENTO      ← só esta
 *   bp:<estudo>:<mapeamento>:total       o total do desenho
 *   bp:<estudo>:camada:<item>:<funcao>   por material de parede
 *   bp:<estudo>:esquadria:<assinatura>   por TIPO de esquadria
 *
 * Ler isso noutro arquivo seria combinar um formato à distância e deixá-los
 * divergir na primeira mudança. Aqui, quem mexer num tem o outro à vista.
 *
 * `total`, `camada` e `esquadria` NÃO são elementos: um total é do desenho
 * inteiro, uma camada é de um material espalhado por várias paredes, e uma
 * esquadria é do TIPO, não da porta específica. Atribuir qualquer um deles a uma
 * peça daria um custo plausível e errado.
 *
 * Os ids POR NÍVEL do levantamento (`utils/blueprintEnvioPorNivel.ts`, 15/12/2026) também não são de um elemento:
 * `torre~…`, `pav~…`, `un~…` e `amb~fora` somam várias peças. O `~` não aparece em uid nenhum.
 */
export function refDoElemento(id: string): string | null {
  const partes = id.split(':');
  if (partes.length !== 4 || partes[0] !== 'bp') return null;
  if (partes[2] === 'esquadria' || partes[3] === 'total' || partes[3].includes('~')) return null;
  return partes[3] || null;
}

/** Quanto cada elemento custa, somando as linhas que apontam para ele. */
export function custoPorElemento(
  entries: { id: string; quantity: number; sinapiItem?: { price?: number } }[],
): Map<string, { totalBRL: number; linhas: number }> {
  const mapa = new Map<string, { totalBRL: number; linhas: number }>();
  for (const e of entries) {
    const ref = refDoElemento(e.id);
    if (!ref) continue;
    const atual = mapa.get(ref) ?? { totalBRL: 0, linhas: 0 };
    atual.totalBRL += e.quantity * (e.sinapiItem?.price ?? 0);
    atual.linhas += 1;
    mapa.set(ref, atual);
  }
  return mapa;
}

/**
 * Linhas de orçamento a partir das CAMADAS DE PAREDE — a ponte direta.
 *
 * ─── POR QUE ESTA NÃO PASSA PELO DE-PARA ────────────────────────────────────
 *
 * Todas as outras medidas precisam de um mapeamento porque a geometria não sabe
 * qual item comprar: "área de piso" pode virar contrapiso, cerâmica ou laminado,
 * e quem decide é quem orça. Na camada essa pergunta já foi respondida no
 * DESENHO — o usuário escolheu o item ao montar a composição da parede. Exigir
 * que ele repetisse a escolha no de-para seria pedir a mesma informação duas
 * vezes e criar uma segunda fonte da verdade sobre o mesmo material.
 *
 * ⚠️ E é por isso que uma medida `VOLUME_CAMADA` genérica NÃO foi acrescentada
 * ao catálogo `MEDIDAS`. Ela pareceria natural e seria uma armadilha: um
 * mapeamento aponta UMA medida para UM item, então "volume de camada → item X"
 * somaria bloco, reboco e isolamento de todas as paredes num item só. Sairia
 * uma linha com número plausível e errado — exatamente o desfecho que a trava de
 * unidade no cabeçalho deste arquivo existe para impedir. O de-para continua
 * servindo as medidas do TODO (`VOLUME_ALVENARIA`, `AREA_PAREDE_DUAS_FACES`);
 * a composição vem por aqui.
 *
 * ─── A TRAVA DE UNIDADE VALE IGUAL ──────────────────────────────────────────
 *
 * A camada produz duas grandezas — volume e área de face — e é a UNIDADE do item
 * que decide qual delas vale: m³ leva o volume, m² leva a área. Item cotado em
 * metro linear ou por unidade é RECUSADO com divergência, e não aproximado para
 * a grandeza mais próxima: a mesma disciplina de `gerarLancamentos`.
 *
 * ─── UMA LINHA POR MATERIAL ─────────────────────────────────────────────────
 *
 * Sempre agrupado, nunca por parede. Aqui não há a escolha `TOTAL` ×
 * `POR_ELEMENTO` do de-para porque não há nada a escolher: uma casa tem dezenas
 * de paredes com a mesma composição, e uma linha por parede não é uma lista de
 * compras. O detalhe parede a parede continua no quantitativo, que é onde se
 * confere.
 *
 * Função PURA, como `gerarLancamentos`: recebe os itens já resolvidos.
 */
export function gerarLancamentosDeCamadas(
  quant: Quantitativos,
  itensPorCodigo: Map<string, SinapiItem>,
  ctx: ContextoGeracao,
  /** Equivalência de unidades (21/11/2026). */
  equivalencias: EquivalenciasPorItem = new Map(),
  /**
   * C4 de materiais-em-composicoes (16/12/2026): as camadas (`PAREDE:uid#índice na parede`, `chaveDaCamada`) que vão
   * pela COMPOSIÇÃO do modelo de parede — saem daqui, senão o bloco iria como insumo e de novo dentro da composição.
   */
  cobertas: ReadonlySet<string> = new Set(),
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];

  const procedencia =
    `Gerado das camadas de parede da planta "${ctx.studyName}", versão ${ctx.revision} ` +
    `(hash ${ctx.snapshotHash.slice(0, 12)}). Política ${quant.policy.version}, ` +
    `kernel ${quant.kernelVersion || '—'}.`;

  for (const m of cobertas.size > 0 ? porMaterialSem(quant, cobertas) : (quant.totais.porMaterial ?? [])) {
    // Camada sem material escolhido. Não é erro — desenhar antes de decidir o
    // material é o fluxo normal —, mas some do orçamento, e sumir calado é o que
    // não pode: o volume existe no desenho e não apareceria em lugar nenhum.
    if (!m.itemCode) {
      divergencias.push({
        mapeamentoId: `camada:${m.funcao}`,
        medida: 'CAMADA',
        itemCode: '',
        motivo:
          `${m.volumeM3.toFixed(2)} m³ de camada "${m.funcao}" sem material vinculado. ` +
          `Escolha o item no painel da parede para que ela entre no orçamento.`,
      });
      continue;
    }

    const item = itensPorCodigo.get(m.itemCode);
    if (!item) {
      divergencias.push({
        mapeamentoId: `camada:${m.itemCode}`,
        medida: 'CAMADA',
        itemCode: m.itemCode,
        motivo: `Item ${m.itemCode} não encontrado no catálogo (SINAPI nem base própria).`,
      });
      continue;
    }

    const conv = resolverUnidadeDaMedida(item, ['M3', 'M2'], equivalencias);
    const dim = conv?.dimensao ?? dimensaoDaUnidade(item.unit);
    if (dim !== 'M3' && dim !== 'M2') {
      divergencias.push({
        mapeamentoId: `camada:${m.itemCode}`,
        medida: 'CAMADA',
        itemCode: m.itemCode,
        motivo:
          `A camada produz volume (M3) ou área de face (M2), mas o item ${m.itemCode} ` +
          `é cotado em "${item.unit}"${dim ? ` (${dim})` : ' (unidade não reconhecida)'}. ` +
          `Nenhuma linha foi gerada — o número sairia plausível e errado.`,
      });
      continue;
    }

    const valor = dim === 'M3' ? m.volumeM3 : m.areaFaceM2;
    if (valor <= 0) continue;

    entries.push({
      // Determinístico e sob o prefixo do estudo, para `aplicarNoOrcamento`
      // SUBSTITUIR em vez de empilhar quando a planta for republicada. A função
      // entra na chave porque ela entra no agrupamento: duas camadas com o mesmo
      // código e funções diferentes são duas linhas, e dois ids iguais fariam
      // uma sumir.
      id: `bp:${ctx.studyId}:camada:${m.itemCode}:${m.funcao}`,
      sinapiItem: item,
      ...comFator(conv, valor),
      phase: '',
      group: 'Camadas de parede',
      discipline: 'Planta Inteligente',
      notes: procedencia,
      calculationMemory: memoriaComFator(conv, {
        formula:
          dim === 'M3'
            ? 'Σ (área de face líquida × espessura da camada), por parede'
            : 'Σ (área de face líquida), por parede',
        variables: {
          material: m.descricao || m.itemCode,
          funcao: m.funcao,
          volumeM3: m.volumeM3,
          areaFaceM2: m.areaFaceM2,
          snapshot: ctx.snapshotId,
        },
        result: valor,
        justification: procedencia,
      }),
    });
  }

  return { entries, divergencias };
}

/** O `totais.porMaterial` do kernel refeito sem as camadas `cobertas` — a mesma soma (paredes NOVAS), a mesma ordem. */
function porMaterialSem(quant: Quantitativos, cobertas: ReadonlySet<string>): NonNullable<Quantitativos['totais']['porMaterial']> {
  const materiais = new Map<string, NonNullable<Quantitativos['totais']['porMaterial']>[number]>();
  for (const p of quant.paredes) {
    if (p.fase !== 'NOVO') continue;
    for (const c of p.camadas) {
      if (cobertas.has(`PAREDE:${p.uid}#${c.indice}`)) continue;
      const chave = `${c.itemCode}\n${c.funcao}`;
      const atual = materiais.get(chave);
      if (atual) {
        atual.volumeM3 += c.volumeM3;
        atual.areaFaceM2 += c.areaFaceM2;
      } else materiais.set(chave, { itemCode: c.itemCode, descricao: c.descricao, funcao: c.funcao, volumeM3: c.volumeM3, areaFaceM2: c.areaFaceM2 });
    }
  }
  return [...materiais.values()].sort((a, b) => a.itemCode.localeCompare(b.itemCode) || a.funcao.localeCompare(b.funcao));
}

/**
 * Lançamentos dos ACABAMENTOS DECLARADOS (19/09/2026, E7.2) — piso, forro e
 * rodapé por material, pelo item que o usuário escolheu no ambiente.
 *
 * Espelha `gerarLancamentosDeCamadas`: não passa pelo de-para (a escolha do
 * item já foi feita no desenho), sempre agrupado por escopo × material ×
 * função, e a UNIDADE do item decide a grandeza — piso e forro: m³ leva o
 * volume, m² leva a área; rodapé: m leva o comprimento, m² leva comprimento ×
 * altura. Item em outra unidade é divergência, não aproximação.
 *
 * ⚠️ Quem declara piso no ambiente e AINDA mapeia `AREA_PISO` no de-para
 * compra o piso duas vezes — a prévia mostra os blocos separados para que isso
 * fique visível antes de aplicar (mesma nota das camadas de parede).
 */
export function gerarLancamentosDeAcabamentos(
  quant: Quantitativos,
  itensPorCodigo: Map<string, SinapiItem>,
  ctx: ContextoGeracao,
  /** Equivalência de unidades (21/11/2026). */
  equivalencias: EquivalenciasPorItem = new Map(),
  /**
   * C4b de materiais-em-composicoes (16/12/2026): as camadas de piso, forro e revestimento (`PISO:<ambiente>#i`,
   * `REVESTIMENTO:<trecho>#i`…, `chaveDaCamada`) que vão pela COMPOSIÇÃO do modelo — saem daqui, senão o porcelanato
   * iria como insumo e de novo dentro da composição.
   */
  cobertas: ReadonlySet<string> = new Set(),
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];
  const ROTULO = { PISO: 'Piso', FORRO: 'Forro', RODAPE: 'Rodapé', REVESTIMENTO: 'Revestimento de parede' } as const;
  const procedencia =
    `Gerado dos acabamentos declarados por ambiente na planta "${ctx.studyName}", versão ${ctx.revision} ` +
    `(hash ${ctx.snapshotHash.slice(0, 12)}). Política ${quant.policy.version}, ` +
    `kernel ${quant.kernelVersion || '—'}.`;

  for (const m of cobertas.size > 0 ? porAcabamentoSem(quant, cobertas) : (quant.totais.porAcabamento ?? [])) {
    const rotulo = ROTULO[m.escopo];
    const grandeza = m.escopo === 'RODAPE' ? `${m.comprimentoM.toFixed(2)} m` : `${m.areaM2.toFixed(2)} m²`;
    if (!m.itemCode) {
      divergencias.push({
        mapeamentoId: `acabamento:${m.escopo}:${m.funcao ?? ''}`,
        medida: 'ACABAMENTO',
        itemCode: '',
        motivo: `${grandeza} de ${rotulo.toLowerCase()}${m.funcao ? ` (${m.funcao.toLowerCase()})` : ''} sem material vinculado em ${m.ambientes} ambiente(s). Escolha o item nos acabamentos do ambiente.`,
      });
      continue;
    }
    const item = itensPorCodigo.get(m.itemCode);
    if (!item) {
      divergencias.push({ mapeamentoId: `acabamento:${m.escopo}:${m.itemCode}`, medida: 'ACABAMENTO', itemCode: m.itemCode, motivo: `Item ${m.itemCode} não encontrado no catálogo (SINAPI nem base própria).` });
      continue;
    }
    const aceitas: Dimensao[] = m.escopo === 'RODAPE' ? ['M', 'M2'] : ['M3', 'M2'];
    const conv = resolverUnidadeDaMedida(item, aceitas, equivalencias);
    const dim = conv?.dimensao ?? dimensaoDaUnidade(item.unit);
    if (!dim || !aceitas.includes(dim)) {
      divergencias.push({
        mapeamentoId: `acabamento:${m.escopo}:${m.itemCode}`,
        medida: 'ACABAMENTO',
        itemCode: m.itemCode,
        motivo: `O ${rotulo.toLowerCase()} produz ${aceitas.join(' ou ')}, mas o item ${m.itemCode} é cotado em "${item.unit}". Nenhuma linha foi gerada.`,
      });
      continue;
    }
    const valor = dim === 'M3' ? m.volumeM3 : dim === 'M' ? m.comprimentoM : m.areaM2;
    if (valor <= 0) continue;
    entries.push({
      id: `bp:${ctx.studyId}:acabamento:${m.escopo}:${m.itemCode}:${m.funcao ?? ''}`,
      sinapiItem: item,
      ...comFator(conv, valor),
      phase: '',
      group: `Acabamentos — ${rotulo.toLowerCase()}`,
      discipline: 'Planta Inteligente',
      notes: procedencia,
      calculationMemory: memoriaComFator(conv, {
        formula:
          m.escopo === 'RODAPE'
            ? dim === 'M' ? 'Σ (perímetro − vãos que chegam ao piso), por ambiente com rodapé declarado' : 'Σ (comprimento de rodapé × altura declarada), por ambiente'
            : dim === 'M3' ? 'Σ (área de piso líquida × espessura da camada), por ambiente' : 'Σ (área de piso líquida), por ambiente',
        variables: { escopo: m.escopo, material: m.descricao || m.itemCode, funcao: m.funcao ?? '', areaM2: m.areaM2, volumeM3: m.volumeM3, comprimentoM: m.comprimentoM, ambientes: m.ambientes, snapshot: ctx.snapshotId },
        result: valor,
        justification: procedencia,
      }),
    });
  }
  return { entries, divergencias };
}

/**
 * O `totais.porAcabamento` do kernel refeito sem as camadas `cobertas` — a mesma soma (piso, forro e revestimento por
 * ambiente; rodapé declarado; trechos de revestimento), a mesma ordem e a mesma contagem de ambientes.
 */
function porAcabamentoSem(quant: Quantitativos, cobertas: ReadonlySet<string>): NonNullable<Quantitativos['totais']['porAcabamento']> {
  type Linha = NonNullable<Quantitativos['totais']['porAcabamento']>[number];
  const acabamentos = new Map<string, Linha>();
  const somar = (escopo: Linha['escopo'], itemCode: string, descricao: string, funcao: Linha['funcao'], areaM2: number, volumeM3: number, comprimentoM: number) => {
    const chave = `${escopo} ${itemCode} ${funcao ?? ''}`;
    const atual = acabamentos.get(chave);
    if (atual) {
      atual.areaM2 += areaM2;
      atual.volumeM3 += volumeM3;
      atual.comprimentoM += comprimentoM;
      atual.ambientes += 1;
    } else acabamentos.set(chave, { escopo, itemCode, descricao, funcao, areaM2, volumeM3, comprimentoM, ambientes: 1 });
  };
  for (const a of quant.ambientes) {
    const ref = a.uid ?? a.spaceId;
    for (const c of a.piso?.camadas ?? []) if (!cobertas.has(`PISO:${ref}#${c.indice}`)) somar('PISO', c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, 0);
    for (const c of a.forro?.camadas ?? []) if (!cobertas.has(`FORRO:${ref}#${c.indice}`)) somar('FORRO', c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, 0);
    if (a.rodapeDeclarado) somar('RODAPE', a.rodapeDeclarado.itemCode, a.rodapeDeclarado.descricao, null, a.areaRodapeM2, 0, a.comprimentoRodapeM);
    for (const c of a.revestimento?.camadas ?? []) if (!cobertas.has(`REVESTIMENTO:${ref}#${c.indice}`)) somar('REVESTIMENTO', c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, 0);
  }
  for (const r of quant.revestimentos ?? []) {
    for (const c of r.camadas) if (!cobertas.has(`REVESTIMENTO:${r.uid}#${c.indice}`)) somar('REVESTIMENTO', c.itemCode, c.descricao, c.funcao, c.areaM2, c.volumeM3, r.comprimentoM);
  }
  const ORDEM = { PISO: 0, FORRO: 1, RODAPE: 2, REVESTIMENTO: 3 } as const;
  return [...acabamentos.values()].sort((a, b) => ORDEM[a.escopo] - ORDEM[b.escopo] || a.itemCode.localeCompare(b.itemCode) || (a.funcao ?? '').localeCompare(b.funcao ?? ''));
}

/**
 * Lançamentos dos GUARDA-CORPOS com item declarado (E7.3) — por tipo × material
 * × código, pelo item escolhido na peça. Mesmo contrato dos acabamentos: m leva
 * o comprimento, m² leva comprimento × altura; outra unidade ou sem código é
 * divergência. Peça sem código continua disponível ao de-para
 * (`COMPRIMENTO_GUARDA_CORPO`/`CORRIMAO`).
 */
export function gerarLancamentosDeGuardaCorpos(
  quant: Quantitativos,
  itensPorCodigo: Map<string, SinapiItem>,
  ctx: ContextoGeracao,
  /** Equivalência de unidades (21/11/2026). */
  equivalencias: EquivalenciasPorItem = new Map(),
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];
  const procedencia =
    `Gerado dos guarda-corpos e corrimãos da planta "${ctx.studyName}", versão ${ctx.revision} ` +
    `(hash ${ctx.snapshotHash.slice(0, 12)}). Política ${quant.policy.version}, kernel ${quant.kernelVersion || '—'}.`;
  for (const m of quant.totais.porGuardaCorpo ?? []) {
    const rotulo = m.tipo === 'CORRIMAO' ? 'Corrimão' : 'Guarda-corpo';
    if (!m.itemCode) continue; // sem código: fica para o de-para, não é divergência
    const item = itensPorCodigo.get(m.itemCode);
    if (!item) {
      divergencias.push({ mapeamentoId: `guarda-corpo:${m.tipo}:${m.itemCode}`, medida: 'GUARDA_CORPO', itemCode: m.itemCode, motivo: `Item ${m.itemCode} não encontrado no catálogo (SINAPI nem base própria).` });
      continue;
    }
    const conv = resolverUnidadeDaMedida(item, ['M', 'M2'], equivalencias);
    const dim = conv?.dimensao ?? dimensaoDaUnidade(item.unit);
    if (dim !== 'M' && dim !== 'M2') {
      divergencias.push({ mapeamentoId: `guarda-corpo:${m.tipo}:${m.itemCode}`, medida: 'GUARDA_CORPO', itemCode: m.itemCode, motivo: `O ${rotulo.toLowerCase()} produz M ou M2, mas o item ${m.itemCode} é cotado em "${item.unit}". Nenhuma linha foi gerada.` });
      continue;
    }
    const valor = dim === 'M' ? m.comprimentoM : m.areaM2;
    if (valor <= 0) continue;
    entries.push({
      id: `bp:${ctx.studyId}:guarda-corpo:${m.tipo}:${m.material}:${m.itemCode}`,
      sinapiItem: item,
      ...comFator(conv, valor),
      phase: '',
      group: `Guarda-corpos — ${rotulo.toLowerCase()}`,
      discipline: 'Planta Inteligente',
      notes: procedencia,
      calculationMemory: memoriaComFator(conv, {
        formula: dim === 'M' ? 'Σ comprimento das polilinhas' : 'Σ comprimento × altura',
        variables: { tipo: m.tipo, material: m.material, comprimentoM: m.comprimentoM, areaM2: m.areaM2, pecas: m.pecas, snapshot: ctx.snapshotId },
        result: valor,
        justification: procedencia,
      }),
    });
  }
  return { entries, divergencias };
}

/**
 * Lançamentos da ESTRUTURA COM MATERIAL (13/12/2026, modelos de parede) — a peça nova (pilar, viga, laje, fundação)
 * que declarou o código do concreto vira linha por código × tipo, em m³ (o volume líquido do quantitativo). Mesmo
 * contrato dos guarda-corpos: outra unidade ou código fora do catálogo é divergência, nenhuma linha. Peça sem código
 * segue o de-para (`VOLUME_CONCRETO_*`), que deixa de fora a com código — o concreto não entra duas vezes.
 */
export function gerarLancamentosDeEstruturas(
  quant: Quantitativos,
  itensPorCodigo: Map<string, SinapiItem>,
  ctx: ContextoGeracao,
  equivalencias: EquivalenciasPorItem = new Map(),
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];
  const procedencia =
    `Gerado das peças estruturais com material da planta "${ctx.studyName}", versão ${ctx.revision} ` +
    `(hash ${ctx.snapshotHash.slice(0, 12)}). Política ${quant.policy.version}, kernel ${quant.kernelVersion || '—'}.`;
  const grupos = new Map<string, { itemCode: string; kind: StructuralKind; volumeM3: number; pecas: number }>();
  for (const e of quant.estruturas ?? []) {
    if (!e.itemCode || e.fase !== 'NOVO') continue;
    const chave = `${e.itemCode}|${e.kind}`;
    const g = grupos.get(chave) ?? { itemCode: e.itemCode, kind: e.kind, volumeM3: 0, pecas: 0 };
    g.volumeM3 += e.volumeConcretoM3;
    g.pecas++;
    grupos.set(chave, g);
  }
  for (const g of [...grupos.values()].sort((a, b) => a.itemCode.localeCompare(b.itemCode) || a.kind.localeCompare(b.kind))) {
    const tipo = nomeDoTipoEstrutural(g.kind);
    const item = itensPorCodigo.get(g.itemCode);
    if (!item) {
      divergencias.push({ mapeamentoId: `estrutura:${g.kind}:${g.itemCode}`, medida: 'ESTRUTURA', itemCode: g.itemCode, motivo: `Item ${g.itemCode} (${tipo.toLowerCase()}) não encontrado no catálogo (SINAPI nem base própria).` });
      continue;
    }
    const conv = resolverUnidadeDaMedida(item, ['M3'], equivalencias);
    const dim = conv?.dimensao ?? dimensaoDaUnidade(item.unit);
    if (dim !== 'M3') {
      divergencias.push({ mapeamentoId: `estrutura:${g.kind}:${g.itemCode}`, medida: 'ESTRUTURA', itemCode: g.itemCode, motivo: `A peça estrutural produz M3 (volume de concreto), mas o item ${g.itemCode} é cotado em "${item.unit}". Nenhuma linha foi gerada.` });
      continue;
    }
    if (g.volumeM3 <= 0) continue;
    entries.push({
      id: `bp:${ctx.studyId}:estrutura:${g.kind}:${g.itemCode}`,
      sinapiItem: item,
      ...comFator(conv, g.volumeM3),
      phase: '',
      group: `Estrutura — ${tipo.toLowerCase()}`,
      discipline: 'Planta Inteligente',
      notes: procedencia,
      calculationMemory: memoriaComFator(conv, {
        formula: 'Σ volume de concreto das peças (líquido do que cedem)',
        variables: { tipo, pecas: g.pecas, volumeM3: g.volumeM3, snapshot: ctx.snapshotId },
        result: g.volumeM3,
        justification: procedencia,
      }),
    });
  }
  return { entries, divergencias };
}

/**
 * As redes que se lançam por PEÇA: as hidrossanitárias (E8.2 do roadmap
 * hidro) e, desde a E0.3 do roadmap elétrico (29/09/2026), a ELÉTRICA —
 * ponto com código vira linha UN, eletroduto com código vira linha M.
 */
// E9.1 (incêndio): INCENDIO entra — tubo e peça de incêndio com código viram linha do orçamento.
// E9.2 (climatização, 07/10/2026): a linha frigorígena, o dreno e a mecânica entram — equipamento, tubo e duto com código viram linha.
const REDES_HIDROSSANITARIAS = new Set(['AGUA_FRIA', 'AGUA_QUENTE', 'ESGOTO', 'PLUVIAL', 'ELETRICA', 'INCENDIO', 'FRIGORIGENA', 'DRENO_AC', 'MECANICA']);
const REDES_DA_CLIMATIZACAO = new Set(['FRIGORIGENA', 'DRENO_AC', 'MECANICA']);
const grupoDaRede = (d: string) => (d === 'ELETRICA' ? 'elétricas' : d === 'INCENDIO' ? 'de incêndio' : REDES_DA_CLIMATIZACAO.has(d) ? 'de climatização' : 'hidrossanitárias');

/** O pedaço da identidade da linha que só existe quando a seção declara — vazio no tubo de sempre (o id antigo não muda). */
const sufixoDaBitola = (b: Pick<QuantidadePorBitola, 'alturaDutoMm' | 'bitolaSuccaoMm' | 'isolamentoMm'>) =>
  `${b.alturaDutoMm != null ? `x${b.alturaDutoMm}` : ''}${b.bitolaSuccaoMm != null ? `s${b.bitolaSuccaoMm}` : ''}${b.isolamentoMm ? `i${b.isolamentoMm}` : ''}`;
/** O perímetro da chapa, m: 2(L + A) no retangular, πD no redondo. */
export const perimetroDoDutoM = (b: Pick<QuantidadePorBitola, 'bitolaMm' | 'alturaDutoMm'>) => (b.alturaDutoMm != null ? (2 * (b.bitolaMm + b.alturaDutoMm)) / 1000 : (Math.PI * b.bitolaMm) / 1000);
const ehDaClimatizacao = (c: string | null) => !!c && (TIPOS_DE_CLIMATIZACAO as readonly string[]).includes(c);
/** O equipamento (não o terminal de ar): evaporadora, condensadora, derivador, exaustor, bomba e ponto de dreno… */
export const ehEquipamentoDeClimatizacao = (c: string | null) => ehDaClimatizacao(c) && !(TIPOS_DE_TERMINAL_DE_AR as readonly string[]).includes(c!);

/**
 * Lançamentos por PEÇA das instalações hidrossanitárias (E8.2 do roadmap
 * hidrossanitário) — o molde dos guarda-corpos e das esquadrias: a peça que
 * tem o código do item (`itemCode`, no painel dela) vira linha direto, sem
 * de-para.
 *
 *   - PONTO, CAIXA, REGISTRO, CONEXÃO LANÇADA À MÃO, tanque, sumidouro… (os
 *     terminais, agrupados por classificação × código): o item é cotado por
 *     unidade (`UN`) e leva a contagem;
 *   - TUBO e CALHA (a linha de compra: disciplina × material × seção × DN ×
 *     código): o item é cotado por metro (`M`) e leva o comprimento real.
 *
 * Outra unidade, ou código fora do catálogo, é divergência — nenhuma linha. A
 * peça SEM código continua no de-para (`CONTAGEM_PONTOS_HIDRAULICOS`,
 * `COMPRIMENTO_TUBO_*`, `COMPRIMENTO_CALHA`). ⚠️ Como nas esquadrias: mapear no
 * de-para uma medida cujas peças já têm código conta duas vezes — a prévia
 * mostra os blocos separados.
 *
 * As conexões DEDUZIDAS dos encontros não são peças do modelo (não têm onde
 * guardar código): continuam no de-para, por tipo × DN.
 */
// ─── E9.2 (incêndio): COMPOSIÇÃO POR PEÇA ────────────────────────────────────

/** Um item da composição: o código do catálogo e a quantidade POR PEÇA, na unidade do item. */
export interface ItemDaComposicao {
  codigo: string;
  quantidade: number;
  descricao?: string | null;
}

/**
 * A composição de uma peça (`blueprint_composicoes_de_peca`, por organização):
 * disciplina + tipo (+ especificação da quant-1.24.0, opcional) → N itens.
 */
export interface ComposicaoDePeca {
  id: string;
  disciplina: string;
  tipo: string;
  /** `null` = vale para qualquer especificação; a específica vence a genérica. */
  especificacao: string | null;
  itens: ItemDaComposicao[];
  active?: boolean;
}

/** A composição que vale para uma linha do quantitativo — a da especificação, senão a genérica. */
export function composicaoDaPeca(
  t: { disciplina: string; classificacao: string | null; tipo: string; especificacao?: string | null },
  composicoes: readonly ComposicaoDePeca[],
): ComposicaoDePeca | null {
  const tipo = t.classificacao ?? t.tipo;
  const candidatas = composicoes.filter((c) => c.active !== false && c.disciplina === t.disciplina && c.tipo === tipo);
  return candidatas.find((c) => c.especificacao != null && c.especificacao === (t.especificacao ?? null)) ?? candidatas.find((c) => c.especificacao == null) ?? null;
}

/**
 * TODOS os códigos que o orçamento vai procurar no catálogo — camadas,
 * acabamentos, guarda-corpos, esquadrias, peças e tubos de instalação e os
 * itens das composições.
 *
 * ⚠️ E9.2: a prévia buscava só os de camada/acabamento/guarda-corpo (e o
 * de-para). Peça, tubo e esquadria com código caíam todos em "Item não
 * encontrado no catálogo" — os testes passavam o mapa pronto e não viam.
 */
export function codigosDoQuantitativo(quant: Quantitativos, composicoes: readonly ComposicaoDePeca[] = []): string[] {
  const t = quant.totais;
  const codigos = [
    ...(t.porMaterial ?? []).map((m) => m.itemCode),
    ...(t.porAcabamento ?? []).map((m) => m.itemCode),
    ...(t.porGuardaCorpo ?? []).map((m) => m.itemCode),
    // Material da peça estrutural (13/12/2026).
    ...(quant.estruturas ?? []).map((e) => e.itemCode ?? ''),
    ...(t.porEsquadria ?? []).map((m) => m.itemCode),
    // Frente 3a: o código de cada PARTE (marco, folha, vidro, travessa) do modelo.
    ...(t.porEsquadria ?? []).flatMap((m) => Object.values(m.materiais ?? {})),
    ...(t.porTerminal ?? []).map((m) => m.itemCode),
    ...(t.porBitola ?? []).map((m) => m.itemCode),
    ...composicoes.filter((c) => c.active !== false).flatMap((c) => c.itens.map((i) => i.codigo)),
  ];
  return [...new Set(codigos.map((c) => (c ?? '').trim()).filter((c) => c !== ''))];
}

export function gerarLancamentosDeInstalacoes(
  quant: Quantitativos,
  itensPorCodigo: Map<string, SinapiItem>,
  ctx: ContextoGeracao,
  /** E9.2: as composições da organização — expandem a peça SEM código próprio. */
  composicoes: readonly ComposicaoDePeca[] = [],
  /** Equivalência de unidades (21/11/2026). */
  equivalencias: EquivalenciasPorItem = new Map(),
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];
  const procedencia =
    `Gerado das peças de instalação (hidrossanitárias, elétricas, de incêndio e de climatização) com código da planta "${ctx.studyName}", versão ${ctx.revision} ` +
    `(hash ${ctx.snapshotHash.slice(0, 12)}). Política ${quant.policy.version}, kernel ${quant.kernelVersion || '—'}.`;
  const nomeDaRede = (d: string) => ROTULO_DA_DISCIPLINA[d as DisciplinaDeRede] ?? d;
  // A conversão de cada item aceito, para a linha sair na unidade do item (21/11/2026).
  const conversoes = new Map<string, UnidadeResolvida>();
  const conferir = (chave: string, itemCode: string, aceita: Dimensao, oQue: string): SinapiItem | null => {
    const item = itensPorCodigo.get(itemCode);
    if (!item) {
      divergencias.push({ mapeamentoId: chave, medida: 'INSTALACAO', itemCode, motivo: `Item ${itemCode} não encontrado no catálogo (SINAPI nem base própria).` });
      return null;
    }
    const conv = resolverUnidadeDaMedida(item, [aceita], equivalencias);
    if (!conv) {
      divergencias.push({ mapeamentoId: chave, medida: 'INSTALACAO', itemCode, motivo: `${oQue} produz ${aceita}, mas o item ${itemCode} é cotado em "${item.unit}". Nenhuma linha foi gerada.` + DICA_EQUIVALENCIA });
      return null;
    }
    conversoes.set(chave, conv);
    return item;
  };
  for (const t of quant.totais.porTerminal ?? []) {
    if (!REDES_HIDROSSANITARIAS.has(t.disciplina) || t.quantidade <= 0) continue;
    if (!t.itemCode) {
      // E9.2: sem código próprio, a COMPOSIÇÃO da peça (se a organização tem uma) — uma linha por
      // item, na unidade do item: peças × quantidade por peça. A peça COM código fica com a linha
      // dela (a decisão da instância vence; somar as duas contaria duas vezes).
      const comp = composicaoDaPeca(t, composicoes);
      if (!comp) continue;
      const base = t.classificacao ? (ROTULO_DO_PONTO_HIDRAULICO[t.classificacao as TipoDePontoHidraulico] ?? ROTULO_DO_PONTO_ELETRICO[t.classificacao as TipoDePontoEletrico] ?? t.tipo) : t.tipo;
      const peca = t.especificacao ? `${base} (${t.especificacao})` : base;
      for (const it of comp.itens) {
        const codigo = (it.codigo ?? '').trim();
        if (!codigo || !(it.quantidade > 0)) continue;
        const chave = `instalacao:composicao:${t.disciplina}:${t.classificacao ?? t.tipo}:${t.especificacao ? `${t.especificacao}:` : ''}${codigo}`;
        const item = itensPorCodigo.get(codigo);
        if (!item) {
          divergencias.push({ mapeamentoId: chave, medida: 'INSTALACAO', itemCode: codigo, motivo: `Item ${codigo} da composição de "${peca}" não encontrado no catálogo (SINAPI nem base própria).` });
          continue;
        }
        const quantidade = t.quantidade * it.quantidade;
        entries.push({
          id: `bp:${ctx.studyId}:${chave}`,
          sinapiItem: item,
          quantity: quantidade,
          phase: '',
          group: `Instalações ${grupoDaRede(t.disciplina)} — composições · ${nomeDaRede(t.disciplina)}`,
          discipline: 'Planta Inteligente',
          notes: procedencia,
          calculationMemory: {
            formula: `${t.quantidade} peça(s) × ${it.quantidade} ${item.unit} por peça (composição de "${peca}")`,
            variables: { disciplina: t.disciplina, peca, pecas: t.quantidade, porPeca: it.quantidade, item: it.descricao ?? codigo, snapshot: ctx.snapshotId },
            result: quantidade,
            justification: procedencia,
          },
        });
      }
      continue;
    }
    const base = t.classificacao ? (ROTULO_DO_PONTO_HIDRAULICO[t.classificacao as TipoDePontoHidraulico] ?? ROTULO_DO_PONTO_ELETRICO[t.classificacao as TipoDePontoEletrico] ?? t.tipo) : t.tipo;
    // quant-1.24.0: a especificação separa compras do mesmo tipo — e a chave também (senão dois ids iguais).
    // ⚠️ Sem especificação, a chave fica IGUAL à de antes: o id do lançamento já gravado nos
    // orçamentos não pode mudar (regerar duplicaria a linha).
    const nome = t.especificacao ? `${base} (${t.especificacao})` : base;
    const chave = `instalacao:peca:${t.disciplina}:${t.classificacao ?? t.tipo}:${t.especificacao ? `${t.especificacao}:` : ''}${t.itemCode}`;
    const item = conferir(chave, t.itemCode, 'UN', `A peça "${nome}"`);
    if (!item) continue;
    entries.push({
      id: `bp:${ctx.studyId}:${chave}`,
      sinapiItem: item,
      ...comFator(conversoes.get(chave), t.quantidade),
      phase: '',
      group: `Instalações ${grupoDaRede(t.disciplina)} — peças · ${nomeDaRede(t.disciplina)}`,
      discipline: 'Planta Inteligente',
      notes: procedencia,
      calculationMemory: memoriaComFator(conversoes.get(chave), {
        formula: 'contagem das peças com este código',
        variables: { disciplina: t.disciplina, peca: nome, quantidade: t.quantidade, snapshot: ctx.snapshotId },
        result: t.quantidade,
        justification: procedencia,
      }),
    });
  }
  for (const b of quant.totais.porBitola ?? []) {
    if (!b.itemCode || !REDES_HIDROSSANITARIAS.has(b.disciplina) || b.comprimentoM <= 0) continue;
    const nome = b.secaoCalha ? nomeDaCalha(b.secaoCalha, b.bitolaMm) : b.disciplina === 'ELETRICA' ? `Eletroduto Ø${b.bitolaMm}` : `${nomeDaRede(b.disciplina)} ${medidaDaBitola(b)}`;
    // E9.2: a seção (L×A, sucção, isolamento) entra na chave só quando existe — o id do tubo de sempre não muda.
    const chave = `instalacao:tubo:${b.disciplina}:${b.material ?? ''}:${b.secaoCalha ?? ''}:${b.bitolaMm}${sufixoDaBitola(b)}:${b.itemCode}`;
    const item = conferir(chave, b.itemCode, 'M', `O tubo "${nome}"`);
    if (!item) continue;
    entries.push({
      id: `bp:${ctx.studyId}:${chave}`,
      sinapiItem: item,
      ...comFator(conversoes.get(chave), b.comprimentoM),
      phase: '',
      group: b.disciplina === 'ELETRICA' ? 'Instalações elétricas — eletrodutos' : `Instalações ${grupoDaRede(b.disciplina)} — ${b.secaoCalha ? 'calhas' : b.disciplina === 'MECANICA' ? 'dutos' : 'tubos'} · ${nomeDaRede(b.disciplina)}`,
      discipline: 'Planta Inteligente',
      notes: procedencia,
      calculationMemory: memoriaComFator(conversoes.get(chave), {
        formula: `Σ comprimento real dos ${b.trechos} trecho(s)`,
        variables: { disciplina: b.disciplina, tubo: nome, trechos: b.trechos, comprimentoM: b.comprimentoM, snapshot: ctx.snapshotId },
        result: b.comprimentoM,
        justification: procedencia,
      }),
    });
  }
  return { entries, divergencias };
}

/**
 * Lançamentos por TIPO DE ESQUADRIA — uma linha por tipo, pelo item dele.
 *
 * Espelha `gerarLancamentosDeCamadas`, decisão por decisão: sempre agrupado
 * (doze P1 são uma linha, não doze), a UNIDADE do item decide a grandeza —
 * `UN` leva a contagem, `M2` leva a área somada dos vãos —, e o que não tem
 * item entra como divergência, não some calado.
 *
 * ─── O DE-PARA CONTINUA VALENDO ─────────────────────────────────────────────
 *
 * `CONTAGEM_PORTAS`/`AREA_ESQUADRIAS` servem à planta SEM tipos. Numa planta
 * com tipos e item, mapear os dois contaria a mesma porta duas vezes — a
 * prévia mostra os blocos separados para que isso fique visível ANTES de
 * aplicar, como já faz com camadas × `VOLUME_ALVENARIA`.
 *
 * Tipos SEM nome (agrupados por medida) ficam fora daqui de propósito: sem
 * item não há o que lançar, e a divergência avisaria de uma coisa que o
 * usuário não decidiu — ele nem deu nome. Só a esquadria DECLARADA entra.
 */
export function gerarLancamentosDeEsquadrias(
  quant: Quantitativos,
  itensPorCodigo: Map<string, SinapiItem>,
  ctx: ContextoGeracao,
  /** Equivalência de unidades (21/11/2026). */
  equivalencias: EquivalenciasPorItem = new Map(),
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];

  const procedencia =
    `Gerado do quadro de esquadrias da planta "${ctx.studyName}", versão ${ctx.revision} ` +
    `(hash ${ctx.snapshotHash.slice(0, 12)}). Política ${quant.policy.version}, ` +
    `kernel ${quant.kernelVersion || '—'}.`;

  for (const e of quant.totais.porEsquadria ?? []) {
    // Sem nome = ninguém declarou tipo. Não é caso de divergência.
    // ⚠️ Do CAMPO, e não de `assinatura.split('|')[3]`, como era até 24/09/2026:
    // a assinatura é chave de agrupamento, não formato de dados, e um `|`
    // digitado no nome deslocava os campos do split.
    if (!e.declarada) continue;

    if (!e.itemCode) {
      divergencias.push({
        mapeamentoId: `esquadria:${e.nome}`,
        medida: 'ESQUADRIA',
        itemCode: '',
        motivo:
          `${e.quantidade} × ${e.nome} sem item de catálogo vinculado. ` +
          `Escolha o item no painel da abertura para que o tipo entre no orçamento.`,
      });
      continue;
    }

    const item = itensPorCodigo.get(e.itemCode);
    if (!item) {
      divergencias.push({
        mapeamentoId: `esquadria:${e.itemCode}`,
        medida: 'ESQUADRIA',
        itemCode: e.itemCode,
        motivo: `Item ${e.itemCode} não encontrado no catálogo (SINAPI nem base própria).`,
      });
      continue;
    }

    const conv = resolverUnidadeDaMedida(item, ['UN', 'M2'], equivalencias);
    const dim = conv?.dimensao ?? dimensaoDaUnidade(item.unit);
    if (dim !== 'UN' && dim !== 'M2') {
      divergencias.push({
        mapeamentoId: `esquadria:${e.itemCode}`,
        medida: 'ESQUADRIA',
        itemCode: e.itemCode,
        motivo:
          `A esquadria se conta por unidade (UN) ou pela área do vão (M2), mas o item ${e.itemCode} ` +
          `é cotado em "${item.unit}"${dim ? ` (${dim})` : ' (unidade não reconhecida)'}. ` +
          `Nenhuma linha foi gerada — o número sairia plausível e errado.`,
      });
      continue;
    }

    const valor = dim === 'UN' ? e.quantidade : e.areaM2;
    if (valor <= 0) continue;

    entries.push({
      // Determinístico e sob o prefixo do estudo, para `aplicarNoOrcamento`
      // SUBSTITUIR em vez de empilhar. A assinatura inteira entra na chave: dois
      // tipos com o mesmo item e medidas diferentes são duas linhas.
      id: `bp:${ctx.studyId}:esquadria:${e.assinatura}`,
      sinapiItem: item,
      ...comFator(conv, valor),
      phase: '',
      group: 'Esquadrias',
      discipline: 'Planta Inteligente',
      notes: procedencia,
      calculationMemory: memoriaComFator(conv, {
        formula: dim === 'UN' ? 'contagem das aberturas do tipo' : 'Σ (largura × altura) das aberturas do tipo',
        variables: {
          tipo: e.nome,
          larguraM: e.larguraM,
          alturaM: e.alturaM,
          quantidade: e.quantidade,
          areaM2: e.areaM2,
          snapshot: ctx.snapshotId,
        },
        result: valor,
        justification: procedencia,
      }),
    });
  }

  return { entries, divergencias };
}

/** O grupo das linhas por parte da esquadria — a prévia o mostra como bloco próprio (frente 3a). */
export const GRUPO_DAS_PARTES_DA_ESQUADRIA = 'Esquadrias — partes';

/** As grandezas em que cada parte se mede — o item decide qual (a unidade dele). */
const DIMENSOES_DA_PARTE: Record<ParteDaEsquadria, readonly Dimensao[]> = {
  CAIXILHO: ['M', 'UN'],
  FOLHA: ['M2', 'UN'],
  VIDRO: ['M2', 'UN'],
  TRAVESSA: ['M', 'UN'],
};
const ROTULO_DA_PARTE: Record<ParteDaEsquadria, string> = { CAIXILHO: 'marco', FOLHA: 'folha cega', VIDRO: 'vidro', TRAVESSA: 'travessa' };
const SUFIXO_DA_DIMENSAO: Partial<Record<Dimensao, string>> = { M: 'm', M2: 'm²', UN: 'un' };
const valorDaDimensao = (m: MedidaDaParte, d: Dimensao) => (d === 'M' ? m.comprimentoM : d === 'M2' ? m.areaM2 : m.unidades);

/**
 * Lançamentos por PARTE da esquadria — frente 3a "material por parte" (09/12/2026).
 *
 * O modelo guarda o código de cada parte (`esquadria.materiais`); a medida sai dos MESMOS retângulos que o 3D
 * desenha (`medidasDasPartes`). Uma linha por (parte, código) somando todas as peças NOVAS — marco em m, folha e
 * vidro em m², travessa em m, ou tudo em un, pela unidade do item. Decisão (b) do usuário: SOMA à linha do item do
 * modelo (`gerarLancamentosDeEsquadrias`), não a substitui.
 *
 * Peça com código e sem folhas desenhadas vira divergência (não há o que medir — e inventar folha seria pior).
 * Parte de medida zero (folha cega numa porta toda de vidro) sai calada: o modelo serve a vários vãos.
 */
export function gerarLancamentosDasPartesDeEsquadria(
  model: BlueprintModel,
  itensPorCodigo: Map<string, SinapiItem>,
  ctx: ContextoGeracao,
  equivalencias: EquivalenciasPorItem = new Map(),
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];
  const procedencia =
    `Gerado das partes das esquadrias (material por parte) da planta "${ctx.studyName}", versão ${ctx.revision} ` +
    `(hash ${ctx.snapshotHash.slice(0, 12)}).`;

  interface Acumulado {
    parte: ParteDaEsquadria;
    codigo: string;
    total: MedidaDaParte;
    porModelo: Map<string, { n: number; medida: MedidaDaParte }>;
  }
  const somar = (a: MedidaDaParte, b: MedidaDaParte) => {
    a.comprimentoM += b.comprimentoM;
    a.areaM2 += b.areaM2;
    a.unidades += b.unidades;
  };
  const zero = (): MedidaDaParte => ({ comprimentoM: 0, areaM2: 0, unidades: 0 });
  const acumulados = new Map<string, Acumulado>();
  const semFolhas = new Map<string, number>();
  const espessura = new Map(model.walls.map((w) => [w.id, w.thicknessMm]));
  const entram = model.openings.filter((o) => o.esquadria?.materiais && o.kind !== 'passage' && faseDe(o) === 'NOVO');
  // O mesmo nome em tipos diferentes (P1 porta e P1 janela) não se mistura: o rótulo leva o tipo só quando precisa.
  const tiposDoNome = new Map<string, Set<string>>();
  for (const o of entram) tiposDoNome.set(nomeDaEsquadria(o), (tiposDoNome.get(nomeDaEsquadria(o)) ?? new Set()).add(o.kind));
  const rotuloDa = (o: (typeof entram)[number]) => {
    const nome = nomeDaEsquadria(o);
    return (tiposDoNome.get(nome)?.size ?? 0) > 1 ? `${nome} (${nomeDoTipoDeAbertura(o.kind).toLowerCase()})` : nome;
  };

  for (const o of entram) {
    const materiais = o.esquadria!.materiais!;
    const nome = rotuloDa(o);
    if (!o.configuracao) {
      semFolhas.set(nome, (semFolhas.get(nome) ?? 0) + 1);
      continue;
    }
    const medidas = medidasDasPartes(o, espessura.get(o.wallId) ?? 0);
    for (const parte of PARTES_DA_ESQUADRIA) {
      const codigo = materiais[parte];
      if (!codigo) continue;
      const chave = `${parte}:${codigo}`;
      const a = acumulados.get(chave) ?? { parte, codigo, total: zero(), porModelo: new Map() };
      acumulados.set(chave, a);
      somar(a.total, medidas[parte]);
      const pm = a.porModelo.get(nome) ?? { n: 0, medida: zero() };
      a.porModelo.set(nome, pm);
      pm.n += 1;
      somar(pm.medida, medidas[parte]);
    }
  }

  for (const [nome, n] of semFolhas) {
    divergencias.push({
      mapeamentoId: `esquadria-parte:sem-folhas:${nome}`,
      medida: 'ESQUADRIA',
      itemCode: '',
      motivo: `${n} × ${nome} com material por parte, mas sem folhas desenhadas — configure as folhas do modelo para orçar as partes.`,
    });
  }

  for (const a of acumulados.values()) {
    if (a.total.comprimentoM <= 0 && a.total.areaM2 <= 0 && a.total.unidades <= 0) continue;
    const rotulo = ROTULO_DA_PARTE[a.parte];
    const mapeamentoId = `esquadria-parte:${a.parte}:${a.codigo}`;
    const item = itensPorCodigo.get(a.codigo);
    if (!item) {
      divergencias.push({ mapeamentoId, medida: 'ESQUADRIA', itemCode: a.codigo, motivo: `Item ${a.codigo} (${rotulo} da esquadria) não encontrado no catálogo (SINAPI nem base própria).` });
      continue;
    }
    const aceitas = DIMENSOES_DA_PARTE[a.parte];
    const conv = resolverUnidadeDaMedida(item, aceitas, equivalencias);
    const dim = conv?.dimensao ?? dimensaoDaUnidade(item.unit);
    if (!dim || !aceitas.includes(dim)) {
      divergencias.push({
        mapeamentoId,
        medida: 'ESQUADRIA',
        itemCode: a.codigo,
        motivo:
          `A parte ${rotulo} da esquadria se mede em ${aceitas.join(' ou ')}, mas o item ${a.codigo} é cotado em "${item.unit}"` +
          `${dim ? ` (${dim})` : ' (unidade não reconhecida)'}. Nenhuma linha foi gerada.` +
          DICA_EQUIVALENCIA,
      });
      continue;
    }
    const valor = valorDaDimensao(a.total, dim);
    if (valor <= 0) continue;
    const sufixo = SUFIXO_DA_DIMENSAO[dim] ?? dim;
    const fmt = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    const contribuicoes = [...a.porModelo].map(([nome, pm]) => `${nome} × ${pm.n}: ${fmt(valorDaDimensao(pm.medida, dim))} ${sufixo}`).join('; ');
    entries.push({
      id: `bp:${ctx.studyId}:esquadria-parte:${a.parte}:${a.codigo}`,
      sinapiItem: item,
      ...comFator(conv, valor),
      phase: '',
      group: GRUPO_DAS_PARTES_DA_ESQUADRIA,
      discipline: 'Planta Inteligente',
      notes: `${procedencia} ${rotulo[0].toUpperCase()}${rotulo.slice(1)}: ${contribuicoes}.`,
      calculationMemory: memoriaComFator(conv, {
        formula: dim === 'UN' ? `contagem das peças de ${rotulo}` : dim === 'M2' ? `Σ área das peças de ${rotulo}` : `Σ comprimento das peças de ${rotulo}`,
        variables: { parte: a.parte, codigo: a.codigo, comprimentoM: a.total.comprimentoM, areaM2: a.total.areaM2, unidades: a.total.unidades, snapshot: ctx.snapshotId },
        result: valor,
        justification: `${procedencia} ${contribuicoes}.`,
      }),
    });
  }
  return { entries, divergencias };
}

/** O grupo das linhas por parte da escada (3c, entrega 2) — bloco próprio na prévia, como o das partes da esquadria. */
export const GRUPO_DAS_PARTES_DA_ESCADA = 'Escadas — partes';

const ROTULO_DA_PARTE_DA_ESCADA_NO_ORCAMENTO: Record<ParteDaEscada, string> = { DEGRAU: 'degrau', ESPELHO: 'espelho' };

/** Os códigos de material das partes das escadas, sem repetir — para a prévia buscar os itens (lição E9.2). */
export function codigosDasPartesDaEscada(model: BlueprintModel): string[] {
  return [...new Set((model.stairs ?? []).flatMap((e) => PARTES_DA_ESCADA.map((p) => e.materiais?.[p] ?? '')).filter((c) => c !== ''))];
}

/**
 * A medida de UMA escada para uma parte, numa grandeza; `null` = essa escada não se mede assim (a rampa só em m²).
 * Um lance de `n` espelhos tem `n − 1` pisos — o topo do último espelho É o piso de cima (`medirEscada`) —, por isso o
 * degrau em un/m conta os pisos e o espelho conta os espelhos.
 */
function medidaDaParteDaEscada(parte: ParteDaEscada, q: Quantitativos['escadas'][number], dim: Dimensao): number | null {
  if (parte === 'DEGRAU') {
    if (q.tipo === 'RAMPA') return dim === 'M2' ? q.comprimentoInclinadoM * q.larguraM : null;
    const pisos = Math.max(0, q.degraus - 1);
    return dim === 'UN' ? pisos : dim === 'M2' ? q.areaPlantaM2 : dim === 'M' ? pisos * q.larguraM : null;
  }
  return dim === 'UN' ? q.degraus : dim === 'M2' ? q.degraus * q.larguraM * q.espelhoM : dim === 'M' ? q.degraus * q.larguraM : null;
}

/**
 * Lançamentos por PARTE da escada — frente 3c, entrega 2 (11/12/2026, `docs/planos/2026-12-11-componentes-material-por-parte.md`).
 *
 * A escada guarda o código do material do degrau e do espelho; a medida sai do quantitativo do desenho publicado
 * (`QuantidadeEscada`), pela unidade do item (`medidaDaParteDaEscada`):
 * - degrau: `UN` = pisos (espelhos − 1); `M2` = área em planta (degraus E patamar — o que a planta e o 3D pintam);
 *   `M` = pisos × largura. Na rampa (sem degrau), só `M2` = comprimento inclinado × largura;
 * - espelho: `M2` = espelhos × largura × altura do espelho; `M` = espelhos × largura; `UN` = espelhos. A rampa ignora o
 *   espelho.
 * Uma linha por (parte, código), somando as escadas. Escada e rampa no mesmo código com item em un/m: a escada orça e a
 * rampa vira divergência (ela só se mede em m²). SOMA às medidas genéricas (`DEGRAUS`, `AREA_ESCADA`), como as partes
 * da esquadria somam ao item do modelo. Unidade errada ou código fora do catálogo: divergência, nunca linha.
 */
export function gerarLancamentosDasPartesDaEscada(
  model: BlueprintModel,
  quant: Quantitativos,
  itensPorCodigo: Map<string, SinapiItem>,
  ctx: ContextoGeracao,
  equivalencias: EquivalenciasPorItem = new Map(),
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];
  const procedencia =
    `Gerado das partes das escadas (material por parte) da planta "${ctx.studyName}", versão ${ctx.revision} ` +
    `(hash ${ctx.snapshotHash.slice(0, 12)}).`;
  const porId = new Map((model.stairs ?? []).map((e) => [e.id, e]));
  const fmt = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

  interface Contribuicao {
    rotulo: string;
    q: Quantitativos['escadas'][number];
  }
  const acumulados = new Map<string, { parte: ParteDaEscada; codigo: string; contribuicoes: Contribuicao[] }>();
  for (const q of quant.escadas) {
    const e = porId.get(q.escadaId);
    if (!e?.materiais) continue;
    const rampa = q.tipo === 'RAMPA';
    for (const parte of PARTES_DA_ESCADA) {
      const codigo = e.materiais[parte];
      if (!codigo || (rampa && parte === 'ESPELHO')) continue;
      const chave = `${parte}:${codigo}`;
      const a = acumulados.get(chave) ?? { parte, codigo, contribuicoes: [] };
      acumulados.set(chave, a);
      a.contribuicoes.push({ rotulo: q.rotulo || (rampa ? 'rampa' : 'escada'), q });
    }
  }

  for (const a of acumulados.values()) {
    const rotulo = ROTULO_DA_PARTE_DA_ESCADA_NO_ORCAMENTO[a.parte];
    const mapeamentoId = `escada-parte:${a.parte}:${a.codigo}`;
    const item = itensPorCodigo.get(a.codigo);
    if (!item) {
      divergencias.push({ mapeamentoId, medida: 'ESCADA', itemCode: a.codigo, motivo: `Item ${a.codigo} (${rotulo} da escada) não encontrado no catálogo (SINAPI nem base própria).` });
      continue;
    }
    // Primeiro as grandezas que TODAS as escadas da linha medem (a rampa só mede o piso em m²) — com equivalência
    // cadastrada para m², a linha mista sai inteira em m²; só sem isso vale a que ALGUMA mede (a rampa fica de fora).
    const medem = (todas: boolean) =>
      (['M2', 'M', 'UN'] as const).filter((d) => a.contribuicoes[todas ? 'every' : 'some'](({ q }) => medidaDaParteDaEscada(a.parte, q, d) !== null));
    const aceitas = medem(false);
    const conv = resolverUnidadeDaMedida(item, medem(true), equivalencias) ?? resolverUnidadeDaMedida(item, aceitas, equivalencias);
    const dim = conv?.dimensao ?? dimensaoDaUnidade(item.unit);
    if (!dim || !aceitas.includes(dim as (typeof aceitas)[number])) {
      divergencias.push({
        mapeamentoId,
        medida: 'ESCADA',
        itemCode: a.codigo,
        motivo:
          `O ${rotulo} da escada se mede em ${aceitas.join(' ou ')}, mas o item ${a.codigo} é cotado em "${item.unit}"` +
          `${dim ? ` (${dim})` : ' (unidade não reconhecida)'}. Nenhuma linha foi gerada.` +
          DICA_EQUIVALENCIA,
      });
      continue;
    }
    const medidas = a.contribuicoes.map((c) => ({ ...c, v: medidaDaParteDaEscada(a.parte, c.q, dim) }));
    const fora = medidas.filter((c) => c.v === null);
    if (fora.length > 0) {
      divergencias.push({
        mapeamentoId: `${mapeamentoId}:rampa`,
        medida: 'ESCADA',
        itemCode: a.codigo,
        parcial: true,
        motivo:
          `${fora.map((c) => c.rotulo).join(', ')}: a rampa só se mede em m², mas o item ${a.codigo} (${rotulo}) é cotado ` +
          `em "${item.unit}". A rampa ficou fora da linha; as escadas foram orçadas.` +
          DICA_EQUIVALENCIA,
      });
    }
    const dentro = medidas.filter((c): c is Contribuicao & { v: number } => c.v !== null);
    const valor = dentro.reduce((t, c) => t + c.v, 0);
    if (valor <= 0) continue;
    const sufixo = SUFIXO_DA_DIMENSAO[dim] ?? dim;
    const degrau = a.parte === 'DEGRAU';
    const formula =
      dim === 'UN'
        ? degrau ? 'Σ pisos (espelhos − 1)' : 'Σ espelhos'
        : dim === 'M'
          ? degrau ? 'Σ pisos × largura' : 'Σ espelhos × largura'
          : !degrau
            ? 'Σ espelhos × largura × espelho'
            : dentro.every(({ q }) => q.tipo === 'RAMPA')
              ? 'Σ comprimento inclinado × largura'
              : dentro.some(({ q }) => q.tipo === 'RAMPA')
                ? 'Σ área em planta (escadas: degraus e patamar) + Σ comprimento inclinado × largura (rampas)'
                : 'Σ área em planta (degraus e patamar)';
    const contribuicoes = dentro.map(({ rotulo: r, v }) => `${r}: ${fmt(v)} ${sufixo}`).join('; ');
    entries.push({
      id: `bp:${ctx.studyId}:escada-parte:${a.parte}:${a.codigo}`,
      sinapiItem: item,
      ...comFator(conv, valor),
      phase: '',
      group: GRUPO_DAS_PARTES_DA_ESCADA,
      discipline: 'Planta Inteligente',
      notes: `${procedencia} ${rotulo[0].toUpperCase()}${rotulo.slice(1)}: ${contribuicoes}.`,
      calculationMemory: memoriaComFator(conv, {
        formula,
        variables: { parte: a.parte, codigo: a.codigo, escadas: dentro.length, snapshot: ctx.snapshotId },
        result: valor,
        justification: `${procedencia} ${contribuicoes}.`,
      }),
    });
  }
  return { entries, divergencias };
}

/** O grupo das linhas por peça do guarda-corpo (10/12/2026) — bloco próprio na prévia, como o das partes da esquadria. */
export const GRUPO_DAS_PECAS_DO_GUARDA_CORPO = 'Guarda-corpos — peças';

/** As grandezas em que cada arranjo se mede — o item decide qual (a unidade dele). */
const DIMENSOES_DO_ARRANJO: Record<ArranjoDePeca, readonly Dimensao[]> = { CONTINUA: ['M', 'UN'], PAINEL: ['M2', 'UN'], REPETIDA: ['UN'] };
const ROTULO_DO_ARRANJO: Record<ArranjoDePeca, string> = { CONTINUA: 'contínua', PAINEL: 'painel', REPETIDA: 'repetida' };

/** Os códigos de material das peças dos guarda-corpos, sem repetir — para a prévia buscar os itens. */
export function codigosDasPecasDeGuardaCorpo(model: BlueprintModel): string[] {
  return [...new Set((model.guardaCorpos ?? []).flatMap((g) => (g.pecas ?? []).map((p) => p.material ?? '')).filter((c) => c !== ''))];
}

/**
 * Lançamentos por PEÇA do guarda-corpo — guarda-corpo por peças (10/12/2026, `docs/planos/2026-12-10-guarda-corpo-pecas.md`).
 *
 * A peça guarda o código do material de cada peça; a medida sai da MESMA conta que a planta e o 3D desenham
 * (`medidasDasPecas`): contínua em m, painel em m² (bruta), repetida em un — ou tudo em un, pela unidade do item. Uma
 * linha por (arranjo, código), somando todos os guarda-corpos. SOMA à linha do item do guarda-corpo
 * (`gerarLancamentosDeGuardaCorpos`), não a substitui. Peça sem material ou sem tamanho não entra.
 */
export function gerarLancamentosDasPecasDeGuardaCorpo(
  model: BlueprintModel,
  itensPorCodigo: Map<string, SinapiItem>,
  ctx: ContextoGeracao,
  equivalencias: EquivalenciasPorItem = new Map(),
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];
  const procedencia =
    `Gerado das peças dos guarda-corpos da planta "${ctx.studyName}", versão ${ctx.revision} ` + `(hash ${ctx.snapshotHash.slice(0, 12)}).`;
  interface Acumulado {
    arranjo: ArranjoDePeca;
    codigo: string;
    total: MedidaDaParte;
    porNome: Map<string, MedidaDaParte>;
  }
  const acumulados = new Map<string, Acumulado>();
  for (const g of model.guardaCorpos ?? []) {
    if (!g.pecas?.length) continue;
    const medidas = medidasDasPecas(g, model.walls.filter((w) => w.levelId === g.levelId));
    for (const p of g.pecas) {
      const m = medidas.get(p.id);
      if (!p.material || !m || m.unidades === 0) continue;
      const chave = `${p.arranjo}:${p.material}`;
      const a = acumulados.get(chave) ?? { arranjo: p.arranjo, codigo: p.material, total: { comprimentoM: 0, areaM2: 0, unidades: 0 }, porNome: new Map() };
      acumulados.set(chave, a);
      const pn = a.porNome.get(p.nome) ?? { comprimentoM: 0, areaM2: 0, unidades: 0 };
      a.porNome.set(p.nome, pn);
      for (const alvo of [a.total, pn]) {
        alvo.comprimentoM += m.comprimentoM;
        alvo.areaM2 += m.areaM2;
        alvo.unidades += m.unidades;
      }
    }
  }
  for (const a of acumulados.values()) {
    const nomes = [...a.porNome.keys()].join(', ');
    const rotulo = `${nomes} (peça ${ROTULO_DO_ARRANJO[a.arranjo]} do guarda-corpo)`;
    const mapeamentoId = `guarda-corpo-peca:${a.arranjo}:${a.codigo}`;
    const item = itensPorCodigo.get(a.codigo);
    if (!item) {
      divergencias.push({ mapeamentoId, medida: 'GUARDA_CORPO', itemCode: a.codigo, motivo: `Item ${a.codigo} (${rotulo}) não encontrado no catálogo (SINAPI nem base própria).` });
      continue;
    }
    const aceitas = DIMENSOES_DO_ARRANJO[a.arranjo];
    const conv = resolverUnidadeDaMedida(item, aceitas, equivalencias);
    const dim = conv?.dimensao ?? dimensaoDaUnidade(item.unit);
    if (!dim || !aceitas.includes(dim)) {
      divergencias.push({
        mapeamentoId,
        medida: 'GUARDA_CORPO',
        itemCode: a.codigo,
        motivo:
          `${rotulo[0].toUpperCase()}${rotulo.slice(1)} se mede em ${aceitas.join(' ou ')}, mas o item ${a.codigo} é cotado em "${item.unit}"` +
          `${dim ? ` (${dim})` : ' (unidade não reconhecida)'}. Nenhuma linha foi gerada.` +
          DICA_EQUIVALENCIA,
      });
      continue;
    }
    const valor = valorDaDimensao(a.total, dim);
    if (valor <= 0) continue;
    const sufixo = SUFIXO_DA_DIMENSAO[dim] ?? dim;
    const fmt = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    const contribuicoes = [...a.porNome].map(([nome, m]) => `${nome}: ${fmt(valorDaDimensao(m, dim))} ${sufixo}`).join('; ');
    entries.push({
      id: `bp:${ctx.studyId}:${mapeamentoId}`,
      sinapiItem: item,
      ...comFator(conv, valor),
      phase: '',
      group: GRUPO_DAS_PECAS_DO_GUARDA_CORPO,
      discipline: 'Planta Inteligente',
      notes: `${procedencia} ${contribuicoes}.`,
      calculationMemory: memoriaComFator(conv, {
        formula: dim === 'UN' ? `contagem das peças (${nomes})` : dim === 'M2' ? `Σ trecho × altura (${nomes})` : `Σ comprimento dos trechos (${nomes})`,
        variables: { arranjo: a.arranjo, codigo: a.codigo, comprimentoM: a.total.comprimentoM, areaM2: a.total.areaM2, unidades: a.total.unidades, snapshot: ctx.snapshotId },
        result: valor,
        justification: `${procedencia} ${contribuicoes}.`,
      }),
    });
  }
  return { entries, divergencias };
}

/** O grupo das linhas dos móveis, louças e equipamentos com item (frente 3c) — o mesmo nome do Quantitativo. */
export const GRUPO_DOS_COMPONENTES = 'Móveis, louças e equipamentos';

/** As peças que entram no orçamento: NOVO, não o pai de conjunto (contam os filhos), com item. */
function componentesComItem(model: BlueprintModel) {
  return (model.componentes ?? []).filter((c) => c.itemCode && !ehConjunto(c.tipoId) && faseDe(c) === 'NOVO');
}

/** Os códigos de item dos móveis e louças, sem repetir — para a prévia buscar os itens. */
export function codigosDosComponentes(model: BlueprintModel): string[] {
  return [...new Set(componentesComItem(model).map((c) => c.itemCode!))];
}

/**
 * Lançamentos dos MÓVEIS, LOUÇAS E EQUIPAMENTOS com item — frente 3c (11/12/2026,
 * `docs/planos/2026-12-11-componentes-com-modelo.md` §5). As peças com `itemCode`, agrupadas por código, viram uma linha
 * em UN (a contagem de peças), com a memória das peças por modelo. Item fora do catálogo, ou cotado numa unidade que não
 * se converte em UN, é divergência e não gera linha. Só o que é NOVO (o que se compra, como o Quantitativo); o pai de
 * conjunto não conta — contam os filhos. A louça pode também vir na composição de um ponto hidráulico da organização: o
 * gerador não tenta detectar, e cada linha diz a sua procedência (decisão da 3c).
 */
export function gerarLancamentosDeComponentes(
  model: BlueprintModel,
  itensPorCodigo: Map<string, SinapiItem>,
  ctx: ContextoGeracao,
  equivalencias: EquivalenciasPorItem = new Map(),
): ResultadoGeracao {
  const entries: BudgetEntry[] = [];
  const divergencias: Divergencia[] = [];
  const procedencia =
    `Gerado dos móveis, louças e equipamentos da planta "${ctx.studyName}", versão ${ctx.revision} ` + `(hash ${ctx.snapshotHash.slice(0, 12)}).`;
  const porCodigo = new Map<string, Map<string, number>>();
  for (const c of componentesComItem(model)) {
    const nome = c.modelo || CATALOGO_DE_COMPONENTES[c.tipoId]?.rotulo || c.tipoId;
    const porNome = porCodigo.get(c.itemCode!) ?? new Map<string, number>();
    porCodigo.set(c.itemCode!, porNome);
    porNome.set(nome, (porNome.get(nome) ?? 0) + 1);
  }
  for (const [codigo, porNome] of porCodigo) {
    const mapeamentoId = `componente:${codigo}`;
    const pecas = [...porNome.values()].reduce((s, n) => s + n, 0);
    const contribuicoes = [...porNome].map(([nome, n]) => `${nome}: ${n} un`).join('; ');
    const item = itensPorCodigo.get(codigo);
    if (!item) {
      divergencias.push({ mapeamentoId, medida: 'COMPONENTE', itemCode: codigo, motivo: `Item ${codigo} (${contribuicoes}) não encontrado no catálogo (SINAPI nem base própria).` });
      continue;
    }
    const conv = resolverUnidadeDaMedida(item, ['UN'], equivalencias);
    const dim = conv?.dimensao ?? dimensaoDaUnidade(item.unit);
    if (dim !== 'UN') {
      divergencias.push({
        mapeamentoId,
        medida: 'COMPONENTE',
        itemCode: codigo,
        motivo:
          `Móveis e louças (${contribuicoes}) se medem em UN, mas o item ${codigo} é cotado em "${item.unit}"` +
          `${dim ? ` (${dim})` : ' (unidade não reconhecida)'}. Nenhuma linha foi gerada.` +
          DICA_EQUIVALENCIA,
      });
      continue;
    }
    entries.push({
      id: `bp:${ctx.studyId}:${mapeamentoId}`,
      sinapiItem: item,
      ...comFator(conv, pecas),
      phase: '',
      group: GRUPO_DOS_COMPONENTES,
      discipline: 'Planta Inteligente',
      notes: `${procedencia} ${contribuicoes}.`,
      calculationMemory: memoriaComFator(conv, {
        formula: `contagem das peças com o item ${codigo}`,
        variables: { codigo, unidades: pecas, snapshot: ctx.snapshotId },
        result: pecas,
        justification: `${procedencia} ${contribuicoes}.`,
      }),
    });
  }
  return { entries, divergencias };
}

/**
 * As duas famílias de linha que uma planta manda ao orçamento.
 *
 * - `DERIVADO`: calculado da geometria publicada (de-para, camadas, esquadrias,
 *   instalações…). Regerar recalcula tudo.
 * - `MEDIDO`: traçado à mão sobre a planta de fundo (`bp:{estudo}:med:{forma}`).
 *   NÃO se recalcula sem retraçar.
 *
 * Cada envio substitui só a sua família. Até 13/12/2026 o corte era pelo prefixo
 * inteiro do estudo, e um envio apagava as linhas do outro.
 *
 * Desde a F3 dos 5 níveis (15/12/2026) o DERIVADO tem duas famílias, com dono diferente:
 * - `DE_PARA`: `bp:{estudo}:{mapeamento}:{…}` — as medidas do de-para. Vão ao orçamento pela tela "Levantamento da
 *   Planta", POR LINHA e por nível (`aplicarPorId`); um envio do escopo inteiro apagaria o nível escolhido.
 * - `DIRETO`: o que o desenho já diz o item (camada, acabamento, esquadria, peça, componente, instalação…). Continua
 *   indo pelo envio do escopo inteiro (`aplicarNoOrcamento(…, 'DIRETO')`), que não toca o de-para.
 * `DERIVADO` (as duas) fica para quem só LÊ: a versão de onde as linhas vieram, o custo por elemento.
 */
export type EscopoDaPlanta = 'DERIVADO' | 'MEDIDO' | 'DIRETO';

/**
 * As famílias de linha que o desenho gera sem de-para — o 3º trecho do id. Mora aqui, junto de quem monta os ids
 * (cada `gerarLancamentosDe…` acima); família nova = entrada nova aqui, senão ela seria lida como de-para.
 */
const FAMILIAS_DIRETAS: ReadonlySet<string> = new Set([
  'camada', 'acabamento', 'guarda-corpo', 'guarda-corpo-peca', 'estrutura', 'instalacao',
  'esquadria', 'esquadria-parte', 'escada-parte', 'componente',
]);

/** De qual família é a linha desta planta; `null` = não é desta planta. */
export function familiaDaLinha(id: string, studyId: string): 'MEDIDO' | 'DIRETO' | 'DE_PARA' | null {
  const prefixo = prefixoDoEstudo(studyId);
  if (!id.startsWith(prefixo)) return null;
  const familia = id.slice(prefixo.length).split(':')[0];
  if (familia === 'med') return 'MEDIDO';
  return FAMILIAS_DIRETAS.has(familia) ? 'DIRETO' : 'DE_PARA';
}

/** Prefixo das linhas medidas à mão desta planta. */
export function prefixoDasMedicoes(studyId: string): string {
  return `${prefixoDoEstudo(studyId)}med:`;
}

/** A linha pertence a esta planta e a este escopo? */
export function linhaDoEscopo(id: string, studyId: string, escopo: EscopoDaPlanta): boolean {
  const familia = familiaDaLinha(id, studyId);
  if (!familia) return false;
  if (escopo === 'MEDIDO') return familia === 'MEDIDO';
  if (escopo === 'DIRETO') return familia === 'DIRETO';
  return familia !== 'MEDIDO';
}

/**
 * Aplica as linhas geradas sobre um orçamento existente.
 *
 * SUBSTITUI as linhas da mesma planta E DO MESMO ESCOPO em vez de empilhar.
 * Regerar depois de publicar uma versão nova é a operação normal — se ela
 * duplicasse, o orçamento dobraria em silêncio a cada revisão, que é o pior
 * desfecho possível para um módulo cujo propósito é dar confiança no número.
 *
 * Linha de outra origem (digitada à mão, outra planta, ou o outro escopo desta
 * planta) não é tocada. Linha NOVA fora do escopo é recusada: escaparia da
 * substituição do próximo envio e duplicaria em silêncio.
 */
export function aplicarNoOrcamento(
  orcamentoAtual: BudgetEntry[],
  novas: BudgetEntry[],
  studyId: string,
  escopo: EscopoDaPlanta,
): { budget: BudgetEntry[]; removidas: number; adicionadas: number } {
  const fora = novas.find((e) => !linhaDoEscopo(String(e.id), studyId, escopo));
  if (fora) {
    throw new Error(
      `Linha "${String(fora.id)}" fora do escopo ${escopo} da planta ${studyId} — não seria substituída no próximo envio.`,
    );
  }
  const preservadas = orcamentoAtual.filter((e) => !linhaDoEscopo(String(e.id), studyId, escopo));

  return {
    budget: [...preservadas, ...novas],
    removidas: orcamentoAtual.length - preservadas.length,
    adicionadas: novas.length,
  };
}

/**
 * As linhas que um envio TIRA do orçamento: as do escopo que não voltam com o mesmo id.
 *
 * `removidas` de `aplicarNoOrcamento` conta também as que voltam (substituídas pelo mesmo id), e
 * essas não perdem nada: o contrato, a compra e o cronograma se penduram no id. Só a linha que SOME
 * deixa vínculo órfão — é ela que a tela tem de mostrar antes de aplicar.
 */
export function linhasQueSaem(
  orcamentoAtual: BudgetEntry[],
  novas: BudgetEntry[],
  studyId: string,
  escopo: EscopoDaPlanta,
): BudgetEntry[] {
  const voltam = new Set(novas.map((e) => String(e.id)));
  return orcamentoAtual.filter((e) => linhaDoEscopo(String(e.id), studyId, escopo) && !voltam.has(String(e.id)));
}
