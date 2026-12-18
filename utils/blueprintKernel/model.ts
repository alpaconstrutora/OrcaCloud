/**
 * Modelo canônico do kernel — as entidades do PRD §12.1.
 *
 * Regra estrutural: IDs são atribuídos por um contador determinístico do próprio
 * modelo, NUNCA por `crypto.randomUUID()`. Um UUID aleatório mudaria o payload
 * canônico a cada execução e tornaria o critério do Spike A (igualdade bit a bit)
 * impossível de satisfazer por construção.
 *
 * ─── `id` × `uid` (04/09/2026) ──────────────────────────────────────────────
 *
 * A regra acima vale para o `id`, e continua valendo. O `uid` é OUTRA coisa:
 * um UUID que nasce na criação e sobrevive a autosave, publish e reload — a
 * identidade pela qual o mundo de fora (IFC, cronograma, ferragem, comentário)
 * conhece a peça. Ele PODE ser aleatório porque fica FORA do hash do snapshot
 * (`canonical.ts`, seção `identity`): dois desenhos iguais com uids diferentes
 * são o mesmo desenho. Ver `identity.ts` para o porquê e para o que acontece
 * com snapshot gravado antes dele existir.
 *
 * Quem cria elemento novo chama `novoUid()`; quem COPIA (duplicar nível, colar,
 * dividir parede) dá uid novo à cópia — dois elementos com o mesmo uid é
 * `DUPLICATE_UID` nos invariantes. Nenhum comando aceita `uid` como argumento.
 */

import { DEFAULT_TOLERANCE_MM, KernelError, assertIntegerMm, roundToMm } from './units';
import { EH_UID, uidDeterministico, type ElementUid } from './identity';
import {
  cantoEntreEixos,
  cantosDaParede,
  componenteNoEixo,
  intersecaoDeRetas,
  pointKey,
  polygonArea,
  projecaoNoSegmento,
  SENO_MINIMO_CANTO,
  type AlinhamentoParede,
  type Point,
  isSimplePolygon,
} from './geom';
// `telhado.ts` importa só `units` e `geom`, então não há ciclo: o teto de
// inclinação mora junto da geometria que o consome, e o invariante o lê de lá em
// vez de manter uma segunda cópia do número.
import { AGUA_INCLINACAO_MAX_PCT } from './telhado';

export type ObjectId = string;

export interface Level {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  name: string;
  elevationMm: number;
  defaultHeightMm: number;
  /**
   * PAVIMENTO TIPO (18/09/2026, roadmap E2.1: *"Pavimento tipo · Repetir
   * pavimentos · Editar pavimento tipo e propagar — P0"*).
   *
   * Presente = este pavimento é CÓPIA VIVA do pavimento `tipoDeId`: paredes,
   * aberturas, estrutura, telhado, etiquetas, separadores (0.113.0) e
   * guarda-corpos (0.124.0) dele são re-derivados ao fim de
   * TODO comando (`sincronizarPavimentosVinculados`), com uid determinístico
   * por (pavimento, peça de origem) — o mesmo pilar do 3º andar é o mesmo GUID
   * no IFC da revisão seguinte. Editar essas peças aqui é recusado
   * (`LEVEL_LINKED`): edita-se o tipo, e a edição propaga.
   *
   * As INSTALAÇÕES só são copiadas quando o TIPO tem `copiaInstalacoes` (0.106.0,
   * prédio automático): pontos, trechos, quadros, componentes e os circuitos
   * desses quadros. Sem a marca, como sempre: instalação por pavimento. (A cópia
   * SOLTA — `DuplicateLevel` — leva quadros, pontos e trechos desde a E1.3 do
   * roadmap elétrico, sem os circuitos.)
   * Cota, pé-direito e nome continuam próprios do pavimento vinculado.
   *
   * Sem corrente: o tipo não pode ser ele mesmo vinculado (invariante), e
   * remover o tipo DESVINCULA os dependentes — as cópias ficam, agora soltas.
   */
  tipoDeId?: ObjectId;
  /**
   * INSTALAÇÕES NA CÓPIA VIVA (0.106.0, PA1 do prédio automático — plano docs/planos/2026-11-12-predio-automatico.md).
   * Marcado no pavimento TIPO: as cópias passam a re-derivar também pontos, trechos, quadros, componentes e os circuitos
   * desses quadros (ids internos remapeados; o que aponta para FORA do tipo — o QGBT do térreo, a unidade — fica). É
   * OPT-IN porque a sincronização apaga nas cópias o que não tem o uid esperado: ligar com instalação já desenhada nas
   * cópias é recusado, com a lista. Ausente = como sempre (instalação por pavimento). Fica fora do hash quando ausente.
   */
  copiaInstalacoes?: true;
}

/**
 * O que a camada FAZ na parede. Decide cor no desenho e agrupamento no
 * quantitativo — não decide nada de geometria.
 *
 * Fechada de propósito, como `StructuralKind`: é o que permite pintar e agrupar
 * sem perguntar ao catálogo. Um texto livre no lugar disto obrigaria a resolver
 * o item no banco para saber que cor usar, e o kernel não fala com o banco.
 */
export type FuncaoCamada =
  | 'ESTRUTURAL'
  | 'VEDACAO'
  | 'REVESTIMENTO'
  | 'ISOLAMENTO'
  | 'ACABAMENTO'
  | 'CAMARA_AR';

export const FUNCOES_DE_CAMADA: readonly FuncaoCamada[] = ['ESTRUTURAL', 'VEDACAO', 'REVESTIMENTO', 'ISOLAMENTO', 'ACABAMENTO', 'CAMARA_AR'];

/**
 * Uma faixa de material dentro da espessura da parede.
 *
 * ─── POR QUE O MATERIAL É UM CÓDIGO OPACO ───────────────────────────────────
 *
 * `itemCode` é o código no catálogo — SINAPI ou base própria, o mesmo espaço de
 * códigos de `blueprint_budget_mappings.item_code`, porque `custom_items`
 * sobrepõe `sinapi_items` por código e não há decisão de "qual catálogo" a tomar.
 *
 * O kernel guarda o código e NUNCA o resolve. Resolver exigiria consultar o
 * banco, e o payload canônico deixaria de ser função só do desenho: o mesmo
 * traço geraria hashes diferentes conforme o catálogo do dia, e o critério de
 * igualdade bit a bit do Spike A cairia. Quem resolve é a UI, na hora de
 * mostrar, e o de-para, na hora de orçar.
 *
 * `descricao` é CACHE de rótulo pela mesma razão do parágrafo acima: sem ela, um
 * estudo reaberto mostraria "74209/001" onde antes se lia "Alvenaria de bloco
 * cerâmico". É texto para ler, nunca para decidir — quem decide é o código.
 *
 * `itemCode` vazio é legítimo: a camada existe no desenho e ainda não foi
 * vinculada. Ela conta área e volume normalmente e simplesmente não gera linha
 * de orçamento — que é melhor do que impedir de desenhar antes de escolher o
 * material.
 */
export interface CamadaParede {
  /** Milímetro inteiro, estritamente positivo. */
  espessuraMm: number;
  /** Código no catálogo (SINAPI ou base própria). `''` = ainda sem vínculo. */
  itemCode: string;
  /** Descrição em CACHE — rótulo de tela. O kernel nunca a interpreta. */
  descricao: string;
  funcao: FuncaoCamada;
  /**
   * PADRÃO DE DESENHO da camada (0.96.0, F6 do plano `2026-10-11-planta-recursos-video-synaps.md`).
   * Na parede, a hachura dentro da faixa da camada; no PISO do ambiente, a da camada de
   * acabamento do topo (a última). Ausente = sem hachura (a faixa de cor de sempre).
   * É desenho, não material: não entra no quantitativo nem na assinatura das camadas.
   */
  hachura?: HachuraDaCamada;
}

/**
 * Os padrões de hachura de MATERIAL (0.96.0). O módulo de cada um a 100 % mora na
 * geometria (`utils/blueprintPadroes.ts`), não aqui: o kernel guarda a escolha.
 */
export type PadraoDeMaterial =
  | 'DIAGONAL'
  | 'CRUZADA'
  | 'AZULEJO'
  | 'PORCELANATO'
  | 'TABUA'
  | 'ESPINHA_DE_PEIXE'
  | 'TIJOLO'
  | 'CONCRETO'
  | 'ISOLAMENTO';
export const PADROES_DE_MATERIAL: readonly PadraoDeMaterial[] = ['DIAGONAL', 'CRUZADA', 'AZULEJO', 'PORCELANATO', 'TABUA', 'ESPINHA_DE_PEIXE', 'TIJOLO', 'CONCRETO', 'ISOLAMENTO'];
export const ROTULO_DO_PADRAO_DE_MATERIAL: Record<PadraoDeMaterial, string> = {
  DIAGONAL: 'Diagonal',
  CRUZADA: 'Cruzada',
  AZULEJO: 'Azulejo',
  PORCELANATO: 'Porcelanato',
  TABUA: 'Tábua (piso de madeira)',
  ESPINHA_DE_PEIXE: 'Espinha de peixe',
  TIJOLO: 'Tijolo',
  CONCRETO: 'Concreto',
  ISOLAMENTO: 'Isolamento',
};
export interface HachuraDaCamada {
  padrao: PadraoDeMaterial;
  /** Escala do módulo em % inteiro (100 = módulo natural), `ESCALA_MIN`–`ESCALA_MAX`. */
  escalaPct: number;
  /** Giro do padrão em graus inteiros [0, 360). Na parede, somado ao ângulo da própria parede. */
  rotacaoGraus: number;
}
export const ESCALA_MIN_DA_HACHURA_PCT = 10;
export const ESCALA_MAX_DA_HACHURA_PCT = 1000;

/** A regra única da hachura de camada — parede, piso, forro, cobertura e laje passam por ela. */
export function assertHachuraDaCamada(h: unknown, onde: string): void {
  if (h === undefined) return;
  const x = h as Partial<HachuraDaCamada>;
  if (!x || typeof x !== 'object' || !PADROES_DE_MATERIAL.includes(x.padrao as PadraoDeMaterial)) {
    throw new KernelError('BAD_LAYER_HATCH', `${onde}: padrão de hachura desconhecido ${String(x?.padrao)}`);
  }
  if (!Number.isInteger(x.escalaPct) || (x.escalaPct as number) < ESCALA_MIN_DA_HACHURA_PCT || (x.escalaPct as number) > ESCALA_MAX_DA_HACHURA_PCT) {
    throw new KernelError('BAD_LAYER_HATCH', `${onde}: escala da hachura tem de ser inteira em ${ESCALA_MIN_DA_HACHURA_PCT}–${ESCALA_MAX_DA_HACHURA_PCT} %`);
  }
  if (!Number.isInteger(x.rotacaoGraus) || (x.rotacaoGraus as number) < 0 || (x.rotacaoGraus as number) >= 360) {
    throw new KernelError('BAD_LAYER_HATCH', `${onde}: giro da hachura tem de ser inteiro em [0, 360)`);
  }
}

/**
 * Parede pelo EIXO, não pelas faces. Espessura é propriedade, não geometria —
 * é o que permite mudar a espessura sem reconstruir a topologia.
 */
/**
 * FASES DE REFORMA (20/09/2026, roadmap E10.2). Toda peça que se constrói
 * (parede, abertura, estrutura, componente) pode dizer em que fase está:
 *
 *   EXISTENTE — já está na obra e FICA. Não entra no quantitativo de construção
 *               nem no de demolição; aparece em cinza.
 *   DEMOLIR   — está na obra e SAI. Entra no quantitativo de DEMOLIÇÃO, não no
 *               de construção; aparece tracejada em vermelho.
 *   NOVO      — o que se constrói. É o PADRÃO: peça sem fase é nova, e é o que
 *               todo desenho do acervo sempre significou.
 *
 * Ausente = NOVO em toda leitura; o canônico só emite a chave quando a fase é
 * EXISTENTE ou DEMOLIR — a mesma disciplina de `alinhamento`/`cedeSobreposicao`,
 * para o hash de desenho novo não mudar.
 */
export const FASES_DE_REFORMA = ['EXISTENTE', 'DEMOLIR', 'NOVO'] as const;
export type FaseDeReforma = (typeof FASES_DE_REFORMA)[number];
export const ROTULO_DA_FASE: Record<FaseDeReforma, string> = { EXISTENTE: 'Existente', DEMOLIR: 'A demolir', NOVO: 'Novo' };
/** A fase de uma peça, com o padrão. */
export function faseDe(p: { fase?: FaseDeReforma | null }): FaseDeReforma {
  return p.fase ?? 'NOVO';
}

/**
 * ETAPAS DE OBRA — fases personalizadas (21/09/2026, backlog P2). A fase de
 * reforma acima é um STATUS de três valores. A etapa é uma LINHA DO TEMPO da
 * própria obra ("Existente", "Fase 1 — demolições", "Fase 2 — ampliação"…):
 * cada peça diz em que etapa NASCE (`etapaId`) e, se sai, em que etapa é
 * DEMOLIDA (`demolidaEmEtapaId`). Com uma etapa em vista, o status de cada
 * peça é DERIVADO: nasceu antes = existente, nasce nela = nova, sai nela = a
 * demolir, nasce depois ou já saiu = não aparece. Sem etapas, tudo segue
 * como antes (o status `fase`).
 */
export interface Etapa {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /** "Existente", "Fase 1"… até `MAX_NOME_DE_ETAPA`. */
  nome: string;
  /** Posição na linha do tempo (inteiro; menor = antes). */
  ordem: number;
}
export const MAX_NOME_DE_ETAPA = 40;

export interface Wall {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /** Parâmetros personalizados — ver `assertParametros`. Ausente = nenhum. */
  parametros?: Parametros;
  levelId: ObjectId;
  a: Point;
  b: Point;
  thicknessMm: number;
  heightMm: number;
  /**
   * De que lado do EIXO estava o traço que o usuário clicou.
   *
   * ─── O QUE ELE NÃO É ────────────────────────────────────────────────────
   *
   * Não muda a geometria da parede: o eixo já está gravado em `a`/`b`, e a
   * conexão no modelo continua sendo pelo EIXO (decisão de 27/08/2026 — ponta
   * que pare na face deixa vértice de grau 1, o anel não fecha e o ambiente
   * some com área e quantitativo junto). Este campo é MEMÓRIA da autoria.
   *
   * ─── PARA QUE ELE EXISTE ────────────────────────────────────────────────
   *
   * Sem ele, o alinhamento era estado só da ferramenta de desenho: aplicado uma
   * vez no clique por `eixoDaParede` e esquecido em seguida. A consequência
   * chegava depois e longe: mudar a espessura fazia a parede crescer para os
   * DOIS lados a partir do eixo, então a face que o usuário havia apontado
   * andava meia espessura — ele mirou numa face e o desenho mexeu nas duas.
   * Com o lado gravado, `deslocamentoParaManterFace` sabe para onde levar o
   * eixo para que a face escolhida fique onde está.
   *
   * ─── AUSENTE = `'EIXO'` ─────────────────────────────────────────────────
   *
   * Parede de desenho antigo não diz de que lado foi traçada, e `'EIXO'` é
   * exatamente o que ela significava: crescer para os dois lados. Por isso o
   * campo é opcional e o padrão preserva o comportamento de sempre.
   *
   * ⚠️ `DIREITA`/`ESQUERDA` são relativos ao sentido `a → b`. Comando que
   * INVERTA esse sentido tem de inverter o lado junto (ver `MergeWalls`).
   */
  alinhamento?: AlinhamentoParede;
  /**
   * Esta parede CEDE o volume que divide com uma peça de concreto?
   *
   * `true` = onde um pilar (ou viga, ou laje) atravessa esta parede, o pedaço
   * disputado sai da alvenaria e fica só no concreto. Ausente/`false` = a
   * parede é medida cheia, e o quantitativo AVISA que há volume contado duas
   * vezes em vez de escolher sozinho.
   *
   * É decisão de quem orça, não do desenho: o pilar embutido é normal na obra,
   * e o que não pode é ser pago duas vezes. Ver `sobreposicao.ts`.
   */
  cedeSobreposicao?: boolean;
  /** Fase de reforma (E10.2). Ausente = NOVO. */
  fase?: FaseDeReforma;
  /** ETAPAS (0.57.0): em que etapa a peça nasce / é demolida. Ausente = fora da linha do tempo. */
  etapaId?: ObjectId | null;
  demolidaEmEtapaId?: ObjectId | null;
  /**
   * A COMPOSIÇÃO da parede: as faixas de material dentro da espessura.
   *
   * ─── AUSENTE = PAREDE HOMOGÊNEA ─────────────────────────────────────────
   *
   * É o que toda parede do acervo sempre significou, e continua significando:
   * uma espessura, um material implícito, um volume de alvenaria. O campo é
   * opcional para que nenhum desenho antigo mude de forma canônica.
   *
   * Lista presente e VAZIA é erro (`EMPTY_LAYERS`), não sinônimo de ausente —
   * senão haveria duas escritas para o mesmo estado e o round-trip do payload
   * deixaria de fechar byte a byte.
   *
   * ─── A SOMA É A ESPESSURA ───────────────────────────────────────────────
   *
   * `Σ espessuraMm === thicknessMm` é INVARIANTE (`LAYERS_THICKNESS_MISMATCH`).
   * Não é preciosismo: `thicknessMm` continua sendo a única espessura que a
   * geometria lê — cotas, recuo da área de piso, imã, canto mitrado, perfil do
   * IFC. Se as duas pudessem divergir, a parede seria desenhada com uma medida
   * e orçada com outra, e nada na tela diria qual das duas está errada.
   *
   * Quem manda, para o usuário, é a soma: `SetWallLayers` recalcula
   * `thicknessMm` a partir das camadas, e `SetThickness` numa parede que tem
   * camadas é RECUSADO em vez de escalar as faixas em silêncio.
   *
   * ─── A ORDEM É DA FACE ESQUERDA PARA A DIREITA ──────────────────────────
   *
   * Esquerda e direita relativas ao sentido `a → b`, exatamente como
   * `alinhamento` e como a normal de `deslocamentoParaManterFace`. A convenção
   * precisa estar escrita em um lugar só: sem ela, "camada 1" seria um lado no
   * canvas, outro no 3D e um terceiro no IFC, e ninguém perceberia — reboco
   * externo e interno têm a mesma espessura, então o desenho sairia plausível.
   *
   * ⚠️ Comando que INVERTA o sentido `a → b` tem de inverter a ordem das
   * camadas junto, pela mesma razão que já inverte `alinhamento`. Ver
   * `MergeWalls`.
   */
  camadas?: CamadaParede[];
  /**
   * MODELO DE PAREDE (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`): o NOME do modelo de
   * onde vieram as camadas — a "família/tipo" do Revit. É o que a tela Modelos conta como uso e o que o "atualizar
   * peças" procura; as camadas continuam COPIADAS aqui (o desenho publicado não muda quando o cadastro muda). Só existe
   * com `camadas` (`BAD_WALL_MODEL`); voltar a homogênea tira o nome junto. Até `MAX_NOME_DO_MODELO` caracteres, sem
   * espaço nas pontas. Ausente = sem modelo (o hash de antes).
   */
  modelo?: string;
  /**
   * PAREDE CURVA (0.48.0, backlog P2 — P2.12): este segmento é uma FACETA de um
   * arco, e este é o círculo dela. Ausente = parede reta, que é o que toda
   * parede do acervo sempre foi. A geometria continua sendo `a`/`b`; o arco é
   * metadado de desenho e de agrupamento — ver `arco.ts`. Facetas do mesmo
   * arco têm o mesmo (centro, raio) no mesmo pavimento; não há id de arco.
   */
  arco?: ArcoDaParede;
  /**
   * CORTINA DE VIDRO (0.54.0, backlog P2 — P2.20): esta parede é uma pele de
   * vidro (painéis entre montantes), não alvenaria. A geometria continua a da
   * parede (eixo, espessura = profundidade do montante, altura); o que muda é
   * o que ela É: no quantitativo vira m² de painel e metros de montante, sem
   * volume de alvenaria; no IFC é `IfcCurtainWall`; no 3D é vidro. Ausente =
   * parede opaca, como sempre foi.
   */
  cortina?: CortinaDeVidro;
  /**
   * BRISE (0.54.0, P2.20): lâminas de sombreamento numa das FACES da parede,
   * afastadas dela. Não muda a parede; é uma segunda pele que se compra por
   * m² de fachada e por lâmina. Ausente = sem brise.
   */
  brise?: Brise;
}

export const PAINEIS_DE_CORTINA = ['VIDRO', 'ACM', 'POLICARBONATO'] as const;
export type PainelDeCortina = (typeof PAINEIS_DE_CORTINA)[number];
export const ROTULO_DO_PAINEL_DE_CORTINA: Record<PainelDeCortina, string> = { VIDRO: 'Vidro', ACM: 'ACM (alumínio composto)', POLICARBONATO: 'Policarbonato' };
export interface CortinaDeVidro {
  /** Largura de cada painel entre montantes, mm inteiro ≥ 300. */
  moduloMm: number;
  /** Largura do montante, mm inteiro ≥ 20 e < módulo. */
  montanteMm: number;
  painel: PainelDeCortina;
}
export const ORIENTACOES_DE_BRISE = ['HORIZONTAL', 'VERTICAL'] as const;
export type OrientacaoDeBrise = (typeof ORIENTACOES_DE_BRISE)[number];
export interface Brise {
  orientacao: OrientacaoDeBrise;
  /** Largura da lâmina, mm inteiro ≥ 20. */
  laminaMm: number;
  /** Passo entre lâminas (eixo a eixo), mm inteiro ≥ lâmina. */
  passoMm: number;
  /** Afastamento da face da parede, mm inteiro ≥ 0. */
  afastamentoMm: number;
  /** A face — relativa ao sentido `a → b`, como `alinhamento` e as camadas. */
  lado: 'ESQUERDA' | 'DIREITA';
}
export const MIN_MODULO_DE_CORTINA_MM = 300;
export const MIN_MONTANTE_MM = 20;
export const MIN_LAMINA_DE_BRISE_MM = 20;

/** O círculo de uma faceta de parede curva. Inteiros em mm. */
export interface ArcoDaParede {
  centro: Point;
  raioMm: number;
}

/** Cópia do metadado do arco (objeto novo), ou nada. */
export function clonarArco(arco: ArcoDaParede | undefined): { arco: ArcoDaParede } | Record<string, never> {
  return arco ? { arco: { centro: { x: arco.centro.x, y: arco.centro.y }, raioMm: arco.raioMm } } : {};
}

/** O lado oposto. `EIXO` não tem oposto: continua `EIXO`. */
export function ladoOposto(a: AlinhamentoParede | undefined): AlinhamentoParede {
  if (a === 'DIREITA') return 'ESQUERDA';
  if (a === 'ESQUERDA') return 'DIREITA';
  return 'EIXO';
}

/** Espessura total de uma composição, em mm. Vazia ou ausente dá 0. */
export function somaDasCamadas(camadas: CamadaParede[] | undefined): number {
  return (camadas ?? []).reduce((s, c) => s + c.espessuraMm, 0);
}

/**
 * Cópia PROFUNDA de uma composição.
 *
 * Existe porque `{ ...wall }` copia a REFERÊNCIA do array: dois lugares que
 * espalham a mesma parede (`cloneModel`, `SplitWall`) ficariam com a mesma
 * lista, e uma delas reescreveria a outra. É o mesmo cuidado que
 * `Structural.pontos` já documenta em `cloneModel`.
 */
export function clonarCamadas(
  camadas: CamadaParede[] | undefined,
): CamadaParede[] | undefined {
  // A hachura (0.96.0) é objeto: cópia rasa a deixaria COMPARTILHADA entre o modelo e o
  // histórico — mudar o padrão de uma camada mudaria o passo anterior do Ctrl+Z junto.
  return camadas ? camadas.map((c) => (c.hachura ? { ...c, hachura: { ...c.hachura } } : { ...c })) : undefined;
}

/**
 * Identidade da composição, como texto comparável.
 *
 * Uma parede homogênea devolve `''` — e é isso que faz duas paredes sem camadas
 * continuarem indistinguíveis por este critério, como sempre foram.
 *
 * A `descricao` FICA DE FORA de propósito: ela é cache de rótulo, e incluí-la
 * faria duas paredes com o mesmo material parecerem diferentes só porque o
 * catálogo mudou a grafia da descrição entre um estudo e outro. Compara-se o
 * que decide (espessura, código, função), nunca o que se lê.
 *
 * Usada em três lugares que precisam da MESMA resposta: o desempate da ordem
 * canônica, a recusa do `MergeWalls` e a detecção de alteração no diff.
 */
export function assinaturaDasCamadas(camadas: CamadaParede[] | undefined): string {
  if (!camadas || camadas.length === 0) return '';
  return camadas.map((c) => `${c.espessuraMm}|${c.itemCode}|${c.funcao}`).join(';');
}

/**
 * Quanto o EIXO precisa andar para a face traçada ficar parada quando a
 * espessura muda de `wall.thicknessMm` para `novaEspessuraMm`.
 *
 * `eixoDaParede` põe o eixo a meia espessura do traço, do lado escolhido:
 * `eixo = traço + n · t/2`. O traço não muda, então com a espessura nova o eixo
 * tem de ir para `traço + n · t'/2` — ou seja, andar `n · (t' − t)/2`.
 *
 * Devolve `{x: 0, y: 0}` no alinhamento `EIXO` (o eixo É o traço, não anda) e em
 * parede degenerada. Quem chama aplica isto como uma TRANSLAÇÃO da parede, no
 * mesmo lote da troca de espessura — e com `manterJuncoes`, senão o eixo sai do
 * vértice que compartilhava com a vizinha e o anel abre.
 */
export function deslocamentoParaManterFace(wall: Wall, novaEspessuraMm: number): Point {
  const lado = wall.alinhamento ?? 'EIXO';
  if (lado === 'EIXO') return { x: 0, y: 0 };

  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  const comp = Math.hypot(dx, dy);
  if (comp === 0) return { x: 0, y: 0 };

  // A MESMA normal de `normalDoLado` em geom.ts. Ela é privada lá, e duplicar
  // duas linhas é melhor do que exportar uma primitiva de deslocamento que
  // convidaria outros a reimplementar o traçado pela face por fora do kernel.
  const n =
    lado === 'DIREITA'
      ? { x: dy / comp, y: -dx / comp }
      : { x: -dy / comp, y: dx / comp };

  const meio = (novaEspessuraMm - wall.thicknessMm) / 2;
  return { x: roundToMm(n.x * meio), y: roundToMm(n.y * meio) };
}

/**
 * O TIPO de uma esquadria — o que se compra, e como o projeto a chama.
 *
 * ─── É VALOR COPIADO, NÃO REFERÊNCIA ────────────────────────────────────────
 *
 * Mesma decisão de `CamadaParede`, pela mesma razão: o snapshot é imutável, e
 * um `tipoId` apontando para o catálogo da organização faria "a porta P1 da
 * revisão 3" mudar de material quando alguém editasse o catálogo hoje. O
 * catálogo (`blueprint_opening_types`) é MOLDE; o que a abertura carrega é a
 * cópia, e apagar o molde não mexe em planta nenhuma.
 *
 * ─── O QUE FAZ DUAS PORTAS SEREM "A MESMA" É A ASSINATURA ───────────────────
 *
 * Não há id de tipo. `assinaturaDaEsquadria` — kind, largura, altura, nome e
 * item — é o que agrupa o quadro de esquadrias, emite um `IfcDoorType` por
 * grupo e gera uma linha de orçamento por tipo. É `assinaturaDasCamadas`, para
 * a abertura.
 */
export interface Esquadria {
  /** Como o projeto chama: "P1", "J3". Nunca vazio quando há esquadria. */
  nome: string;
  /** Código no catálogo (SINAPI ou base própria). `''` = ainda sem vínculo. */
  itemCode: string;
  /** Descrição em CACHE — rótulo de tela. O kernel nunca a interpreta. */
  descricao: string;
  /** 0.118.0: o código do material de cada PARTE (marco, folha, vidro, travessa). Ausente = nenhuma parte com material. */
  materiais?: MateriaisDaEsquadria;
}

/**
 * MATERIAL POR PARTE (0.118.0, frente 3a, 09/12/2026). Pedido: "comece pelo orçamento (o código do material de cada
 * parte)". A peça carrega o CÓDIGO de cada parte — o mesmo `itemCode` opaco da camada da parede; o kernel nunca o
 * resolve. O orçamento mede cada parte pela geometria do 3D (`utils/blueprintPartesDaEsquadria`) e soma ao item
 * inteiro do modelo (decisão b do usuário). As partes têm os nomes das peças do 3D.
 */
export const PARTES_DA_ESQUADRIA = ['CAIXILHO', 'FOLHA', 'VIDRO', 'TRAVESSA'] as const;
export type ParteDaEsquadria = (typeof PARTES_DA_ESQUADRIA)[number];
export type MateriaisDaEsquadria = Partial<Record<ParteDaEsquadria, string>>;
/**
 * Aparados, sem vazio, na ordem de `PARTES_DA_ESQUADRIA`; `undefined` quando não sobra nenhum. Parte desconhecida ou
 * código com espaço: `BAD_ESQUADRIA` (a regra do código de material, `validarMaterial`).
 */
export function normalizarMateriaisDaEsquadria(m: unknown, onde: string): MateriaisDaEsquadria | undefined {
  if (m == null) return undefined;
  if (typeof m !== 'object' || Array.isArray(m)) throw new KernelError('BAD_ESQUADRIA', `Materiais da esquadria em ${onde} não são um objeto`);
  const saida: MateriaisDaEsquadria = {};
  for (const [parte, valor] of Object.entries(m as Record<string, unknown>)) {
    if (!(PARTES_DA_ESQUADRIA as readonly string[]).includes(parte)) throw new KernelError('BAD_ESQUADRIA', `Parte de esquadria desconhecida em ${onde}: ${parte}`);
    if (valor == null) continue;
    if (typeof valor !== 'string') throw new KernelError('BAD_ESQUADRIA', `Código do material de ${parte} em ${onde} não é texto`);
    const codigo = valor.trim();
    if (!codigo) continue;
    if (/\s/.test(codigo)) throw new KernelError('BAD_ESQUADRIA', `Código do material de ${parte} em ${onde} não pode ter espaço: "${codigo}"`);
    saida[parte as ParteDaEsquadria] = codigo;
  }
  const ordenado: MateriaisDaEsquadria = {};
  for (const p of PARTES_DA_ESQUADRIA) if (saida[p]) ordenado[p] = saida[p];
  return Object.keys(ordenado).length > 0 ? ordenado : undefined;
}
/** A esquadria com os materiais normalizados (a chave some quando não sobra nenhum). Cópia: o chamador não é tocado. */
export function esquadriaComMateriais(e: Esquadria, onde: string): Esquadria {
  const { materiais, ...resto } = e;
  const m = normalizarMateriaisDaEsquadria(materiais, onde);
  return m ? { ...resto, materiais: m } : { ...resto };
}

/**
 * VIDRO E PROTEÇÃO SOLAR (04/10/2026, kernel 0.91.0 — E1.1 do roadmap de
 * climatização): o que a carga térmica precisa saber de uma abertura e que
 * nenhuma medida dela diz — quanto sol o vidro deixa passar (fator solar), quanto
 * calor conduz (U) e o que há na frente dele (película, cortina).
 *
 * É DECLARAÇÃO, e por isso mora na abertura (entra no payload e no hash): duas
 * janelas iguais com vidros diferentes são desenhos diferentes para a carga
 * térmica. Ausente = não declarado; o motor (E2) então usa a hipótese do estudo,
 * marcada CONFERIR, em vez de inventar aqui.
 *
 * `fatorSombreamento` só é obrigatório em `PERSONALIZADA`; nas demais proteções
 * o valor vem da tabela `FATOR_DE_SOMBREAMENTO_DA_PROTECAO` — e um número
 * declarado vence a tabela.
 */
export const PROTECOES_SOLARES = ['SEM', 'PELICULA', 'PELICULA_CORTINA', 'REFLETIVA_CORTINA', 'PERSONALIZADA'] as const;
export type ProtecaoSolar = (typeof PROTECOES_SOLARES)[number];
export const ROTULO_DA_PROTECAO_SOLAR: Record<ProtecaoSolar, string> = {
  SEM: 'Sem proteção',
  PELICULA: 'Película simples',
  PELICULA_CORTINA: 'Película + cortina',
  REFLETIVA_CORTINA: 'Película refletiva + cortina',
  PERSONALIZADA: 'Fator de sombreamento declarado',
};
/**
 * ⚠️ HIPÓTESE, transcrita de memória — CONFERIR NA NORMA (NBR 16655-3 / NBR 16401-1).
 * Um número por proteção; `PERSONALIZADA` não tem número: exige o declarado.
 */
export const FATOR_DE_SOMBREAMENTO_DA_PROTECAO: Record<Exclude<ProtecaoSolar, 'PERSONALIZADA'>, number> = {
  SEM: 1,
  PELICULA: 0.75,
  PELICULA_CORTINA: 0.55,
  REFLETIVA_CORTINA: 0.4,
};
export interface VidroDaAbertura {
  /** Fator solar do vidro (0–1]; `null` = não declarado. */
  fatorSolar: number | null;
  /** Transmitância do conjunto vidro + caixilho, W/m²·K (0–10]; `null` = não declarado. */
  uWm2K: number | null;
  protecao: ProtecaoSolar;
  /** (0–1]. Obrigatório em `PERSONALIZADA`; nas outras, declarado vence a tabela. */
  fatorSombreamento: number | null;
}
/** O fator de sombreamento em vigor: o declarado, senão o da proteção. */
export function fatorDeSombreamento(v: VidroDaAbertura): number {
  if (v.fatorSombreamento != null) return v.fatorSombreamento;
  return v.protecao === 'PERSONALIZADA' ? 1 : FATOR_DE_SOMBREAMENTO_DA_PROTECAO[v.protecao];
}
const naFaixaAberta = (x: number | null | undefined, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= max;
/** Cópia validada (0 < fator ≤ 1, 0 < U ≤ 10); recusa o que não é vidro. */
export function normalizarVidro(v: VidroDaAbertura, onde: string): VidroDaAbertura {
  if (!(PROTECOES_SOLARES as readonly string[]).includes(v.protecao)) throw new KernelError('BAD_VIDRO', `Proteção solar inválida em ${onde}: ${String(v.protecao)}`);
  if (v.fatorSolar != null && !naFaixaAberta(v.fatorSolar, 1)) throw new KernelError('BAD_VIDRO', `Fator solar fora de (0, 1] em ${onde}: ${String(v.fatorSolar)}`);
  if (v.uWm2K != null && !naFaixaAberta(v.uWm2K, 10)) throw new KernelError('BAD_VIDRO', `U fora de (0, 10] W/m²·K em ${onde}: ${String(v.uWm2K)}`);
  if (v.fatorSombreamento != null && !naFaixaAberta(v.fatorSombreamento, 1)) throw new KernelError('BAD_VIDRO', `Fator de sombreamento fora de (0, 1] em ${onde}: ${String(v.fatorSombreamento)}`);
  if (v.protecao === 'PERSONALIZADA' && v.fatorSombreamento == null) throw new KernelError('BAD_VIDRO', `Proteção personalizada sem fator de sombreamento em ${onde}`);
  return { fatorSolar: v.fatorSolar ?? null, uWm2K: v.uWm2K ?? null, protecao: v.protecao, fatorSombreamento: v.fatorSombreamento ?? null };
}

/**
 * ESQUADRIA CONFIGURÁVEL (11/10/2026, kernel 0.98.0 — F8 do plano
 * `2026-10-11-planta-recursos-video-synaps.md`): as FOLHAS da porta/janela, cada
 * uma com o seu mecanismo e a sua fração da largura, e a BANDEIRA opcional em cima.
 *
 * É DECLARAÇÃO e mora na abertura (entra no payload e no hash): duas janelas
 * 120×120, uma de correr e outra fixa + maxim-ar, são compras diferentes — e por
 * isso a configuração entra na `assinaturaDaEsquadria`, separando as duas no
 * quadro. Ausente = o desenho de sempre (porta com 1 folha de abrir, janela como
 * linha no eixo), e a chave é OMITIDA do canônico.
 *
 * ─── A ORDEM DAS FOLHAS ─────────────────────────────────────────────────────
 *
 * As folhas vão da ponta da DOBRADIÇA para a outra: `hingeAtStart` = começam em
 * `wall.a + offsetMm`. Assim "girar" (`FlipOpening` hinge) espelha a esquadria
 * inteira, como espelha a porta simples — sem reescrever a lista.
 *
 * `larguraPct` é INTEIRO e a soma é exatamente 100: fração em ponto flutuante no
 * hash mudaria com a ordem das somas.
 */
export const MECANISMOS_DE_FOLHA = ['FIXA', 'ABRIR', 'CORRER', 'BASCULANTE', 'MAXIM_AR', 'PIVOTANTE', 'CAMARAO'] as const;
export type MecanismoDeFolha = (typeof MECANISMOS_DE_FOLHA)[number];
export const ROTULO_DO_MECANISMO: Record<MecanismoDeFolha, string> = {
  FIXA: 'Fixa',
  ABRIR: 'De abrir',
  CORRER: 'De correr',
  BASCULANTE: 'Basculante',
  MAXIM_AR: 'Maxim-ar',
  PIVOTANTE: 'Pivotante',
  CAMARAO: 'Camarão',
};
/** A bandeira não corre nem abre como porta: fica fixa ou gira no próprio quadro. */
export const MECANISMOS_DA_BANDEIRA = ['FIXA', 'BASCULANTE', 'MAXIM_AR', 'PIVOTANTE'] as const satisfies readonly MecanismoDeFolha[];
export const MAX_FOLHAS_DA_ESQUADRIA = 6;
export const MIN_LARGURA_DA_FOLHA_PCT = 5;
export const MIN_ALTURA_DA_BANDEIRA_MM = 100;
/** O que sobra embaixo da bandeira: menos que isto não é folha, é fresta. */
export const MIN_ALTURA_SOB_A_BANDEIRA_MM = 300;
/**
 * PANO DA FOLHA (0.118.0, frente 3a, 09/12/2026): a folha é CEGA (madeira, chapa — não se vê através) ou de VIDRO.
 * Pedido: "estamos criando um editor de componentes … por que regra fixa?" — quem diz é o modelo. Sem declaração, vale
 * o padrão de `panoDaFolha`. O orçamento (vidro em m², folha à parte) e o 3D leem o pano SÓ por `panoDaFolha`.
 * Omitido no canônico quando ausente: o acervo não ganha chave.
 */
export const PANOS_DA_FOLHA = ['CEGO', 'VIDRO'] as const;
export type PanoDaFolha = (typeof PANOS_DA_FOLHA)[number];
export interface FolhaDaEsquadria {
  mecanismo: MecanismoDeFolha;
  /** Inteiro em [5, 100]; a soma das folhas é 100. */
  larguraPct: number;
  /** 0.118.0: cega ou de vidro. Ausente = o padrão (`panoDaFolha`). */
  pano?: PanoDaFolha;
}
export interface BandeiraDaEsquadria {
  /** Altura da bandeira, medida do TOPO do vão para baixo. */
  alturaMm: number;
  mecanismo: (typeof MECANISMOS_DA_BANDEIRA)[number];
  /** 0.118.0: cega ou de vidro. Ausente = vidro (`panoDaBandeira`). */
  pano?: PanoDaFolha;
}
/**
 * O pano em vigor: o declarado; senão VIDRO na janela, na porta de correr, na folha de correr e na fixa — e CEGO na
 * porta de abrir (e nos demais mecanismos de porta). "Esquadrias de correr sem parte fixa e todos de vidro" (usuário).
 */
export function panoDaFolha(kind: string, f: { mecanismo: MecanismoDeFolha; pano?: PanoDaFolha }): PanoDaFolha {
  if (f.pano) return f.pano;
  if (kind === 'window' || kind === 'sliding' || f.mecanismo === 'CORRER' || f.mecanismo === 'FIXA') return 'VIDRO';
  return 'CEGO';
}
/** O pano da bandeira: o declarado, senão vidro. */
export function panoDaBandeira(b: { pano?: PanoDaFolha }): PanoDaFolha {
  return b.pano ?? 'VIDRO';
}
export interface ConfiguracaoDaEsquadria {
  folhas: FolhaDaEsquadria[];
  bandeira?: BandeiraDaEsquadria;
}
/**
 * OS TRÊS MODELOS DE PORTA DE CORRER (03/12/2026, kernel 0.110.0). Todos são `sliding`; o modelo é
 * DERIVADO, não guardado: `embutida` → a folha entra num bolso na parede; `configuracao` → as folhas
 * correm DENTRO do vão, em trilhos paralelos (a "de correr de duas folhas" do catálogo); nada → uma
 * folha correndo POR FORA, numa face (a "de deslizar" — a "corre por fora" de sempre, só renomeada).
 * Guardar um terceiro campo exigiria converter todo payload salvo, sem nada que ele dissesse a mais.
 */
export type ModeloDeCorrer = 'correr' | 'deslizar' | 'embutida';
/** As folhas que a porta de correr aceita: a de correr e a fixa (folha fixa + folha de correr é comum). */
export const MECANISMOS_DE_CORRER = ['CORRER', 'FIXA'] as const satisfies readonly MecanismoDeFolha[];
export function modeloDeCorrer(o: { embutida: boolean; configuracao?: ConfiguracaoDaEsquadria }): ModeloDeCorrer {
  if (o.embutida) return 'embutida';
  return o.configuracao ? 'correr' : 'deslizar';
}
/** Folhas iguais (a última leva o resto do arredondamento). */
export function folhasIguais(n: number, mecanismo: MecanismoDeFolha): FolhaDaEsquadria[] {
  const k = Math.max(1, Math.min(MAX_FOLHAS_DA_ESQUADRIA, Math.round(n)));
  const pct = Math.floor(100 / k);
  return Array.from({ length: k }, (_, i) => ({ mecanismo, larguraPct: i === k - 1 ? 100 - pct * (k - 1) : pct }));
}
/**
 * Cópia validada. `kind` e `heightMm` são os da abertura: só porta e janela têm
 * folhas configuráveis (a de correr e o vão livre têm o desenho deles), e a
 * bandeira precisa deixar folha embaixo dela.
 */
export function normalizarConfiguracao(c: ConfiguracaoDaEsquadria, kind: string, heightMm: number, onde: string): ConfiguracaoDaEsquadria {
  const erro = (m: string) => new KernelError('BAD_CONFIGURACAO', `${m} em ${onde}`);
  if (kind !== 'door' && kind !== 'window' && kind !== 'sliding') throw erro(`Só porta, janela e porta de correr têm folhas configuráveis (${kind})`);
  if (!Array.isArray(c.folhas) || c.folhas.length < 1 || c.folhas.length > MAX_FOLHAS_DA_ESQUADRIA) throw erro(`De 1 a ${MAX_FOLHAS_DA_ESQUADRIA} folhas`);
  let soma = 0;
  for (const f of c.folhas) {
    if (!(MECANISMOS_DE_FOLHA as readonly string[]).includes(f.mecanismo)) throw erro(`Mecanismo desconhecido: ${String(f.mecanismo)}`);
    if (!Number.isInteger(f.larguraPct) || f.larguraPct < MIN_LARGURA_DA_FOLHA_PCT || f.larguraPct > 100) throw erro(`Largura da folha fora de [${MIN_LARGURA_DA_FOLHA_PCT}, 100] %: ${String(f.larguraPct)}`);
    soma += f.larguraPct;
  }
  if (soma !== 100) throw erro(`As folhas somam ${soma} %, não 100 %`);
  if (kind === 'sliding') {
    const fora = c.folhas.find((f) => !(MECANISMOS_DE_CORRER as readonly string[]).includes(f.mecanismo));
    if (fora) throw erro(`Folha ${ROTULO_DO_MECANISMO[fora.mecanismo].toLowerCase()} não cabe em porta de correr (só de correr e fixa)`);
    if (!c.folhas.some((f) => f.mecanismo === 'CORRER')) throw erro('Porta de correr precisa de ao menos uma folha de correr');
  }
  // PANO (0.118.0): só cego ou vidro; ausente fica ausente (o acervo não ganha chave).
  const pano = (p: unknown, de: string) => {
    if (p == null) return {};
    if (!(PANOS_DA_FOLHA as readonly string[]).includes(p as string)) throw erro(`Pano ${de} tem de ser cego ou vidro: ${String(p)}`);
    return { pano: p as PanoDaFolha };
  };
  const saida: ConfiguracaoDaEsquadria = { folhas: c.folhas.map((f) => ({ mecanismo: f.mecanismo, larguraPct: f.larguraPct, ...pano(f.pano, 'da folha') })) };
  if (c.bandeira) {
    const b = c.bandeira;
    if (!(MECANISMOS_DA_BANDEIRA as readonly string[]).includes(b.mecanismo)) throw erro(`Bandeira não pode ser ${String(b.mecanismo)}`);
    const max = heightMm - MIN_ALTURA_SOB_A_BANDEIRA_MM;
    if (!Number.isInteger(b.alturaMm) || b.alturaMm < MIN_ALTURA_DA_BANDEIRA_MM || b.alturaMm > max) throw erro(`Bandeira de ${String(b.alturaMm)} mm: cabe de ${MIN_ALTURA_DA_BANDEIRA_MM} a ${max} mm nesta altura de vão`);
    saida.bandeira = { alturaMm: b.alturaMm, mecanismo: b.mecanismo, ...pano(b.pano, 'da bandeira') };
  }
  return saida;
}
/** "3 folhas: fixa · de abrir · de correr + bandeira basculante" — o rótulo do quadro. `''` sem configuração. */
export function descricaoDaConfiguracao(c: ConfiguracaoDaEsquadria | undefined): string {
  if (!c) return '';
  const folhas = c.folhas.map((f) => ROTULO_DO_MECANISMO[f.mecanismo].toLowerCase()).join(' · ');
  const n = c.folhas.length;
  return `${n} folha${n > 1 ? 's' : ''}: ${folhas}${c.bandeira ? ` + bandeira ${ROTULO_DO_MECANISMO[c.bandeira.mecanismo].toLowerCase()}` : ''}`;
}

/**
 * PARÂMETROS PERSONALIZADOS (18/09/2026, roadmap E1.2: *"Parâmetros
 * personalizados — P0"*).
 *
 * ─── VALOR NA PEÇA, DEFINIÇÃO NA ORGANIZAÇÃO ────────────────────────────────
 *
 * A peça carrega `parametros: { chave: valor }` — e SÓ isso. O que a chave
 * significa (nome legível, unidade, tipo, lista de opções, fórmula) é a
 * DEFINIÇÃO, que mora no catálogo da organização (`blueprint_parameter_
 * definitions`) e fora do kernel, pela mesma razão do tipo de parede: o
 * snapshot publicado não pode mudar porque alguém renomeou um parâmetro hoje.
 * Valor sem definição continua valendo — aparece como "sem definição" na tela.
 *
 * ─── POR QUE ENTRA NO HASH ──────────────────────────────────────────────────
 *
 * É CONTEÚDO: "fabricante = X" ou "acabamento = porcelanato" numa porta muda o
 * que o desenho afirma, vai para o IFC (Pset) e para a planilha. Mesmo argumento
 * de `labels` e de `areaEscrituraMm2`. A chave só é emitida quando há ao menos
 * um parâmetro — o acervo sem parâmetro não muda de hash.
 *
 * Chave: `[a-z][a-z0-9_]{0,39}` (é a chave de programa, não o nome legível).
 * Valor: número finito, texto ≤ 200 caracteres ou booleano. Até 50 por peça.
 * Objeto presente = ao menos uma chave (nunca `{}`, para não haver duas
 * escritas do mesmo estado — a regra de `camadas`).
 */
export type ValorDeParametro = number | string | boolean;
export type Parametros = Record<string, ValorDeParametro>;
export const CHAVE_DE_PARAMETRO = /^[a-z][a-z0-9_]{0,39}$/;
export const MAX_PARAMETROS_POR_PECA = 50;
export const MAX_TEXTO_DE_PARAMETRO = 200;
/**
 * A COTA DA REDE PÚBLICA na ligação de esgoto (13/10/2026): `'estimada'` quando a
 * ligação foi posta pelo esgoto automático (terreno na frente menos a
 * profundidade presumida da rede); `'confirmada'` depois que alguém decide. Sem a
 * chave (a ligação posta à mão, com a cota digitada) vale como confirmada.
 * Editar a cota é decidir a cota: `SetTerminalProps` com `cotaMm` confirma —
 * o irmão de "mover é decidir" do `sugerida`.
 */
export const PARAMETRO_COTA_DA_REDE = 'cota_da_rede';

/** Valida o objeto de parâmetros de uma peça; `undefined` é sempre válido. */
export function assertParametros(parametros: Parametros | undefined, onde: string): void {
  if (parametros === undefined) return;
  const chaves = Object.keys(parametros);
  if (chaves.length === 0) {
    throw new KernelError('EMPTY_PARAMS', `${onde}: parametros presente e vazio — omita o campo`);
  }
  if (chaves.length > MAX_PARAMETROS_POR_PECA) {
    throw new KernelError('TOO_MANY_PARAMS', `${onde}: ${chaves.length} parâmetros (máximo ${MAX_PARAMETROS_POR_PECA})`);
  }
  for (const chave of chaves) {
    if (!CHAVE_DE_PARAMETRO.test(chave)) {
      throw new KernelError('BAD_PARAM_KEY', `${onde}: chave de parâmetro inválida: "${chave}"`);
    }
    const v = parametros[chave];
    const ok =
      (typeof v === 'number' && Number.isFinite(v)) ||
      (typeof v === 'string' && v.length <= MAX_TEXTO_DE_PARAMETRO) ||
      typeof v === 'boolean';
    if (!ok) {
      throw new KernelError('BAD_PARAM_VALUE', `${onde}: valor inválido em "${chave}"`);
    }
  }
}

/** Abertura hospedada numa parede. `offsetMm` é medido a partir de `wall.a`. */
export interface Opening {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /** Parâmetros personalizados — ver `assertParametros`. Ausente = nenhum. */
  parametros?: Parametros;
  wallId: ObjectId;
  /**
   * `passage` é o vão SEM ESQUADRIA — "vão livre" na tela. Não é decoração de
   * porta: ele muda o orçamento em dois lugares. Não entra em área de
   * esquadrias (não há caixilho para comprar) e, quando nasce no piso,
   * interrompe o rodapé como uma porta interrompe.
   */
  kind: 'door' | 'window' | 'passage' | 'sliding';
  offsetMm: number;
  widthMm: number;
  heightMm: number;
  sillMm: number;
  /**
   * Só o SÍMBOLO da porta lê estes dois campos — janela não tem dobradiça nem
   * lado de giro, e continua desenhada como uma linha simétrica através da
   * parede. Existem em toda abertura mesmo assim, pela mesma razão de `sillMm`
   * estar presente em porta: um campo condicional ao `kind` bifurcaria o tipo
   * sem necessidade.
   *
   * Os dois são EIXOS INDEPENDENTES, não um único "girar 180°": um vão de porta
   * tem 4 variações válidas de símbolo (a mesma convenção do Revit/ArchiCAD —
   * "flip hand" e "flip facing" — dois botões, quatro estados), e colapsar os
   * dois numa única ação impediria alcançar metade delas sem combinar botões.
   */
  /** De qual ponta do vão sai o eixo de giro. `true` = `wall.a` + `offsetMm`. */
  hingeAtStart: boolean;
  /** Para qual lado da parede a folha abre. `false` = normal positiva (padrão). */
  swingReversed: boolean;
  /**
   * Só para `sliding`: a folha corre DENTRO da parede (bolso) ou sobre a face.
   *
   * ─── POR QUE UM BOOLEANO, E NÃO DOIS `kind` ─────────────────────────────
   *
   * Dois tipos duplicariam todo `switch` do desenho e do orçamento por uma
   * diferença que não muda o que se COMPRA — folha, trilho e puxador são os
   * mesmos. O que muda é onde a folha vai parar, e isso é um eixo, não uma
   * família.
   *
   * ─── OS DOIS BOOLEANOS DE CIMA SERVEM SEM MUDAR DE SIGNIFICADO ──────────
   *
   * `hingeAtStart` já diz "de qual ponta do vão": na de correr, para qual
   * ponta a folha recolhe. `swingReversed` já diz "para qual lado da parede":
   * na de correr POR FORA, sobre qual face ela desliza. Na EMBUTIDA ele não se
   * aplica, porque a folha vai para dentro — e não se aplica é diferente de
   * não existir, pela mesma razão que `sillMm` existe em porta.
   */
  embutida: boolean;
  /** Fase de reforma (E10.2). Ausente = NOVO. */
  fase?: FaseDeReforma;
  /** ETAPAS (0.57.0): em que etapa a peça nasce / é demolida. Ausente = fora da linha do tempo. */
  etapaId?: ObjectId | null;
  demolidaEmEtapaId?: ObjectId | null;
  /**
   * O tipo da esquadria, quando declarado. Ausente = abertura sem tipo, que é
   * o que toda abertura do acervo era — e a chave é OMITIDA do payload
   * canônico, para que o hash delas não mude. Ver `Esquadria`.
   */
  esquadria?: Esquadria;
  /** INCÊNDIO (0.84.0): saída de emergência, corta-fogo, antipânico. Ver `MARCAS_DE_EMERGENCIA`. */
  emergencia?: MarcaDeEmergencia[];
  /** VIDRO (0.91.0): fator solar, U e proteção solar declarados. Ausente = não declarado. Omitido no canônico quando ausente. */
  vidro?: VidroDaAbertura;
  /** ESQUADRIA CONFIGURÁVEL (0.98.0): folhas e bandeira. Porta, janela e — desde 0.110.0 — a porta de correr (CORRER/FIXA, nunca com `embutida`; ver `ModeloDeCorrer`). Ausente = o desenho de sempre. Ver `ConfiguracaoDaEsquadria`. */
  configuracao?: ConfiguracaoDaEsquadria;
}

/**
 * O que identifica um TIPO de esquadria — o critério de "é a mesma porta".
 *
 * Kind, largura e altura entram porque são o que se compra; nome e item entram
 * porque distinguem duas portas 80×210 de fornecedores diferentes. `descricao`
 * fica FORA, como em `assinaturaDasCamadas`: é cache de rótulo, e recadastrar o
 * item com outra grafia não pode separar um grupo em dois.
 *
 * Duas aberturas SEM esquadria de mesmo kind e medidas também formam um grupo:
 * é assim que o Revit pensa uma família, e é melhor do que um quadro em que só
 * as nomeadas aparecem agrupadas.
 */
/**
 * Escapa um campo de TEXTO LIVRE para entrar numa chave separada por `|`.
 *
 * ⚠️ Sem isto a assinatura era AMBIGUA: nome e itemCode são dois campos
 * livres ADJACENTES, e um `|` digitado em qualquer um deles desloca a
 * fronteira. Uma busca exaustiva acha o par em segundos — nome `A` com item
 * `|A` dá a MESMA chave que nome `A|` com item `A`, e as duas esquadrias
 * viram uma linha só no quadro, com a quantidade somada.
 *
 * ESCAPAR, e não trocar o separador: a assinatura vira o `id` da linha de
 * orçamento (`bp:<studyId>:esquadria:<assinatura>`), que é de-para
 * persistido. Escapando, todo dado SEM `|` produz a mesma chave de antes,
 * byte a byte, e nada se desliga; trocar o separador mudaria todos os ids de
 * uma vez. A barra invertida entra junto porque, sozinho, `|` → `\|` só
 * empurraria a ambiguidade para quem digitasse uma barra.
 */
function escaparNaChave(valor: string): string {
  return valor.replace(/[\\\|]/g, (c) => '\\' + c);
}

export function assinaturaDaEsquadria(o: Pick<Opening, 'kind' | 'widthMm' | 'heightMm' | 'esquadria'> & { configuracao?: ConfiguracaoDaEsquadria; embutida?: boolean }): string {
  const nome = escaparNaChave(o.esquadria?.nome ?? '');
  const item = escaparNaChave(o.esquadria?.itemCode ?? '');
  // CONFIGURAÇÃO (0.98.0): sufixo SÓ quando há — sem ela, a chave é a de antes, byte a byte (é id de
  // linha de orçamento persistido). Sem texto livre: mecanismos e números não precisam de escape.
  const c = o.configuracao;
  // PANO (0.118.0): `:C`/`:V` SÓ quando declarado — sem ele, a chave de antes, byte a byte.
  const pano = (p: PanoDaFolha | undefined) => (p ? `:${p === 'CEGO' ? 'C' : 'V'}` : '');
  const cfg = c ? `|cfg:${c.folhas.map((f) => `${f.mecanismo}${f.larguraPct}${pano(f.pano)}`).join('+')}${c.bandeira ? `/B${c.bandeira.alturaMm}${c.bandeira.mecanismo}${pano(c.bandeira.pano)}` : ''}` : '';
  // EMBUTIDA (0.110.0): a de bolso e a de deslizar da mesma medida são compras diferentes (a embutida
  // leva o kit do bolso). Sufixo só nela — a de deslizar fica com a chave de antes, byte a byte.
  const emb = o.kind === 'sliding' && o.embutida ? '|emb' : '';
  // MATERIAL POR PARTE (0.118.0): dois P1 com vidros diferentes são dois tipos. Sufixo só quando há.
  const mats = o.esquadria?.materiais;
  const mat = mats && Object.keys(mats).length > 0 ? `|mat:${PARTES_DA_ESQUADRIA.filter((p) => mats[p]).map((p) => `${p}=${escaparNaChave(mats[p]!)}`).join(';')}` : '';
  return `${o.kind}|${o.widthMm}|${o.heightMm}|${nome}|${item}${cfg}${emb}${mat}`;
}

/**
 * "P1", ou "Porta 80×210" quando não há tipo declarado.
 *
 * ⚠️ EM CENTÍMETRO (P2.46, 23/09/2026). Até aqui esta linha dizia "Porta
 * 80×210" no comentário e devolvia "Porta 800×2100" no código. Esquadria se
 * nomeia em centímetro — é assim no quadro da prancha, na planilha, no
 * orçamento e no IFC, que é por onde este nome sai.
 *
 * A conta está duplicada de `utils/blueprintMedidaCm` DE PROPÓSITO: o kernel
 * não importa nada de fora de si (nenhum arquivo daqui tem `from '../'`), e
 * abrir essa porta por um formatador seria caro. `blueprintMedidaCm.test.ts`
 * trava as duas contas uma contra a outra.
 */
export function nomeDaEsquadria(o: Pick<Opening, 'kind' | 'widthMm' | 'heightMm' | 'esquadria' | 'embutida'> & { configuracao?: ConfiguracaoDaEsquadria }): string {
  const cm = (mm: number) => (mm / 10).toFixed(Math.round(mm) % 10 === 0 ? 0 : 1).replace('.', ',');
  return o.esquadria?.nome || `${nomeDaAbertura(o)} ${cm(o.widthMm)}×${cm(o.heightMm)}`;
}

/**
 * Como cada tipo de abertura se chama na tela.
 *
 * FONTE ÚNICA. O rótulo era escrito à mão em quatro lugares (painel, diff,
 * de-para do orçamento, barra), todos com o mesmo ternário `door ? 'Porta' :
 * 'Janela'` — que, com um terceiro tipo, passa a chamar vão livre de "Janela"
 * em cada um deles. Um ternário de dois ramos não sobrevive a um tipo novo, e
 * quatro cópias dele são quatro lugares para esquecer.
 */
export function nomeDoTipoDeAbertura(kind: Opening['kind'], modelo?: ModeloDeCorrer): string {
  if (kind === 'door') return 'Porta';
  if (kind === 'window') return 'Janela';
  // Sem modelo, o nome da FAMÍLIA (o seletor de tipo, o catálogo).
  if (kind === 'sliding') return modelo === 'deslizar' ? 'Porta de deslizar' : modelo === 'embutida' ? 'Porta de correr embutida' : 'Porta de correr';
  return 'Vão livre';
}

/** O nome de UMA abertura: na de correr, o do modelo dela (0.110.0). */
export function nomeDaAbertura(o: Pick<Opening, 'kind' | 'embutida'> & { configuracao?: ConfiguracaoDaEsquadria }): string {
  return nomeDoTipoDeAbertura(o.kind, o.kind === 'sliding' ? modeloDeCorrer(o) : undefined);
}

/**
 * Que tipo de limite este é.
 *
 * `TERRENO` participa do anel do LOTE — é dele que saem área, perímetro e
 * recuos. `DIVISA` é um limite solto: alinhamento, servidão, divisão interna
 * sem material. A distinção existe porque só o anel do lote tem área com
 * significado jurídico, e misturar os dois faria a área do terreno mudar quando
 * alguém traçasse uma divisória qualquer.
 */
/**
 * `RESTRICAO` (19/09/2026, roadmap E3.1): uma LINHA com uma FAIXA não edificável
 * de `faixaMm` para o lado de dentro do lote — APP de curso d'água (Código
 * Florestal: 30 m para curso de até 10 m), recuo municipal de curso d'água,
 * servidão (rede pública, passagem) e faixa não edificável (domínio de rodovia,
 * linha de transmissão). Não divide ambiente (fica FORA do arranjo planar, como
 * o TERRENO) e não é lado do lote: é o que se SUBTRAI do envelope construtivo
 * (`envelopeConstrutivo`) e se acusa no aproveitamento.
 */
export type BoundaryKind = 'TERRENO' | 'DIVISA' | 'RESTRICAO';

export type TipoDeRestricaoDoLote = 'APP' | 'CURSO_DAGUA' | 'SERVIDAO' | 'NAO_EDIFICAVEL';
export const TIPOS_DE_RESTRICAO_DO_LOTE: readonly TipoDeRestricaoDoLote[] = ['APP', 'CURSO_DAGUA', 'SERVIDAO', 'NAO_EDIFICAVEL'];
/** Faixa padrão por tipo, mm — ordem de grandeza legal; a lei local decide. */
export const FAIXA_PADRAO_DA_RESTRICAO: Record<TipoDeRestricaoDoLote, number> = {
  APP: 30000,
  CURSO_DAGUA: 15000,
  SERVIDAO: 3000,
  NAO_EDIFICAVEL: 15000,
};
export const ROTULO_DA_RESTRICAO_DO_LOTE: Record<TipoDeRestricaoDoLote, string> = {
  APP: 'APP (Código Florestal)',
  CURSO_DAGUA: "Recuo de curso d'água",
  SERVIDAO: 'Servidão',
  NAO_EDIFICAVEL: 'Faixa não edificável',
};

export interface RestricaoDoLote {
  tipo: TipoDeRestricaoDoLote;
  /** Largura da faixa a partir da linha, para dentro do lote, mm inteiro > 0. */
  faixaMm: number;
}

/**
 * Papel da divisa no lote, para os recuos.
 *
 * Recuo de frente, de fundos e de lateral são medidas DIFERENTES, e não há como
 * inferir qual é qual só pela geometria — a frente é a que dá para a rua, e isso
 * é informação do mundo, não do desenho.
 */
export type BoundaryPapel = 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA';

/** Limite sem material físico — divide ambiente sem existir como parede. */
export interface Boundary {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  levelId: ObjectId;
  a: Point;
  b: Point;
  /**
   * Omitido em payload gravado sob kernel ≤ 0.4.0, quando o campo não existia.
   * Lido como `DIVISA` na volta — o comportamento de antes, que é o que aquele
   * desenho significava.
   */
  kind: BoundaryKind;
  papel?: BoundaryPapel | null;
  /**
   * A medida deste lado COMO ESTÁ NA MATRÍCULA, em mm inteiro.
   *
   * Deliberadamente separada da medida desenhada (que sai de `a` e `b`): a
   * divergência entre as duas É o produto. Guardar uma só, ou "corrigir" o
   * desenho para a escritura, apagaria justamente a informação que se quer ver —
   * levantamento e título discordam com frequência, e quem decide o que fazer
   * com isso é o incorporador, não o software.
   *
   * `null` = ninguém informou. Nada é comparado, nada é acusado.
   */
  medidaEscrituraMm?: number | null;
  /**
   * A4 (0.60.0) — SIGEF: o TIPO DE LIMITE do trecho pelo Manual Técnico de
   * Limites e Confrontações do INCRA (LA1 cerca … LN6 limite natural não
   * tipificado) e os documentos do CONFRONTANTE que a planilha ODS e a carta
   * de anuência pedem. Ausentes = ninguém informou (o lote urbano não precisa).
   */
  tipoDeLimite?: TipoDeLimite | null;
  confrontanteCns?: string | null;
  confrontanteMatricula?: string | null;
  /** CPF ou CNPJ do confrontante, como digitado. */
  confrontanteDocumento?: string | null;
  /**
   * Com quem este lado confronta, como a escritura descreve: "Rua das Acácias",
   * "lote 12", "Córrego do Meio". Texto livre porque a matrícula é texto livre —
   * um catálogo de confrontantes obrigaria a cadastrar a rua antes de desenhar.
   */
  confrontante?: string | null;
  /** Só em `kind = 'RESTRICAO'`: o tipo e a faixa. Ver `BoundaryKind`. */
  restricao?: RestricaoDoLote | null;
}

/** Ambiente derivado do arranjo planar. Contorno NUNCA é declarado pelo usuário. */
export interface Space {
  id: ObjectId;
  levelId: ObjectId;
  ring: Point[];
  holes: Point[][];
  areaMm2: number;
  perimeterMm: number;
  name?: string;
  /**
   * uid da ETIQUETA que nomeia este ambiente, quando há uma. Ambiente é
   * derivado e não tem uid próprio; a identidade que ele carrega para fora
   * (IFC, `blueprint_objects`) é a da etiqueta, religada por conter o ponto a
   * cada rederivação — exatamente como `name`.
   */
  labelUid?: ElementUid;
  /**
   * O VAZIO entre os corpos (kernel 0.131.0, opção B do plano das paredes BIM, 17/12/2026): o piso de verdade, da
   * face de uma parede à face da outra — o "room bounding" do Revit. É ele que decide QUE ambiente existe (a ponta
   * que para na face da vizinha fecha); `ring` continua sendo o anel de EIXO (o de sempre quando o eixo já fechava,
   * derivado do vazio quando só o vazio fecha). Derivado como o anel: recalculado na leitura, NUNCA no payload
   * canônico. Ausente quando não há vazio (sala que os corpos cobrem inteira).
   */
  vazio?: VazioDoAmbiente;
}

/**
 * O que está ATRÁS de um lado do vazio (quant-1.34.0, F2-2 do plano das paredes BIM): a parede (com o id; `null`
 * no miolo de uma junção de 3+ pontas), o guarda-corpo, ou nada de material — separador ou limite. É o que diz onde
 * se prega rodapé e de que parede são as portas do ambiente, sem depender do lado coincidir com o EIXO.
 */
export type OrigemDoLado =
  | { tipo: 'PAREDE'; id: ObjectId | null }
  | { tipo: 'GUARDA_CORPO'; id: ObjectId }
  | { tipo: 'LIMITE' };

/** O vazio de um ambiente: anel, furos e a origem de cada lado (os do anel, depois os de cada furo, na ordem). */
export interface VazioDoAmbiente {
  ring: Point[];
  holes: Point[][];
  origens: OrigemDoLado[];
}

/**
 * Nome de ambiente ancorado num PONTO, não no id do ambiente.
 *
 * Ambiente é derivado: mover uma parede recria todos os `Space`, com ids novos.
 * Um nome guardado por `spaceId` sobreviveria a zero edições — ou pior,
 * reapareceria colado no ambiente errado quando a ordem de derivação mudasse.
 *
 * Ancorar num ponto é o que os CAD fazem com etiqueta de ambiente: o nome fica
 * onde o usuário clicou e, a cada rederivação, vai para o ambiente que contém
 * aquele ponto. Se uma reforma engolir o ambiente, a etiqueta fica órfã e
 * visível — que é melhor do que sumir em silêncio.
 */
/**
 * O TIPO do ambiente, na divisão que a NBR 5410 usa para dizer quantas tomadas
 * ele precisa (9.5.2.2.1) e com que potência (9.5.2.2.2).
 *
 * ─── ⚠️ CAMPO FECHADO, E NÃO ADIVINHAÇÃO PELO NOME ─────────────────────────
 *
 * Seria tentador ler "Cozinha" no nome e concluir o tipo. "Copa", "Área
 * gourmet" e "Lavabo" passariam em silêncio — e a conferência da norma
 * aprovaria um ambiente com metade das tomadas sem que ninguém visse. É a
 * mesma decisão da classificação do ponto elétrico: o nome é como o projetista
 * chama; o tipo é o que a norma conta.
 *
 * Ausente = a classificar. Estado legítimo, e visível.
 */
export const TIPOS_DE_AMBIENTE = [
  'BANHEIRO',
  'COZINHA_SERVICO',
  'VARANDA',
  'SALA_DORMITORIO',
  'OUTRO',
] as const;

export type TipoDeAmbiente = (typeof TIPOS_DE_AMBIENTE)[number];

/**
 * O USO do ambiente (14/10/2026, kernel 0.102.0) — o que o cômodo É: sala,
 * dormitório, lavabo, área de serviço…
 *
 * ─── POR QUE ALÉM DO TIPO ───────────────────────────────────────────────────
 *
 * `TipoDeAmbiente` é a divisão da NBR 5410 — 5 baldes, grossos de propósito. Só
 * que ~20 módulos liam esse campo, e os que precisam de mais do que 5 baldes
 * adivinhavam pelo NOME, que é exatamente o que a nota acima proíbe: a
 * hidráulica separava cozinha de área de serviço por `/serv|lavand/`, o lavabo
 * (só podia ser BANHEIRO) recebia chuveiro, a climatização tirava sala ×
 * dormitório do nome. O pedido: *"Ambiente nao esta vinculado a apenas
 * eletrica, mas tambem hidraulica, climatizazacao etc."*
 *
 * O USO é a fonte; o tipo NBR 5410 é DERIVADO dele (`TIPO_NBR5410_DO_USO`) e
 * continua gravado — invariante: com uso, `tipoDeAmbiente` é sempre o do uso.
 * Assim quem só precisa dos 5 baldes da norma não muda, e o desenho antigo (tipo
 * sem uso) segue válido. Este vocabulário era o do Programa de Necessidades
 * (`blueprintPrograma.ts`), que agora o reexporta daqui.
 *
 * Plano: `docs/planos/2026-10-14-ambiente-uso-disciplinas.md`.
 */
export const USOS_DO_AMBIENTE = [
  'SALA',
  'COZINHA',
  'DORMITORIO',
  'SUITE',
  'BANHEIRO',
  'LAVABO',
  'AREA_DE_SERVICO',
  'VARANDA',
  'CIRCULACAO',
  'GARAGEM',
  'ESCRITORIO',
  'DEPOSITO',
  'OUTRO',
] as const;
export type UsoDoAmbiente = (typeof USOS_DO_AMBIENTE)[number];

/** O tipo que a NBR 5410 conta, por uso. FONTE ÚNICA da ponte uso → tipo. */
export const TIPO_NBR5410_DO_USO: Record<UsoDoAmbiente, TipoDeAmbiente> = {
  SALA: 'SALA_DORMITORIO',
  COZINHA: 'COZINHA_SERVICO',
  DORMITORIO: 'SALA_DORMITORIO',
  SUITE: 'SALA_DORMITORIO',
  BANHEIRO: 'BANHEIRO',
  LAVABO: 'BANHEIRO',
  AREA_DE_SERVICO: 'COZINHA_SERVICO',
  VARANDA: 'VARANDA',
  CIRCULACAO: 'OUTRO',
  GARAGEM: 'OUTRO',
  ESCRITORIO: 'SALA_DORMITORIO',
  DEPOSITO: 'OUTRO',
  OUTRO: 'OUTRO',
};

/**
 * A classificação que a etiqueta fica tendo depois de um pedido — a regra ÚNICA
 * dos comandos que classificam (`NameSpace`, `PlaceSpaceLabel(s)`,
 * `SetSpaceLabelProps`):
 *
 *   - uso pedido → o tipo é o do uso; tipo explícito que o contradiga é erro;
 *   - uso `null` → a classificar (o tipo cai junto, salvo se vier explícito);
 *   - só tipo → o uso fica se ainda bater com ele; senão cai (volta a ser só tipo);
 *   - nada pedido → nada muda (renomear não é reclassificar).
 */
export function classificacaoDoAmbiente(
  atual: { tipoDeAmbiente?: TipoDeAmbiente | null; uso?: UsoDoAmbiente | null },
  pedido: { tipoDeAmbiente?: TipoDeAmbiente | null; uso?: UsoDoAmbiente | null },
): { tipoDeAmbiente: TipoDeAmbiente | null; uso: UsoDoAmbiente | null } {
  if (pedido.uso !== undefined) {
    if (pedido.uso === null) return { tipoDeAmbiente: pedido.tipoDeAmbiente !== undefined ? pedido.tipoDeAmbiente : null, uso: null };
    if (!(USOS_DO_AMBIENTE as readonly string[]).includes(pedido.uso)) {
      throw new KernelError('BAD_SPACE_KIND', `Uso de ambiente inválido: ${pedido.uso}`);
    }
    const tipo = TIPO_NBR5410_DO_USO[pedido.uso];
    if (pedido.tipoDeAmbiente !== undefined && pedido.tipoDeAmbiente !== tipo) {
      throw new KernelError('BAD_SPACE_KIND', `O uso ${pedido.uso} conta como ${tipo} na NBR 5410, não ${pedido.tipoDeAmbiente ?? 'sem tipo'}`);
    }
    return { tipoDeAmbiente: tipo, uso: pedido.uso };
  }
  if (pedido.tipoDeAmbiente !== undefined) {
    const uso = atual.uso && TIPO_NBR5410_DO_USO[atual.uso] === pedido.tipoDeAmbiente ? atual.uso : null;
    return { tipoDeAmbiente: pedido.tipoDeAmbiente, uso };
  }
  return { tipoDeAmbiente: atual.tipoDeAmbiente ?? null, uso: atual.uso ?? null };
}

/**
 * ACABAMENTOS DO AMBIENTE (19/09/2026, E7.2) — piso, forro e rodapé.
 *
 * ─── POR QUE MORAM NA ETIQUETA ──────────────────────────────────────────────
 *
 * Ambiente é DERIVADO (ver `Space`): mover uma parede recria todos, com ids
 * novos. O que o ambiente "sabe de si" — nome, tipo, unidade — já vive na
 * ETIQUETA ancorada num ponto, religada a cada rederivação. O piso e o forro
 * são mais uma coisa que o ambiente sabe de si, e a mesma âncora serve: um
 * "elemento piso" com contorno próprio duplicaria a geometria do ambiente e
 * divergiria dela na primeira parede movida.
 *
 * As CAMADAS reusam `CamadaParede` de propósito (molde da composição da
 * parede): mesmo código opaco de catálogo, mesma função construtiva, mesma
 * assinatura para "duas peças são do mesmo tipo". O piso lista de BAIXO para
 * CIMA (contrapiso → assentamento → revestimento); o forro, de CIMA para BAIXO
 * (estrutura → placa → pintura). A área das duas é a ÁREA DE PISO líquida do
 * ambiente (recuada, sem ilhas nem pilares) — o quantitativo faz a conta.
 *
 * O RODAPÉ é DERIVADO no comprimento (perímetro − vãos que chegam ao piso,
 * regra de `quantities.ts`) e DECLARADO no material e na altura. `null`
 * explícito = "este ambiente não tem rodapé" (banheiro com cerâmica até o
 * chão), diferente de ausente = "não disse; vale a altura da política".
 */
export interface Forro {
  /** De cima para baixo. Vazia é inválida — use `forro` ausente. */
  camadas: CamadaParede[];
  /** Distância da laje/teto à face inferior do forro, em mm inteiro ≥ 0. 0 = colado (pintura na laje). */
  rebaixoMm: number;
}
export interface Rodape {
  /** Altura em mm inteiro, 1 a `MAX_ALTURA_DE_RODAPE_MM`. */
  alturaMm: number;
  /** Código no catálogo, como em `CamadaParede`. `''` = ainda sem vínculo. */
  itemCode: string;
  /** Descrição em CACHE — rótulo de tela. */
  descricao: string;
}
/**
 * REVESTIMENTO DE PAREDE DO AMBIENTE (13/12/2026): o acabamento das paredes VISTO DE DENTRO do ambiente — pintura,
 * cerâmica até o teto, barrado de 1,50. Decisão do usuário: o modelo de parede vai do bloco ao reboco e o acabamento
 * final é do AMBIENTE. A área é a das faces voltadas para o ambiente, na faixa `baseMm`–`topoMm`, menos os vãos que a
 * cruzam (`quantities.ts`); quando o ambiente tem TRECHOS (`TrechoDeRevestimento` com o `spaceUid` dele), valem os
 * trechos e a declaração vira só a origem do gerador.
 */
export interface RevestimentoDoAmbiente {
  /** Da parede para fora (argamassa → cerâmica). Vazia é inválida. */
  camadas: CamadaParede[];
  /** Base da faixa acima do piso, mm inteiro ≥ 0. */
  baseMm: number;
  /** Topo da faixa, mm inteiro > base; `null` = até o forro (pé-direito útil). */
  topoMm: number | null;
  /** O nome do modelo de revestimento. Ausente = sem modelo. */
  modelo?: string;
}
export const MAX_ALTURA_DE_REVESTIMENTO_MM = 20000;
export interface AcabamentosDoAmbiente {
  /** De baixo para cima. Vazia é inválida — use ausente. */
  piso?: CamadaParede[];
  forro?: Forro;
  /** `null` = sem rodapé (declarado). Ausente = pela política do quantitativo. */
  rodape?: Rodape | null;
  /** MODELOS (13/12/2026): o nome do modelo do piso e do forro — só com a composição deles. Ausente = sem modelo. */
  modeloDoPiso?: string;
  modeloDoForro?: string;
  /** REVESTIMENTO DE PAREDE (13/12/2026). Ausente = o ambiente não declara. */
  parede?: RevestimentoDoAmbiente;
}
export const MAX_REBAIXO_DE_FORRO_MM = 2000;
export const MAX_ALTURA_DE_RODAPE_MM = 500;

/** Departamento do ambiente (P2.22): até 40 caracteres, sem espaço nas pontas. */
export const MAX_CHARS_DO_DEPARTAMENTO = 40;
/** Teto do id do uso da organização (um uuid tem 36). */
export const MAX_CHARS_DO_USO_DO_CATALOGO = 64;

export function clonarAcabamentos(a: AcabamentosDoAmbiente | undefined): AcabamentosDoAmbiente | undefined {
  if (!a) return undefined;
  const out: AcabamentosDoAmbiente = {};
  if (a.piso) out.piso = clonarCamadas(a.piso)!;
  if (a.forro) out.forro = { camadas: clonarCamadas(a.forro.camadas)!, rebaixoMm: a.forro.rebaixoMm };
  if (a.rodape !== undefined) out.rodape = a.rodape ? { ...a.rodape } : null;
  if (a.modeloDoPiso) out.modeloDoPiso = a.modeloDoPiso;
  if (a.modeloDoForro) out.modeloDoForro = a.modeloDoForro;
  if (a.parede) out.parede = { camadas: clonarCamadas(a.parede.camadas)!, baseMm: a.parede.baseMm, topoMm: a.parede.topoMm, ...(a.parede.modelo ? { modelo: a.parede.modelo } : {}) };
  return out;
}

/** `{}` vira ausente: duas escritas para "nada declarado" quebrariam o round-trip. */
/**
 * DEPARTAMENTO (P2.22): aparado, espaços internos colapsados, cortado no limite;
 * vazio vira `null` (= sem departamento).
 */
export function departamentoNormalizado(d: string | null | undefined): string | null {
  if (d == null) return null;
  const t = d.replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS_DO_DEPARTAMENTO).trim();
  return t.length > 0 ? t : null;
}

export function acabamentosOuAusente(a: AcabamentosDoAmbiente | null | undefined): AcabamentosDoAmbiente | undefined {
  if (!a) return undefined;
  const c = clonarAcabamentos(a)!;
  return c.piso || c.forro || c.rodape !== undefined || c.parede || c.modeloDoPiso || c.modeloDoForro ? c : undefined;
}

/** Assinatura para "mesmo tipo de piso/forro/rodapé" — pela mesma razão de `assinaturaDasCamadas`. */
export function assinaturaDosAcabamentos(a: AcabamentosDoAmbiente | undefined): string {
  if (!a) return '';
  const r = a.rodape === undefined ? '' : a.rodape === null ? 'sem' : `${a.rodape.alturaMm}|${a.rodape.itemCode}`;
  // O revestimento de parede (13/12/2026) só entra quando declarado: a assinatura de quem não o tem é a de antes.
  const w = a.parede ? `;W:${a.parede.baseMm}-${a.parede.topoMm ?? 'teto'}@${assinaturaDasCamadas(a.parede.camadas)}` : '';
  return `P:${assinaturaDasCamadas(a.piso)};F:${a.forro ? `${a.forro.rebaixoMm}@${assinaturaDasCamadas(a.forro.camadas)}` : ''};R:${r}${w}`;
}

/** Os acabamentos que o AMBIENTE herda da etiqueta que o nomeia. */
export function acabamentosDoAmbiente(model: BlueprintModel, space: Space): AcabamentosDoAmbiente | undefined {
  if (!space.labelUid) return undefined;
  const etiqueta = (model.labels ?? []).find((l) => l.uid === space.labelUid);
  if (!etiqueta?.semPiso) return etiqueta?.acabamentos;
  // VAZIO (0.132.0): sem piso, forro nem rodapé — nem o derivado da política (`rodape: null` = "não tem"). O
  // revestimento das paredes do buraco fica: a parede existe.
  return { ...(etiqueta.acabamentos?.parede ? { parede: etiqueta.acabamentos.parede } : {}), rodape: null };
}

/** Os campos de acabamento que o ambiente vazio não tem — os que ligar `semPiso` apaga da etiqueta. */
export function acabamentosSemOPiso(a: AcabamentosDoAmbiente | undefined): AcabamentosDoAmbiente | undefined {
  return a?.parede ? { parede: a.parede } : undefined;
}

/**
 * CLASSIFICAÇÃO NBR 12721 DO AMBIENTE (0.100.0, 13/10/2026 — Fase 2 do plano
 * `docs/planos/2026-10-13-areas-nbr12721-na-planta.md`).
 *
 * É o que o desenho NÃO sabe dizer sozinho e os Quadros I, II e IV-B precisam:
 * se a área é coberta de padrão, coberta de padrão diferente ou descoberta, com
 * que coeficiente de equivalência, e — se for comum — como se divide.
 *
 * ─── O QUE NÃO MORA AQUI ───────────────────────────────────────────────────
 *
 * Privativo × comum não é campo: é ser ou não etiqueta de uma `Unidade`. A
 * área também não: é a do ambiente (desenhado) ou a do `AmbienteDeclarado`.
 * Guardar qualquer um dos dois aqui criaria um segundo dono do mesmo fato.
 *
 * Ausente = a classificar — estado legítimo e visível (a tela sugere a partir
 * do que a Planta já sabe: varanda, laje acima, unidade).
 */
export const COBERTURAS_NBR12721 = ['PADRAO', 'DIFERENTE', 'DESCOBERTA'] as const;
export type CoberturaNbr12721 = (typeof COBERTURAS_NBR12721)[number];
export const DIVISOES_NBR12721 = ['PROPORCIONAL', 'NAO_PROPORCIONAL'] as const;
export type DivisaoNbr12721 = (typeof DIVISOES_NBR12721)[number];
export const ESCOPOS_NBR12721 = ['GLOBAL', 'BLOCO'] as const;
export type EscopoNbr12721 = (typeof ESCOPOS_NBR12721)[number];

/** Coeficiente de equivalência: positivo e até este teto (folga de digitação, não regra da norma). */
export const MAX_COEFICIENTE_NBR12721 = 10;

export interface ClassificacaoNbr12721 {
  cobertura: CoberturaNbr12721;
  /** Obrigatório fora do padrão para calcular (pendência MOTOR_007); ausente = 1. */
  coeficiente?: number | null;
  /** Ambiente privativo: `ACESSORIA` = depósito/vaga DENTRO da unidade (Quadro IV-B, coluna c). Ausente = principal. */
  natureza?: 'ACESSORIA' | null;
  /** Só comum. Ausente num comum = pendência MOTOR_012. */
  divisao?: DivisaoNbr12721 | null;
  /** Só comum proporcional. Ausente = o padrão do estudo. */
  escopo?: EscopoNbr12721 | null;
}

/** A classificação válida e sem chaves vazias, ou `null` (= a classificar). Lança se inválida. */
export function classificacaoNbr12721Valida(c: ClassificacaoNbr12721 | null | undefined, onde: string): ClassificacaoNbr12721 | null {
  if (c == null) return null;
  if (!(COBERTURAS_NBR12721 as readonly string[]).includes(c.cobertura)) {
    throw new KernelError('BAD_NBR12721', `${onde}: cobertura desconhecida ${JSON.stringify(c.cobertura)}`);
  }
  if (c.coeficiente != null && !(Number.isFinite(c.coeficiente) && c.coeficiente > 0 && c.coeficiente <= MAX_COEFICIENTE_NBR12721)) {
    throw new KernelError('BAD_NBR12721', `${onde}: coeficiente fora de (0, ${MAX_COEFICIENTE_NBR12721}]: ${c.coeficiente}`);
  }
  if (c.natureza != null && c.natureza !== 'ACESSORIA') throw new KernelError('BAD_NBR12721', `${onde}: natureza desconhecida ${JSON.stringify(c.natureza)}`);
  if (c.divisao != null && !(DIVISOES_NBR12721 as readonly string[]).includes(c.divisao)) {
    throw new KernelError('BAD_NBR12721', `${onde}: divisão desconhecida ${JSON.stringify(c.divisao)}`);
  }
  if (c.escopo != null && !(ESCOPOS_NBR12721 as readonly string[]).includes(c.escopo)) {
    throw new KernelError('BAD_NBR12721', `${onde}: escopo desconhecido ${JSON.stringify(c.escopo)}`);
  }
  return {
    cobertura: c.cobertura,
    ...(c.coeficiente != null ? { coeficiente: c.coeficiente } : {}),
    ...(c.natureza ? { natureza: c.natureza } : {}),
    ...(c.divisao ? { divisao: c.divisao } : {}),
    ...(c.escopo ? { escopo: c.escopo } : {}),
  };
}

/** Nome do ambiente declarado: aparado, não vazio. */
export const MAX_NOME_DE_AMBIENTE_DECLARADO = 60;

/**
 * AMBIENTE DECLARADO (0.100.0) — área DIGITADA, sem geometria.
 *
 * Serve ao estudo sem desenho (projeto que veio de fora em DWG/PDF: o
 * Empreendimento vira estudo com áreas declaradas) e ao pavimento que ninguém
 * desenhou (o subsolo de um prédio cujo tipo foi desenhado). Entra nos Quadros
 * NBR 12721 como qualquer ambiente; não entra em quantitativo, IFC nem canvas —
 * não há contorno para isso.
 *
 * A unidade dona é dita AQUI (`unidadeUid`), não em `Unidade.etiquetaUids`:
 * aquela lista é de etiquetas, e a medição da unidade lê o desenho por ela.
 */
export interface AmbienteDeclarado {
  id: ObjectId;
  uid: ElementUid;
  levelId: ObjectId;
  nome: string;
  /** Área real em mm², inteiro positivo (1 m² = 1.000.000). */
  areaMm2: number;
  /** Unidade dona; ausente/`null` = comum (ou acessório, se uma unidade o vincular). */
  unidadeUid?: ElementUid | null;
  nbr12721?: ClassificacaoNbr12721;
}

export interface SpaceLabel {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  levelId: ObjectId;
  at: Point;
  name: string;
  /**
   * Ver `TIPOS_DE_AMBIENTE`. Omitido no canônico quando ausente. Com `uso`, é
   * SEMPRE `TIPO_NBR5410_DO_USO[uso]` (invariante) — derivado, não escolhido.
   */
  tipoDeAmbiente?: TipoDeAmbiente | null;
  /** O uso do cômodo (0.102.0) — ver `USOS_DO_AMBIENTE`. Ausente = só o tipo (desenho antigo) ou a classificar. */
  uso?: UsoDoAmbiente | null;
  /**
   * O USO DA ORGANIZAÇÃO (0.112.0) — o id da linha de `blueprint_usos_de_ambiente` ("Home office") que o cômodo
   * tem por cima de `uso`, o uso de base ("se comporta como Escritório"). Só existe junto com `uso`: as
   * disciplinas leem `uso`; este só dá o rótulo e a cor. Trocar o uso de base sem trazê-lo o derruba. Omitido no
   * canônico quando ausente.
   */
  usoDoCatalogo?: string;
  /** Piso, forro e rodapé (E7.2). Omitido no canônico quando ausente. */
  acabamentos?: AcabamentosDoAmbiente;
  /**
   * DEPARTAMENTO (21/09/2026, backlog P2 — P2.22): o setor a que o ambiente
   * pertence — "Social", "Íntimo", "Serviço", "Circulação", "Técnico"… Texto
   * livre normalizado (aparado, até `MAX_CHARS_DO_DEPARTAMENTO`), porque cada
   * programa tem os seus; a lista sugerida mora em `blueprintDepartamentos`.
   * Ausente/`null` = sem departamento. Omitido no canônico quando ausente.
   */
  departamento?: string | null;
  /** Classificação NBR 12721 (0.100.0). Ver `ClassificacaoNbr12721`. Omitida no canônico quando ausente. */
  nbr12721?: ClassificacaoNbr12721;
  /**
   * VAZIO — SEM PISO (0.132.0, 17/12/2026): o ambiente é um buraco (shaft, poço, pé-direito duplo). Continua ambiente,
   * com a área (o usuário precisa dela), mas sem piso, forro nem rodapé (`acabamentosDoAmbiente`), com a área à parte
   * da útil (`areaVazioM2`) e furando a laje do piso dele (`furosDosAmbientesSemPiso`). Só `true`; ausente = com piso.
   * Omitido no canônico quando ausente.
   */
  semPiso?: true;
  /**
   * PAREDES INTEIRAS (0.134.0, 18/12/2026): entre duas ÁREAS COMUNS a parede divide pelo eixo; o ambiente marcado fica
   * com ela inteira (o tracejado vai para a face do lado da outra) — a parede que "cria" o elevador, a escada, o shaft.
   * Decisão do usuário: quem marca é o usuário, o app não adivinha. Só entre áreas comuns: contra unidade quem fica com
   * a parede continua sendo a unidade; as duas marcadas = eixo. Só `true`; omitido no canônico quando ausente.
   */
  paredesInteiras?: true;
}

/**
 * Os seis elementos de ESTRUTURA que a planta sabe desenhar.
 *
 * São concreto — esqueleto —, não vedação. A distinção não é taxonomia: parede
 * vira alvenaria no orçamento, estrutura vira volume de concreto e área de
 * fôrma, que são itens de catálogo completamente diferentes. Desenhar pilar com
 * a ferramenta Parede poria a seção dele no orçamento como bloco cerâmico.
 */
export type StructuralKind =
  | 'PILAR'
  | 'VIGA'
  | 'LAJE'
  | 'ESTACA'
  | 'BLOCO_COROAMENTO'
  | 'VIGA_FUNDACAO';

/**
 * A forma geométrica de cada tipo. FONTE ÚNICA.
 *
 * Seis tipos, três formas — e é a FORMA que decide quantos pontos o gesto
 * coleta, como o volume é calculado e o que o painel de propriedades mostra.
 * Espalhar essa decisão em `switch (kind)` por canvas, quantitativo e painel
 * daria três lugares para esquecer o sétimo tipo. É a mesma razão de
 * `DIMENSAO_POR_TIPO` existir em `blueprintMedicoes.ts`.
 */
export const FORMA_ESTRUTURAL: Record<StructuralKind, 'PONTO' | 'LINHA' | 'AREA'> = {
  PILAR: 'PONTO',
  ESTACA: 'PONTO',
  BLOCO_COROAMENTO: 'PONTO',
  VIGA: 'LINHA',
  VIGA_FUNDACAO: 'LINHA',
  LAJE: 'AREA',
};

/**
 * Como cada tipo se chama na tela. FONTE ÚNICA.
 *
 * Existe pela lição de `nomeDoTipoDeAbertura`: o rótulo escrito à mão em cada
 * tela é o que faz um tipo novo aparecer com o nome do antigo em metade delas.
 */
export function nomeDoTipoEstrutural(kind: StructuralKind): string {
  if (kind === 'PILAR') return 'Pilar';
  if (kind === 'VIGA') return 'Viga';
  if (kind === 'LAJE') return 'Laje';
  if (kind === 'ESTACA') return 'Estaca';
  if (kind === 'BLOCO_COROAMENTO') return 'Bloco de coroamento';
  return 'Viga de fundação';
}

/**
 * A letra com que a prancha costuma numerar cada tipo: P1, V3, L2, E5, B2.
 *
 * FONTE ÚNICA, pela mesma razão de `nomeDoTipoEstrutural`. Nasceu de uma
 * divergência real vista em tela em 30/08/2026: a barra sugeria "L1" para a
 * laje e o painel lateral sugeria "P1" para a mesma peça, porque cada um tinha
 * o seu ternário. Duas sugestões diferentes para o mesmo campo ensinam a
 * ignorar as duas.
 */
export function prefixoDeRotulo(kind: StructuralKind): string {
  if (kind === 'VIGA' || kind === 'VIGA_FUNDACAO') return 'V';
  if (kind === 'LAJE') return 'L';
  if (kind === 'ESTACA') return 'E';
  if (kind === 'BLOCO_COROAMENTO') return 'B';
  return 'P';
}

/** Quantos vértices a forma exige. `AREA` é mínimo, as outras são exatas. */
export function pontosEsperados(kind: StructuralKind): number {
  const forma = FORMA_ESTRUTURAL[kind];
  return forma === 'PONTO' ? 1 : forma === 'LINHA' ? 2 : 3;
}

/**
 * Elemento estrutural de concreto.
 *
 * ─── UMA FAMÍLIA, SEIS TIPOS ────────────────────────────────────────────────
 *
 * Seis interfaces separadas — `Column`, `Beam`, `Slab`… — multiplicariam por
 * seis o `cloneModel`, os invariantes, a emissão canônica e o `CHECK` do banco
 * por uma diferença que é de SEÇÃO, não de estrutura de dados. `Opening` já é
 * uma família com quatro `kind` pelo mesmo motivo.
 *
 * ─── O QUE CADA MEDIDA SIGNIFICA, POR FORMA ─────────────────────────────────
 *
 *   PONTO (pilar, estaca, bloco): `pontos` tem o CENTRO. A seção em planta é
 *     `larguraMm × profundidadeMm`, girada de `rotacaoDeg`; circular, é o
 *     diâmetro `larguraMm`. `alturaMm` é a extensão VERTICAL — pé-direito do
 *     pilar, profundidade da estaca, altura do bloco.
 *
 *   LINHA (viga, viga de fundação): `pontos` tem o EIXO, como a parede.
 *     `larguraMm` é a base da seção (b) e `alturaMm` é a altura dela (h).
 *     `profundidadeMm` não se aplica — o comprimento sai do próprio eixo.
 *
 *   AREA (laje): `pontos` é o anel, sem repetir o primeiro vértice no fim.
 *     `alturaMm` é a ESPESSURA. `larguraMm` e `profundidadeMm` não se aplicam.
 *
 * ─── `baseMm` É O QUE PÕE A FUNDAÇÃO ABAIXO DO PISO ─────────────────────────
 *
 * Cota da face INFERIOR, relativa ao piso do pavimento. Negativa em estaca,
 * bloco e viga de fundação. É o que permite os três conviverem no mesmo nível
 * que o pilar, em vez de exigir um pavimento "Fundação" só para eles — e é o
 * que o 3D lê para empilhar as peças na altura certa.
 */
/** A seção do pilar numa cópia do tipo. `dx`/`dy`: o centro dela em relação ao do pilar do tipo, em mm de planta. */
export interface SecaoNoAndar {
  levelId: ObjectId;
  larguraMm: number;
  profundidadeMm: number;
  dx: number;
  dy: number;
}

export interface Structural {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /** Parâmetros personalizados — ver `assertParametros`. Ausente = nenhum. */
  parametros?: Parametros;
  levelId: ObjectId;
  kind: StructuralKind;
  /** Vértices em mm inteiro. Cardinalidade governada por `FORMA_ESTRUTURAL`. */
  pontos: Point[];
  larguraMm: number;
  profundidadeMm: number;
  alturaMm: number;
  baseMm: number;
  /** Seção redonda: `larguraMm` é o diâmetro e `profundidadeMm` é ignorada. */
  circular: boolean;
  /**
   * Seção em T (mesa + alma) — a viga faixa/nervurada de todo projeto de
   * concreto. Ausente = seção cheia, como sempre foi.
   *
   * ─── O QUE NÃO MUDA DE SIGNIFICADO ──────────────────────────────────────
   *
   * `larguraMm` continua sendo a largura em PLANTA, que numa T é a da MESA — a
   * parte mais larga, e o que a peça de fato ocupa. `alturaMm` continua sendo a
   * altura total. Só os dois números que faltavam entram aqui.
   *
   * Foi de propósito: redefinir `larguraMm` como "largura da alma" quando há
   * seção T faria o mesmo campo significar coisas diferentes conforme outro
   * campo — e todo lugar que já lê largura passaria a estar sutilmente errado.
   *
   * ─── A MESA FICA EM CIMA ────────────────────────────────────────────────
   *
   * Viga T invertida existe, mas nenhuma das 219 vigas T dos modelos reais
   * medidos em 06/09/2026 é uma. Um campo `invertida` que nada exercita é um
   * caminho que ninguém percorre e ninguém confere; entra no dia em que chegar
   * o arquivo que o exige.
   */
  secaoT?: { mesaAlturaMm: number; almaLarguraMm: number };
  /** Giro da seção em planta, em graus inteiros. Só `PONTO` usa. */
  rotacaoDeg: number;
  /**
   * SEÇÃO POR ANDAR (0.138.0): só no PILAR do pavimento TIPO — a seção de cada cópia que sai diferente da dele. Ausente =
   * todas iguais ao tipo. A cópia nunca a tem. Ver `pilarPorAndar.ts`.
   */
  porAndar?: SecaoNoAndar[];
  /**
   * Como o projeto estrutural chama a peça: "P1", "V3", "L2".
   *
   * Texto livre, e não um contador automático, porque a numeração vem da
   * prancha do calculista — inventar "P7" para uma peça que a prancha chama de
   * "P12" faria a planta e o projeto discordarem justamente onde alguém vai
   * conferir. `null` = sem rótulo.
   */
  rotulo?: string | null;
  /**
   * Esta peça CEDE o volume que divide com outro componente?
   *
   * O inverso do campo homônimo da parede, e existe porque a escolha é do
   * usuário: às vezes o que se quer é a alvenaria cheia e o concreto abatido —
   * um pilar de canto que o construtor vai executar depois da alvenaria, por
   * exemplo. Ausente/`false` = a peça é medida cheia.
   */
  cedeSobreposicao?: boolean;
  /** Fase de reforma (E10.2). Ausente = NOVO. */
  fase?: FaseDeReforma;
  /** ETAPAS (0.57.0): em que etapa a peça nasce / é demolida. Ausente = fora da linha do tempo. */
  etapaId?: ObjectId | null;
  demolidaEmEtapaId?: ObjectId | null;
  /**
   * CAMADAS DA LAJE (0.91.0, E1.2 da climatização): só em `kind: 'LAJE'`, de
   * CIMA para baixo (impermeabilização, isolamento, concreto…). Mesma razão e
   * mesma regra das camadas da cobertura; pilar, viga e fundação não as têm.
   */
  camadas?: CamadaParede[];
  /** MODELO (13/12/2026): o nome do modelo da tela Modelos › Estrutura. Ausente = sem modelo. */
  modelo?: string;
  /**
   * MATERIAL DA PEÇA (13/12/2026): o código do material do pilar, da viga ou da fundação na biblioteca ("concreto fck
   * 30") e a descrição em cache — a laje usa as camadas. Ausentes = o de-para de sempre decide o orçamento.
   */
  itemCode?: string;
  descricao?: string;
}

/**
 * A pegada da peça EM PLANTA, como polígono fechado.
 *
 * FONTE ÚNICA das três formas. O canvas precisa dela para desenhar e para o
 * acerto do cursor, o quantitativo para a área da laje, o 3D para a extrusão —
 * e as três reimplementariam a mesma trigonometria de seção girada, cada uma
 * com o seu jeito de errar o sinal do seno.
 *
 * ⚠️ Numa peça CIRCULAR o que sai daqui é o QUADRADO que a envolve, não o
 * círculo: polígono é o contrato desta função. Quem desenha e quem calcula
 * volume consultam `circular` e tratam o caso redondo por fora — aproximar o
 * círculo por polígono aqui poria erro de discretização dentro do volume de
 * concreto, que é justamente o número que se compra.
 */
export function contornoEmPlanta(s: Structural): Point[] {
  const forma = FORMA_ESTRUTURAL[s.kind];
  if (forma === 'AREA') return s.pontos.map((p) => ({ ...p }));
  if (forma === 'LINHA') return cantosDaParede(s.pontos[0], s.pontos[1], s.larguraMm);

  const c = s.pontos[0];
  // Circular: `larguraMm` é o diâmetro nos DOIS eixos, e `profundidadeMm` não
  // é lida — é o que faz uma estaca redonda não depender de um campo que o
  // painel dela nem mostra.
  const meiaL = s.larguraMm / 2;
  const meiaP = (s.circular ? s.larguraMm : s.profundidadeMm) / 2;
  const rad = (s.rotacaoDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sen = Math.sin(rad);

  return [
    { dx: -meiaL, dy: -meiaP },
    { dx: meiaL, dy: -meiaP },
    { dx: meiaL, dy: meiaP },
    { dx: -meiaL, dy: meiaP },
  ].map(({ dx, dy }) => ({
    x: roundToMm(c.x + dx * cos - dy * sen),
    y: roundToMm(c.y + dx * sen + dy * cos),
  }));
}

/**
 * Os pontos em que outra geometria se CONECTA a uma peça estrutural.
 *
 * ─── POR QUE O EIXO NÃO BASTA ───────────────────────────────────────────────
 *
 * Pedido do usuário (31/08/2026), com print de uma viga selecionada: *"os
 * pontos de conexão para os componentes estruturais são apenas no eixo. deve
 * ser também nos cantos"*.
 *
 * É exatamente a lacuna que a PAREDE já tinha resolvido, e pelo mesmo motivo:
 * a ponta do eixo fica no MEIO da espessura, onde não há nada desenhado. Quem
 * está copiando uma prancha aponta o canto que enxerga na tela — o encontro da
 * face da viga com a face do pilar —, e ali não havia ponto nenhum para o ímã
 * pegar. Ver o cabeçalho de `capturar` em `BlueprintCanvas`, que descreve a
 * mesma história do lado da alvenaria.
 *
 * ─── AS DUAS FAMÍLIAS SAEM SEPARADAS ────────────────────────────────────────
 *
 * `eixo` e `cantos` voltam em campos distintos porque quem captura precisa
 * escolher entre eles conforme o que está desenhando (o `preferirCanto` do
 * canvas): desenhando pelo eixo, o eixo ganha; desenhando pela face, o canto
 * ganha. Fundidos numa lista só, o ímã puxaria para um tipo de ponto diferente
 * do que o traçado está produzindo.
 *
 * ⚠️ Peça CIRCULAR não tem canto — e o quadrado envolvente que
 * `contornoEmPlanta` devolve para ela **não** entra aqui: o vértice desse
 * quadrado fica a 60 mm fora do concreto numa estaca ⌀300, e encaixar ali seria
 * conectar a peça a um ponto onde não há peça. É o mesmo corte que
 * `estruturaSob` faz para o acerto do cursor.
 *
 * ⚠️ Na LAJE os dois conjuntos coincidem (o contorno É o eixo dela), então
 * `cantos` volta vazio para não oferecer o mesmo ponto duas vezes.
 */
export function pontosDeConexaoEstrutural(s: Structural): { eixo: Point[]; cantos: Point[] } {
  const forma = FORMA_ESTRUTURAL[s.kind];
  const eixo = s.pontos.map((p) => ({ ...p }));
  if (forma === 'AREA') return { eixo, cantos: [] };
  if (forma === 'PONTO' && s.circular) return { eixo, cantos: [] };
  return { eixo, cantos: contornoEmPlanta(s) };
}

/**
 * Uma ÁGUA de telhado — um plano inclinado de cobertura.
 *
 * "Água" é o termo de obra e não tem equivalente curto em inglês ("roof plane"
 * descreve, não nomeia). A família no modelo chama-se `roofs`, como as demais
 * chaves, mas o TIPO carrega o nome que o projetista usa — a mesma escolha de
 * `CamadaParede`.
 *
 * ─── UMA ÁGUA, UM ELEMENTO ──────────────────────────────────────────────────
 *
 * Um telhado de duas águas são DOIS elementos que compartilham a cumeeira; um
 * de quatro, quatro. Não há entidade "telhado" agrupando-os, e a ausência é
 * deliberada: agrupar exigiria decidir o que fazer quando as águas não fecham
 * entre si, e o desenho é a resposta certa para isso — quem olha a planta vê.
 * O IFC agrega por PAVIMENTO na hora de exportar, que é onde o agrupamento
 * significa alguma coisa para quem recebe.
 *
 * ─── NÃO PARTICIPA DO ARRANJO PLANAR ────────────────────────────────────────
 *
 * Como a estrutura (decisão de 30/08/2026): uma água sobre a sala não parte o
 * ambiente nem desconta área de piso. Telhado é cobertura, não divisória.
 *
 * ─── PLATIBANDA NÃO ENTRA AQUI ──────────────────────────────────────────────
 *
 * Platibanda é uma PAREDE mais alta que o pé-direito, e a `Wall` já faz isso.
 * Um tipo próprio para ela poria a mesma alvenaria em duas linhas do orçamento.
 *
 * A geometria (cota, área real, normal do plano) vive em `telhado.ts` — aqui
 * ficam só os campos que o payload canônico persiste.
 */
export interface Agua {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /** Parâmetros personalizados — ver `assertParametros`. Ausente = nenhum. */
  parametros?: Parametros;
  levelId: ObjectId;
  /**
   * Contorno em PLANTA, em mm inteiro, no mínimo 3 vértices.
   *
   * Inclui o BEIRAL: o polígono é onde o telhado de fato está, não onde a
   * parede está. Guardar o contorno da parede mais um "avanço de beiral" faria
   * a mesma pergunta duas vezes (o desenho e o campo), e as duas respostas
   * divergiriam no primeiro arraste de vértice.
   */
  pontos: Point[];
  /**
   * Qual lado é o BEIRAL — o lado BAIXO, por onde a água escorre. O lado `i`
   * vai de `pontos[i]` a `pontos[(i+1) % n]`.
   *
   * É um ÍNDICE DE LADO, e não um vetor de direção de caimento: lado é o que o
   * usuário aponta na tela, e um vetor livre permitiria gravar um caimento que
   * não corresponde a nenhum lado do polígono desenhado.
   */
  beiralIndex: number;
  /**
   * Inclinação em POR CENTO — "telhado 30%", como a obra fala.
   *
   * Graus é DERIVADO (`medirAgua`), nunca gravado: dois campos para a mesma
   * grandeza divergem no primeiro arredondamento, e aí não há como saber qual
   * dos dois o telhado tem. `0` é legítimo — laje impermeabilizada.
   */
  inclinacaoPct: number;
  /** Cota da linha do BEIRAL, relativa ao piso do pavimento, em mm. */
  baseMm: number;
  /** Espessura do pacote de cobertura (telha + trama), em mm. */
  espessuraMm: number;
  /**
   * COBERTURA POR EXTRUSÃO (0.49.0, backlog P2 — P2.13): esta água nasceu de um
   * perfil extrudado ao longo do eixo A→B em planta. Ausente = água desenhada
   * à mão. É AGRUPAMENTO ("selecionar a cobertura"), não geometria: as águas
   * do mesmo gesto têm o mesmo eixo no mesmo pavimento. Mover um vértice da
   * água tira o metadado — ela deixou de ser a faixa que a extrusão fez.
   */
  extrusao?: { a: Point; b: Point };
  /**
   * CAMADAS DA COBERTURA (0.91.0, E1.2 da climatização): a composição do
   * pacote, de CIMA para baixo (telha, manta, isolamento, laje…). É o que dá o
   * U da cobertura para a carga térmica. Ausente = não declarada (U não
   * avaliado); omitida no canônico quando ausente. A soma NÃO precisa bater com
   * `espessuraMm`: a espessura é geometria do sólido, as camadas são a
   * composição térmica — acoplar as duas faria o desenho recusar a telha de
   * 2 cm sobre uma água de 10 cm.
   */
  camadas?: CamadaParede[];
  /** MODELO (13/12/2026): o nome do modelo de cobertura (tela Modelos › Coberturas). Ausente = sem modelo. */
  modelo?: string;
}

/**
 * Uma LINHA DE CORTE — o plano vertical por onde a edificação é seccionada.
 *
 * ─── POR QUE ELA MORA NO PAYLOAD, E A ELEVAÇÃO NÃO ──────────────────────────
 *
 * A direção de uma elevação é DERIVADA (a divisa marcada como frente, ou os
 * eixos fixos). Onde CORTAR é escolha, e escolha do usuário é conteúdo.
 *
 * O motivo decisivo, porém, é o SNAPSHOT: ele é imutável e reprodutível. Uma
 * linha de corte guardada fora do payload faria "o corte AA da versão 3" mudar
 * de lugar assim que alguém movesse a linha hoje — o desenho publicado deixaria
 * de ser o desenho publicado. É a mesma razão que pôs a escritura do lote
 * dentro do canônico, e não numa tabela ao lado.
 *
 * ─── UM SEGMENTO RETO ───────────────────────────────────────────────────────
 *
 * Corte em DESVIO (atravessa a porta aqui, dá um passo, pega a janela ali) fica
 * de fora: desdobrar os trechos num desenho só é ambíguo — não há resposta
 * única para onde o degrau aparece —, e um desdobramento errado produz um corte
 * PLAUSÍVEL. Um segmento cobre o estudo preliminar, que é o escopo do módulo.
 *
 * ─── O PLANO É INFINITO; O SEGMENTO É A MARCA ───────────────────────────────
 *
 * `a` e `b` desenham em planta a marca com as setas e a letra. A classificação
 * do que é cortado usa o plano INFINITO que passa por eles — é o que "corte"
 * significa, e é a regra que não depende de o usuário ter esticado a linha até
 * o fim da casa.
 */
/**
 * EIXO (linha de referência da malha — "A, B, C" / "1, 2, 3") (18/09/2026,
 * roadmap E1.4: *"Eixos/grids — P0; planos de referência — P1"*).
 *
 * ─── UMA LINHA NOMEADA, DE TODO O PROJETO ───────────────────────────────────
 *
 * Sem pavimento, como o corte: o eixo A é o mesmo do térreo ao último andar —
 * é isso que faz o pilar continuar na vertical. Não participa do arranjo
 * planar nem do quantitativo: é REFERÊNCIA, não construção. O que ele dá:
 * encaixe (o ímã puxa para a linha e para os cruzamentos), pilares
 * automáticos nos cruzamentos e, com as restrições (E1.4b), "esta parede
 * está sobre o eixo B".
 *
 * `nome` é o que a prancha escreve na bolha das pontas. Convenção sugerida
 * pelo comando (desde 07/10/2026, a da planta de referência do usuário): VERTICAL ganha letra, HORIZONTAL ganha
 * número — palpite de
 * rótulo, o usuário troca. Dois eixos com o mesmo nome não quebram nada.
 *
 * Planos e linhas de referência (P1 do roadmap) são eixos sem nome: o mesmo
 * tipo, `nome: ''` — a bolha não sai, o encaixe sim.
 */
export interface Eixo {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /** Até 8 caracteres. Vazio = linha de referência sem bolha. */
  nome: string;
  a: Point;
  b: Point;
}

/**
 * RESTRIÇÃO (18/09/2026, roadmap E1.4b: *"Restrições geométricas — P0;
 * travamento de dimensões — P1"*).
 *
 * ─── ACUSA, NÃO TRAVA ───────────────────────────────────────────────────────
 *
 * A restrição é a INTENÇÃO declarada ("esta parede fica sobre o eixo B", "esta
 * parede tem 4,00 m"). O kernel NÃO a impõe no arraste: um solver escondido
 * que "corrige" o gesto é o que faz o usuário brigar com o desenho. O que
 * existe é a CONFERÊNCIA derivada (`utils/blueprintRestricoes.ts`): a lista
 * do que está violado, com o desvio medido, e um "Ajustar" que emite o
 * comando corretivo — visível, um Ctrl+Z. É a mesma postura de
 * `pontasPresasAsPecas`: mantém o gesto e mostra a consequência.
 *
 * As referências são por `uid` (identidade que sobrevive à publicação e ao
 * `SplitWall`, que herda o uid no primeiro fragmento). Restrição cujo alvo ou
 * referência deixou de existir some sozinha ao fim do comando
 * (`limparRestricoesOrfas`) — não há restrição pendurada no ar.
 *
 * Tipos e o que cada um pede:
 * - ALINHADO_A_EIXO: alvo parede/viga/pilar, referência eixo. O eixo da peça
 *   sobre a reta do eixo (paralela e a 0 mm).
 * - DISTANCIA_AO_EIXO: alvo parede/viga, referência eixo, `valorMm` — a
 *   distância do eixo da peça à reta do eixo (paralela).
 * - TRAVA_COMPRIMENTO: alvo parede/viga, `valorMm`.
 * - IGUAL_COMPRIMENTO: alvo parede/viga, referência parede/viga.
 * - PARALELO: alvo parede/viga, referência eixo/parede/viga.
 */
export type TipoDeRestricao = 'ALINHADO_A_EIXO' | 'DISTANCIA_AO_EIXO' | 'TRAVA_COMPRIMENTO' | 'IGUAL_COMPRIMENTO' | 'PARALELO';
export const TIPOS_DE_RESTRICAO: readonly TipoDeRestricao[] = ['ALINHADO_A_EIXO', 'DISTANCIA_AO_EIXO', 'TRAVA_COMPRIMENTO', 'IGUAL_COMPRIMENTO', 'PARALELO'];
export type FamiliaRestringivel = 'wall' | 'structural' | 'eixo';

export interface Restricao {
  id: ObjectId;
  uid: ElementUid;
  tipo: TipoDeRestricao;
  alvo: { familia: 'wall' | 'structural'; uid: ElementUid };
  /** Ausente em TRAVA_COMPRIMENTO. */
  referencia?: { familia: FamiliaRestringivel; uid: ElementUid };
  /** mm inteiro; obrigatório em DISTANCIA_AO_EIXO e TRAVA_COMPRIMENTO. */
  valorMm?: number;
}

/** O que cada tipo exige — a invariante e o comando leem daqui. */
export const EXIGENCIAS_DA_RESTRICAO: Record<TipoDeRestricao, { referencia: FamiliaRestringivel[] | null; valor: boolean }> = {
  ALINHADO_A_EIXO: { referencia: ['eixo'], valor: false },
  DISTANCIA_AO_EIXO: { referencia: ['eixo'], valor: true },
  TRAVA_COMPRIMENTO: { referencia: null, valor: true },
  IGUAL_COMPRIMENTO: { referencia: ['wall', 'structural'], valor: false },
  PARALELO: { referencia: ['eixo', 'wall', 'structural'], valor: false },
};

/**
 * UNIDADE (18/09/2026, roadmap E2.2: *"a unidade como objeto"*).
 *
 * ─── COMPOSIÇÃO POR ETIQUETA, NÃO POR AMBIENTE ──────────────────────────────
 *
 * O ambiente é DERIVADO (ids novos a cada parede movida); quem tem identidade
 * é a ETIQUETA que o nomeia (`SpaceLabel.uid`, religada por conter o ponto).
 * A unidade é, então, um conjunto de etiquetas: o apartamento 101 é "Sala,
 * Suíte, Banho, Cozinha" — e continua sendo depois de qualquer edição. Uma
 * etiqueta pertence a NO MÁXIMO uma unidade (invariante); atribuir a outra
 * transfere.
 *
 * O polígono, a área privativa (ambientes pelo eixo + a metade de fora das
 * paredes externas e de área comum; só a parede geminada com outra unidade
 * fica pela metade, porque o anel do ambiente corre no EIXO), a área comum e a fração ideal são
 * DERIVADOS em `utils/blueprintUnidades.ts` — nada disso mora aqui, para a
 * unidade não ficar desatualizada em relação ao desenho.
 *
 * Uma unidade pode atravessar pavimentos (duplex): as etiquetas dizem onde.
 * Unidade sem etiqueta é estado legítimo e visível (importada do Planta AI,
 * ainda por compor).
 */
export interface Unidade {
  id: ObjectId;
  uid: ElementUid;
  /** "101", "Casa 3", "Loja 2" — único no estudo, até 16 caracteres. */
  numero: string;
  /** "2 dorm.", "Studio", "Cobertura" — texto livre, até 40 caracteres. */
  tipologia?: string | null;
  /** Unidade adaptada (NBR 9050). */
  pcd: boolean;
  /** uids das etiquetas dos ambientes que a compõem. */
  etiquetaUids: ElementUid[];
  /**
   * ACESSÓRIOS VINCULADOS (0.100.0): vaga, depósito ou área que pertence à
   * unidade sem estar dentro dela — o "linked_accessory" da NBR 12721. O `uid`
   * é de uma `Vaga`, de uma etiqueta (`SpaceLabel`) ou de um
   * `AmbienteDeclarado`. Ausente = nenhum. Ver `AcessorioDaUnidade`.
   */
  acessorios?: AcessorioDaUnidade[];
}

export interface AcessorioDaUnidade {
  uid: ElementUid;
  /** Soma na área privativa acessória do Quadro IV-B (coluna c). */
  afetaPrivativa: boolean;
  /** Entra no Quadro II e no coeficiente de proporcionalidade. */
  afetaCoeficiente: boolean;
  /**
   * (0.101.0) uid do pavimento COPIADO: o acessório é da unidade DERIVADA
   * daquele andar (a "501" da "101"), não da origem. A unidade do andar copiado
   * não existe no kernel — é derivada (`utils/blueprintUnidadesDoPredio.ts`) —,
   * então o vínculo mora na origem com o andar dito aqui. Ausente = da própria
   * unidade.
   */
  levelUid?: ElementUid;
}

/**
 * GRUPO COM ORIGEM (19/09/2026, roadmap E2.3: *"editar a origem propaga às
 * instâncias; Repetir unidade = criar grupo e instanciar espelhada/rotacionada"*).
 *
 * ─── A MESMA DISCIPLINA DO PAVIMENTO TIPO, EM PLANTA ────────────────────────
 *
 * A ORIGEM é um conjunto de peças que já existem (paredes — com as aberturas
 * que hospedam —, estrutura e etiquetas de ambiente), todas do mesmo
 * pavimento. Cada INSTÂNCIA é uma transformação rígida em planta — espelho
 * e/ou giro de 90° em torno do `pivo`, depois translação — e as cópias são
 * MATERIALIZADAS no modelo ao fim de todo comando (`sincronizarGrupos`), com
 * uid determinístico por (instância, peça de origem): a cópia que já existe
 * é atualizada com o MESMO id, a nova nasce, a órfã some. Por isso canvas,
 * quantitativos, IFC e unidades não sabem de grupo: veem paredes.
 *
 * Editar uma cópia é recusado (`GROUP_INSTANCE`): edita-se a origem, e
 * propaga. Desagrupar deixa as cópias como peças livres.
 *
 * Instância em pavimento CÓPIA (E2.1) é recusada — o pavimento cópia já é
 * re-derivado do tipo; instanciar lá seria duas fontes para o mesmo lugar.
 * Peça de origem não pode ser cópia de instância (sem corrente).
 *
 * "Unidade tipo" = grupo (as paredes) + unidade (as etiquetas): ao instanciar
 * com `unidade`, a etiqueta copiada já nasce numa unidade nova.
 */
export type EspelhoDoGrupo = 'NENHUM' | 'X' | 'Y';
export const ESPELHOS_DO_GRUPO: readonly EspelhoDoGrupo[] = ['NENHUM', 'X', 'Y'];
export type RotacaoDoGrupo = 0 | 90 | 180 | 270;
export const ROTACOES_DO_GRUPO: readonly RotacaoDoGrupo[] = [0, 90, 180, 270];

export interface InstanciaDeGrupo {
  /** Identidade da instância; os uids das cópias derivam dela. */
  uid: ElementUid;
  /** Pavimento onde a instância vive (o da origem, por padrão). */
  levelId: ObjectId;
  /** Aplicada por último, em mm inteiros. */
  translacao: Point;
  /** Giro anti-horário em torno do `pivo`, depois do espelho. */
  rotacaoGraus: RotacaoDoGrupo;
  /** `X` reflete em torno da reta vertical pelo pivô (x' = 2·px − x); `Y`, da horizontal. */
  espelho: EspelhoDoGrupo;
}

export interface Grupo {
  id: ObjectId;
  uid: ElementUid;
  /** Até 40 caracteres. */
  nome: string;
  /** Pavimento da origem. */
  levelId: ObjectId;
  /** Ponto fixo do espelho e do giro, em mm inteiros. */
  pivo: Point;
  origem: {
    walls: ElementUid[];
    structures: ElementUid[];
    labels: ElementUid[];
  };
  instancias: InstanciaDeGrupo[];
}

export const MAX_NOME_DE_GRUPO = 40;

export const MAX_NUMERO_DE_UNIDADE = 16;
export const MAX_TIPOLOGIA_DE_UNIDADE = 40;

export interface Corte {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /**
   * O corte é do DESENHO, não de um pavimento: o plano atravessa a edificação
   * inteira, e a vista empilha os pavimentos como a elevação faz. Por isso não
   * há `levelId` aqui — e por isso `RemoveLevel` não leva corte nenhum junto.
   */
  a: Point;
  b: Point;
  /**
   * De que lado de `a → b` está quem OLHA.
   *
   * Campo explícito, e não a ordem dos pontos: inverter a vista trocando `a` e
   * `b` espelharia o desenho da esquerda para a direita junto, e o usuário que
   * queria só virar a vista veria a fachada trocar de mão. Com o campo, o botão
   * "inverter" troca só o lado.
   *
   * `ESQUERDA` = a normal esquerda de `a → b`, que é a convenção em que o eixo
   * horizontal do desenho cai exatamente sobre `a → b`.
   */
  olharPara: 'ESQUERDA' | 'DIREITA';
  /**
   * A letra da marca: "A", "B". Texto livre, como o rótulo da peça estrutural —
   * a numeração vem da prancha, e inventar "C" para o corte que o projeto chama
   * de "BB" faria os dois discordarem onde alguém vai conferir.
   */
  rotulo: string;
}

/**
 * ESCADA ou RAMPA — um percurso em planta que vence um desnível.
 *
 * ─── POR QUE UMA FAMÍLIA SÓ ─────────────────────────────────────────────────
 *
 * As duas são a MESMA coisa geométrica: um caminho de largura constante que
 * sobe de um piso ao outro. Diferem em como a superfície é resolvida (degraus
 * ou plano contínuo), no que se confere (espelho ou inclinação) e na entidade
 * IFC. Isso cabe num campo.
 *
 * Duas famílias duplicariam o percurso, o acerto do cursor, o painel, as quatro
 * vistas e as cinco exportações para render uma diferença de uma linha. É o
 * mesmo argumento que fez `Agua.inclinacaoPct = 0` ser um caso legítimo (laje
 * impermeabilizada) em vez de nascer uma família "laje plana".
 *
 * ─── O NÚMERO DE DEGRAUS É DERIVADO ─────────────────────────────────────────
 *
 * O que se grava é o ALVO de espelho; o número de degraus e o espelho REAL saem
 * do desnível, em `medirEscada`. Gravar os dois como campos independentes é o
 * erro que `Agua` já documenta ("graus é DERIVADO, nunca gravado") — só que
 * aqui a consequência é pior que um arredondamento: espelho e contagem que não
 * multiplicam o desnível produzem uma escada que CHEGA ABAIXO DO PISO, e o
 * desenho não denuncia, porque os degraus aparecem todos.
 *
 * ─── O DESNÍVEL VEM DO PAVIMENTO DE CIMA ────────────────────────────────────
 *
 * E não do pé-direito deste. A escada tem de CHEGAR ao piso de cima; medir pelo
 * pé-direito daria certo só enquanto os dois números coincidissem. Consequência
 * aceita: acrescentar um pavimento depois muda o número de degraus da escada
 * que já existe — o que é o correto, e o painel diz em palavras qual desnível
 * está sendo vencido e até onde.
 */
export type TipoCirculacao = 'ESCADA' | 'RAMPA';

/**
 * INCÊNDIO (0.84.0, E6.2): a PROTEÇÃO da escada de emergência — não
 * enclausurada (NE), enclausurada protegida (EP), à prova de fumaça (PF) ou
 * pressurizada. Em ordem crescente de proteção: a que se exige pela altura
 * (`blueprintSaidasIncendio`) é atendida pela mesma ou por uma acima. Ausente =
 * não declarada (a conferência diz).
 */
export const PROTECOES_DE_ESCADA = ['NE', 'EP', 'PF', 'PRESSURIZADA'] as const;
export type ProtecaoDaEscada = (typeof PROTECOES_DE_ESCADA)[number];

/**
 * INCÊNDIO (0.84.0, E6.2): as marcas de emergência de uma porta — SAÍDA de
 * emergência, CORTA_FOGO (PCF) e ANTIPÂNICO (barra). Lista sem repetição, na
 * ordem de `MARCAS_DE_EMERGENCIA`; ausente = nenhuma (nunca lista vazia).
 */
export const MARCAS_DE_EMERGENCIA = ['SAIDA', 'CORTA_FOGO', 'ANTIPANICO'] as const;
export type MarcaDeEmergencia = (typeof MARCAS_DE_EMERGENCIA)[number];

export interface Escada {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /** Parâmetros personalizados — ver `assertParametros`. Ausente = nenhum. */
  parametros?: Parametros;
  /** O pavimento de PARTIDA. Removê-lo leva a escada junto. */
  levelId: ObjectId;
  tipo: TipoCirculacao;
  /**
   * O EIXO do percurso, em mm inteiro, no mínimo 2 vértices.
   *
   * 2 pontos = lance reto; 3 = um patamar em L; 4 = U. A FORMA não é campo: ela
   * é lida da contagem, como `FORMA_ESTRUTURAL` faz com pilar/viga/laje. Um
   * campo `forma` ao lado do desenho seria a mesma pergunta feita duas vezes, e
   * as duas respostas divergiriam no primeiro arraste de vértice — o argumento
   * que `Agua.pontos` já carrega sobre o beiral.
   *
   * Fora do escopo: curva, leque e caracol. Nesses o degrau deixa de ser
   * retângulo, e um degrau em leque desenhado como retângulo é um desenho
   * plausível e errado.
   */
  pontos: Point[];
  larguraMm: number;
  /**
   * O espelho que se QUER, em mm. O real sai do desnível (`medirEscada`).
   *
   * 175 mm é o padrão da casa brasileira. Na rampa este campo é ignorado — ela
   * não tem degrau —, e continua aqui em vez de virar um campo opcional porque
   * alternar o tipo de ida e volta não pode apagar o que o usuário ajustou.
   */
  alvoEspelhoMm: number;
  /**
   * Como o projeto chama a peça: "E1", "Rampa de acesso". Texto livre, pela
   * mesma razão do rótulo da peça estrutural. `null` = sem rótulo.
   */
  rotulo?: string | null;
  /**
   * ESCADA MULTIANDARES (19/09/2026, E2.4): o pavimento de CHEGADA, quando não
   * é o imediatamente acima. Tem de estar acima do de partida. Ausente/null =
   * o próximo acima (o comportamento de sempre); o desnível é a diferença de
   * cota e a escada fura toda laje entre os dois.
   */
  ateLevelId?: ObjectId | null;
  /** MODELO (0.120.0, frente 3c): o nome do modelo do cadastro, como no guarda-corpo. Ausente = sem modelo. */
  modelo?: string;
  /** MATERIAL POR PARTE (0.121.0): o código do material do degrau e do espelho. A rampa guarda o espelho e o ignora. */
  materiais?: MateriaisDaPeca<ParteDaEscada>;
  /** INCÊNDIO (0.84.0): a proteção da escada de emergência. Ver `PROTECOES_DE_ESCADA`. */
  protecao?: ProtecaoDaEscada;
  /**
   * ESCADA DE ACESSO (0.103.0, F25 da casa automática): a escada ou rampa que liga o TERRENO (a calçada, nesta cota em mm
   * relativa ao zero do desenho — a mesma régua de `Level.elevationMm`) ao piso de `levelId`. Pode subir (calçada
   * abaixo do piso) ou descer (acima). Os `pontos` vão do lado BAIXO para o ALTO, como em toda escada; o desnível é a
   * diferença entre a calçada e o piso, e a base do lance é a mais baixa das duas. Não fura laje, não liga pavimentos
   * (as rotas de fuga a ignoram) e não convive com `ateLevelId`. Ausente = escada entre pavimentos (como sempre).
   */
  desdeCotaMm?: number;
  /**
   * RAMPA DE VEÍCULOS (0.104.0, F26 da casa automática): a rampa da garagem — só em `tipo: 'RAMPA'`. A inclinação
   * dela é a do código de obras (a hipótese do estudo, até 20–25 %), não a da NBR 9050 (8,33 %, para pedestre): o
   * aviso da NBR não vale. Ausente = rampa de pedestre.
   */
  veicular?: boolean;
  /**
   * PATAMAR REAL (0.128.0, F1 do gerador de escadas): cada vértice INTERNO do eixo vira patamar plano — na dobra, um
   * quadrado com a largura (IT 08 CBMMG 5.7.3.3 b); no vértice alinhado, `patamarMm`. Os degraus de cada lance saem da
   * geometria (`medirEscada().lances`). Ausente = a escada de sempre: degraus espalhados pelo eixo inteiro, dobras
   * incluídas. Só `true`. A rampa ainda o ignora.
   */
  comPatamares?: true;
  /** Comprimento do patamar no VÉRTICE ALINHADO (mm inteiro > 0), só com `comPatamares`. Ausente = a largura. */
  patamarMm?: number;
  /**
   * PISO PELA FÓRMULA DE BLONDEL (0.135.0, pedido de 18/12/2026: "os degraus não seguem a fórmula de Blondel"): o
   * `2 × espelho + piso` que se QUER, em mm inteiro (como `alvoEspelhoMm`). Com ele, o piso de cada lance é
   * `alvoBlondelMm − 2 × espelho` — não o eixo dividido pelas pisadas —, os degraus encostam no patamar e a sobra do eixo
   * fica livre: antes do 1º degrau (partida) e depois do último (chegada, plano na cota de cima). Eixo curto demais para
   * esse piso: a conta de sempre (o eixo dividido), e a regra de Blondel acusa. Ausente = a conta de sempre. Quem
   * preenche é a ferramenta Escada, pelo centro da faixa que as regras do lugar aceitam.
   */
  alvoBlondelMm?: number;
}

/**
 * NÚCLEO VERTICAL (19/09/2026, roadmap E2.4): SHAFT (prumada de instalações,
 * poço de luz) ou ELEVADOR (caixa + poço + casa de máquinas).
 *
 * É um POLÍGONO em planta que atravessa os pavimentos de `levelId` (partida)
 * até `ateLevelId` (chegada, ausente = o mais alto). Como a escada, fica FORA
 * do arranjo planar — a caixa do elevador dentro do hall não parte o
 * ambiente — e o que faz ao quantitativo é DESCONTAR a laje que atravessa
 * (`furosDoNucleo`, no molde de `furosDaEscada`). Pilar ou viga dentro dele é
 * conflito arquitetônico (`NUCLEO_X_ESTRUTURA`). Água/esgoto automáticos
 * preferem o shaft para as prumadas (`shaftPreferido`).
 *
 * As medidas do ELEVADOR (poço abaixo do piso de partida, casa de máquinas
 * acima do último piso, capacidade) vêm da FICHA (`FICHA_DO_ELEVADOR`, por
 * capacidade — NBR NM 207 / NBR 5665 como referência de ordem de grandeza), e
 * são copiadas para a peça: valor, não vínculo, como o tipo × instância da
 * E1.1.
 */
export type TipoDeNucleo = 'SHAFT' | 'ELEVADOR';
export const TIPOS_DE_NUCLEO: readonly TipoDeNucleo[] = ['SHAFT', 'ELEVADOR'];

export interface Nucleo {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  /** Pavimento de PARTIDA (base). Removê-lo leva o núcleo junto. */
  levelId: ObjectId;
  /** Pavimento de CHEGADA (topo). Ausente/null = o mais alto acima da partida. */
  ateLevelId?: ObjectId | null;
  tipo: TipoDeNucleo;
  /** Contorno em planta, mm inteiro, ≥ 3 vértices, simples. */
  ring: Point[];
  rotulo?: string | null;
  /**
   * Só SHAFT (E11.1): a disciplina que a prumada carrega — `MECANICA` é o
   * shaft de dutos/condensação; ausente = geral (água, esgoto e elétrica).
   */
  disciplina?: DisciplinaDeRede | null;
  /** Só ELEVADOR: profundidade do poço abaixo do piso de partida, mm. */
  pocoMm?: number | null;
  /** Só ELEVADOR: altura da casa de máquinas acima do último piso, mm. */
  casaDeMaquinasMm?: number | null;
  /** Só ELEVADOR: passageiros. */
  capacidade?: number | null;
}

/**
 * VAGA DE GARAGEM (19/09/2026, roadmap E2.5): retângulo tipado em planta,
 * centrado em `at` e girado de `rotacaoGraus`. Como a escada e o núcleo, fica
 * FORA do arranjo planar: demarcação de piso, não parede.
 *
 * Tipos e medidas de referência (`DIMENSAO_DA_VAGA`): COMUM 2,50 × 5,00 m;
 * PCD 2,50 × 5,00 + faixa de circulação de 1,20 m ao lado (NBR 9050 → 3,70 m
 * de largura); IDOSO 2,50 × 5,00 (só a sinalização muda — Lei 10.741);
 * MOTO 1,00 × 2,00. Os mínimos legais (PCD 2 % e ≥ 1; idoso 5 % e ≥ 1) são
 * CONFERIDOS pelo lançamento automático, nunca impostos — o código de obras
 * de cada município pode pedir mais.
 *
 * `sugerida` é o irmão de `Terminal.sugerida`: nasceu do lançamento
 * automático e ainda não foi confirmada — desenha-se tracejada; mover ou
 * aceitar confirma.
 */
export type TipoDeVaga = 'COMUM' | 'PCD' | 'IDOSO' | 'MOTO';
export const TIPOS_DE_VAGA: readonly TipoDeVaga[] = ['COMUM', 'PCD', 'IDOSO', 'MOTO'];
export const DIMENSAO_DA_VAGA: Record<TipoDeVaga, { larguraMm: number; comprimentoMm: number }> = {
  COMUM: { larguraMm: 2500, comprimentoMm: 5000 },
  PCD: { larguraMm: 3700, comprimentoMm: 5000 },
  IDOSO: { larguraMm: 2500, comprimentoMm: 5000 },
  MOTO: { larguraMm: 1000, comprimentoMm: 2000 },
};
export const ROTULO_DO_TIPO_DE_VAGA: Record<TipoDeVaga, string> = { COMUM: 'Comum', PCD: 'PCD', IDOSO: 'Idoso', MOTO: 'Moto' };

/**
 * COMPONENTE (19/09/2026, roadmap E7.1): a peça de mobiliário, louça, bancada,
 * armário ou equipamento — caixa em planta centrada em `at`, girada de
 * `rotacaoGraus`, com altura para o 3D. Como a vaga, fica FORA do arranjo
 * planar: ocupa piso, não fecha ambiente.
 *
 * O `tipoId` é a chave do CATÁLOGO (`CATALOGO_DE_COMPONENTES`): dá família,
 * medidas de referência, símbolo 2D e, nas louças, o tipo de ponto hidráulico
 * que a peça pede — a ligação ao ponto do mesmo lugar é DERIVADA
 * (`pontoHidraulicoDoComponente`), não gravada. Custo, fabricante e código
 * vêm do TIPO DE ELEMENTO (E1.1, família COMPONENTE), como nas demais peças.
 * `sugerido` é o irmão de `Terminal.sugerida`/`Vaga.sugerida`: nasceu do
 * mobiliário automático (E6.3) e ainda não foi confirmado.
 */
export type FamiliaDeComponente = 'MOBILIARIO' | 'LOUCA' | 'BANCADA' | 'ARMARIO' | 'EQUIPAMENTO' | 'CLIMATIZACAO';
export const FAMILIAS_DE_COMPONENTE: readonly FamiliaDeComponente[] = ['MOBILIARIO', 'LOUCA', 'BANCADA', 'ARMARIO', 'EQUIPAMENTO', 'CLIMATIZACAO'];
export const ROTULO_DA_FAMILIA_DE_COMPONENTE: Record<FamiliaDeComponente, string> = { MOBILIARIO: 'Mobiliário', LOUCA: 'Louça', BANCADA: 'Bancada', ARMARIO: 'Armário', EQUIPAMENTO: 'Equipamento', CLIMATIZACAO: 'Climatização' };
export type SimboloDoComponente = 'CAIXA' | 'CAMA' | 'SOFA' | 'MESA' | 'VASO' | 'LAVATORIO' | 'BOX' | 'PIA' | 'FOGAO' | 'GELADEIRA' | 'TANQUE' | 'MAQUINA' | 'ARMARIO' | 'CADEIRA' | 'CONDENSADORA' | 'EVAPORADORA' | 'EXAUSTOR' | 'RESERVA' | 'CONJUNTO' | 'BANHEIRA' | 'BIDE' | 'CUBA' | 'CHURRASQUEIRA';
export interface FichaDoComponente {
  rotulo: string;
  familia: FamiliaDeComponente;
  larguraMm: number;
  profundidadeMm: number;
  alturaMm: number;
  simbolo: SimboloDoComponente;
  /** Louça/equipamento hidráulico: o tipo de ponto (NBR 5626) que a peça pede. */
  ligaAoPonto?: TipoDePontoHidraulico;
  /**
   * EQUIPAMENTO COM CARGA (E1.2, 29/09/2026): o PONTO ELÉTRICO que a peça
   * pede — a evaporadora tem o ponto de ar-condicionado na parede atrás dela,
   * o exaustor o de ventilador. Derivado como o hidráulico
   * (`pontoEletricoDoComponente`); inserir a peça lança o ponto no mesmo lote.
   */
  ligaAoPontoEletrico?: TipoDePontoEletrico;
  /**
   * HVAC (E11.1): a base da peça acima do piso, mm — a evaporadora hi-wall e o
   * exaustor moram no alto. Ausente = no piso.
   */
  cotaMm?: number;
  /**
   * HVAC (E11.1): a FOLGA de manutenção/insuflamento em volta da reserva, mm.
   * Outra peça dentro dela é conflito (`RESERVA_X_COMPONENTE`) — a condensadora
   * encostada no armário não troca calor nem se conserta.
   */
  folgaMm?: number;
}
export const TIPOS_DE_COMPONENTE = [
  'CAMA_CASAL',
  'CAMA_SOLTEIRO',
  'CRIADO',
  'ARMARIO',
  'ESTANTE',
  'SOFA',
  'POLTRONA',
  'MESA_JANTAR',
  'CADEIRA',
  'RACK',
  'ESCRIVANINHA',
  'BANCADA',
  'BANCADA_SECA',
  'GELADEIRA',
  'FOGAO',
  // TIPOS NOVOS (0.122.0, 12/12/2026): saíram do "Outro" — desenho em planta, modelo 3D procedural e partes próprias.
  'CHURRASQUEIRA',
  'TANQUE',
  'MAQUINA',
  'VASO',
  'LAVATORIO',
  'BOX',
  'BANHEIRA',
  'BIDE',
  'CUBA_APOIO',
  // HVAC MÍNIMO (E11.1): reserva de espaço para equipamento — não é o equipamento
  // dimensionado, é o LUGAR dele, com folga, para o clash pegar cedo.
  'CONDENSADORA',
  'EVAPORADORA',
  'CASA_DE_MAQUINAS',
  'EXAUSTOR',
  // OUTRO (0.120.0, frente 3c): a peça GENÉRICA — caixa com o nome do modelo dentro — para o que ainda não tem tipo
  // próprio. O ponto que ela pede é declarado na PEÇA (`ligaAoPonto*`), só nela.
  // Tipo novo = uma entrada aqui e no catálogo (+ `PARTES_EXTRAS` se tiver parte além do corpo), o desenho em
  // `blueprintSimbolosMobiliario` e o 3D em `MODELOS_3D` (glTF) ou `MODELOS_PROCEDURAIS` (código). Ver os 4 de 0.122.0.
  'OUTRO',
  // FAMÍLIAS ANINHADAS (0.52.0, backlog P2 — P2.18): o CONJUNTO é um componente
  // que contém outros (os filhos levam `paiUid`). Ver `CONJUNTOS_DE_COMPONENTES`.
  'CONJUNTO_BANHEIRO',
  'CONJUNTO_JANTAR',
  'CONJUNTO_DORMITORIO',
  'CONJUNTO_COZINHA',
] as const;
export type TipoDeComponente = (typeof TIPOS_DE_COMPONENTE)[number];
export const CATALOGO_DE_COMPONENTES: Record<TipoDeComponente, FichaDoComponente> = {
  CAMA_CASAL: { rotulo: 'Cama de casal', familia: 'MOBILIARIO', larguraMm: 1400, profundidadeMm: 1900, alturaMm: 500, simbolo: 'CAMA' },
  CAMA_SOLTEIRO: { rotulo: 'Cama de solteiro', familia: 'MOBILIARIO', larguraMm: 900, profundidadeMm: 1900, alturaMm: 500, simbolo: 'CAMA' },
  CRIADO: { rotulo: 'Criado-mudo', familia: 'MOBILIARIO', larguraMm: 500, profundidadeMm: 400, alturaMm: 550, simbolo: 'CAIXA' },
  ARMARIO: { rotulo: 'Armário', familia: 'ARMARIO', larguraMm: 1800, profundidadeMm: 600, alturaMm: 2200, simbolo: 'ARMARIO' },
  ESTANTE: { rotulo: 'Estante', familia: 'ARMARIO', larguraMm: 900, profundidadeMm: 400, alturaMm: 1800, simbolo: 'ARMARIO' },
  SOFA: { rotulo: 'Sofá', familia: 'MOBILIARIO', larguraMm: 2000, profundidadeMm: 900, alturaMm: 850, simbolo: 'SOFA' },
  POLTRONA: { rotulo: 'Poltrona', familia: 'MOBILIARIO', larguraMm: 800, profundidadeMm: 850, alturaMm: 850, simbolo: 'SOFA' },
  MESA_JANTAR: { rotulo: 'Mesa de jantar', familia: 'MOBILIARIO', larguraMm: 1400, profundidadeMm: 900, alturaMm: 750, simbolo: 'MESA' },
  CADEIRA: { rotulo: 'Cadeira', familia: 'MOBILIARIO', larguraMm: 450, profundidadeMm: 450, alturaMm: 900, simbolo: 'CADEIRA' },
  RACK: { rotulo: 'Rack/TV', familia: 'MOBILIARIO', larguraMm: 1600, profundidadeMm: 450, alturaMm: 600, simbolo: 'CAIXA' },
  ESCRIVANINHA: { rotulo: 'Escrivaninha', familia: 'MOBILIARIO', larguraMm: 1200, profundidadeMm: 600, alturaMm: 750, simbolo: 'MESA' },
  BANCADA: { rotulo: 'Bancada com pia', familia: 'BANCADA', larguraMm: 1800, profundidadeMm: 600, alturaMm: 900, simbolo: 'PIA', ligaAoPonto: 'PIA_COZINHA' },
  BANCADA_SECA: { rotulo: 'Bancada', familia: 'BANCADA', larguraMm: 1200, profundidadeMm: 600, alturaMm: 900, simbolo: 'CAIXA' },
  GELADEIRA: { rotulo: 'Geladeira', familia: 'EQUIPAMENTO', larguraMm: 700, profundidadeMm: 700, alturaMm: 1800, simbolo: 'GELADEIRA' },
  FOGAO: { rotulo: 'Fogão', familia: 'EQUIPAMENTO', larguraMm: 600, profundidadeMm: 600, alturaMm: 900, simbolo: 'FOGAO' },
  TANQUE: { rotulo: 'Tanque', familia: 'LOUCA', larguraMm: 600, profundidadeMm: 600, alturaMm: 900, simbolo: 'TANQUE', ligaAoPonto: 'TANQUE' },
  MAQUINA: { rotulo: 'Máquina de lavar', familia: 'EQUIPAMENTO', larguraMm: 600, profundidadeMm: 650, alturaMm: 900, simbolo: 'MAQUINA', ligaAoPonto: 'MAQUINA_LAVAR' },
  VASO: { rotulo: 'Vaso sanitário', familia: 'LOUCA', larguraMm: 400, profundidadeMm: 650, alturaMm: 400, simbolo: 'VASO', ligaAoPonto: 'VASO_SANITARIO' },
  LAVATORIO: { rotulo: 'Lavatório', familia: 'LOUCA', larguraMm: 500, profundidadeMm: 450, alturaMm: 850, simbolo: 'LAVATORIO', ligaAoPonto: 'LAVATORIO' },
  BOX: { rotulo: 'Box', familia: 'LOUCA', larguraMm: 900, profundidadeMm: 900, alturaMm: 2000, simbolo: 'BOX', ligaAoPonto: 'CHUVEIRO' },
  // Tipos novos (0.122.0, `docs/planos/2026-12-12-tipos-novos-de-componente.md`). A banheira e o bidê pedem os pontos
  // próprios (E0.4); a cuba de apoio é um lavatório em cima da bancada — nasce a 0,90 m, o tampo da bancada seca.
  BANHEIRA: { rotulo: 'Banheira', familia: 'LOUCA', larguraMm: 1700, profundidadeMm: 750, alturaMm: 550, simbolo: 'BANHEIRA', ligaAoPonto: 'BANHEIRA' },
  BIDE: { rotulo: 'Bidê', familia: 'LOUCA', larguraMm: 360, profundidadeMm: 560, alturaMm: 400, simbolo: 'BIDE', ligaAoPonto: 'BIDE' },
  CUBA_APOIO: { rotulo: 'Cuba de apoio', familia: 'LOUCA', larguraMm: 450, profundidadeMm: 350, alturaMm: 150, simbolo: 'CUBA', ligaAoPonto: 'LAVATORIO', cotaMm: 900 },
  // A churrasqueira a carvão não pede ponto: base, boca, coifa e o arranque da chaminé (o duto até o telhado é obra).
  CHURRASQUEIRA: { rotulo: 'Churrasqueira', familia: 'EQUIPAMENTO', larguraMm: 900, profundidadeMm: 600, alturaMm: 2000, simbolo: 'CHURRASQUEIRA' },
  // Climatização (E11.1). Medidas de referência de split residencial 9–24 kBTU
  // e de casa de máquinas mínima; a folga é a de manutenção/insuflamento usual
  // dos manuais de instalação (condensadora ≥ 300 mm nas laterais/atrás).
  CONDENSADORA: { rotulo: 'Condensadora (split)', familia: 'CLIMATIZACAO', larguraMm: 850, profundidadeMm: 330, alturaMm: 700, simbolo: 'CONDENSADORA', folgaMm: 300 },
  EVAPORADORA: { rotulo: 'Evaporadora hi-wall', familia: 'CLIMATIZACAO', larguraMm: 900, profundidadeMm: 220, alturaMm: 300, simbolo: 'EVAPORADORA', cotaMm: 2200, folgaMm: 150, ligaAoPontoEletrico: 'AR_CONDICIONADO' },
  CASA_DE_MAQUINAS: { rotulo: 'Casa de máquinas (reserva)', familia: 'CLIMATIZACAO', larguraMm: 2000, profundidadeMm: 1500, alturaMm: 2500, simbolo: 'RESERVA', folgaMm: 600 },
  EXAUSTOR: { rotulo: 'Exaustor / ventilação', familia: 'CLIMATIZACAO', larguraMm: 400, profundidadeMm: 400, alturaMm: 400, simbolo: 'EXAUSTOR', cotaMm: 2300, folgaMm: 100, ligaAoPontoEletrico: 'VENTILADOR_EXAUSTOR' },
  OUTRO: { rotulo: 'Outro', familia: 'MOBILIARIO', larguraMm: 600, profundidadeMm: 600, alturaMm: 900, simbolo: 'CAIXA' },
  // Conjuntos (P2.18): as medidas são a caixa envolvente dos filhos (recalculada ao inserir).
  CONJUNTO_BANHEIRO: { rotulo: 'Conjunto de banheiro (vaso, lavatório, box)', familia: 'LOUCA', larguraMm: 2400, profundidadeMm: 1500, alturaMm: 2000, simbolo: 'CONJUNTO' },
  CONJUNTO_JANTAR: { rotulo: 'Conjunto de jantar (mesa + 4 cadeiras)', familia: 'MOBILIARIO', larguraMm: 1900, profundidadeMm: 1900, alturaMm: 900, simbolo: 'CONJUNTO' },
  CONJUNTO_DORMITORIO: { rotulo: 'Conjunto de dormitório (cama + 2 criados)', familia: 'MOBILIARIO', larguraMm: 2500, profundidadeMm: 1900, alturaMm: 550, simbolo: 'CONJUNTO' },
  CONJUNTO_COZINHA: { rotulo: 'Conjunto de cozinha (bancada, fogão, geladeira)', familia: 'EQUIPAMENTO', larguraMm: 3200, profundidadeMm: 700, alturaMm: 1800, simbolo: 'CONJUNTO' },
};
export const MAX_ROTULO_DE_COMPONENTE = 40;

/**
 * FAMÍLIAS ANINHADAS (0.52.0, backlog P2 — P2.18): o que cada CONJUNTO contém.
 *
 * Um conjunto é um componente-pai cujos filhos são componentes comuns com
 * `paiUid`: cada filho continua sendo a peça que é (o vaso conta no
 * quantitativo, liga no ponto hidráulico, sai no IFC), e o pai é o que se
 * pega para mover, girar e apagar tudo de uma vez. Os deslocamentos são no
 * referencial do pai SEM giro (x para a direita, y para cima), em mm; a
 * rotação do filho soma-se à do pai. O pai não vai ao IFC nem ao 3D — é
 * agrupamento, não objeto.
 */
export interface FilhoDoConjunto {
  tipoId: TipoDeComponente;
  dxMm: number;
  dyMm: number;
  rotacaoGraus: number;
}
export const CONJUNTOS_DE_COMPONENTES: Partial<Record<TipoDeComponente, readonly FilhoDoConjunto[]>> = {
  CONJUNTO_BANHEIRO: [
    { tipoId: 'VASO', dxMm: -900, dyMm: 350, rotacaoGraus: 0 },
    { tipoId: 'LAVATORIO', dxMm: -150, dyMm: 450, rotacaoGraus: 0 },
    { tipoId: 'BOX', dxMm: 750, dyMm: -300, rotacaoGraus: 0 },
  ],
  // F16 (12/10/2026): as cadeiras de FRENTE para a mesa. O encosto da peça fica no fundo local (+y com giro 0):
  // a cadeira ao norte (dy > 0) gira 0 e a ao sul 180. Antes estava trocado e as 4 nasciam de costas para a mesa
  // (no 2D e no 3D). Vale para conjuntos novos; os já colocados guardam a rotação que tinham.
  CONJUNTO_JANTAR: [
    { tipoId: 'MESA_JANTAR', dxMm: 0, dyMm: 0, rotacaoGraus: 0 },
    { tipoId: 'CADEIRA', dxMm: -350, dyMm: 700, rotacaoGraus: 0 },
    { tipoId: 'CADEIRA', dxMm: 350, dyMm: 700, rotacaoGraus: 0 },
    { tipoId: 'CADEIRA', dxMm: -350, dyMm: -700, rotacaoGraus: 180 },
    { tipoId: 'CADEIRA', dxMm: 350, dyMm: -700, rotacaoGraus: 180 },
  ],
  CONJUNTO_DORMITORIO: [
    { tipoId: 'CAMA_CASAL', dxMm: 0, dyMm: 0, rotacaoGraus: 0 },
    { tipoId: 'CRIADO', dxMm: -1000, dyMm: 750, rotacaoGraus: 0 },
    { tipoId: 'CRIADO', dxMm: 1000, dyMm: 750, rotacaoGraus: 0 },
  ],
  CONJUNTO_COZINHA: [
    { tipoId: 'BANCADA', dxMm: -700, dyMm: 0, rotacaoGraus: 0 },
    { tipoId: 'FOGAO', dxMm: 500, dyMm: 0, rotacaoGraus: 0 },
    { tipoId: 'GELADEIRA', dxMm: 1200, dyMm: 0, rotacaoGraus: 0 },
  ],
};

/**
 * MATERIAL POR PARTE (0.121.0, frente 3c, entrega 2): as partes de cada tipo de componente que recebem material da
 * biblioteca (cor, hachura e, na escada, orçamento). Todo tipo que não é conjunto começa por `CORPO` (a principal); o
 * conjunto não tem (os filhos têm). A tabela de qual fatia do 3D é qual parte mora em `blueprintPartesDoComponente`.
 */
export const PARTES_DO_COMPONENTE_LISTA = ['CORPO', 'FRENTE', 'ASSENTO', 'TAMPO', 'CUBA'] as const;
export type ParteDoComponente = (typeof PARTES_DO_COMPONENTE_LISTA)[number];
const PARTES_EXTRAS: Partial<Record<TipoDeComponente, readonly ParteDoComponente[]>> = {
  VASO: ['ASSENTO'],
  BANCADA: ['FRENTE', 'TAMPO', 'CUBA'],
  BANCADA_SECA: ['FRENTE'],
  ARMARIO: ['FRENTE'],
  CRIADO: ['FRENTE'],
  ESCRIVANINHA: ['FRENTE'],
  GELADEIRA: ['FRENTE'],
  FOGAO: ['FRENTE'],
  MAQUINA: ['FRENTE'],
  BOX: ['FRENTE'],
  // 0.122.0: a frente da base da churrasqueira (o revestimento) — o corpo é a estrutura, a boca, a coifa e a chaminé.
  CHURRASQUEIRA: ['FRENTE'],
};
export const PARTES_DO_COMPONENTE = Object.fromEntries(
  TIPOS_DE_COMPONENTE.map((t) => [t, CONJUNTOS_DE_COMPONENTES[t] ? [] : (['CORPO', ...(PARTES_EXTRAS[t] ?? [])] as readonly ParteDoComponente[])]),
) as Record<TipoDeComponente, readonly ParteDoComponente[]>;
/**
 * ÁGUA QUENTE DA PEÇA (0.123.0, 12/12/2026 — `docs/planos/2026-12-12-agua-quente-e-mobiliario-tipos-novos.md`): os tipos
 * em que o USUÁRIO escolhe se a peça pede água quente (`Componente.aguaQuente`). "Sim, o usuario decide" — banheira e
 * bidê, os que costumam ter misturador. Os demais seguem a hipótese de projeto (`aguaQuenteEm` dos pontos).
 */
export const TIPOS_COM_ESCOLHA_DE_AGUA_QUENTE = ['BANHEIRA', 'BIDE'] as const satisfies readonly TipoDeComponente[];
export const temEscolhaDeAguaQuente = (t: TipoDeComponente): boolean => (TIPOS_COM_ESCOLHA_DE_AGUA_QUENTE as readonly string[]).includes(t);
/** As partes da escada: o piso dos degraus (e do patamar) e o espelho. A rampa guarda o espelho e o ignora. */
export const PARTES_DA_ESCADA = ['DEGRAU', 'ESPELHO'] as const;
export type ParteDaEscada = (typeof PARTES_DA_ESCADA)[number];
export type MateriaisDaPeca<P extends string> = Partial<Record<P, string>>;
/**
 * O mesmo contrato de `normalizarMateriaisDaEsquadria`, para uma lista de partes: aparados, sem vazio, na ordem de
 * `partes`; `undefined` quando não sobra nenhum. Parte fora da lista ou código com espaço: `erro`.
 */
/** Invariante (0.121.0): a peça gravada guarda os materiais já normalizados — partes do tipo, aparados, nunca `{}`. */
function assertMateriaisNaFormaNormal(m: unknown, partes: readonly string[], onde: string, erro: 'BAD_COMPONENT' | 'BAD_STAIR'): void {
  if (m === undefined) return;
  const n = normalizarMateriaisDaPeca(m, partes, onde, erro);
  if (!n || JSON.stringify(n) !== JSON.stringify(m)) throw new KernelError(erro, `${onde}: materiais fora da forma normal`);
}

export function normalizarMateriaisDaPeca<P extends string>(m: unknown, partes: readonly P[], onde: string, erro: 'BAD_COMPONENT' | 'BAD_STAIR'): MateriaisDaPeca<P> | undefined {
  if (m == null) return undefined;
  if (typeof m !== 'object' || Array.isArray(m)) throw new KernelError(erro, `Materiais em ${onde} não são um objeto`);
  const saida: Partial<Record<string, string>> = {};
  for (const [parte, valor] of Object.entries(m as Record<string, unknown>)) {
    if (!(partes as readonly string[]).includes(parte)) throw new KernelError(erro, `Parte sem material em ${onde}: ${parte} (o tipo tem ${partes.join(', ') || 'nenhuma'})`);
    if (valor == null) continue;
    if (typeof valor !== 'string') throw new KernelError(erro, `Código do material de ${parte} em ${onde} não é texto`);
    const codigo = valor.trim();
    if (!codigo) continue;
    if (/\s/.test(codigo)) throw new KernelError(erro, `Código do material de ${parte} em ${onde} não pode ter espaço: "${codigo}"`);
    saida[parte] = codigo;
  }
  const ordenado: Partial<Record<string, string>> = {};
  for (const p of partes) if (saida[p]) ordenado[p] = saida[p];
  return Object.keys(ordenado).length > 0 ? (ordenado as MateriaisDaPeca<P>) : undefined;
}
export const ehConjunto = (tipoId: TipoDeComponente): boolean => CONJUNTOS_DE_COMPONENTES[tipoId] !== undefined;
/** Os filhos vivos de um conjunto (pelo `paiUid`). */
export function filhosDoConjunto(model: BlueprintModel, pai: Pick<Componente, 'uid'>): Componente[] {
  return (model.componentes ?? []).filter((c) => c.paiUid === pai.uid);
}
/** O conjunto de que este componente faz parte, se algum. */
export function paiDoComponente(model: BlueprintModel, c: Pick<Componente, 'paiUid'>): Componente | null {
  return c.paiUid ? (model.componentes ?? []).find((x) => x.uid === c.paiUid) ?? null : null;
}
/**
 * Caixa envolvente dos filhos de um conjunto, no referencial da tabela sem giro:
 * largura, profundidade e o CENTRO da caixa (o `at` do pai é esse centro; os
 * filhos são deslocados por −centro ao inserir, para a caixa do pai envolvê-los).
 */
export function extensaoDoConjunto(tipoId: TipoDeComponente): { larguraMm: number; profundidadeMm: number; centroXMm: number; centroYMm: number } {
  const filhos = CONJUNTOS_DE_COMPONENTES[tipoId] ?? [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const f of filhos) {
    const ficha = CATALOGO_DE_COMPONENTES[f.tipoId];
    const meiaL = (f.rotacaoGraus % 180 === 0 ? ficha.larguraMm : ficha.profundidadeMm) / 2;
    const meiaP = (f.rotacaoGraus % 180 === 0 ? ficha.profundidadeMm : ficha.larguraMm) / 2;
    minX = Math.min(minX, f.dxMm - meiaL);
    maxX = Math.max(maxX, f.dxMm + meiaL);
    minY = Math.min(minY, f.dyMm - meiaP);
    maxY = Math.max(maxY, f.dyMm + meiaP);
  }
  if (!Number.isFinite(minX)) return { larguraMm: CATALOGO_DE_COMPONENTES[tipoId].larguraMm, profundidadeMm: CATALOGO_DE_COMPONENTES[tipoId].profundidadeMm, centroXMm: 0, centroYMm: 0 };
  return { larguraMm: Math.round(maxX - minX), profundidadeMm: Math.round(maxY - minY), centroXMm: Math.round((minX + maxX) / 2), centroYMm: Math.round((minY + maxY) / 2) };
}

export interface Componente {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  tipoId: TipoDeComponente;
  familia: FamiliaDeComponente;
  /** Centro, mm inteiro. */
  at: Point;
  /** Largura (ao longo do encosto), profundidade (para dentro do ambiente) e altura, mm inteiros > 0. */
  larguraMm: number;
  profundidadeMm: number;
  alturaMm: number;
  /** Giro em relação ao eixo Y, graus inteiros [0, 360). */
  rotacaoGraus: number;
  /** Base acima do piso, mm inteiro ≥ 0 (E11.1: evaporadora, exaustor). Ausente = 0. */
  cotaMm?: number | null;
  /** "Cama do casal", "Bancada da ilha". `null` = o rótulo do catálogo. */
  rotulo?: string | null;
  sugerido?: boolean | null;
  /** Fase de reforma (E10.2). Ausente = NOVO. */
  fase?: FaseDeReforma;
  /** ETAPAS (0.57.0): em que etapa a peça nasce / é demolida. Ausente = fora da linha do tempo. */
  etapaId?: ObjectId | null;
  demolidaEmEtapaId?: ObjectId | null;
  /** FAMÍLIAS ANINHADAS (0.52.0): o CONJUNTO de que esta peça faz parte (uid do componente-pai). Ausente = solta. */
  paiUid?: ElementUid;
  /**
   * MODELO (0.120.0, frente 3c): o NOME do modelo do cadastro, copiado para a peça como no guarda-corpo. Ausente = sem
   * modelo. Até `MAX_NOME_DO_MODELO` caracteres, sem espaço nas pontas.
   */
  modelo?: string;
  /** O item de orçamento copiado do modelo (código e descrição). Ausente = sem item — a peça não entra no orçamento. */
  itemCode?: string;
  descricao?: string;
  /** Só no tipo `OUTRO`: o ponto hidráulico / elétrico que a peça genérica pede (`fichaDaPeca`). */
  ligaAoPonto?: TipoDePontoHidraulico;
  ligaAoPontoEletrico?: TipoDePontoEletrico;
  /** MATERIAL POR PARTE (0.121.0): o código do material de cada parte do tipo (`PARTES_DO_COMPONENTE`). */
  materiais?: MateriaisDaPeca<ParteDoComponente>;
  /**
   * ÁGUA QUENTE (0.123.0): só nos `TIPOS_COM_ESCOLHA_DE_AGUA_QUENTE` — a escolha do usuário de a peça pedir (ou não)
   * água quente. Ausente = o padrão (a hipótese `aguaQuenteEm` dos pontos, que liga a banheira e o bidê).
   */
  aguaQuente?: boolean;
}

/**
 * GUARDA-CORPO E CORRIMÃO (19/09/2026, roadmap E7.3): peça LINEAR — polilinha
 * de 2+ vértices em planta, altura acima do piso do pavimento, material e
 * item de catálogo — sobre a borda de laje, varanda, mezanino ou escada.
 *
 * ─── O QUE A NBR 14718 PEDE, E O QUE O KERNEL GUARDA ────────────────────────
 *
 * A norma (guarda-corpos para edificação) pede altura mínima de 1,10 m medida
 * do piso acabado e corrimão entre 0,80 e 0,92 m (NBR 9050 6.9.4). O kernel
 * NÃO impõe: guarda-corpo de 0,90 m é desenho válido (uma reforma, um
 * levantamento do existente) — o que não pode é o número sumir. A conferência
 * mora em `blueprintGuardaCorpo.ts` e na Legislação; o painel avisa.
 *
 * Não é parede. Até 0.110.0 ficava FORA do arranjo planar; desde 0.111.0 (05/12/2026, decisão do usuário) o
 * GUARDA_CORPO preso nas duas pontas FECHA AMBIENTE — a varanda em U vira ambiente (ver `trechosDoGuardaCorpo`
 * em `arrangement`). O CORRIMÃO continua fora. O comprimento é DERIVADO da polilinha (`comprimentoDoGuardaCorpo`)
 * e é o que o quantitativo compra (m); a área (comprimento × altura) serve ao
 * vidro e ao gradil cotados por m².
 */
export type TipoDeGuardaCorpo = 'GUARDA_CORPO' | 'CORRIMAO';
export const TIPOS_DE_GUARDA_CORPO: readonly TipoDeGuardaCorpo[] = ['GUARDA_CORPO', 'CORRIMAO'];
export const ROTULO_DO_TIPO_DE_GUARDA_CORPO: Record<TipoDeGuardaCorpo, string> = { GUARDA_CORPO: 'Guarda-corpo', CORRIMAO: 'Corrimão' };
export type MaterialDeGuardaCorpo = 'METALICO' | 'VIDRO' | 'ALVENARIA' | 'MADEIRA' | 'INOX';
export const MATERIAIS_DE_GUARDA_CORPO: readonly MaterialDeGuardaCorpo[] = ['METALICO', 'VIDRO', 'ALVENARIA', 'MADEIRA', 'INOX'];
export const ROTULO_DO_MATERIAL_DE_GUARDA_CORPO: Record<MaterialDeGuardaCorpo, string> = { METALICO: 'Metálico (gradil)', VIDRO: 'Vidro', ALVENARIA: 'Alvenaria (mureta)', MADEIRA: 'Madeira', INOX: 'Aço inox' };
/** Altura padrão por tipo: 1,10 m (NBR 14718) e 0,92 m (NBR 9050). */
export const ALTURA_PADRAO_DO_GUARDA_CORPO_MM: Record<TipoDeGuardaCorpo, number> = { GUARDA_CORPO: 1100, CORRIMAO: 920 };
export const ALTURA_MINIMA_DO_GUARDA_CORPO_MM = 1100;
export const FAIXA_DO_CORRIMAO_MM: readonly [number, number] = [800, 920];
export const MAX_ROTULO_DE_GUARDA_CORPO = 40;
/**
 * Espessura NOMINAL do guarda-corpo, mm — a que vale sem `espessuraMm` (desenho, 3D, encosto, contorno e área). Uma só
 * fonte: a área (`paredesDaArea`) e o desenho têm de ver a mesma peça.
 */
export const ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM = 50;
/** Tamanho máximo do nome do modelo copiado para guarda-corpo, muro e vaga (0.117.0). */
export const MAX_NOME_DO_MODELO = 80;

/**
 * PEÇAS DO GUARDA-CORPO (0.119.0, 10/12/2026 — `docs/planos/2026-12-10-guarda-corpo-pecas.md`): a lista editável de
 * peças (corrimão, montante, vidro, rodapé, travessa, chapim… ou qualquer outra que o usuário inclua). Toda peça é de um
 * de três ARRANJOS — contínua (perfil ao longo da polilinha, orçada em m), repetida (uma a cada no máximo X mm, em un)
 * e painel (preenche entre duas alturas, em m²). A geometria sai de `utils/blueprintGuardaCorpoPecas.ts`.
 *
 * O kernel valida só a FORMA. O `de < ate` resolvido contra a altura NÃO é conferido aqui: baixar a altura do
 * guarda-corpo pode deixar uma peça sem tamanho, e isso não pode travar a edição das outras — quem confere é o drawer.
 */
export const ARRANJOS_DE_PECA = ['CONTINUA', 'REPETIDA', 'PAINEL'] as const;
export type ArranjoDePeca = (typeof ARRANJOS_DE_PECA)[number];
/** Uma altura da peça: do piso do pavimento ('PISO') ou para baixo a partir do topo do guarda-corpo ('TOPO'). mm inteiro ≥ 0. */
export interface AlturaDaPeca {
  ref: 'PISO' | 'TOPO';
  mm: number;
}
export interface PecaDoGuardaCorpo {
  /** 'p1', 'p2'… único na peça. */
  id: string;
  /** 1–`MAX_NOME_DA_PECA` caracteres, aparado. */
  nome: string;
  arranjo: ArranjoDePeca;
  de: AlturaDaPeca;
  ate: AlturaDaPeca;
  /** Transversal à linha, mm inteiro > 0 (no painel, a espessura). */
  larguraMm: number;
  /** Só REPETIDA: medida ao longo da linha, mm inteiro > 0. */
  comprimentoMm?: number;
  /** Só REPETIDA: distância máxima entre duas, mm inteiro ≥ `ESPACAMENTO_MINIMO_DA_PECA_MM`. */
  espacamentoMm?: number;
  /** Código na biblioteca de materiais; ausente = aparência padrão. */
  material?: string;
}
export const MAX_PECAS_DO_GUARDA_CORPO = 12;
export const MAX_NOME_DA_PECA = 40;
export const ESPACAMENTO_MINIMO_DA_PECA_MM = 50;

/** A lista validada e normalizada (cópia; `undefined` quando vazia). Erro de forma = `BAD_GUARD_PART`. */
export function normalizarPecasDoGuardaCorpo(p: unknown, onde: string): PecaDoGuardaCorpo[] | undefined {
  if (p == null) return undefined;
  const erro = (msg: string) => new KernelError('BAD_GUARD_PART', `Peças do guarda-corpo em ${onde}: ${msg}`);
  if (!Array.isArray(p)) throw erro('não são uma lista');
  if (p.length > MAX_PECAS_DO_GUARDA_CORPO) throw erro(`no máximo ${MAX_PECAS_DO_GUARDA_CORPO} peças; recebeu ${p.length}`);
  const inteiro = (v: unknown, nome: string, min: number): number => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min) throw erro(`${nome} tem de ser inteiro ≥ ${min} mm`);
    return v;
  };
  const altura = (a: unknown, nome: string): AlturaDaPeca => {
    const x = a as Partial<AlturaDaPeca> | null;
    if (!x || typeof x !== 'object' || (x.ref !== 'PISO' && x.ref !== 'TOPO')) throw erro(`${nome} precisa de ref PISO ou TOPO`);
    return { ref: x.ref, mm: inteiro(x.mm, nome, 0) };
  };
  const ids = new Set<string>();
  const saida = p.map((bruta, i): PecaDoGuardaCorpo => {
    const x = (bruta ?? {}) as Partial<PecaDoGuardaCorpo>;
    const id = typeof x.id === 'string' ? x.id.trim() : '';
    if (!id) throw erro(`a peça ${i + 1} não tem id`);
    if (ids.has(id)) throw erro(`id repetido: ${id}`);
    ids.add(id);
    const nome = typeof x.nome === 'string' ? x.nome.trim() : '';
    if (!nome || nome.length > MAX_NOME_DA_PECA) throw erro(`o nome da peça ${id} tem de ter de 1 a ${MAX_NOME_DA_PECA} caracteres`);
    if (!(ARRANJOS_DE_PECA as readonly string[]).includes(x.arranjo as string)) throw erro(`arranjo desconhecido na peça ${id}: ${String(x.arranjo)}`);
    const arranjo = x.arranjo as ArranjoDePeca;
    const repetida = arranjo === 'REPETIDA';
    if (!repetida && (x.comprimentoMm !== undefined || x.espacamentoMm !== undefined)) throw erro(`comprimento e espaçamento são só da peça repetida (${id})`);
    let material: string | undefined;
    if (x.material != null) {
      if (typeof x.material !== 'string') throw erro(`o material da peça ${id} não é texto`);
      material = x.material.trim() || undefined;
      if (material && /\s/.test(material)) throw erro(`o código do material da peça ${id} não pode ter espaço: "${material}"`);
    }
    return {
      id,
      nome,
      arranjo,
      de: altura(x.de, `de (${id})`),
      ate: altura(x.ate, `ate (${id})`),
      larguraMm: inteiro(x.larguraMm, `largura (${id})`, 1),
      ...(repetida ? { comprimentoMm: inteiro(x.comprimentoMm, `comprimento (${id})`, 1), espacamentoMm: inteiro(x.espacamentoMm, `espaçamento (${id})`, ESPACAMENTO_MINIMO_DA_PECA_MM) } : {}),
      ...(material ? { material } : {}),
    };
  });
  return saida.length > 0 ? saida : undefined;
}

export interface GuardaCorpo {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  tipo: TipoDeGuardaCorpo;
  /** Polilinha em planta, mm inteiros, ≥ 2 vértices, sem trecho nulo. */
  pontos: Point[];
  /** Altura acima do piso do pavimento, mm inteiro > 0. */
  alturaMm: number;
  material: MaterialDeGuardaCorpo;
  /** Código no catálogo (SINAPI ou base própria), como `CamadaParede.itemCode`. `''` = sem vínculo. */
  itemCode: string;
  /** Descrição em CACHE. */
  descricao: string;
  rotulo?: string | null;
  /** Nasceu da sugestão automática (borda de laje/escada) e ainda não foi confirmado. */
  sugerido?: boolean | null;
  /**
   * Espessura em planta, mm inteiro > 0 (0.114.0, 07/12/2026). Ausente = a nominal (`ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM`). O guarda-corpo da varanda na
   * linha da fachada leva a espessura da parede dela (`utils/blueprintGuardaCorpoNaParede.ts`): as faces se alinham.
   */
  espessuraMm?: number;
  /**
   * O NOME do modelo do cadastro (Modelos de componentes, 0.117.0, 09/12/2026), copiado para a peça como
   * `esquadria.nome`. Ausente = sem modelo. Até `MAX_NOME_DO_MODELO` caracteres, sem espaço nas pontas.
   */
  modelo?: string;
  /** PEÇAS (0.119.0): a lista editável de peças; ausente = o desenho de sempre (uma placa). Ver `PecaDoGuardaCorpo`. */
  pecas?: PecaDoGuardaCorpo[];
}

/**
 * CÂMERA (12/10/2026, kernel 0.99.0 — F12 do plano `2026-10-11-planta-recursos-video-synaps.md`):
 * um PONTO DE VISTA salvo no desenho — onde o observador está, para onde olha, a altura do olho e a
 * lente. Desenhada na planta (o símbolo com o cone de visão), abre o 3D daquele ponto, vai no BCF
 * como câmera em perspectiva e é a base da captura (F13) e do render (F14).
 *
 * É do PAVIMENTO: a altura do olho conta do piso dele, e apagar o pavimento leva as câmeras junto.
 * `focalMm` é a distância focal EQUIVALENTE a 35 mm (36 × 24): 24 mm é a grande-angular de interior;
 * a conversão para o ângulo de visão do 3D mora em `utils/blueprintCamera.ts`.
 */
export const ALTURA_DO_OLHO_PADRAO_MM = 1600;
export const ALTURA_DO_OLHO_MIN_MM = 300;
export const ALTURA_DO_OLHO_MAX_MM = 20000;
export const FOCAL_PADRAO_MM = 24;
export const FOCAL_MIN_MM = 10;
export const FOCAL_MAX_MM = 200;
export const MAX_NOME_DE_CAMERA = 40;
export interface Camera {
  id: ObjectId;
  uid: ElementUid;
  levelId: ObjectId;
  /** Onde o observador está, mm inteiros. */
  posicao: Point;
  /** Para onde olha, mm inteiros, diferente de `posicao`. A direção é horizontal; a altura é a do olho. */
  alvo: Point;
  /** Altura do olho acima do piso do pavimento, mm inteiro em [300, 20000]. */
  alturaOlhoMm: number;
  /** Focal equivalente a 35 mm, mm inteiro em [10, 200]. */
  focalMm: number;
  /** "Sala — da varanda". Não vazio, sem espaço nas pontas, até 40 caracteres. */
  nome: string;
}
/** Confere uma câmera; o mesmo critério do invariante e dos comandos. */
export function assertCamera(c: Camera): void {
  const onde = `Câmera ${c.id}`;
  for (const [k, v] of [['posicao.x', c.posicao.x], ['posicao.y', c.posicao.y], ['alvo.x', c.alvo.x], ['alvo.y', c.alvo.y]] as const) assertIntegerMm(v, `${c.id}.${k}`);
  if (c.posicao.x === c.alvo.x && c.posicao.y === c.alvo.y) throw new KernelError('BAD_CAMERA', `${onde}: o alvo não pode ser a própria posição`);
  if (!Number.isInteger(c.alturaOlhoMm) || c.alturaOlhoMm < ALTURA_DO_OLHO_MIN_MM || c.alturaOlhoMm > ALTURA_DO_OLHO_MAX_MM) throw new KernelError('BAD_CAMERA', `${onde}: altura do olho fora de [${ALTURA_DO_OLHO_MIN_MM}, ${ALTURA_DO_OLHO_MAX_MM}] mm`);
  if (!Number.isInteger(c.focalMm) || c.focalMm < FOCAL_MIN_MM || c.focalMm > FOCAL_MAX_MM) throw new KernelError('BAD_CAMERA', `${onde}: focal fora de [${FOCAL_MIN_MM}, ${FOCAL_MAX_MM}] mm`);
  if (typeof c.nome !== 'string' || c.nome.trim() !== c.nome || c.nome.length === 0 || c.nome.length > MAX_NOME_DE_CAMERA) throw new KernelError('BAD_CAMERA', `${onde}: nome vazio, com espaço nas pontas ou maior que ${MAX_NOME_DE_CAMERA}`);
}

/**
 * MURO (18/10/2026, kernel 0.104.0 — F26 do plano `2026-10-14-casa-automatica.md`, decisão do usuário: "família nova
 * no kernel"): o muro de divisa, a grade e a mureta com grade, com os PORTÕES (de pedestre e de garagem) como vãos.
 *
 * Como o guarda-corpo, fica FORA do arranjo planar: não fecha ambiente (o anel de muros do lote não vira um cômodo),
 * não é parede, não entra na taxa de ocupação. É do PAVIMENTO (o térreo), mas a BASE acompanha o TERRENO: `cotasDaBaseMm`
 * dá, por vértice, a cota do pé do muro em mm do zero do desenho (a mesma régua de `Level.elevationMm`); entre dois
 * vértices, a base é linear. Ausente = o pé no piso do pavimento. A altura conta da base.
 *
 * O portão é um VÃO ao longo da polilinha: `offsetMm` do primeiro vértice ao começo do vão, medido sobre o percurso, e
 * a largura; em ordem, sem se sobrepor, dentro do muro. O que o quantitativo compra sai dos TRECHOS entre os vãos
 * (`trechosDoMuro`): alvenaria (m² de face, da mureta no caso misto), grade (m²) e portões (un, por tipo).
 */
export type TipoDeMuro = 'ALVENARIA' | 'GRADE' | 'MURETA_COM_GRADE';
export const TIPOS_DE_MURO: readonly TipoDeMuro[] = ['ALVENARIA', 'GRADE', 'MURETA_COM_GRADE'];
export const ROTULO_DO_TIPO_DE_MURO: Record<TipoDeMuro, string> = { ALVENARIA: 'Muro de alvenaria', GRADE: 'Grade', MURETA_COM_GRADE: 'Mureta com grade' };
export type TipoDePortao = 'PEDESTRE' | 'GARAGEM';
export const TIPOS_DE_PORTAO: readonly TipoDePortao[] = ['PEDESTRE', 'GARAGEM'];
export const ROTULO_DO_TIPO_DE_PORTAO: Record<TipoDePortao, string> = { PEDESTRE: 'Portão de pedestre', GARAGEM: 'Portão de garagem' };
export const ALTURA_PADRAO_DO_MURO_MM = 1800;
export const ESPESSURA_PADRAO_DO_MURO_MM = 150;
export const ALTURA_PADRAO_DA_MURETA_MM = 600;
export const LARGURA_PADRAO_DO_PORTAO_MM: Record<TipoDePortao, number> = { PEDESTRE: 1000, GARAGEM: 3000 };
export const MAX_ROTULO_DE_MURO = 40;
export interface PortaoDoMuro {
  tipo: TipoDePortao;
  /** Do primeiro vértice ao começo do vão, ao longo do percurso; mm inteiro ≥ 0. */
  offsetMm: number;
  /** Largura do vão, mm inteiro > 0. */
  larguraMm: number;
}
export interface Muro {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  tipo: TipoDeMuro;
  /** Polilinha em planta (o eixo do muro), mm inteiros, ≥ 2 vértices, sem trecho nulo. */
  pontos: Point[];
  /** Altura acima da base, mm inteiro > 0. */
  alturaMm: number;
  /** Espessura da alvenaria (ou da grade), mm inteiro > 0. */
  espessuraMm: number;
  /** Só em `MURETA_COM_GRADE`: a altura da mureta, mm inteiro em ]0, alturaMm[; a grade vai dela ao topo. */
  alturaDaMuretaMm?: number;
  /** A cota da base em cada vértice, mm inteiros do zero do desenho (o terreno); ausente = o piso do pavimento. */
  cotasDaBaseMm?: number[];
  /** Os vãos dos portões, em ordem de `offsetMm`. */
  portoes: PortaoDoMuro[];
  rotulo?: string | null;
  /**
   * O NOME do modelo do cadastro (Modelos de componentes, 0.117.0, 09/12/2026), copiado para a peça como
   * `esquadria.nome`. Ausente = sem modelo. Até `MAX_NOME_DO_MODELO` caracteres, sem espaço nas pontas.
   */
  modelo?: string;
}
/** Comprimento do percurso do muro, mm. */
export function comprimentoDoMuro(m: Pick<Muro, 'pontos'>): number {
  let s = 0;
  for (let i = 1; i < m.pontos.length; i++) s += Math.hypot(m.pontos[i].x - m.pontos[i - 1].x, m.pontos[i].y - m.pontos[i - 1].y);
  return s;
}
/** Confere um muro; o mesmo critério do invariante e dos comandos. */
export function assertMuro(m: Muro): void {
  const onde = `Muro ${m.id}`;
  if (!TIPOS_DE_MURO.includes(m.tipo)) throw new KernelError('BAD_MURO', `${onde}: tipo desconhecido ${String(m.tipo)}`);
  if (!Array.isArray(m.pontos) || m.pontos.length < 2) throw new KernelError('BAD_MURO', `${onde}: precisa de 2 vértices ou mais`);
  for (const [i, p] of m.pontos.entries()) {
    assertIntegerMm(p.x, `${m.id}.pontos[${i}].x`);
    assertIntegerMm(p.y, `${m.id}.pontos[${i}].y`);
    if (i > 0 && p.x === m.pontos[i - 1].x && p.y === m.pontos[i - 1].y) throw new KernelError('BAD_MURO', `${onde}: trecho ${i} de comprimento zero`);
  }
  if (!Number.isInteger(m.alturaMm) || m.alturaMm <= 0) throw new KernelError('BAD_MURO', `${onde}: altura tem de ser inteira e positiva`);
  if (!Number.isInteger(m.espessuraMm) || m.espessuraMm <= 0) throw new KernelError('BAD_MURO', `${onde}: espessura tem de ser inteira e positiva`);
  if (m.tipo === 'MURETA_COM_GRADE') {
    if (!Number.isInteger(m.alturaDaMuretaMm) || m.alturaDaMuretaMm! <= 0 || m.alturaDaMuretaMm! >= m.alturaMm) throw new KernelError('BAD_MURO', `${onde}: a mureta tem de ter altura inteira, positiva e menor que a do muro`);
  } else if (m.alturaDaMuretaMm !== undefined) throw new KernelError('BAD_MURO', `${onde}: só a mureta com grade tem altura de mureta`);
  if (m.cotasDaBaseMm !== undefined) {
    if (!Array.isArray(m.cotasDaBaseMm) || m.cotasDaBaseMm.length !== m.pontos.length) throw new KernelError('BAD_MURO', `${onde}: uma cota de base por vértice`);
    for (const [i, c] of m.cotasDaBaseMm.entries()) if (!Number.isInteger(c)) throw new KernelError('BAD_MURO', `${onde}: a cota da base no vértice ${i} tem de ser mm inteiro`);
  }
  if (!Array.isArray(m.portoes)) throw new KernelError('BAD_MURO', `${onde}: lista de portões ausente`);
  const L = comprimentoDoMuro(m);
  let fim = -1;
  for (const [i, g] of m.portoes.entries()) {
    if (!TIPOS_DE_PORTAO.includes(g.tipo)) throw new KernelError('BAD_MURO', `${onde}: portão ${i} de tipo desconhecido ${String(g.tipo)}`);
    if (!Number.isInteger(g.offsetMm) || g.offsetMm < 0) throw new KernelError('BAD_MURO', `${onde}: portão ${i} com posição inválida`);
    if (!Number.isInteger(g.larguraMm) || g.larguraMm <= 0) throw new KernelError('BAD_MURO', `${onde}: portão ${i} com largura inválida`);
    if (g.offsetMm + g.larguraMm > L + 0.5) throw new KernelError('BAD_MURO', `${onde}: portão ${i} passa do fim do muro`);
    if (g.offsetMm < fim) throw new KernelError('BAD_MURO', `${onde}: portão ${i} fora de ordem ou sobre o anterior`);
    fim = g.offsetMm + g.larguraMm;
  }
  if (m.rotulo != null && (typeof m.rotulo !== 'string' || m.rotulo.length > MAX_ROTULO_DE_MURO)) throw new KernelError('BAD_MURO', `${onde}: rótulo maior que ${MAX_ROTULO_DE_MURO} caracteres`);
}

/**
 * ANOTAÇÃO (19/09/2026, roadmap E8.1): o que o desenhista escreve SOBRE a
 * vista — texto, texto com seta (leader), linha de chamada, região hachurada,
 * cota angular. Não é construção: não entra em ambiente, quantitativo,
 * orçamento nem IFC. Entra no PDF e no DXF, porque prancha sem anotação não é
 * prancha.
 *
 * ─── POR VISTA ──────────────────────────────────────────────────────────────
 *
 * A anotação pertence a UMA vista: a planta de um pavimento, um corte ou uma
 * elevação. Na planta os pontos são (x, y) do modelo; no corte e na elevação
 * são (u, v) do plano da vista, em mm — o mesmo referencial que a projeção
 * usa. É por isso que `vista` está no payload e não é derivada: "esta nota
 * fica no corte AA" é decisão do desenhista.
 *
 * A COTA ANGULAR é a única que mede: vértice em `pontos[0]`, as duas pontas em
 * `pontos[1]` e `pontos[2]`, o ângulo DERIVADO (`anguloDaCota`) — nunca digitado,
 * porque cota digitada mente quando a parede move.
 *
 * A COTA LINEAR (0.95.0, F5 do plano `2026-10-11-planta-recursos-video-synaps.md`)
 * mede pelo mesmo princípio: `pontos[0..n-2]` são os pontos MEDIDOS, em
 * sequência, e o ÚLTIMO é por onde passa a linha de cota (o clique de colocação
 * do CAD). Dois pontos medidos = cota simples; mais = cota CONTÍNUA (um trecho
 * por par, e o total numa segunda linha). A direção é a do primeiro ao último
 * ponto medido (cota ALINHADA); os números são derivados (`trechosDaCotaLinear`).
 *
 * `alturaMm` é a altura do texto em mm do MODELO (não do papel): a nota escala
 * com o desenho, como no CAD; a exportação divide pela escala.
 */
export type TipoDeAnotacao = 'TEXTO' | 'LEADER' | 'LINHA' | 'HACHURA' | 'COTA_ANGULAR' | 'NUVEM' | 'COTA_LINEAR';
export const TIPOS_DE_ANOTACAO: readonly TipoDeAnotacao[] = ['TEXTO', 'LEADER', 'LINHA', 'HACHURA', 'COTA_ANGULAR', 'NUVEM', 'COTA_LINEAR'];
export const ROTULO_DO_TIPO_DE_ANOTACAO: Record<TipoDeAnotacao, string> = { TEXTO: 'Texto', LEADER: 'Texto com seta', LINHA: 'Linha', HACHURA: 'Região hachurada', COTA_ANGULAR: 'Cota angular', NUVEM: 'Nuvem de revisão', COTA_LINEAR: 'Cota linear' };
/** Quantos pontos cada tipo exige (mínimo). COTA_LINEAR: 2 medidos + a posição da linha. */
export const PONTOS_MINIMOS_DA_ANOTACAO: Record<TipoDeAnotacao, number> = { TEXTO: 1, LEADER: 2, LINHA: 2, HACHURA: 3, COTA_ANGULAR: 3, NUVEM: 3, COTA_LINEAR: 3 };
/**
 * NUVEM DE REVISÃO (0.50.0, backlog P2 — P2.15): a que revisão a nuvem
 * pertence. `numero` inteiro ≥ 1 (o "Δ1" da prancha), `data` ISO `AAAA-MM-DD`
 * (a data da revisão — o kernel não sabe que dia é, quem cria informa). O
 * `texto` da anotação é a DESCRIÇÃO da alteração. Só a NUVEM leva revisão, e
 * toda NUVEM leva uma.
 */
export interface RevisaoDaNuvem {
  numero: number;
  data: string;
}
export const DATA_ISO_DA_REVISAO = /^\d{4}-\d{2}-\d{2}$/;
export type TracoDaAnotacao = 'CONTINUO' | 'TRACEJADO' | 'PONTILHADO';
export const TRACOS_DA_ANOTACAO: readonly TracoDaAnotacao[] = ['CONTINUO', 'TRACEJADO', 'PONTILHADO'];
export type PadraoDeHachura = 'DIAGONAL' | 'CRUZADA' | 'PONTOS' | 'SOLIDA';
export const PADROES_DE_HACHURA: readonly PadraoDeHachura[] = ['DIAGONAL', 'CRUZADA', 'PONTOS', 'SOLIDA'];
export type VistaDaAnotacao =
  | { tipo: 'PLANTA'; levelId: ObjectId }
  | { tipo: 'CORTE'; corteId: ObjectId }
  | { tipo: 'ELEVACAO'; direcao: BoundaryPapel };
export const MAX_TEXTO_DE_ANOTACAO = 500;
export const ALTURA_PADRAO_DO_TEXTO_MM = 250;

export interface Anotacao {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  vista: VistaDaAnotacao;
  tipo: TipoDeAnotacao;
  /** Planta: (x, y) do modelo; corte/elevação: (u, v) da vista. Inteiros. */
  pontos: Point[];
  /** Obrigatório em TEXTO e LEADER; rótulo opcional na HACHURA; ignorado nos demais. */
  texto: string | null;
  /** Altura do texto em mm do modelo. */
  alturaMm: number;
  traco: TracoDaAnotacao;
  /** Só na HACHURA. */
  hachura: PadraoDeHachura | null;
  /** Giro do TEXTO em graus inteiros [0, 360). */
  rotacaoGraus: number;
  /** `#rrggbb` ou null (a cor padrão da anotação). */
  cor: string | null;
  /** Só na NUVEM (0.50.0): número e data da revisão. */
  revisao?: RevisaoDaNuvem;
  /**
   * F7 (0.97.0, plano `2026-10-11-planta-recursos-video-synaps.md`) — todos OPCIONAIS e só
   * emitidos quando declarados: anotação antiga não muda de forma.
   *
   * `material` (só HACHURA): o padrão de MATERIAL da F6 (escala e giro próprios), no lugar do
   * padrão simples de `hachura`. `fundo` (só HACHURA): cor OPACA por baixo do padrão — o tapete
   * branco do vídeo; o SOLIDA de antes é translúcido. `tracejadoMm`: [traço, espaço] em mm do
   * modelo, inteiros, quando o traço é TRACEJADO. `plano: 'FUNDO'` (só HACHURA): desenhada logo
   * depois do piso, ABAIXO das paredes e dos móveis — sem isso o tapete cobre o sofá. `ordem`:
   * quem fica por cima dentro do mesmo plano (maior = por cima; ausente = 0).
   */
  material?: HachuraDaCamada;
  fundo?: string;
  tracejadoMm?: [number, number];
  plano?: PlanoDaAnotacao;
  ordem?: number;
}
/** Ausente = FRENTE (por cima de tudo, como sempre foi). */
export type PlanoDaAnotacao = 'FUNDO';

export function findAnotacao(model: BlueprintModel, id: ObjectId): Anotacao {
  const a = (model.anotacoes ?? []).find((x) => x.id === id);
  if (!a) throw new KernelError('ANNOTATION_NOT_FOUND', `Anotação inexistente: ${id}`);
  return a;
}

/** O ângulo da COTA ANGULAR em graus [0, 180], ou `null` fora dela / com ponta no vértice. */
export function anguloDaCota(a: Pick<Anotacao, 'tipo' | 'pontos'>): number | null {
  if (a.tipo !== 'COTA_ANGULAR' || a.pontos.length < 3) return null;
  const [v, p, q] = a.pontos;
  const ax = p.x - v.x;
  const ay = p.y - v.y;
  const bx = q.x - v.x;
  const by = q.y - v.y;
  const la = Math.hypot(ax, ay);
  const lb = Math.hypot(bx, by);
  if (la === 0 || lb === 0) return null;
  const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * OS NÚMEROS DA COTA LINEAR (0.95.0) — derivados dos pontos, nunca digitados.
 *
 * Direção `u`: do primeiro ao último ponto MEDIDO (cota alinhada; com a trava
 * ortogonal no gesto ela sai horizontal ou vertical). Cada ponto medido é
 * projetado em `u` (`s`, mm a partir do primeiro), e os trechos são as
 * diferenças entre projeções vizinhas EM ORDEM — clicar fora de ordem não cria
 * trecho negativo nem sobreposto. `afastamentoMm`: distância, com sinal, do
 * ponto de colocação (o último) à reta dos medidos, pela normal `n`.
 * `null` fora da cota linear ou degenerada.
 */
export function trechosDaCotaLinear(a: Pick<Anotacao, 'tipo' | 'pontos'>): {
  u: Point;
  n: Point;
  origem: Point;
  /** Projeções ordenadas dos pontos medidos em `u`, em mm a partir de `origem`. */
  projecoesMm: number[];
  trechosMm: number[];
  totalMm: number;
  afastamentoMm: number;
} | null {
  if (a.tipo !== 'COTA_LINEAR' || a.pontos.length < 3) return null;
  const medidos = a.pontos.slice(0, -1);
  const colocacao = a.pontos[a.pontos.length - 1];
  const p0 = medidos[0];
  const pn = medidos[medidos.length - 1];
  const L = Math.hypot(pn.x - p0.x, pn.y - p0.y);
  if (L === 0) return null;
  const u = { x: (pn.x - p0.x) / L, y: (pn.y - p0.y) / L } as Point;
  const n = { x: -u.y, y: u.x } as Point;
  const proj = (p: Point) => (p.x - p0.x) * u.x + (p.y - p0.y) * u.y;
  const projecoesMm = [...new Set(medidos.map((p) => Math.round(proj(p))))].sort((x, y) => x - y);
  const trechosMm = projecoesMm.slice(1).map((s, i) => s - projecoesMm[i]);
  return {
    u,
    n,
    origem: p0,
    projecoesMm,
    trechosMm,
    totalMm: projecoesMm[projecoesMm.length - 1] - projecoesMm[0],
    afastamentoMm: Math.round((colocacao.x - p0.x) * n.x + (colocacao.y - p0.y) * n.y),
  };
}

/** Duas vistas são a mesma? */
export function mesmaVista(a: VistaDaAnotacao, b: VistaDaAnotacao): boolean {
  if (a.tipo !== b.tipo) return false;
  if (a.tipo === 'PLANTA') return a.levelId === (b as { levelId: ObjectId }).levelId;
  if (a.tipo === 'CORTE') return a.corteId === (b as { corteId: ObjectId }).corteId;
  return a.direcao === (b as { direcao: BoundaryPapel }).direcao;
}

export function comprimentoDoGuardaCorpo(g: Pick<GuardaCorpo, 'pontos'>): number {
  let s = 0;
  for (let i = 1; i < g.pontos.length; i++) s += Math.hypot(g.pontos[i].x - g.pontos[i - 1].x, g.pontos[i].y - g.pontos[i - 1].y);
  return s;
}

/**
 * VISTA DEPENDENTE (0.51.0, backlog P2 — P2.17): um RECORTE nomeado de uma
 * planta, com escala própria — a "dependent view" do Revit. É o mesmo modelo
 * visto por uma janela: serve para partir uma planta grande em pranchas
 * (linhas de encontro) e para ampliações que não são de um ambiente só.
 * Não tem geometria própria: `recorte` é o retângulo do MODELO, em mm; o
 * desenho, as anotações e as peças são os do pavimento. É decisão do
 * desenhista — por isso vive no payload, como as anotações.
 */
export interface VistaDependente {
  id: ObjectId;
  uid: ElementUid;
  levelId: ObjectId;
  /** 1–60 caracteres. */
  nome: string;
  /** Retângulo do modelo, mm inteiros, min < max nos dois eixos. */
  recorte: { minX: number; minY: number; maxX: number; maxY: number };
  /** Denominador da escala da vista (1:50 → 50). Inteiro ≥ 1. */
  denominador: number;
}
export const MAX_NOME_DE_VISTA_DEPENDENTE = 60;

/**
 * SUB-REGIÃO DO TERRENO (0.53.0, backlog P2 — P2.19): um polígono do lote com
 * MATERIAL de superfície — grama, jardim, brita, piso drenante (permeáveis);
 * intertravado, concreto, deck, asfalto, espelho d'água (impermeáveis). É a
 * "subregion" da toposuperfície do Revit. Não participa do arranjo planar
 * (é chão, não divisória) e não é construção coberta. Dela saem a taxa de
 * permeabilidade desenhada e as áreas de paisagismo/pavimentação externa.
 */
export const MATERIAIS_DE_SUB_REGIAO = ['GRAMA', 'JARDIM', 'BRITA', 'PISO_DRENANTE', 'INTERTRAVADO', 'CONCRETO', 'DECK', 'ASFALTO', 'ESPELHO_DAGUA'] as const;
export type MaterialDeSubRegiao = (typeof MATERIAIS_DE_SUB_REGIAO)[number];
export interface FichaDoMaterialDeSubRegiao {
  rotulo: string;
  /** Conta para a taxa de permeabilidade da zona. */
  permeavel: boolean;
  /** Cor de preenchimento na planta (`#rrggbb`). */
  cor: string;
  hachura: 'PONTOS' | 'GRADE' | 'DIAGONAL' | 'ONDAS' | 'NENHUMA';
}
export const FICHA_DO_MATERIAL_DE_SUB_REGIAO: Record<MaterialDeSubRegiao, FichaDoMaterialDeSubRegiao> = {
  GRAMA: { rotulo: 'Grama', permeavel: true, cor: '#bbf7d0', hachura: 'PONTOS' },
  JARDIM: { rotulo: 'Jardim / canteiro', permeavel: true, cor: '#86efac', hachura: 'PONTOS' },
  BRITA: { rotulo: 'Brita', permeavel: true, cor: '#e7e5e4', hachura: 'PONTOS' },
  PISO_DRENANTE: { rotulo: 'Piso drenante', permeavel: true, cor: '#d6d3d1', hachura: 'GRADE' },
  INTERTRAVADO: { rotulo: 'Piso intertravado', permeavel: false, cor: '#e5e7eb', hachura: 'GRADE' },
  CONCRETO: { rotulo: 'Concreto', permeavel: false, cor: '#e2e8f0', hachura: 'NENHUMA' },
  DECK: { rotulo: 'Deck de madeira', permeavel: false, cor: '#fde68a', hachura: 'DIAGONAL' },
  ASFALTO: { rotulo: 'Asfalto', permeavel: false, cor: '#cbd5e1', hachura: 'NENHUMA' },
  ESPELHO_DAGUA: { rotulo: "Espelho d'água / piscina", permeavel: false, cor: '#bae6fd', hachura: 'ONDAS' },
};
export const MAX_NOME_DE_SUB_REGIAO = 60;
export interface SubRegiao {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  material: MaterialDeSubRegiao;
  /** Contorno em planta, mm inteiros, ≥ 3 vértices. */
  pontos: Point[];
  /** "Jardim da frente"; null = o rótulo do material. */
  nome: string | null;
}
/**
 * TRECHO DE RODAPÉ (0.55.0, backlog P2 — P2.21): o rodapé como ELEMENTO — uma
 * polilinha ao pé da parede com altura e material próprios. A declaração por
 * ambiente (E7.2) continua sendo a política; o trecho é o que se desenha,
 * encurta e apaga. O quantitativo soma os trechos quando há algum no desenho;
 * sem nenhum, continua o derivado do perímetro. Ver `blueprintRodape.ts`.
 */
export interface TrechoDeRodape {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  /** Polilinha aberta, ≥ 2 vértices, mm inteiros. */
  pontos: Point[];
  /** 1 a `MAX_ALTURA_DE_RODAPE_MM`. */
  alturaMm: number;
  itemCode: string;
  descricao: string;
  /** Nascido do gerador; mover ou aceitar confirma. */
  sugerido?: boolean | null;
  /** A etiqueta do ambiente de origem (idempotência do gerador). */
  spaceUid?: ElementUid | null;
}

/**
 * TRECHO DE REVESTIMENTO DE PAREDE (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`): o
 * acabamento de parede como ELEMENTO, no molde do `TrechoDeRodape` — uma polilinha ao longo da face, com a faixa
 * (base–topo), as camadas e o modelo. É o que se recorta: "azulejo só na parede da pia". A declaração do ambiente
 * (`AcabamentosDoAmbiente.parede`) é a política de onde o gerador parte; o ambiente que tem trecho (pelo `spaceUid`)
 * passa a ser medido pelos trechos. Ver `blueprintRevestimento.ts`.
 */
export interface TrechoDeRevestimento {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  /** Polilinha aberta, ≥ 2 vértices, mm inteiros. */
  pontos: Point[];
  /** Base da faixa acima do piso, mm inteiro ≥ 0. */
  baseMm: number;
  /** Topo da faixa, mm inteiro > base; `null` = até o forro (altura da parede sob o trecho − rebaixo). */
  topoMm: number | null;
  /** Da parede para fora. ≥ 1 camada. */
  camadas: CamadaParede[];
  modelo?: string;
  /** Nascido do gerador; mover ou aceitar confirma. */
  sugerido?: boolean | null;
  /** A etiqueta do ambiente de origem. */
  spaceUid?: ElementUid | null;
}

/**
 * LOTEAMENTO (0.58.0) - QUADRA, LOTE, VIA e AREA PUBLICA.
 *
 * O parcelamento do solo (Lei 6.766/79) desenha sobre a GLEBA - que continua
 * sendo o anel de `Boundary`, com o quadro de divisas, a escritura e os
 * confrontantes. Lote NAO e `Boundary`: `medirTerreno`/`anelDoTerreno` assumem
 * UM anel de divisas, e N lotes ali dentro quebrariam quadro, envelope e erro
 * de fechamento. Por isso sao familias proprias, no molde da `SubRegiao`: nao
 * participam do arranjo planar (sao chao, nao divisoria) e nao sao construcao.
 *
 * O que e DERIVADO e nunca gravado: a faixa da via (offset do eixo), a area e
 * a testada do lote, os confrontantes por aresta, a conferencia da Lei 6.766.
 * Ver `utils/blueprintLoteamento.ts`.
 */
export const MAX_NOME_DE_QUADRA = 30;
export const MAX_NUMERO_DE_LOTE = 30;
export const MAX_NOME_DE_VIA = 60;
export const MAX_NOME_DE_AREA_PUBLICA = 60;
/** Caixa da via: de alinhamento a alinhamento, passeio incluido. */
export const MAX_LARGURA_DE_VIA_MM = 100_000;

export interface Quadra {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  /** "A", "01", "Quadra 3" - o rotulo que vai ao memorial. */
  nome: string;
  /** Contorno em planta, mm inteiros, >= 3 vertices. */
  pontos: Point[];
}

/**
 * ENCRAVADO e o lote sem frente para via - existe no desenho (o projeto pode
 * estar em curso), mas a conferencia o acusa. REMANESCENTE e a sobra da gleba
 * que nao vira lote vendavel.
 */
export const TIPOS_DE_LOTE = ['LOTE', 'ENCRAVADO', 'REMANESCENTE'] as const;
export type TipoDeLote = (typeof TIPOS_DE_LOTE)[number];

export interface Lote {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  /** A quadra a que pertence; null = lote solto (gleba sem quadras). */
  quadraId: ObjectId | null;
  /** "12", "12-A" - unico dentro da quadra, conferido fora do kernel. */
  numero: string;
  /** Contorno em planta, mm inteiros, >= 3 vertices. */
  pontos: Point[];
  /**
   * Indice da aresta que e a TESTADA (frente), na ordem de `pontos`: a aresta
   * i vai de `pontos[i]` a `pontos[(i + 1) % n]`. null = derivar pela via mais
   * proxima, como `papeisSugeridos` faz para a divisa.
   */
  testadaIndex: number | null;
  tipo: TipoDeLote;
}

export interface Via {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  /** "Rua 3", "Avenida Central". */
  nome: string;
  /** EIXO da via, polilinha aberta, >= 2 vertices, mm inteiros. */
  eixo: Point[];
  /** Caixa da via (alinhamento a alinhamento), mm. */
  larguraMm: number;
  /** Passeio de CADA lado, dentro da caixa; 0 = sem calcada desenhada. */
  calcadaMm: number;
}

/**
 * Os tipos da família "área": os quatro do LOTEAMENTO (B1) e, desde 0.61.0 (A5),
 * os temas AMBIENTAIS do CAR/SICAR — APP, Reserva Legal, vegetação nativa, área
 * consolidada, servidão administrativa e hidrografia. É a mesma geometria
 * (polígono no terreno, com nome) e a mesma ferramenta; o que muda é a conta:
 * os ambientais NÃO entram no percentual de áreas públicas do loteamento nem no
 * memorial do loteamento (ver `ehAreaDoLoteamento`).
 */
export const TIPOS_DE_AREA_DO_LOTEAMENTO = ['VERDE', 'INSTITUCIONAL', 'VIARIO', 'RESERVA'] as const;
export const TIPOS_AMBIENTAIS = ['APP', 'RESERVA_LEGAL', 'VEGETACAO_NATIVA', 'AREA_CONSOLIDADA', 'SERVIDAO', 'HIDROGRAFIA'] as const;
export const TIPOS_DE_AREA_PUBLICA = [...TIPOS_DE_AREA_DO_LOTEAMENTO, ...TIPOS_AMBIENTAIS] as const;
export type TipoDeAreaPublica = (typeof TIPOS_DE_AREA_PUBLICA)[number];
export type TipoAmbiental = (typeof TIPOS_AMBIENTAIS)[number];
export function ehAreaDoLoteamento(tipo: TipoDeAreaPublica): boolean {
  return (TIPOS_DE_AREA_DO_LOTEAMENTO as readonly string[]).includes(tipo);
}
export interface FichaDaAreaPublica {
  rotulo: string;
  /** Cor de preenchimento na planta (`#rrggbb`). */
  cor: string;
}
export const FICHA_DA_AREA_PUBLICA: Record<TipoDeAreaPublica, FichaDaAreaPublica> = {
  VERDE: { rotulo: 'Área verde / lazer', cor: '#bbf7d0' },
  INSTITUCIONAL: { rotulo: 'Área institucional', cor: '#bfdbfe' },
  VIARIO: { rotulo: 'Sistema viário', cor: '#e5e7eb' },
  RESERVA: { rotulo: 'Reserva / não edificável', cor: '#fde68a' },
  APP: { rotulo: 'APP — preservação permanente', cor: '#86efac' },
  RESERVA_LEGAL: { rotulo: 'Reserva Legal', cor: '#4ade80' },
  VEGETACAO_NATIVA: { rotulo: 'Remanescente de vegetação nativa', cor: '#a3e635' },
  AREA_CONSOLIDADA: { rotulo: 'Área rural consolidada', cor: '#fcd34d' },
  SERVIDAO: { rotulo: 'Servidão administrativa', cor: '#cbd5e1' },
  HIDROGRAFIA: { rotulo: "Hidrografia (curso ou corpo d'água)", cor: '#7dd3fc' },
};

export interface AreaPublica {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  tipo: TipoDeAreaPublica;
  /** "Praca da entrada"; null = o rotulo do tipo. */
  nome: string | null;
  /** Contorno em planta, mm inteiros, >= 3 vertices. */
  pontos: Point[];
}

/**
 * INCÊNDIO — as classes de risco dos sprinklers (0.83.0, E5.2): a lista mora no
 * kernel porque a Área de Operação pode declarar a sua. O que cada classe exige
 * (densidade, área, duração) é tabela de NORMA e mora em
 * `utils/blueprintSprinklersIncendio.ts`.
 */
export const RISCOS_DE_SPRINKLER = ['LEVE', 'ORDINARIO_1', 'ORDINARIO_2', 'EXTRA_1', 'EXTRA_2'] as const;
export type RiscoDeSprinkler = (typeof RISCOS_DE_SPRINKLER)[number];

export const MAX_NOME_DE_AREA_DE_OPERACAO = 60;

/**
 * ÁREA DE OPERAÇÃO DOS SPRINKLERS (0.83.0, E5.2 do roadmap de incêndio).
 *
 * A região em que os sprinklers abrem JUNTOS no cálculo (NBR 10897, método
 * hidráulico). Só o contorno é declarado: os sprinklers dela são DERIVADOS
 * (os do mesmo pavimento com o ponto dentro do contorno), a vazão exigida sai
 * da densidade × área do risco. Retangular ou poligonal — é sempre um contorno.
 */
export interface AreaDeOperacao {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  /** Contorno em planta, mm inteiros, >= 3 vértices. */
  pontos: Point[];
  /** O risco desta área; ausente = o do estudo. */
  risco?: RiscoDeSprinkler;
  /** "Depósito do subsolo"; ausente = numerada na tela. */
  nome?: string;
}

/**
 * BLOCO DE MASSA (0.90.0 — Estudo de Massa, fase M1).
 *
 * O volume do empreendimento ANTES da planta: um contorno em planta extrudado
 * por `pavimentos × peDireitoMm` a partir de `cotaBaseMm`. É a peça com que se
 * testa o que cabe no terreno (TO, CA, gabarito, envelope) sem desenhar uma
 * parede — torre, podium, embasamento, subsolo, galpão.
 *
 * Como a vaga, o núcleo e a sub-região, fica FORA do arranjo planar: não
 * fecha ambiente, não divide parede, não é construção no quantitativo de
 * obra. O que é DERIVADO e nunca gravado (área por pavimento, área construída,
 * altura, topo, "cabe no envelope?", acima do gabarito, área computável) mora
 * em `utils/blueprintMassa.ts`.
 *
 * `cotaBaseMm` é RELATIVA ao pavimento de referência (`levelId`, o pavimento
 * em que o bloco é desenhado — tipicamente o térreo): negativa = subsolo.
 * Podium + torre são DOIS blocos, a torre com a base no topo do podium — um
 * campo "embasamento" dentro do bloco esconderia a segunda forma em planta,
 * que é exatamente o que o estudo quer comparar.
 */
export const USOS_DO_BLOCO = ['RESIDENCIAL', 'COMERCIAL', 'MISTO', 'GARAGEM', 'LAZER', 'TECNICO'] as const;
export type UsoDoBloco = (typeof USOS_DO_BLOCO)[number];
export const ROTULO_DO_USO_DO_BLOCO: Record<UsoDoBloco, string> = {
  RESIDENCIAL: 'Residencial',
  COMERCIAL: 'Comercial',
  MISTO: 'Uso misto',
  GARAGEM: 'Garagem',
  LAZER: 'Lazer',
  TECNICO: 'Técnico',
};
export const MAX_NOME_DE_BLOCO = 40;
export const MAX_PAVIMENTOS_DO_BLOCO = 200;
/** Piso a piso padrão de um bloco novo — residencial corrente. */
export const PE_DIREITO_PADRAO_DO_BLOCO_MM = 3000;
/** Limites do piso a piso aceito: 2,0 m (técnico baixo) a 15 m (galpão). */
export const PE_DIREITO_MIN_DO_BLOCO_MM = 2000;
export const PE_DIREITO_MAX_DO_BLOCO_MM = 15000;

export interface Bloco {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  /** Pavimento de referência: onde o bloco é desenhado e de onde conta a cota. */
  levelId: ObjectId;
  /** "Torre A", "Podium", "Subsolo 1". */
  nome: string;
  /** Contorno em planta, mm inteiros, >= 3 vértices. */
  pontos: Point[];
  /** Piso do 1º pavimento do bloco, relativo ao pavimento de referência, mm inteiro. Negativo = subsolo. */
  cotaBaseMm: number;
  /** Número de pavimentos, inteiro em [1, MAX_PAVIMENTOS_DO_BLOCO]. */
  pavimentos: number;
  /** Piso a piso, mm inteiro em [PE_DIREITO_MIN, PE_DIREITO_MAX]. */
  peDireitoMm: number;
  uso: UsoDoBloco;
}

/**
 * VÉRTICE NOMEADO DO TERRENO (0.59.0).
 *
 * O memorial descritivo não fala em "lado 3": fala em "do vértice P2 ao P3". O
 * nome do vértice é o que amarra o texto ao desenho, à planta e à tabela de
 * coordenadas — e hoje ele é digitado três vezes, uma em cada peça.
 *
 * ⚠️ ANCORADO NO PONTO, não no índice do anel nem no id da divisa. É a mesma
 * decisão da etiqueta de ambiente (`Label`), e pelo mesmo motivo: o anel é
 * DERIVADO das divisas (`anelDoTerreno`), e apagar uma divisa ou inverter o
 * sentido do desenho renumera todos os índices. Um nome guardado por índice
 * apareceria colado no vértice errado, sem erro nenhum — e um memorial com os
 * vértices trocados é um documento errado que parece certo.
 *
 * O vértice que perde o seu ponto (a divisa foi apagada) fica ÓRFÃO e visível,
 * não some: someço é o que faz o nome reaparecer no lugar errado depois.
 */
/**
 * A4 (0.60.0): os tipos de limite do SIGEF — Manual Técnico de Limites e
 * Confrontações, 1ª ed. LA = artificial, LN = natural.
 */
export const TIPOS_DE_LIMITE = ['LA1', 'LA2', 'LA3', 'LA4', 'LA5', 'LA6', 'LA7', 'LN1', 'LN2', 'LN3', 'LN4', 'LN5', 'LN6'] as const;
export type TipoDeLimite = (typeof TIPOS_DE_LIMITE)[number];
export const MAX_DOCUMENTO_DO_CONFRONTANTE = 40;

export interface VerticeDoTerreno {
  uid: ElementUid;
  /** A âncora: o ponto do anel a que este nome pertence, em mm inteiros. */
  ponto: Point;
  /** "P1", "M-0001", "Vértice da esquina". */
  nome: string;
  /**
   * GeoINCRA (NTGIR): M = marco materializado, P = ponto não materializado,
   * V = virtual. Fica opcional aqui e ganha sentido pleno na fase do SIGEF.
   */
  tipo?: 'M' | 'P' | 'V';
  /** Precisão declarada do vértice, em mm. O SIGEF exige; o cadastro urbano, não. */
  sigmaMm?: number;
  /** Como foi determinado: "GNSS RTK", "estação total", "digitalização" — ou o código SIGEF (PG6, PT5…). */
  metodo?: string;
  /**
   * A4 (0.60.0) — SIGEF: os desvios-padrão por eixo (a planilha pede sigma de
   * longitude, latitude e altura separados), em mm, e a altitude elipsoidal
   * do vértice, em m. `sigmaMm` (A1) continua valendo como sigma horizontal
   * quando os por eixo não foram informados.
   */
  sigmaEMm?: number;
  sigmaNMm?: number;
  sigmaHMm?: number;
  altitudeM?: number;
  /**
   * COTA DO LEVANTAMENTO (0.127.0), em metros, no sistema do topógrafo — a mesma de `OrigemDoProjeto.cotaM`. Não é a
   * `altitudeM` (elipsoidal, do SIGEF): o levantamento de lote vem quase sempre numa RN local.
   */
  cotaM?: number;
}
export const MAX_NOME_DE_VERTICE = 40;
/** Tolerancia para dizer que o vértice nomeado é AQUELE ponto do anel. */
export const TOLERANCIA_DO_VERTICE_MM = 5;

export function findQuadra(model: BlueprintModel, id: ObjectId): Quadra {
  const q = (model.quadras ?? []).find((x) => x.id === id);
  if (!q) throw new KernelError('BLOCK_NOT_FOUND', `Quadra inexistente: ${id}`);
  return q;
}

export function findLote(model: BlueprintModel, id: ObjectId): Lote {
  const l = (model.lotes ?? []).find((x) => x.id === id);
  if (!l) throw new KernelError('PLOT_NOT_FOUND', `Lote inexistente: ${id}`);
  return l;
}

export function findVia(model: BlueprintModel, id: ObjectId): Via {
  const v = (model.vias ?? []).find((x) => x.id === id);
  if (!v) throw new KernelError('STREET_NOT_FOUND', `Via inexistente: ${id}`);
  return v;
}

export function findAreaPublica(model: BlueprintModel, id: ObjectId): AreaPublica {
  const a = (model.areasPublicas ?? []).find((x) => x.id === id);
  if (!a) throw new KernelError('PUBLIC_AREA_NOT_FOUND', `Área pública inexistente: ${id}`);
  return a;
}

export function findAreaDeOperacao(model: BlueprintModel, id: ObjectId): AreaDeOperacao {
  const a = (model.areasDeOperacao ?? []).find((x) => x.id === id);
  if (!a) throw new KernelError('OPERATION_AREA_NOT_FOUND', `Área de operação inexistente: ${id}`);
  return a;
}

export function findBloco(model: BlueprintModel, id: ObjectId): Bloco {
  const b = (model.blocos ?? []).find((x) => x.id === id);
  if (!b) throw new KernelError('MASS_NOT_FOUND', `Bloco de massa inexistente: ${id}`);
  return b;
}
export function findMuro(model: BlueprintModel, id: ObjectId): Muro {
  const m = (model.muros ?? []).find((x) => x.id === id);
  if (!m) throw new KernelError('MURO_NOT_FOUND', `Muro inexistente: ${id}`);
  return m;
}

export function findCamera(model: BlueprintModel, id: ObjectId): Camera {
  const c = (model.cameras ?? []).find((x) => x.id === id);
  if (!c) throw new KernelError('CAMERA_NOT_FOUND', `Câmera inexistente: ${id}`);
  return c;
}

export function findEtapa(model: BlueprintModel, id: ObjectId): Etapa {
  const e = (model.etapas ?? []).find((x) => x.id === id);
  if (!e) throw new KernelError('STAGE_NOT_FOUND', `Etapa inexistente: ${id}`);
  return e;
}

export function findRevestimento(model: BlueprintModel, id: ObjectId): TrechoDeRevestimento {
  const r = (model.revestimentos ?? []).find((x) => x.id === id);
  if (!r) throw new KernelError('NOT_FOUND', `Trecho de revestimento inexistente: ${id}`);
  return r;
}

export function findRodape(model: BlueprintModel, id: ObjectId): TrechoDeRodape {
  const r = (model.rodapes ?? []).find((x) => x.id === id);
  if (!r) throw new KernelError('BASEBOARD_NOT_FOUND', `Trecho de rodapé inexistente: ${id}`);
  return r;
}

export function findSubRegiao(model: BlueprintModel, id: ObjectId): SubRegiao {
  const s = (model.subRegioes ?? []).find((x) => x.id === id);
  if (!s) throw new KernelError('SUBREGION_NOT_FOUND', `Sub-região inexistente: ${id}`);
  return s;
}

export function findVistaDependente(model: BlueprintModel, id: ObjectId): VistaDependente {
  const v = (model.vistasDependentes ?? []).find((x) => x.id === id);
  if (!v) throw new KernelError('DEPENDENT_VIEW_NOT_FOUND', `Vista dependente inexistente: ${id}`);
  return v;
}

export function findGuardaCorpo(model: BlueprintModel, id: ObjectId): GuardaCorpo {
  const g = (model.guardaCorpos ?? []).find((x) => x.id === id);
  if (!g) throw new KernelError('RAILING_NOT_FOUND', `Guarda-corpo inexistente: ${id}`);
  return g;
}

/** Os quatro cantos do componente em planta (anel), inteiros. */
export function contornoDoComponente(c: Pick<Componente, 'at' | 'larguraMm' | 'profundidadeMm' | 'rotacaoGraus'>): Point[] {
  return contornoDaVaga({ at: c.at, larguraMm: c.larguraMm, comprimentoMm: c.profundidadeMm, rotacaoGraus: c.rotacaoGraus });
}

export interface Vaga {
  id: ObjectId;
  uid: ElementUid;
  parametros?: Parametros;
  levelId: ObjectId;
  /** Centro, mm inteiro. */
  at: Point;
  /** Largura (transversal ao carro) e comprimento (no sentido do carro), mm inteiros > 0. */
  larguraMm: number;
  comprimentoMm: number;
  /** Giro do comprimento em relação ao eixo Y, graus inteiros [0, 360). 0 = carro "de pé". */
  rotacaoGraus: number;
  tipo: TipoDeVaga;
  /** "12", "PCD 1". `null` = sem número. */
  numero?: string | null;
  sugerida?: boolean | null;
  /**
   * O NOME do modelo do cadastro (Modelos de componentes, 0.117.0, 09/12/2026), copiado para a peça como
   * `esquadria.nome`. Ausente = sem modelo. Até `MAX_NOME_DO_MODELO` caracteres, sem espaço nas pontas.
   */
  modelo?: string;
}

/** Os quatro cantos da vaga em planta (anel), inteiros. */
export function contornoDaVaga(v: Pick<Vaga, 'at' | 'larguraMm' | 'comprimentoMm' | 'rotacaoGraus'>): Point[] {
  const hl = v.larguraMm / 2;
  const hc = v.comprimentoMm / 2;
  const rad = (v.rotacaoGraus * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sen = Math.sin(rad);
  return [
    [-hl, -hc],
    [hl, -hc],
    [hl, hc],
    [-hl, hc],
  ].map(([x, y]) => ({ x: Math.round(v.at.x + x * cos - y * sen), y: Math.round(v.at.y + x * sen + y * cos) }));
}

export function nomeDoTipoDeNucleo(tipo: TipoDeNucleo): string {
  return tipo === 'ELEVADOR' ? 'Elevador' : 'Shaft';
}

/**
 * As disciplinas de instalação que o desenho sabe representar.
 *
 * Ar-condicionado, gás e incêndio cabem aqui sem nenhuma mudança de estrutura;
 * ficam de fora só porque ninguém os pediu ainda. Acrescentar um valor é
 * acrescentar um valor — não é mexer no modelo.
 */
export type DisciplinaDeRede = 'ELETRICA' | 'AGUA_FRIA' | 'AGUA_QUENTE' | 'ESGOTO' | 'MECANICA' | 'PLUVIAL' | 'INCENDIO' | 'FRIGORIGENA' | 'DRENO_AC';

/** As disciplinas, em lista — para os invariantes recusarem valor inventado. */
export const DISCIPLINAS: DisciplinaDeRede[] = [
  'ELETRICA',
  'AGUA_FRIA',
  'AGUA_QUENTE',
  'ESGOTO',
  // MECÂNICA (20/09/2026, roadmap E11.1): HVAC mínimo — o shaft mecânico e as
  // reservas de espaço de equipamento. Dutos, terminais e cargas ficam fora.
  'MECANICA',
  // PLUVIAL (29/09/2026, roadmap hidrossanitário E6.1): calhas, condutores e
  // caixas de areia — a água da chuva, rede independente do esgoto (NBR 10844).
  'PLUVIAL',
  // INCÊNDIO (30/09/2026, roadmap de incêndio E1.1): a rede de combate — hidrantes,
  // mangotinhos, sprinklers, VGA, bombas — num sistema só (a rede combinada é a mesma rede).
  'INCENDIO',
  // CLIMATIZAÇÃO (04/10/2026, E3.2 do roadmap de climatização, 0.92.0): a LINHA
  // FRIGORÍGENA (o par líquido/sucção em cobre isolado, da evaporadora à
  // condensadora) e o DRENO de condensado (PVC por gravidade, ou bomba de dreno).
  // Têm física diferente do duto, que continua em MECANICA.
  'FRIGORIGENA',
  'DRENO_AC',
];

/**
 * Um TRECHO de rede — o eletroduto, o cano, a coluna de esgoto.
 *
 * ─── ⚠️ O Z, QUE É A PARTE DE VERDADE DIFÍCIL ───────────────────────────────
 *
 * O kernel é 2D com alturas: `Point` tem só `x` e `y`, e a terceira dimensão
 * vem de `heightMm`, `baseMm` e da cota do pavimento. Isso não é acidente — é o
 * que faz o arranjo planar, o hash e as goldens funcionarem, e pôr `z` no
 * `Point` reescreveria o payload de todo o acervo.
 *
 * Mas uma rede é genuinamente tridimensional: o eletroduto sobe pela parede,
 * corre no forro e desce até a tomada; e o esgoto tem CAIMENTO, sem o qual ele
 * não funciona.
 *
 * A saída é o trecho ser `a`/`b` em planta MAIS DUAS COTAS. Com isso cabem:
 *
 * - a corrida horizontal numa altura (`cotaAMm === cotaBMm`);
 * - a PRUMADA (`a` e `b` no mesmo ponto, cotas diferentes);
 * - o CAIMENTO (trecho horizontal com cotas diferentes) — o caso em que errar é
 *   caro e silencioso, porque o desenho fecha do mesmo jeito.
 *
 * O que NÃO cabe, e sai declarado em vez de fingido: trecho em diagonal nos
 * três eixos ao mesmo tempo. Em instalação predial isso praticamente não
 * ocorre, e aceitar o dado sem saber desenhá-lo seria pior que recusá-lo.
 *
 * ─── E ELE NÃO PARTICIPA DO ARRANJO PLANAR ──────────────────────────────────
 *
 * Pela mesma razão que estrutura, telhado e escada não participam: um cano
 * atravessando a sala não parte o ambiente. Se entrasse no grafo, área de piso,
 * rodapé e revestimento mudariam por causa de um encanamento.
 */
/**
 * MATERIAL DO TUBO de água (28/09/2026, E1.1 do roadmap hidrossanitário). O
 * VOCABULÁRIO mora no kernel (é dado do desenho); a física — diâmetro interno,
 * rugosidade — mora em `utils/blueprintHidraulicaPressao.ts`.
 */
export const MATERIAIS_DE_TUBO = [
  'PVC_SOLDAVEL',
  'CPVC',
  'PPR',
  'COBRE',
  // Incêndio E1.2 (30/09/2026, kernel 0.80.0): os tubos da rede de combate.
  'ACO_GALVANIZADO',
  'ACO_CARBONO',
  'CPVC_INCENDIO',
  // Climatização E7.1 (05/10/2026, kernel 0.93.0): os DUTOS. Sem padrão de disciplina —
  // o duto já desenhado não muda de chave no quantitativo; material só quando declarado.
  'CHAPA_GALVANIZADA',
  'PAINEL_PREISOLADO',
  'DUTO_FLEXIVEL',
] as const;
export type MaterialDeTubo = (typeof MATERIAIS_DE_TUBO)[number];

/**
 * Os materiais que cada rede ADMITE (incêndio E1.2) — a invariante recusa o
 * resto. A rede de incêndio é de metal ou de CPVC próprio para sprinkler; a
 * água, dos plásticos e do cobre de sempre. Disciplina ausente = sem material.
 */
export const MATERIAIS_DA_DISCIPLINA: Partial<Record<DisciplinaDeRede, readonly MaterialDeTubo[]>> = {
  AGUA_FRIA: ['PVC_SOLDAVEL', 'CPVC', 'PPR', 'COBRE'],
  AGUA_QUENTE: ['PVC_SOLDAVEL', 'CPVC', 'PPR', 'COBRE'],
  INCENDIO: ['ACO_GALVANIZADO', 'ACO_CARBONO', 'CPVC_INCENDIO', 'COBRE'],
  // Climatização E3.2 (0.92.0): a linha é cobre; o dreno é PVC (soldável ou CPVC perto do calor).
  FRIGORIGENA: ['COBRE'],
  DRENO_AC: ['PVC_SOLDAVEL', 'CPVC'],
  // Climatização E7.1 (0.93.0): o duto é chapa, painel pré-isolado ou flexível (este, só redondo).
  MECANICA: ['CHAPA_GALVANIZADA', 'PAINEL_PREISOLADO', 'DUTO_FLEXIVEL'],
};

/** A SEÇÃO da calha (E6.2, kernel 0.67.0): a meia-cana e a retangular (a da platibanda). */
export const SECOES_DE_CALHA = ['SEMICIRCULAR', 'RETANGULAR'] as const;
export type SecaoDeCalha = (typeof SECOES_DE_CALHA)[number];

/**
 * O material de quem NÃO declarou: PVC soldável na água fria, CPVC na quente —
 * o que o lançamento automático sempre supôs. Outras redes não têm material.
 */
export function materialPadraoDaDisciplina(d: DisciplinaDeRede): MaterialDeTubo | null {
  return d === 'AGUA_FRIA' ? 'PVC_SOLDAVEL' : d === 'AGUA_QUENTE' ? 'CPVC' : d === 'INCENDIO' ? 'ACO_GALVANIZADO' : d === 'FRIGORIGENA' ? 'COBRE' : d === 'DRENO_AC' ? 'PVC_SOLDAVEL' : null;
}

/** O material efetivo do trecho: o declarado, senão o padrão da disciplina. */
export function materialDoTrecho(t: Pick<Trecho, 'disciplina' | 'material'>): MaterialDeTubo | null {
  return t.material ?? materialPadraoDaDisciplina(t.disciplina);
}

export interface Trecho {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /** Parâmetros personalizados — ver `assertParametros`. Ausente = nenhum. */
  parametros?: Parametros;
  /** O pavimento de onde as cotas são medidas. Removê-lo leva o trecho junto. */
  levelId: ObjectId;
  disciplina: DisciplinaDeRede;
  a: Point;
  b: Point;
  /** Cota da ponta `a`, em mm do PISO do pavimento. Pode ser negativa (enterrado). */
  cotaAMm: number;
  /** Cota da ponta `b`. Igual à de `a` num trecho horizontal. */
  cotaBMm: number;
  /**
   * O diâmetro NOMINAL, em mm — é por ele que se compra.
   *
   * Um só campo para as quatro disciplinas de propósito: eletroduto de 25 mm e
   * cano de 25 mm são a mesma pergunta ("que bitola?"), e separar em
   * `diametroMm` e `bitolaMm` daria dois campos que nunca estão os dois
   * preenchidos.
   */
  bitolaMm: number;
  /** Item do catálogo (SINAPI, base própria) — o que liga o trecho ao orçamento. */
  itemCode?: string | null;
  /** Como o projeto chama o trecho: "AF-1", "Coluna 3". `null` = sem rótulo. */
  rotulo?: string | null;
  /**
   * A que CIRCUITO este trecho pertence. Ausente = não atribuído.
   *
   * ⚠️ É daqui que sai a SEÇÃO escrita ao lado do traço na prancha (`#2,5`): ela
   * é a do circuito, declarada, e não um número novo. Um campo de seção no
   * trecho poderia divergir do circuito que ele alimenta, e a prancha passaria a
   * dizer 2,5 num traço que o quadro de cargas conta como 4.
   *
   * Só faz sentido em `disciplina: 'ELETRICA'`; a invariante recusa nas outras.
   *
   * ─── VÁRIOS CIRCUITOS NO MESMO ELETRODUTO (15/09/2026) ───────────────────
   *
   * Era UM circuito por trecho — hipótese minha, não norma. A NBR 5410 admite
   * vários circuitos no mesmo eletroduto (6.2.5.6, 6.2.11), com a taxa de
   * ocupação (6.2.11.1.6) e o fator de agrupamento (Tab. 42) cobrando por
   * isso. O tronco que sai do quadro é compartilhado por construção. Então o
   * trecho carrega o CONJUNTO dos circuitos que passam por ele, sem repetição,
   * na ordem em que foram declarados. Vazio/ausente = eletroduto sem circuito
   * (o "solto" do quadro de cargas). No canônico sai como `circuitos`
   * (índices), e o `circuito` escalar antigo é lido como lista de um.
   */
  circuitoIds?: ObjectId[] | null;
  /**
   * Quantos CONDUTORES passam dentro do eletroduto.
   *
   * ⚠️ São os traços cruzando a linha na prancha — a convenção que diz, de
   * relance, se ali vão fase e neutro (2), com retorno (3) ou com terra (4).
   * DECLARADO, nunca derivado: quantos fios passam é decisão de projeto, e
   * contá-los a partir do desenho seria inventar dimensionamento.
   */
  condutores?: number | null;
  /**
   * MATERIAL declarado (E1.1, kernel 0.63.0). Só em água fria e quente; ausente
   * = o padrão da disciplina (`materialPadraoDaDisciplina`). Omitido do canônico
   * quando ausente — desenho anterior não muda de hash.
   */
  material?: MaterialDeTubo | null;
  /**
   * CALHA (E6.2, kernel 0.67.0): o trecho pluvial que é calha, e não tubo. Na
   * SEMICIRCULAR `bitolaMm` é o diâmetro; na RETANGULAR é a LARGURA e
   * `alturaCalhaMm` a altura útil. Só em PLUVIAL; ausente = tubo. Omitidos do
   * canônico quando ausentes — desenho anterior não muda de hash.
   */
  secaoCalha?: SecaoDeCalha | null;
  alturaCalhaMm?: number | null;
  /**
   * Gerado pelo LANÇAMENTO AUTOMÁTICO de eletrodutos (13/09/2026) e ainda não
   * confirmado — o irmão de `Terminal.sugerida`. Desenha-se pontilhado fino;
   * MOVER o trecho ou aceitá-lo (SetTrechoProps `sugerido: false`) limpa a
   * marca. É o que separa "o sistema propôs este caminho" de "o projetista
   * decidiu este caminho" — somar é registro, decidir é projeto.
   *
   * Omitido no canônico quando falso, como os demais campos novos.
   */
  sugerido?: boolean | null;
  /**
   * LINHA FRIGORÍGENA (0.92.0, E3.2): o par corre junto, então é UM trecho com
   * dois diâmetros — `bitolaMm` é a linha de LÍQUIDO e esta é a de SUCÇÃO (mm
   * inteiro > 0). Só em `FRIGORIGENA`; ausente = igual à de líquido.
   */
  bitolaSuccaoMm?: number | null;
  /** ISOLAMENTO térmico do tubo/duto, mm inteiro ≥ 0 — FRIGORIGENA, DRENO_AC e MECANICA. Ausente = sem isolamento. */
  isolamentoMm?: number | null;
  /**
   * DUTO RETANGULAR (0.93.0, climatização E7.1): a ALTURA da seção, mm inteiro > 0;
   * com ela, `bitolaMm` é a LARGURA. Só em MECANICA e não em duto flexível.
   * Ausente = duto redondo de diâmetro `bitolaMm` (como sempre foi). Campo
   * próprio, e não `secaoCalha`: sete módulos do pluvial tratam como calha
   * qualquer trecho com `secaoCalha`, sem olhar a disciplina.
   */
  alturaDutoMm?: number | null;
}

/**
 * Um TERMINAL — onde a rede encontra quem a usa: tomada, ponto de água, ralo.
 *
 * ⚠️ `tipo` é TEXTO LIVRE, e o que agrupa no quantitativo é o `itemCode`. Um
 * enum aqui teria de listar tomada, interruptor, luminária, torneira, chuveiro,
 * ralo, caixa sifonada, registro… por disciplina, e envelheceria no primeiro
 * projeto que usasse uma peça fora da lista. O código de catálogo já é a
 * identidade que o orçamento entende — é a mesma escolha do `itemCode` das
 * camadas de parede.
 */
/**
 * O que um ponto ELÉTRICO é, na taxonomia de projeto.
 *
 * ─── ⚠️ POR QUE ISTO É CAMPO FECHADO, E NÃO TEXTO LIVRE ────────────────────
 *
 * `tipo` continua sendo o texto do projetista ("TUG cozinha", "arandela da
 * varanda") — é como ele chama a peça, e ninguém deve ter de escolher entre
 * escrever o que quer e ser contado direito.
 *
 * Isto é a CLASSIFICAÇÃO, e ela precisa ser fechada porque dela saem os grupos,
 * as somas por família e — adiante — a entidade IFC certa: luminária, tomada e
 * ponto de dados são três coisas diferentes para quem recebe o modelo. Com
 * texto livre, "TUG", "tug" e "Tomada de uso geral" seriam três famílias, e a
 * contagem sairia plausível e errada.
 *
 * Taxonomia informada pelo usuário em 09/09/2026:
 *   1. Iluminação — teto, parede (arandela), piso/jardim
 *   2. Tomadas — TUG (uso geral), TUE (uso específico)
 *   3. Especiais e dados — telefone, TV, rede, USB
 *
 * E o DÉCIMO (10/09/2026), da NBR 5410 9.5.2.3: o PONTO DE LIGAÇÃO DIRETA —
 * chuveiro, aquecedor de água, torneira elétrica —, que a norma manda ligar
 * SEM tomada de corrente. Ele fica no grupo das tomadas (é ponto de força),
 * mas não é tomada: a conferência da norma acusa aquecedor em TUE.
 *
 * E o DÉCIMO PRIMEIRO (10/09/2026): o INTERRUPTOR — o comando do ponto de
 * luz, que a NBR 5410 (9.5.2.1.1) exige em todo cômodo. Não é ponto de
 * utilização, é comando: fica em grupo próprio, e a `comando` (letra) é o que
 * o liga à luminária que ele acende.
 */
export const TIPOS_DE_PONTO_ELETRICO = [
  'ILUMINACAO_TETO',
  'ILUMINACAO_PAREDE',
  'ILUMINACAO_PISO',
  'TUG',
  'TUE',
  'DADOS_TELEFONE',
  'DADOS_TV',
  'DADOS_REDE',
  'DADOS_USB',
  'LIGACAO_DIRETA',
  'INTERRUPTOR',
  // E1.1 do roadmap elétrico (29/09/2026, kernel 0.69.0) — os EQUIPAMENTOS que
  // o benchmark do AltoQi mostrou faltando: cada um é um ponto de força com
  // carga própria, circuito exclusivo quando passa de 10 A (9.5.3.1), e grupo
  // de demanda MOTOR quando tem motor. Antes viravam "TUE" ou texto livre, e o
  // quadro de cargas não sabia distinguir o ar-condicionado da máquina de lavar.
  'AR_CONDICIONADO',
  'MOTOR_BOMBA',
  'VENTILADOR_EXAUSTOR',
  'PORTAO',
  'CARREGADOR_VE',
  // A campainha é carga mínima nos "especiais"; a ESPERA é o ponto para
  // equipamento ainda não definido (sem potência padrão: ninguém a conhece).
  'CAMPAINHA',
  'PONTO_ESPERA',
  // O ponto de ATERRAMENTO não é carga: não entra em circuito nem em demanda —
  // é o lugar da haste/BEP no desenho, para a E7 (aterramento) e o quantitativo.
  'ATERRAMENTO',
  // A CAIXA DE PASSAGEM (E1.2, kernel 0.70.0): infraestrutura, não carga — a
  // caixa 4×4 (ou octogonal) onde o eletroduto emenda ou muda de direção. Tem
  // medidas (as da caixa), conta no quantitativo e sai no IFC como caixa.
  'CAIXA_PASSAGEM',
  // A ENTRADA DE ENERGIA (E4.3, kernel 0.77.0): o ponto de ENTRADA DE SERVIÇO
  // (poste/mureta, onde o ramal da concessionária chega) e o MEDIDOR (um por
  // unidade consumidora). Infraestrutura, não carga: sem circuito, sem fio
  // derivado; ligam-se a um QUADRO (`Terminal.quadroId`) — o de medição.
  'ENTRADA_SERVICO',
  'MEDIDOR',
] as const;

export type TipoDePontoEletrico = (typeof TIPOS_DE_PONTO_ELETRICO)[number];

/**
 * Os tipos que são INFRAESTRUTURA, não carga: não pedem circuito, não são
 * "ponto fora de circuito" no quadro de cargas nem no executivo. Um lugar só
 * para o kernel, o pré-dimensionamento e a fiação lerem igual.
 */
export const TIPOS_DE_INFRAESTRUTURA_ELETRICA: ReadonlySet<TipoDePontoEletrico> = new Set<TipoDePontoEletrico>(['ATERRAMENTO', 'CAIXA_PASSAGEM', 'ENTRADA_SERVICO', 'MEDIDOR']);

/**
 * As VARIANTES do interruptor, na simbologia informada pelo usuário em
 * 10/09/2026: uma, duas e três seções (círculo dividido, uma letra por seção),
 * paralelo / three-way (círculo cheio) e intermediário / four-way (metade
 * hachurada). Campo FECHADO porque dele sai o símbolo — texto livre daria
 * "three way", "3 way" e "paralelo" como três desenhos diferentes.
 */
export const TIPOS_DE_INTERRUPTOR = [
  'UMA_SECAO',
  'DUAS_SECOES',
  'TRES_SECOES',
  'PARALELO',
  'INTERMEDIARIO',
] as const;

export type TipoDeInterruptor = (typeof TIPOS_DE_INTERRUPTOR)[number];

/**
 * O que um ponto HIDRÁULICO é (17/09/2026: *"Hidráulica (MEP) estão faltando
 * componentes como: conexões, caixa d'água, ralo etc."*).
 *
 * Campo FECHADO pela mesma razão do `tipoEletrico`: dele saem o grupo, o
 * símbolo, a contagem, a entidade IFC e — o que a hidráulica tem a mais — o
 * PESO da NBR 5626 (vazão de projeto) e as UHC da NBR 8160 (esgoto), que o
 * lançamento automático usa para dar o diâmetro. `tipo` segue sendo o texto do
 * projetista ("chuveiro da suíte").
 *
 * Um mesmo tipo pode existir em MAIS DE UMA disciplina (o chuveiro tem ponto
 * de água fria, de água quente e de esgoto): um aparelho é N terminais no mesmo
 * (x, y) com cotas diferentes — é como a instalação é de verdade, e não exige
 * entidade nova. `DISCIPLINAS_DO_PONTO_HIDRAULICO` diz quais valem para cada um.
 *
 *   consumo    — torneira, torneira de jardim, chuveiro, lavatório, pia, tanque,
 *                máquina de lavar, vaso sanitário, ducha higiênica
 *   reservação — reservatório (caixa d'água), bomba, aquecedor
 *   esgoto     — ralo seco, ralo sifonado, caixa sifonada, caixa de inspeção,
 *                caixa de gordura
 *   registros  — gaveta, pressão, válvula de retenção, hidrômetro (sobre o trecho)
 *   conexões   — joelho 90/45, tê, luva, redução (peça FORÇADA pelo usuário; as
 *                demais são DERIVADAS dos encontros de trechos, sem entidade)
 */
export const TIPOS_DE_PONTO_HIDRAULICO = [
  'TORNEIRA',
  'TORNEIRA_JARDIM',
  'CHUVEIRO',
  'LAVATORIO',
  'PIA_COZINHA',
  'TANQUE',
  'MAQUINA_LAVAR',
  'VASO_SANITARIO',
  'DUCHA_HIGIENICA',
  // 28/09/2026 (E0.4 do roadmap hidrossanitário): o que o benchmark AltoQi achou faltando.
  'BIDE',
  'BANHEIRA',
  'MICTORIO',
  'VALVULA_DESCARGA',
  'PONTO_ESPERA',
  'RESERVATORIO',
  'BOMBA',
  'AQUECEDOR',
  'TORNEIRA_BOIA',
  'RALO_SECO',
  'RALO_SIFONADO',
  'RALO_LINEAR',
  'CAIXA_SIFONADA',
  'CAIXA_INSPECAO',
  'CAIXA_GORDURA',
  // 29/09/2026 (E5.3): a ligação do coletor predial à rede pública, no limite do lote.
  'LIGACAO_ESGOTO',
  // 29/09/2026 (E6.1): as águas pluviais — ralo (de piso ou o bocal da calha),
  // caixa de areia e a saída para a sarjeta ou a rede pluvial.
  'RALO_PLUVIAL',
  'CAIXA_AREIA',
  'LIGACAO_PLUVIAL',
  // 29/09/2026 (E7.1): o tratamento individual (NBR 7229/13969) — onde não há
  // rede pública de esgoto, o coletor vai ao tanque, ao filtro e ao sumidouro.
  'TANQUE_SEPTICO',
  'FILTRO_ANAEROBIO',
  'SUMIDOURO',
  // 15/11/2026 (0.109.0, PA8c do prédio automático): a drenagem da garagem no subsolo — a caixa separadora de água e
  // óleo (o piso da garagem leva óleo; a NBR 8160 a pede antes da rede) e o poço de recalque com as bombas (o piso abaixo
  // da rede pública não escoa por gravidade).
  'CAIXA_SEPARADORA',
  'POCO_DE_RECALQUE',
  'REGISTRO_GAVETA',
  'REGISTRO_PRESSAO',
  'VALVULA_RETENCAO',
  'REGISTRO_ESFERA',
  'VRP',
  'HIDROMETRO',
  'CONEXAO_JOELHO_90',
  'CONEXAO_JOELHO_45',
  'CONEXAO_TE',
  'CONEXAO_LUVA',
  'CONEXAO_REDUCAO',
  // 30/09/2026 (incêndio E1.1): a rede de combate a incêndio. Os PREVENTIVOS
  // (extintor, placa, luminária de emergência, detector, alarme) não são pontos
  // hidráulicos e nascem na E7, com o comportamento deles.
  'HIDRANTE_SIMPLES',
  'HIDRANTE_DUPLO',
  'MANGOTINHO',
  'HIDRANTE_RECALQUE',
  'SPRINKLER',
  'VGA',
  'CHAVE_FLUXO',
  'BOMBA_INCENDIO',
  'BOMBA_JOCKEY',
  'PRESSOSTATO',
  // 01/10/2026 (incêndio E7.1, 0.85.0): os PREVENTIVOS entram na mesma lista
  // porque são terminais da disciplina INCENDIO (menu, numeração, símbolo,
  // quantitativo e IFC já sabem tratar um tipo daqui) — mas NÃO ligam em tubo:
  // o cálculo da rede só olha os tipos que conhece.
  'EXTINTOR',
  // 01/10/2026 (incêndio E7.2, 0.86.0): a placa de sinalização — de equipamento
  // (aponta para ele) ou de rota de fuga (a direção é a rotação da peça).
  'PLACA',
  // 01/10/2026 (incêndio E7.3, 0.87.0): a luminária de emergência (bloco autônomo).
  'LUMINARIA_EMERGENCIA',
  // 01/10/2026 (incêndio E7.4, 0.88.0): detecção e alarme — os do laço apontam
  // a CENTRAL deles (`centralAlarmeId`) — e o preventivo personalizado
  // (ventilador de pressurização, motor, o que o cadastro trouxer).
  'DETECTOR_FUMACA',
  'DETECTOR_TEMPERATURA',
  'ACIONADOR_MANUAL',
  'AVISADOR',
  'CENTRAL_ALARME',
  'PREVENTIVO_PERSONALIZADO',
  // 01/10/2026 (incêndio pós-roadmap, Fase F, 0.89.0): o MANÔMETRO (o kit da VGA e da casa de
  // bombas — sobre o trecho) e o DETECTOR DE CHAMA (do laço, cobertura por cone).
  'MANOMETRO',
  'DETECTOR_CHAMA',
  // 04/10/2026 (climatização E3.1, 0.92.0): o EQUIPAMENTO como peça da REDE — e não
  // mais só reserva de espaço (achado 1 do benchmark). Evaporadoras por tipo,
  // condensadoras split e VRF, o derivador do VRF, o exaustor, a bomba e o ponto
  // de dreno, a caixa de distribuição e os TERMINAIS DE AR com taxonomia (E3.3),
  // mais o equipamento personalizado (o cadastro de tipos dá nome e item).
  'EVAPORADORA_HI_WALL',
  'EVAPORADORA_PISO_TETO',
  'EVAPORADORA_CASSETE',
  'EVAPORADORA_DUTADA',
  'CONDENSADORA_SPLIT',
  'CONDENSADORA_VRF',
  'DERIVADOR_VRF',
  'EXAUSTOR_AR',
  'BOMBA_DRENO',
  'PONTO_DRENO',
  'CAIXA_DISTRIBUICAO_AR',
  'DIFUSOR',
  'GRELHA_INSUFLAMENTO',
  'GRELHA_RETORNO',
  'BOCAL_AR',
  'TOMADA_AR_EXTERIOR',
  'VENEZIANA_AR',
  'CAIXA_PLENUM',
  'DAMPER',
  'EQUIPAMENTO_CLIMATIZACAO',
  // 10/10/2026 (climatização, pendências C4/C6, 0.94.0): o COLETOR do VRF (header —
  // a divisão em 3 ou mais ramais num ponto só, onde o derivador "Y" não serve) e o
  // SIFÃO do dreno de condensado (a peça que o quantitativo conta).
  'COLETOR_VRF',
  'SIFAO_DRENO',
] as const;

/** Climatização E3.1: as famílias, para quem precisa decidir sem conhecer a lista. */
export const TIPOS_DE_EVAPORADORA = ['EVAPORADORA_HI_WALL', 'EVAPORADORA_PISO_TETO', 'EVAPORADORA_CASSETE', 'EVAPORADORA_DUTADA'] as const satisfies readonly TipoDePontoHidraulico[];
export const TIPOS_DE_CONDENSADORA = ['CONDENSADORA_SPLIT', 'CONDENSADORA_VRF'] as const satisfies readonly TipoDePontoHidraulico[];
export const TIPOS_DE_TERMINAL_DE_AR = ['DIFUSOR', 'GRELHA_INSUFLAMENTO', 'GRELHA_RETORNO', 'BOCAL_AR', 'TOMADA_AR_EXTERIOR', 'VENEZIANA_AR', 'CAIXA_PLENUM', 'DAMPER'] as const satisfies readonly TipoDePontoHidraulico[];
/** Os que têm CAPACIDADE (BTU/h) declarável: quem troca calor. */
export const TIPOS_COM_CAPACIDADE = [...TIPOS_DE_EVAPORADORA, ...TIPOS_DE_CONDENSADORA, 'EQUIPAMENTO_CLIMATIZACAO'] as const satisfies readonly TipoDePontoHidraulico[];
/** Climatização E7.2 (0.93.0): os tipos com VAZÃO de ar declarável. */
export const TIPOS_COM_VAZAO = ['DIFUSOR', 'GRELHA_INSUFLAMENTO', 'GRELHA_RETORNO', 'BOCAL_AR', 'TOMADA_AR_EXTERIOR', 'VENEZIANA_AR', 'EXAUSTOR_AR', 'EVAPORADORA_DUTADA', 'CAIXA_DISTRIBUICAO_AR'] as const satisfies readonly TipoDePontoHidraulico[];
export const TIPOS_DE_CLIMATIZACAO = [...TIPOS_DE_EVAPORADORA, ...TIPOS_DE_CONDENSADORA, 'DERIVADOR_VRF', 'COLETOR_VRF', 'EXAUSTOR_AR', 'BOMBA_DRENO', 'PONTO_DRENO', 'SIFAO_DRENO', 'CAIXA_DISTRIBUICAO_AR', ...TIPOS_DE_TERMINAL_DE_AR, 'EQUIPAMENTO_CLIMATIZACAO'] as const satisfies readonly TipoDePontoHidraulico[];
/** As peças do SISTEMA da condensadora no meio da linha (0.94.0): o derivador e o coletor do VRF. */
export const TIPOS_DE_DIVISAO_DO_VRF = ['DERIVADOR_VRF', 'COLETOR_VRF'] as const satisfies readonly TipoDePontoHidraulico[];
/** Quem pode apontar uma condensadora (`condensadoraId`): as evaporadoras e as peças de divisão do VRF. */
export const TIPOS_QUE_LIGAM_NA_CONDENSADORA = [...TIPOS_DE_EVAPORADORA, ...TIPOS_DE_DIVISAO_DO_VRF] as const satisfies readonly TipoDePontoHidraulico[];

export type TipoDePontoHidraulico = (typeof TIPOS_DE_PONTO_HIDRAULICO)[number];

/** O papel do reservatório (E4.2): quem distribui e quem é recalcado. */
export const PAPEIS_DO_RESERVATORIO = ['SUPERIOR', 'INFERIOR'] as const;
export type PapelDoReservatorio = (typeof PAPEIS_DO_RESERVATORIO)[number];
/** A forma do reservatório (E4.2). */
export const FORMAS_DO_RESERVATORIO = ['PRISMA', 'CILINDRO'] as const;
export type FormaDoReservatorio = (typeof FORMAS_DO_RESERVATORIO)[number];
/**
 * A POSIÇÃO do sprinkler (incêndio E1.1): pendente (defletor para baixo, sob o
 * forro), em pé (upright, sobre a tubulação aparente) e lateral (na parede).
 */
export const POSICOES_DO_SPRINKLER = ['PENDENTE', 'EM_PE', 'LATERAL'] as const;
export type PosicaoDoSprinkler = (typeof POSICOES_DO_SPRINKLER)[number];
/** Fator K do sprinkler em L/min/bar^½ — inteiro; o padrão da ficha vale quando ausente. */
export const FATOR_K_MAXIMO = 1000;
/**
 * Um PONTO DA CURVA da bomba (incêndio E4.1): vazão em L/min e altura
 * manométrica em mm de coluna d'água, inteiros (o kernel só guarda inteiros).
 */
export interface PontoDaCurvaDaBomba {
  vazaoLmin: number;
  alturaMm: number;
}
/** Quantos pontos a curva da bomba precisa, no mínimo (para interpolar com sentido). */
export const PONTOS_MINIMOS_DA_CURVA = 3;

const AF_AQ: DisciplinaDeRede[] = ['AGUA_FRIA', 'AGUA_QUENTE'];
const AF_AQ_ESG: DisciplinaDeRede[] = ['AGUA_FRIA', 'AGUA_QUENTE', 'ESGOTO'];
const ESG: DisciplinaDeRede[] = ['ESGOTO'];
const PLU: DisciplinaDeRede[] = ['PLUVIAL'];
// A espera e as conexões forçadas servem a qualquer rede de tubo — a pluvial também (E6.1).
const TUBOS: DisciplinaDeRede[] = ['AGUA_FRIA', 'AGUA_QUENTE', 'ESGOTO', 'PLUVIAL', 'INCENDIO'];
const INC: DisciplinaDeRede[] = ['INCENDIO'];
// Gaveta e retenção também são peças da rede de incêndio (sucção, recalque, colunas).
const AF_AQ_INC: DisciplinaDeRede[] = ['AGUA_FRIA', 'AGUA_QUENTE', 'INCENDIO'];

/** Em que disciplinas cada tipo hidráulico pode existir — a invariante recusa o resto. */
export const DISCIPLINAS_DO_PONTO_HIDRAULICO: Record<TipoDePontoHidraulico, DisciplinaDeRede[]> = {
  TORNEIRA: AF_AQ,
  TORNEIRA_JARDIM: ['AGUA_FRIA'],
  CHUVEIRO: AF_AQ_ESG,
  LAVATORIO: AF_AQ_ESG,
  PIA_COZINHA: AF_AQ_ESG,
  TANQUE: AF_AQ_ESG,
  MAQUINA_LAVAR: AF_AQ_ESG,
  VASO_SANITARIO: ['AGUA_FRIA', 'ESGOTO'],
  DUCHA_HIGIENICA: AF_AQ,
  BIDE: AF_AQ_ESG,
  BANHEIRA: AF_AQ_ESG,
  MICTORIO: ['AGUA_FRIA', 'ESGOTO'],
  // A válvula de descarga alimenta a bacia SEM caixa acoplada — só água fria.
  VALVULA_DESCARGA: ['AGUA_FRIA'],
  // A espera é ponto para o futuro, em qualquer rede.
  PONTO_ESPERA: TUBOS,
  // Incêndio E3.2: também a caixa SÓ de incêndio (a RTI exclusiva, fonte por gravidade).
  RESERVATORIO: ['AGUA_FRIA', 'INCENDIO'],
  BOMBA: ['AGUA_FRIA'],
  // O aquecedor é ALIMENTADO pela água fria e é a ORIGEM da rede quente.
  AQUECEDOR: AF_AQ,
  // A boia é a ENTRADA da caixa d'água: fica na água fria.
  TORNEIRA_BOIA: ['AGUA_FRIA'],
  RALO_SECO: ESG,
  RALO_SIFONADO: ESG,
  RALO_LINEAR: ESG,
  CAIXA_SIFONADA: ESG,
  CAIXA_INSPECAO: ESG,
  LIGACAO_ESGOTO: ESG,
  RALO_PLUVIAL: PLU,
  CAIXA_AREIA: PLU,
  LIGACAO_PLUVIAL: PLU,
  TANQUE_SEPTICO: ESG,
  CAIXA_SEPARADORA: ESG,
  POCO_DE_RECALQUE: ESG,
  FILTRO_ANAEROBIO: ESG,
  SUMIDOURO: ESG,
  CAIXA_GORDURA: ESG,
  REGISTRO_GAVETA: AF_AQ_INC,
  REGISTRO_PRESSAO: AF_AQ,
  VALVULA_RETENCAO: AF_AQ_INC,
  REGISTRO_ESFERA: AF_AQ,
  VRP: AF_AQ,
  HIDROMETRO: ['AGUA_FRIA'],
  CONEXAO_JOELHO_90: TUBOS,
  CONEXAO_JOELHO_45: TUBOS,
  CONEXAO_TE: TUBOS,
  CONEXAO_LUVA: TUBOS,
  CONEXAO_REDUCAO: TUBOS,
  HIDRANTE_SIMPLES: INC,
  HIDRANTE_DUPLO: INC,
  MANGOTINHO: INC,
  HIDRANTE_RECALQUE: INC,
  SPRINKLER: INC,
  VGA: INC,
  CHAVE_FLUXO: INC,
  BOMBA_INCENDIO: INC,
  BOMBA_JOCKEY: INC,
  PRESSOSTATO: INC,
  EXTINTOR: INC,
  PLACA: INC,
  LUMINARIA_EMERGENCIA: INC,
  DETECTOR_FUMACA: INC,
  DETECTOR_TEMPERATURA: INC,
  MANOMETRO: INC,
  DETECTOR_CHAMA: INC,
  ACIONADOR_MANUAL: INC,
  AVISADOR: INC,
  CENTRAL_ALARME: INC,
  PREVENTIVO_PERSONALIZADO: INC,
  // Climatização E3.1/E3.3 (0.92.0): o equipamento liga na LINHA; o dreno no DRENO; o ar na MECANICA.
  EVAPORADORA_HI_WALL: ['FRIGORIGENA'],
  EVAPORADORA_PISO_TETO: ['FRIGORIGENA'],
  EVAPORADORA_CASSETE: ['FRIGORIGENA'],
  // E7 (05/10/2026): a dutada também SOPRA NO DUTO — a rede de ar (MECANICA) parte dela.
  EVAPORADORA_DUTADA: ['FRIGORIGENA', 'MECANICA'],
  CONDENSADORA_SPLIT: ['FRIGORIGENA'],
  CONDENSADORA_VRF: ['FRIGORIGENA'],
  DERIVADOR_VRF: ['FRIGORIGENA'],
  COLETOR_VRF: ['FRIGORIGENA'],
  EXAUSTOR_AR: ['MECANICA'],
  BOMBA_DRENO: ['DRENO_AC'],
  PONTO_DRENO: ['DRENO_AC'],
  SIFAO_DRENO: ['DRENO_AC'],
  CAIXA_DISTRIBUICAO_AR: ['MECANICA'],
  DIFUSOR: ['MECANICA'],
  GRELHA_INSUFLAMENTO: ['MECANICA'],
  GRELHA_RETORNO: ['MECANICA'],
  BOCAL_AR: ['MECANICA'],
  TOMADA_AR_EXTERIOR: ['MECANICA'],
  VENEZIANA_AR: ['MECANICA'],
  CAIXA_PLENUM: ['MECANICA'],
  DAMPER: ['MECANICA'],
  EQUIPAMENTO_CLIMATIZACAO: ['FRIGORIGENA', 'DRENO_AC', 'MECANICA'],
};

/** INCÊNDIO (0.88.0, E7.4): os tipos que entram no LAÇO de uma central de alarme. */
export const TIPOS_DO_LACO_DE_ALARME: readonly string[] = ['DETECTOR_FUMACA', 'DETECTOR_TEMPERATURA', 'DETECTOR_CHAMA', 'ACIONADOR_MANUAL', 'AVISADOR'];

/** INCÊNDIO (0.86.0, E7.2): o código da placa — letra(s) + número (E5, S12). O catálogo mora em `blueprintSinalizacao`. */
export const PADRAO_DO_CODIGO_DE_PLACA = /^[A-Z]{1,2}\d{1,2}$/;

/**
 * INCÊNDIO (0.85.0, E7.1): o agente do extintor. As classes de fogo que cada
 * um combate são derivadas (`blueprintExtintores`), não gravadas.
 */
export const AGENTES_EXTINTORES = ['AGUA', 'ESPUMA', 'PQS_BC', 'PQS_ABC', 'CO2'] as const;
export type AgenteExtintor = (typeof AGENTES_EXTINTORES)[number];

/**
 * A capacidade extintora como se escreve no extintor: "2-A:20-B:C", "20-B:C",
 * "2-A". Partes na ordem A, B, C, cada uma no máximo uma vez.
 */
export function capacidadeExtintoraValida(s: string): boolean {
  const partes = s.split(':');
  if (!s || partes.some((p) => !p)) return false;
  const ordem = partes.map((p) => (/^[1-9]\d{0,2}-A$/.test(p) ? 0 : /^[1-9]\d{0,3}-B$/.test(p) ? 1 : p === 'C' ? 2 : -1));
  return ordem.every((k, i) => k >= 0 && (i === 0 || k > ordem[i - 1]));
}

export interface Terminal {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /** Parâmetros personalizados — ver `assertParametros`. Ausente = nenhum. */
  parametros?: Parametros;
  levelId: ObjectId;
  disciplina: DisciplinaDeRede;
  /** "Tomada baixa", "Ponto de água fria", "Ralo sifonado". Texto livre. */
  tipo: string;
  at: Point;
  /** Cota em mm do piso do pavimento. Uma tomada baixa fica em 300. */
  cotaMm: number;
  itemCode?: string | null;
  rotulo?: string | null;
  /**
   * Qual CIRCUITO alimenta este ponto. Ausente = nenhum, e é o padrão.
   *
   * ⚠️ Omitido no canônico quando ausente, como o `alinhamento` da parede:
   * emitir a chave em todo terminal mudaria a forma canônica — e o hash — de
   * desenhos que nunca souberam o que é circuito.
   */
  circuitoId?: ObjectId | null;
  /**
   * E4.3: o QUADRO a que este ponto se liga sem circuito — só para
   * ENTRADA_SERVICO e MEDIDOR (o quadro de medição/entrada). Omitido no
   * canônico quando ausente. A invariante recusa nos outros tipos.
   */
  quadroId?: ObjectId | null;
  /**
   * E4.4: a UNIDADE que este MEDIDOR mede. Só em MEDIDOR — e, desde a 0.108.0 (prédio automático, PA6), no HIDRÔMETRO
   * (o hidrômetro individual da unidade, Lei 13.312/2016); a unidade tem de existir. No andar copiado do tipo, o terminal
   * copiado guarda a unidade do tipo e mede a unidade DERIVADA daquele andar (`unidadeNoPavimento`). Omitido sem vínculo.
   */
  unidadeId?: ObjectId | null;
  /**
   * 0.107.0 (prédio automático, PA5): o PAVIMENTO da unidade medida, quando ela é a de uma cópia viva do tipo — o medidor
   * do térreo que mede o 501 aponta a unidade 101 (a do tipo, a única que existe como registro) e o 5º pavimento.
   * Ausente = o pavimento da própria unidade. Só com `unidadeId`; o pavimento tem de existir. Omitido no canônico quando
   * ausente (nenhum hash existente muda).
   */
  unidadeLevelId?: ObjectId | null;
  /** Carga DECLARADA do ponto, em watts. Nunca calculada — ver `Circuito`. */
  potenciaW?: number | null;
  /**
   * A CLASSIFICAÇÃO do ponto elétrico. Ausente = ainda não classificado.
   *
   * ⚠️ Ausente é estado LEGÍTIMO, e não erro: todo ponto desenhado antes de
   * 09/09/2026 está assim, e quem desenha rápido classifica depois. Ele aparece
   * como "a classificar" — visível, sem impedir nada.
   *
   * Só faz sentido em `disciplina: 'ELETRICA'`; a invariante recusa nas outras.
   */
  tipoEletrico?: TipoDePontoEletrico | null;
  /**
   * A LETRA do comando — "a", "b", "c" — que liga interruptor e ponto de luz.
   *
   * ⚠️ É a convenção da prancha, e ela é uma RELAÇÃO escrita como texto: o
   * interruptor "a" comanda a luminária "a". Não é um vínculo tipado de
   * propósito — na prancha ela vale por pavimento, muda de sentido a cada
   * ambiente e o projetista a reaproveita à vontade. Um `id` aqui obrigaria a
   * criar e apagar vínculos para uma coisa que se escreve com uma letra.
   *
   * ⚠️ A letra vale em QUALQUER ponto — na luminária e no interruptor que a
   * comanda. No interruptor de duas ou três seções vai UMA letra por seção
   * ("ab", "abc"), na ordem em que o símbolo as escreve.
   */
  comando?: string | null;
  /**
   * COMANDO ENTRE PAVIMENTOS (E2.1 do roadmap elétrico, 29/09/2026, kernel
   * 0.71.0). A letra vale POR PAVIMENTO ("a" do térreo não é o "a" do andar de
   * cima) — e é assim que um projeto se lê. A escada quebra a regra: o
   * paralelo de baixo e o de cima comandam a MESMA luz. Marcado `true`, a
   * letra deste ponto vale no desenho inteiro: o par do paralelo e a luz do
   * interruptor podem estar em outro andar. Só tem sentido COM letra
   * (invariante). Ausente/`false` = a letra é do pavimento, como sempre foi;
   * omitido no canônico quando falso, para o acervo não mudar de hash.
   */
  comandoGlobal?: boolean | null;
  /**
   * A VARIANTE do interruptor — só faz sentido em `tipoEletrico: 'INTERRUPTOR'`;
   * a invariante recusa nos outros. Ver `TIPOS_DE_INTERRUPTOR`. Ausente =
   * uma seção, que é o comum.
   */
  interruptor?: TipoDeInterruptor | null;
  /**
   * A classificação HIDRÁULICA — ver `TIPOS_DE_PONTO_HIDRAULICO`. Só faz
   * sentido em água fria, água quente e esgoto, e só nas disciplinas que
   * `DISCIPLINAS_DO_PONTO_HIDRAULICO` admite para o tipo; a invariante recusa o
   * resto. Ausente é legítimo ("a classificar"), como no elétrico. Omitida no
   * canônico quando ausente.
   */
  tipoHidraulico?: TipoDePontoHidraulico | null;
  /**
   * O VOLUME do reservatório, em litros inteiros — só em `RESERVATORIO`.
   *
   * É declaração de compra ("caixa de 1000 L"), não derivação das medidas: a
   * caixa comercial de 1000 L não é o paralelepípedo das medidas de planta, e
   * o volume é o que dimensiona a reserva. Omitido no canônico quando ausente.
   */
  volumeL?: number | null;
  /**
   * O PAPEL do reservatório (E4.2, 29/09/2026) — só em `RESERVATORIO`. O
   * SUPERIOR distribui (é a origem da água fria); o INFERIOR recebe o
   * alimentador e é recalcado ao superior. Ausente = SUPERIOR (o de sempre);
   * omitido do canônico quando ausente.
   */
  papelReservatorio?: PapelDoReservatorio | null;
  /**
   * A FORMA do reservatório (E4.2) — só em `RESERVATORIO`. PRISMA usa largura ×
   * profundidade × altura; CILINDRO, o diâmetro = largura. Ausente = PRISMA.
   */
  formaReservatorio?: FormaDoReservatorio | null;
  /**
   * SPRINKLER (incêndio E1.1, 30/09/2026) — só em `SPRINKLER`. O fator K
   * declarado (L/min/bar^½, inteiro) e a posição. Ausentes = os da ficha (K 80,
   * pendente); omitidos do canônico quando ausentes. É o K que liga vazão e
   * pressão: Q = K·√P.
   */
  fatorK?: number | null;
  posicaoSprinkler?: PosicaoDoSprinkler | null;
  /**
   * EXTINTOR (incêndio E7.1, 0.85.0) — só em `EXTINTOR`: o agente, a carga
   * (kg ou L, positiva) e a capacidade extintora ("2-A:20-B:C"). Omitidos do
   * canônico quando ausentes; o extintor sem agente é "a declarar".
   */
  agenteExtintor?: AgenteExtintor | null;
  cargaExtintorKg?: number | null;
  capacidadeExtintora?: string | null;
  /**
   * PLACA (incêndio E7.2, 0.86.0) — só em `PLACA`: o código (NBR 13434, "E5",
   * "S12") e o EQUIPAMENTO que ela sinaliza (outro terminal de incêndio). No
   * canônico o alvo vai por ÍNDICE (`alvo`), num segundo passo; apagar o
   * equipamento deixa a placa sem alvo (`limparPlacasOrfas`) — a conferência
   * marca. A direção da placa de rota é a `rotacaoGraus`.
   */
  codigoPlaca?: string | null;
  alvoId?: ObjectId | null;
  /**
   * LUMINÁRIA DE EMERGÊNCIA (incêndio E7.3, 0.87.0) — só nela: a autonomia
   * declarada, minutos inteiros (1–600). Ausente = a da ficha (60, CONFERIR
   * NA NBR 10898). Omitida do canônico quando ausente.
   */
  autonomiaMin?: number | null;
  /**
   * LAÇO DE ALARME (incêndio E7.4, 0.88.0) — só em detector, acionador e
   * avisador: a CENTRAL do laço (um `CENTRAL_ALARME`). O laço é derivado: os
   * que apontam a mesma central. No canônico por ÍNDICE (`central`), num
   * segundo passo; apagar a central solta o laço (`limparLacosOrfos`).
   */
  centralAlarmeId?: ObjectId | null;
  /**
   * RESERVA TÉCNICA DE INCÊNDIO (incêndio E3.2, 30/09/2026) — só na caixa de
   * ÁGUA FRIA compartilhada: os litros do volume dela que ficam para o incêndio
   * (a saída de consumo fica acima deles). Inteiro, positivo, ≤ `volumeL` quando
   * declarado. A caixa SÓ de incêndio (`disciplina: 'INCENDIO'`) não usa isto:
   * o volume dela inteiro é RTI. Omitido do canônico quando ausente.
   */
  volumeRtiL?: number | null;
  /**
   * BOMBA DE INCÊNDIO (E4.1, 30/09/2026) — só em `BOMBA_INCENDIO` e
   * `BOMBA_JOCKEY`. A CURVA Q×H declarada (do catálogo do fabricante, ou do tipo
   * salvo da organização): vazão crescente, altura que não sobe. O NPSH
   * requerido, mm. Omitidos do canônico quando ausentes.
   */
  curvaBomba?: PontoDaCurvaDaBomba[] | null;
  npshrMm?: number | null;
  /**
   * Só na `BOMBA_JOCKEY`: a bomba PRINCIPAL que ela protege (o id de um
   * `BOMBA_INCENDIO`). No canônico vai por ÍNDICE (`principal`), num segundo
   * passo. Apagar a principal limpa a ligação (`limparBombasOrfas`).
   */
  bombaPrincipalId?: ObjectId | null;
  /**
   * O ponto foi GERADO pelo sistema e ainda não foi tocado por ninguém.
   *
   * ─── ⚠️ A MARCA É O QUE SEPARA AJUDA DE DECISÃO DISFARÇADA ────────────────
   *
   * A distribuição automática (10/09/2026) materializa o mínimo da norma numa
   * posição PROVISÓRIA. Sem esta marca, daqui a três revisões ninguém sabe se
   * a tomada da sala foi pensada ou caiu ali — e o painel de conferência
   * aprovaria uma planta que ninguém decidiu.
   *
   * MOVER o ponto apaga a marca: mover é decidir. Não precisa de botão.
   * Omitida no canônico quando falsa, como os demais campos novos.
   */
  sugerida?: boolean | null;
  /**
   * As MEDIDAS da peça, em mm. Ausentes = as de `MEDIDAS_PADRAO_TERMINAL`.
   *
   * ⚠️ Omitidas no canônico quando ausentes, como o `circuitoId`: emitir a chave
   * em todo terminal mudaria a forma canônica — e o hash — de desenhos que
   * nunca souberam o que é medida de ponto.
   *
   * `largura` e `profundidade` são a pegada em PLANTA; `altura` é a dimensão
   * vertical, que só aparece no 3D, no corte e na elevação.
   */
  larguraMm?: number | null;
  alturaMm?: number | null;
  profundidadeMm?: number | null;
  /**
   * Giro da peça em PLANTA, em graus inteiros de 0 a 359, no sentido
   * anti-horário do modelo (Y para cima). Ausente = 0, alinhada aos eixos.
   *
   * ⚠️ GRAU INTEIRO, e não fração: o kernel inteiro é de inteiros — milímetro
   * cheio — porque o payload canônico precisa ser reproduzível byte a byte, e
   * ponto flutuante em campo hasheado é a porta de entrada para dois desenhos
   * idênticos com hashes diferentes. Meio grau numa caixa de 40 cm move o canto
   * dela 1,7 mm; não é o que decide se o quadro cabe.
   *
   * ⚠️ E é NORMALIZADO no comando: sem isso, 0 e 360 seriam o mesmo desenho com
   * hashes diferentes.
   */
  rotacaoGraus?: number | null;
  /**
   * CLIMATIZAÇÃO (0.92.0, E3.1): a CAPACIDADE nominal declarada, BTU/h inteiro > 0 —
   * só nos tipos de `TIPOS_COM_CAPACIDADE`. Ausente = não declarada (a E4 sugere pela
   * carga térmica). Omitida no canônico quando ausente.
   */
  capacidadeBtuH?: number | null;
  /**
   * CLIMATIZAÇÃO (0.93.0, E7.2): a VAZÃO de ar declarada, m³/h inteiro > 0 — só nos
   * tipos de `TIPOS_COM_VAZAO` (terminais de ar, exaustor, evaporadora dutada).
   * Ausente = a E7 deriva (renovação/carga do ambiente repartida entre os terminais).
   */
  vazaoM3h?: number | null;
  /**
   * CLIMATIZAÇÃO (0.92.0, E3.1): a CONDENSADORA desta evaporadora (ou deste
   * derivador VRF) — a relação que faz o sistema. Canônico por ÍNDICE
   * (`condensadora`), segundo passo; apagar a condensadora solta a evaporadora
   * (`limparCondensadorasOrfas`). Ausente = sem sistema.
   */
  condensadoraId?: ObjectId | null;
}

/**
 * O QUADRO de distribuição — peça física, com lugar na parede.
 *
 * Diferente do `Circuito`, ele tem geometria: é uma caixa que ocupa espaço e que
 * alguém precisa achar na obra.
 */
export interface Quadro {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /** Parâmetros personalizados — ver `assertParametros`. Ausente = nenhum. */
  parametros?: Parametros;
  levelId: ObjectId;
  /** "QDC Principal", "QF Cozinha". */
  nome: string;
  at: Point;
  /** Cota em mm do piso. Quadro de embutir costuma ficar em 1.600. */
  cotaMm: number;
  /**
   * As MEDIDAS da caixa, em mm. Ausentes = as de `MEDIDAS_PADRAO_QUADRO`.
   *
   * ⚠️ Os padrões são exatamente os que o IFC já emitia com as medidas
   * embutidas (400 × 300 × 200), para que o arquivo de quem nunca declarou nada
   * continue idêntico byte a byte.
   *
   * ⚠️ Rotação: quando este bloco nasceu o quadro NÃO girava — a pegada era
   * alinhada aos eixos. Depois entrou `rotacaoGraus` (logo abaixo); ausente
   * continua valendo 0, alinhado aos eixos. (Texto corrigido em 29/09/2026: o
   * anterior dizia o contrário do campo que existe a três linhas dele.)
   */
  larguraMm?: number | null;
  alturaMm?: number | null;
  profundidadeMm?: number | null;
  /**
   * Giro da peça em PLANTA, em graus inteiros de 0 a 359, no sentido
   * anti-horário do modelo (Y para cima). Ausente = 0, alinhada aos eixos.
   *
   * ⚠️ GRAU INTEIRO, e não fração: o kernel inteiro é de inteiros — milímetro
   * cheio — porque o payload canônico precisa ser reproduzível byte a byte, e
   * ponto flutuante em campo hasheado é a porta de entrada para dois desenhos
   * idênticos com hashes diferentes. Meio grau numa caixa de 40 cm move o canto
   * dela 1,7 mm; não é o que decide se o quadro cabe.
   *
   * ⚠️ E é NORMALIZADO no comando: sem isso, 0 e 360 seriam o mesmo desenho com
   * hashes diferentes.
   */
  rotacaoGraus?: number | null;
  /**
   * A ALIMENTAÇÃO do quadro, declarada (13/09/2026, F6 do pré-dimensionamento):
   * como chega (`FN`/`FF`/`FFF`), em que tensão e a que distância da origem
   * (`alimentadorM`, metros de condutor até o medidor/quadro anterior — o
   * medidor não está no desenho). Ausentes = não declarado; o cálculo diz.
   */
  ligacao?: LigacaoDoCircuito | null;
  tensaoV?: number | null;
  alimentadorM?: number | null;
  /**
   * Os DISPOSITIVOS DR do quadro (E3.1, kernel 0.73.0) — peças, não uma marca
   * no circuito: um DR tem corrente nominal, sensibilidade, polos e um ESCOPO
   * (geral, na entrada do quadro; ou um grupo de circuitos). Ausente = nenhum
   * declarado. `Circuito.protecaoDR` continua sendo lido como DR individual de
   * 30 mA (legado) — ver `drsDoQuadro` em `protecaoDr.ts`.
   */
  drs?: DispositivoDR[] | null;
  /**
   * O DPS do quadro (E3.2, kernel 0.74.0) — dispositivo de proteção contra
   * surtos, declarado: classe (I/II/III), Up, In e o disjuntor de desconexão.
   * Ausente = nenhum. A 6.3.5.2 o pede no quadro de ENTRADA quando a
   * instalação está exposta a descargas — a exposição é hipótese de projeto.
   */
  dps?: DispositivoDPS | null;
  /**
   * CAPACIDADE DE INTERRUPÇÃO (Icn, kA) dos disjuntores deste quadro (E3.3,
   * kernel 0.75.0), declarada. Um valor por quadro — os minidisjuntores de um
   * mesmo quadro costumam ser da mesma linha (3, 4,5, 6, 10 kA); um circuito
   * com Icn diferente é caso de nota, não de campo. A 5.3.5.5 exige Icn ≥ Ik
   * presumida no ponto — e a Ik é hipótese (`ikEntradaKa`) até a E4 trazer a
   * entrada. Ausente = ninguém disse.
   */
  icnKa?: number | null;
  /**
   * HIERARQUIA (E4.1, kernel 0.76.0). `tipo`: QD (distribuição — o padrão,
   * ausente = QD), QGBT (geral de baixa tensão) ou MEDICAO (medidor/entrada).
   * `quadroPaiId`: o quadro que ALIMENTA este — o filho vira uma linha no
   * quadro de cargas do pai (IB = demanda do filho) e o alimentador dele é o
   * eletroduto entre os dois quando existe. Sem pai = quadro de entrada.
   * Invariantes: pai existe, não é ele mesmo, sem ciclo.
   */
  tipo?: TipoDeQuadro | null;
  quadroPaiId?: ObjectId | null;
  /**
   * USO COLETIVO (E4.4, kernel 0.78.0): a UNIDADE do Empreendimento que este
   * quadro atende (o QD do apartamento 101). No pai, os filhos com unidade
   * entram na demanda com o fator de diversidade; os sem unidade são serviço.
   * Omitido no canônico quando ausente; a unidade tem de existir.
   */
  unidadeId?: ObjectId | null;
}

export const TIPOS_DE_QUADRO = ['QD', 'QGBT', 'MEDICAO'] as const;
export type TipoDeQuadro = (typeof TIPOS_DE_QUADRO)[number];
export const ROTULO_DO_TIPO_DE_QUADRO: Record<TipoDeQuadro, string> = {
  QD: 'Quadro de distribuição',
  QGBT: 'Quadro geral de baixa tensão',
  MEDICAO: 'Quadro de medição',
};

/** O quadro-pai de cada quadro, subindo até a entrada — vazio quando é a própria entrada. */
export function cadeiaDeQuadros(model: BlueprintModel, quadroId: ObjectId): Quadro[] {
  const porId = new Map((model.quadros ?? []).map((q) => [q.id, q]));
  const saida: Quadro[] = [];
  const vistos = new Set<ObjectId>([quadroId]);
  let atual = porId.get(quadroId)?.quadroPaiId ?? null;
  while (atual && !vistos.has(atual)) {
    const q = porId.get(atual);
    if (!q) break;
    saida.push(q);
    vistos.add(atual);
    atual = q.quadroPaiId ?? null;
  }
  return saida;
}

/** Curvas de disparo do minidisjuntor (NBR NM 60898): B (3–5·In), C (5–10·In), D (10–20·In). */
export const CURVAS_DO_DISJUNTOR = ['B', 'C', 'D'] as const;
export type CurvaDoDisjuntor = (typeof CURVAS_DO_DISJUNTOR)[number];

/** As sensibilidades comerciais do DR, em mA (IEC 61008-1). 30 mA é a proteção de pessoas (5.1.3.2.2). */
export const CORRENTES_DIFERENCIAIS_MA = [10, 30, 100, 300, 500] as const;
export type CorrenteDiferencialMa = (typeof CORRENTES_DIFERENCIAIS_MA)[number];
/** Bipolar (F-N / F-F) ou tetrapolar (trifásico). */
export const POLOS_DO_DR = [2, 4] as const;
export type PolosDoDR = (typeof POLOS_DO_DR)[number];

/**
 * Um DISPOSITIVO DR (diferencial-residual) do quadro.
 *
 * `geral` protege TODOS os circuitos do quadro (fica entre o disjuntor geral e
 * o barramento); senão, `circuitoIds` diz quais — um só (DR individual) ou um
 * grupo. `inA` é a corrente nominal DECLARADA (o DR não protege contra
 * sobrecorrente: precisa de disjuntor a montante com In ≤ inA); `null` =
 * ninguém disse. Invariantes: geral ⇒ sem circuitos; circuito citado é DESTE
 * quadro, sem repetição.
 */
export interface DispositivoDR {
  id: ObjectId;
  inA: number | null;
  idnMa: CorrenteDiferencialMa;
  polos: PolosDoDR | null;
  geral: boolean;
  circuitoIds: ObjectId[];
}

/** Classes de ensaio do DPS (IEC 61643-11): I na entrada exposta a raio direto; II no quadro; III junto ao equipamento. */
export const CLASSES_DE_DPS = ['I', 'II', 'III'] as const;
export type ClasseDeDPS = (typeof CLASSES_DE_DPS)[number];

/**
 * Um DPS — dispositivo de proteção contra surtos, do quadro. `upKv` é o nível
 * de proteção (tensão residual), `inKa` a corrente nominal de descarga, e
 * `disjuntorDesconexaoA` o disjuntor que o fabricante pede à frente do DPS.
 * Todos DECLARADOS; `null` = ninguém disse.
 */
export interface DispositivoDPS {
  classe: ClasseDeDPS;
  upKv: number | null;
  inKa: number | null;
  disjuntorDesconexaoA: number | null;
}

/**
 * Um CIRCUITO — o agrupamento de pontos que um disjuntor protege.
 *
 * ─── ⚠️ SEM GEOMETRIA, E SEM PAVIMENTO ──────────────────────────────────────
 *
 * Circuito não tem forma: ele é uma relação. E não tem pavimento porque
 * alimenta pontos de mais de um — amarrá-lo a um piso partiria em dois o que é
 * um só. É o mesmo argumento que fez o `IfcDistributionSystem` atravessar
 * pavimentos.
 *
 * ─── ⚠️ TUDO AQUI É DECLARADO, NADA É CALCULADO ─────────────────────────────
 *
 * `disjuntorA` é o disjuntor que o projetista ESCOLHEU, não o que a norma
 * exigiria; `secaoMm2` é a seção que ele especificou, não a que a corrente e a
 * distância pediriam. A fronteira é fina e precisa estar escrita: **somar é
 * registro, decidir é projeto** — e projeto tem norma, responsabilidade técnica
 * e ART atrás.
 *
 * Desde 13/09/2026 existe o PRÉ-dimensionamento (`blueprintEletricaDimensionamento`):
 * ele CALCULA a partir do declarado, com hipóteses escritas, e SUGERE — mas o
 * que fica gravado aqui continua sendo o que o projetista escolheu. `ligacao`,
 * `protecaoDR` e `fase` são declarações dele, não resultados.
 */
export interface Circuito {
  id: ObjectId;
  /** Identidade persistente — ver `identity.ts`. Fora do hash. */
  uid: ElementUid;
  /**
   * SEÇÃO DO NEUTRO e do PE declaradas (E2.3, kernel 0.72.0). Ausentes = a
   * conta da norma (`secoesDosCondutores`: neutro = fase, 6.2.6.2; PE pela
   * Tabela 58). Só se declaram quando o projetista quer outra coisa — e por
   * isso são omitidas no canônico quando ausentes.
   */
  secaoNeutroMm2?: number | null;
  secaoPeMm2?: number | null;
  quadroId: ObjectId;
  /** "C1 — Iluminação social". */
  nome: string;
  /** "ILUMINACAO", "TOMADA", "FORCA". Texto livre, como o tipo do terminal. */
  tipo?: string | null;
  /** Tensão declarada, em volts. `null` = ninguém informou. */
  tensaoV?: number | null;
  /** Disjuntor DECLARADO, em ampères. */
  disjuntorA?: number | null;
  /** Seção do condutor DECLARADA, em mm². */
  secaoMm2?: number | null;
  /**
   * Como o circuito é ligado: fase-neutro (`FN`, o comum em 127 V),
   * fase-fase (`FF`, 220 V entre fases) ou trifásico (`FFF`). Decide a fórmula
   * da corrente de projeto e quantos condutores carregados a Tabela 36 conta.
   * Ausente = `FN`.
   */
  ligacao?: LigacaoDoCircuito | null;
  /**
   * Proteção por dispositivo DR (30 mA) DECLARADA. `true`/`false` são
   * declarações; ausente = ninguém disse. A NBR 5410 (5.1.3.2.2) a exige onde
   * há tomada em banheiro, cozinha/serviço, área externa e no chuveiro.
   */
  protecaoDR?: boolean | null;
  /**
   * CURVA do disjuntor DECLARADA (E3.3): B, C ou D. `null` = ninguém disse — o
   * pré-dimensionamento sugere (C em geral, D onde há motor: hipótese).
   */
  curva?: CurvaDoDisjuntor | null;
  /**
   * RESERVA (E4.1): circuito previsto sem ponto — conta uma posição no quadro
   * e um ramal no unifilar, e não é "sem pontos" para a conferência.
   */
  reserva?: boolean | null;
  /** Em quadro trifásico, a fase (`R`, `S`, `T`) que este circuito FN ocupa. */
  // ⚠️ Desde a E3.1 (kernel 0.73.0) o DR é PEÇA do quadro (`Quadro.drs`);
  // `protecaoDR: true` segue lido como DR individual de 30 mA (legado, sem In).
  fase?: FaseDoCircuito | null;
}

/** As ligações possíveis de um circuito — ver `Circuito.ligacao`. */
export const LIGACOES_DO_CIRCUITO = ['FN', 'FF', 'FFF'] as const;
export type LigacaoDoCircuito = (typeof LIGACOES_DO_CIRCUITO)[number];

/** As fases de um quadro trifásico — ver `Circuito.fase`. */
export const FASES_DO_CIRCUITO = ['R', 'S', 'T'] as const;
export type FaseDoCircuito = (typeof FASES_DO_CIRCUITO)[number];

/**
 * Os MOTORES DE LANÇAMENTO que gravam com que escolhas lançaram (0.105.0) — ver `RegistroDeLancamento`.
 */
export const MOTORES_DE_LANCAMENTO = ['ELETRODUTOS', 'AGUA', 'ESGOTO', 'PLUVIAL', 'CIRCUITOS'] as const;
export type MotorDeLancamento = (typeof MOTORES_DE_LANCAMENTO)[number];

/** Um valor de escolha: o que cabe numa preferência ou hipótese (texto, número, sim/não, ou "não informado"). */
export type ValorDeEscolha = string | number | boolean | null;

/**
 * REGISTRO DO LANÇAMENTO (0.105.0, plano `2026-10-24-relancar-quando-escolha-muda.md`, F1): COM QUE ESCOLHAS um
 * motor de lançamento (eletrodutos, água, esgoto, pluvial, circuitos automáticos) lançou a rede de um alvo.
 *
 * Pedido (24/10/2026): *"quando o usuário faz uma allteracao em preferencias, porem exemplo alterar o tipo de
 * lançamento de eletroduto para Sem caixas de passagem, o motor de lançar Eletrodutos por circuito deve ficar
 * disponivel para relançar e incluir essa nova preferencia. Isto deve valer para qualquer alteracao de preferencia"*.
 *
 * Os motores só olhavam a GEOMETRIA ("falta ligar algum ponto?") — nada gravava com que escolhas a rede foi lançada,
 * então trocar a preferência não acendia nada. O registro mora no MODELO (e não no navegador) porque entra no MESMO
 * LOTE do lançamento: o Ctrl+Z volta a rede e o registro juntos, e a planta aberta em outra máquina sabe o mesmo.
 *
 * Não é peça: não tem id, não tem pavimento próprio, não aparece em diff. Um por (motor, alvo) — `RegistrarLancamento`
 * faz upsert e SUBSTITUI as escolhas inteiras (o lançamento novo é a verdade inteira, não um remendo do anterior).
 *
 * `alvoId`: `null` = o motor lança a planta inteira; senão o id de um QUADRO (eletrodutos por quadro) ou de um
 * PAVIMENTO (água/esgoto/pluvial por pavimento). O payload canônico grava o alvo por ÍNDICE, como toda referência;
 * registro cujo alvo sumiu (quadro apagado) não vai para o payload — não há mais rede dele a relançar.
 */
export interface RegistroDeLancamento {
  motor: MotorDeLancamento;
  alvoId: ObjectId | null;
  escolhas: Record<string, ValorDeEscolha>;
}

/** O motor é um dos `MOTORES_DE_LANCAMENTO`. Uma regra para o comando e para a leitura do payload. */
export function ehMotorDeLancamento(m: unknown): m is MotorDeLancamento {
  return typeof m === 'string' && (MOTORES_DE_LANCAMENTO as readonly string[]).includes(m);
}

/**
 * O que há de errado com as escolhas de um registro, ou `null`. Válido: objeto simples cujos valores são texto, número
 * FINITO (NaN/infinito não sobrevivem ao JSON — o registro relido diria outra coisa), sim/não ou `null`; valor
 * `undefined` é escolha que não existe e não conta. Uma regra para o comando (que recusa) e para a leitura do payload
 * (que descarta o registro).
 */
export function problemaDasEscolhas(escolhas: unknown): string | null {
  if (escolhas === null || typeof escolhas !== 'object' || Array.isArray(escolhas)) return 'as escolhas não são um objeto';
  for (const [chave, valor] of Object.entries(escolhas as Record<string, unknown>)) {
    if (valor === undefined || valor === null || typeof valor === 'string' || typeof valor === 'boolean') continue;
    if (typeof valor === 'number') {
      if (Number.isFinite(valor)) continue;
      return `a escolha "${chave}" não é um número finito`;
    }
    return `a escolha "${chave}" não é texto, número, sim/não ou nulo`;
  }
  return null;
}

/**
 * Tira os registros cujo alvo sumiu (quadro ou pavimento apagado): sem o alvo não há rede dele a relançar, e o registro
 * órfão só ficaria no modelo em memória (o payload já não o grava). Chamado DENTRO do comando que apaga o alvo — o
 * Ctrl+Z, por snapshot, volta os dois juntos.
 */
export function semRegistrosDosAlvos(model: BlueprintModel, alvos: ReadonlySet<ObjectId>): void {
  if (!model.registrosDeLancamento) return;
  model.registrosDeLancamento = model.registrosDeLancamento.filter((r) => r.alvoId === null || !alvos.has(r.alvoId));
}

export interface BlueprintModel {
  levels: Level[];
  walls: Wall[];
  openings: Opening[];
  boundaries: Boundary[];
  /**
   * Estrutura de concreto. NÃO participa do arranjo planar (decisão de
   * 30/08/2026): um pilar dentro da sala não parte o ambiente nem desconta área
   * de piso. Se entrasse no grafo, o `Space` se fragmentaria e área, rodapé e
   * revestimento mudariam junto — uma peça de esqueleto reescrevendo o
   * quantitativo de acabamento.
   */
  structures: Structural[];
  /**
   * Águas de telhado. Como a estrutura, NÃO participam do arranjo planar — ver
   * o cabeçalho de `Agua`.
   */
  roofs: Agua[];
  /**
   * Linhas de corte. NÃO têm pavimento: o plano atravessa a edificação
   * inteira — ver o cabeçalho de `Corte`.
   */
  sections: Corte[];
  /** Eixos da malha e linhas de referência. Sem pavimento, como os cortes. */
  eixos: Eixo[];
  /** Restrições declaradas — conferidas, nunca impostas. Ver `Restricao`. */
  restricoes: Restricao[];
  /** Unidades autônomas — conjuntos de etiquetas de ambiente. Ver `Unidade`. */
  unidades: Unidade[];
  /** Grupos com origem e instâncias materializadas. Ver `Grupo`. */
  grupos: Grupo[];
  /** Núcleos verticais — shafts e elevadores. Ver `Nucleo`. */
  nucleos: Nucleo[];
  /** Vagas de garagem. Ver `Vaga`. */
  vagas: Vaga[];
  /** Componentes — mobiliário, louças, bancadas, armários, equipamentos. Ver `Componente`. */
  componentes: Componente[];
  /** Guarda-corpos e corrimãos. Ver `GuardaCorpo`. */
  guardaCorpos: GuardaCorpo[];
  /** Anotações por vista (texto, leader, linha, hachura, cota angular). Ver `Anotacao`. */
  anotacoes: Anotacao[];
  /** Vistas dependentes (recortes nomeados de planta, 0.51.0). Ver `VistaDependente`. */
  vistasDependentes: VistaDependente[];
  /** Sub-regiões do terreno (0.53.0). Ver `SubRegiao`. */
  subRegioes: SubRegiao[];
  /** Ambientes de área declarada, sem geometria (0.100.0). Ver `AmbienteDeclarado`. */
  ambientesDeclarados: AmbienteDeclarado[];
  /** Trechos de rodapé (0.55.0). Ver `TrechoDeRodape`. */
  rodapes: TrechoDeRodape[];
  /** Trechos de revestimento de parede (13/12/2026). Ver `TrechoDeRevestimento`. Ausente em modelo antigo = nenhum. */
  revestimentos?: TrechoDeRevestimento[];
  /** ETAPAS DE OBRA (0.57.0). */
  etapas: Etapa[];
  /** VÉRTICES NOMEADOS do terreno (0.59.0). Ver `VerticeDoTerreno`. */
  verticesDoTerreno: VerticeDoTerreno[];
  /** LOTEAMENTO (0.58.0) - quadras do parcelamento. Ver `Quadra`. */
  quadras: Quadra[];
  /** LOTEAMENTO (0.58.0) - lotes. Ver `Lote`. */
  lotes: Lote[];
  /** LOTEAMENTO (0.58.0) - vias pelo EIXO; a faixa e derivada. Ver `Via`. */
  vias: Via[];
  /** LOTEAMENTO (0.58.0) - areas publicas e nao edificaveis. Ver `AreaPublica`. */
  areasPublicas: AreaPublica[];
  /** INCÊNDIO (0.83.0) - áreas de operação dos sprinklers. Ver `AreaDeOperacao`. */
  areasDeOperacao?: AreaDeOperacao[];
  /** ESTUDO DE MASSA (0.90.0) - blocos volumétricos. Ver `Bloco`. */
  blocos?: Bloco[];
  /** CÂMERAS (0.99.0) — pontos de vista salvos. Ver `Camera`. */
  cameras?: Camera[];
  /** MUROS (0.104.0) — muro de divisa, grade, mureta com grade e os portões. Ver `Muro`. */
  muros?: Muro[];
  /** REGISTROS DO LANÇAMENTO (0.105.0) — com que escolhas cada motor lançou. Ver `RegistroDeLancamento`. */
  registrosDeLancamento?: RegistroDeLancamento[];
  /**
   * Escadas e rampas. Como a estrutura e o telhado, NÃO participam do arranjo
   * planar: uma escada dentro da sala não parte o ambiente. O que ela faz ao
   * quantitativo é DESCONTAR a laje que atravessa, e isso acontece em
   * `sobreposicao.ts`, na leitura — não no grafo.
   */
  stairs: Escada[];
  /**
   * Trechos de instalação. Como a estrutura, o telhado e a escada, NÃO
   * participam do arranjo planar — ver o cabeçalho de `Trecho`.
   */
  trechos: Trecho[];
  /** Terminais de instalação — tomada, ponto de água, ralo. */
  terminais: Terminal[];
  /** Quadros de distribuição. Peça física, com lugar. */
  quadros: Quadro[];
  /** Circuitos. SEM geometria e SEM pavimento — ver o cabeçalho de `Circuito`. */
  circuitos: Circuito[];
  /** Etiquetas de ambiente. Persistidas; o `Space.name` é que é derivado delas. */
  labels: SpaceLabel[];
  /** Derivado. Recalculado por `recomputeSpaces`, jamais editado à mão. */
  spaces: Space[];
  /**
   * Área do lote NA ESCRITURA, em mm² inteiro. `null` = ninguém informou.
   *
   * Mora no modelo, e não em estado local da tela como os recuos, porque não é
   * parâmetro urbanístico do município — é CONTEÚDO do lote. Mudá-la muda o que
   * o desenho afirma, e portanto tem que mudar o hash; é o mesmo argumento que
   * pôs os nomes de ambiente (`labels`) no payload canônico.
   *
   * Em mm², não em m², pela disciplina do kernel: 0,01 m² são exatos 10.000 mm²,
   * então a conversão não perde nada e o número continua inteiro. A faixa de
   * `assertIntegerMm` não se aplica — ela limita COORDENADA a ±1.000.000 mm, e um
   * lote modesto de 360 m² já são 360.000.000 mm².
   */
  areaEscrituraMm2?: number | null;
  /**
   * Onde o desenho fica no mundo. Ausente = desenho sem lugar, o padrão.
   *
   * ─── POR QUE ISTO PRECISOU DE CAMPO NOVO ─────────────────────────────────
   *
   * Procurado em todo o sistema em 07/09/2026: `latitude`/`longitude` existem
   * em Market Intelligence e nas cidades do Dados Mestres, e **nada** ligado ao
   * estudo de planta nem ao terreno. Georreferenciar não era emitir o que já se
   * sabia — era passar a saber.
   *
   * É CONTEÚDO, e por isso entra no hash: mudar a coordenada muda o que o
   * desenho afirma. Mesmo argumento de `areaEscrituraMm2`.
   */
  georreferencia?: Georreferencia | null;
  /**
   * PONTO DE ORIGEM DO PROJETO (0.127.0, 14/12/2026): onde o (0,0) do desenho cai no sistema dos ARQUIVOS (o CAD do
   * arquiteto, o levantamento do topógrafo) e a cota absoluta desse zero. Ausente = nenhum arquivo definiu.
   *
   * Pedido do usuário (14/12/2026): *"implementar uma forma de inserir um ponto de origem ou um ponto que o usuário
   * escolher para que uma importação caia na mesma coordenada que a outra"* — e o lote pela topografia *"traz a
   * elevação exata"*. Diferente da `georreferencia`, que exige latitude/longitude: o levantamento de lote costuma vir
   * em coordenada LOCAL, sem lugar no planeta, e ainda assim precisa de origem e de cota.
   *
   * É CONTEÚDO (entra no hash), pela razão da georreferência: mudar a origem muda onde as próximas importações caem.
   */
  origemDoProjeto?: OrigemDoProjeto | null;
  /** Contador determinístico de IDs, por prefixo. */
  seq: Record<string, number>;
}

/**
 * O lugar do desenho no mundo.
 *
 * ⚠️ DUAS COISAS DIFERENTES, e de propósito. `latitude`/`longitude` é o que
 * qualquer pessoa consegue informar (do mapa, do cartão do imóvel) e sai no IFC
 * como `IfcSite.RefLatitude`/`RefLongitude`, que é o campo exato para isso.
 * `projetada` é o que um TOPÓGRAFO entrega — leste, norte e o código do sistema
 * de projeção — e é o que `IfcMapConversion` pede.
 *
 * Converter lat/long em UTM aqui seria inventar precisão: a conta depende do
 * fuso e do hemisfério, e errar o fuso põe o modelo a centenas de quilômetros
 * do lugar com a forma perfeita. Cada uma sai pelo caminho que lhe cabe, e a
 * que não foi informada não sai.
 */
/** Ver `BlueprintModel.origemDoProjeto`. Pelo menos um dos dois (`noArquivo`, `cotaM`) vem preenchido. */
export interface OrigemDoProjeto {
  /**
   * A coordenada DO ARQUIVO, em metros, que corresponde ao (0,0) do desenho. Importar com "ponto de origem do projeto"
   * desloca o arquivo por −(xM, yM): dois arquivos do mesmo sistema caem um sobre o outro.
   */
  noArquivo?: {
    xM: number;
    yM: number;
    /** LOCAL = coordenada própria do CAD/levantamento; UTM = leste/norte de uma projeção. */
    sistema: 'LOCAL' | 'UTM';
    /** Só UTM: o sistema como o mundo o nomeia (`EPSG:31983`). Texto opaco, como em `Georreferencia.projetada`. */
    crs?: string;
  } | null;
  /** Cota absoluta do zero do desenho, em metros, no sistema de cotas do levantamento (RN do topógrafo). */
  cotaM?: number | null;
  /** De onde veio: o nome do arquivo, ou "digitado". Até `MAX_ORIGEM_DEFINIDA_POR` caracteres. */
  definidaPor?: string | null;
}
export const MAX_ORIGEM_DEFINIDA_POR = 120;
/** Faixa de sanidade da coordenada do arquivo: 100.000 km cobre qualquer UTM (o norte do sul passa de 7.000 km). */
export const MAX_COORDENADA_DO_ARQUIVO_M = 100_000_000;

export interface Georreferencia {
  /** Graus decimais, negativo ao sul. */
  latitude: number;
  /** Graus decimais, negativo a oeste. */
  longitude: number;
  /** Cota do ponto de origem do desenho, em metros acima do nível do mar. */
  elevacaoM?: number | null;
  /**
   * Quanto o +Y do desenho está girado em relação ao NORTE, em graus, no
   * sentido anti-horário. Ausente = o desenho aponta para o norte.
   *
   * Sem isto, dois modelos georreferenciados se sobrepõem no lugar certo e
   * apontando para direções diferentes — e insolação, ventilação e sombra saem
   * todas erradas sem que a planta pareça errada.
   */
  rotacaoNorteDeg?: number | null;
  /** Coordenada projetada, quando alguém a mediu. Ver o aviso acima. */
  projetada?: {
    /** Coordenada leste (E), em metros. */
    lesteM: number;
    /** Coordenada norte (N), em metros. */
    norteM: number;
    /**
     * O sistema de projeção, como o mundo o nomeia — `EPSG:31983`, por
     * exemplo. Guardado como TEXTO OPACO: o kernel não converte nada, e
     * interpretar o código exigiria uma tabela de projeções que ele não tem.
     */
    crs: string;
  } | null;
}

export function emptyModel(): BlueprintModel {
  return {
    levels: [],
    walls: [],
    openings: [],
    boundaries: [],
    structures: [],
    roofs: [],
    sections: [],
    eixos: [],
    restricoes: [],
    unidades: [],
    grupos: [],
    nucleos: [],
    vagas: [],
    componentes: [],
    guardaCorpos: [],
    anotacoes: [],
    vistasDependentes: [],
    subRegioes: [],
    ambientesDeclarados: [],
    rodapes: [],
    revestimentos: [],
    etapas: [],
    verticesDoTerreno: [],
    quadras: [],
    lotes: [],
    vias: [],
    areasPublicas: [],
    areasDeOperacao: [],
    blocos: [],
    cameras: [],
    muros: [],
    registrosDeLancamento: [],
    stairs: [],
    trechos: [],
    terminais: [],
    quadros: [],
    circuitos: [],
    labels: [],
    spaces: [],
    areaEscrituraMm2: null,
    georreferencia: null,
    origemDoProjeto: null,
    seq: {},
  };
}

/**
 * Próximo ID de um prefixo. Determinístico: o mesmo roteiro de comandos produz
 * exatamente os mesmos IDs, em qualquer máquina.
 */
export function nextId(model: BlueprintModel, prefix: string): ObjectId {
  const n = (model.seq[prefix] ?? 0) + 1;
  model.seq[prefix] = n;
  return `${prefix}_${String(n).padStart(4, '0')}`;
}

export function cloneModel(model: BlueprintModel): BlueprintModel {
  return {
    levels: model.levels.map((l) => ({ ...l })),
    // `camadas` entra na cópia profunda pelo motivo que `structures.pontos`
    // explica logo abaixo: um `...w` cru deixaria a lista compartilhada entre o
    // modelo novo e o antigo, e editar a composição reescreveria o estado que o
    // desfazer guardou.
    walls: model.walls.map((w) => ({
      ...w,
      a: { ...w.a },
      b: { ...w.b },
      ...(w.camadas ? { camadas: clonarCamadas(w.camadas)! } : {}),
      ...clonarArco(w.arco),
      ...(w.cortina ? { cortina: { ...w.cortina } } : {}),
      ...(w.brise ? { brise: { ...w.brise } } : {}),
    })),
    // `esquadria` copiada a fundo pela razão de `camadas`: um `...o` cru deixaria
    // o objeto compartilhado entre o modelo novo e o antigo, e aplicar um tipo
    // reescreveria o estado que o desfazer guardou.
    openings: model.openings.map((o) => ({
      ...o,
      ...(o.esquadria ? { esquadria: { ...o.esquadria, ...(o.esquadria.materiais ? { materiais: { ...o.esquadria.materiais } } : {}) } } : {}),
      ...(o.emergencia ? { emergencia: [...o.emergencia] } : {}),
      ...(o.configuracao ? { configuracao: { folhas: o.configuracao.folhas.map((f) => ({ ...f })), ...(o.configuracao.bandeira ? { bandeira: { ...o.configuracao.bandeira } } : {}) } } : {}),
    })),
    boundaries: model.boundaries.map((b) => ({ ...b, a: { ...b.a }, b: { ...b.b } })),
    // `pontos` é copiado ponto a ponto, não por referência: um `...s` cru
    // deixaria o array compartilhado entre o modelo novo e o antigo, e mover um
    // vértice reescreveria o estado que o desfazer guardou. É a mesma cópia
    // profunda que `spaces.ring` faz logo abaixo, pelo mesmo motivo.
    structures: (model.structures ?? []).map((s) => ({
      ...s,
      pontos: s.pontos.map((p) => ({ ...p })),
      ...(s.porAndar ? { porAndar: s.porAndar.map((a) => ({ ...a })) } : {}),
    })),
    // Mesma cópia profunda de `structures.pontos`, pelo mesmo motivo.
    roofs: (model.roofs ?? []).map((r) => ({
      ...r,
      pontos: r.pontos.map((p) => ({ ...p })),
      ...(r.extrusao ? { extrusao: { a: { ...r.extrusao.a }, b: { ...r.extrusao.b } } } : {}),
    })),
    sections: (model.sections ?? []).map((c) => ({ ...c, a: { ...c.a }, b: { ...c.b } })),
    eixos: (model.eixos ?? []).map((e) => ({ ...e, a: { ...e.a }, b: { ...e.b } })),
    restricoes: (model.restricoes ?? []).map((r) => ({ ...r, alvo: { ...r.alvo }, ...(r.referencia ? { referencia: { ...r.referencia } } : {}) })),
    unidades: (model.unidades ?? []).map((u) => ({ ...u, etiquetaUids: [...u.etiquetaUids], ...(u.acessorios ? { acessorios: u.acessorios.map((a) => ({ ...a })) } : {}) })),
    nucleos: (model.nucleos ?? []).map((n) => ({ ...n, ring: n.ring.map((p) => ({ ...p })), ...(n.parametros ? { parametros: { ...n.parametros } } : {}) })),
    vagas: (model.vagas ?? []).map((v) => ({ ...v, at: { ...v.at }, ...(v.parametros ? { parametros: { ...v.parametros } } : {}) })),
    componentes: (model.componentes ?? []).map((c) => ({ ...c, at: { ...c.at }, ...(c.parametros ? { parametros: { ...c.parametros } } : {}) })),
    guardaCorpos: (model.guardaCorpos ?? []).map((g) => ({ ...g, pontos: g.pontos.map((p) => ({ ...p })), ...(g.parametros ? { parametros: { ...g.parametros } } : {}), ...(g.pecas ? { pecas: g.pecas.map((q) => ({ ...q, de: { ...q.de }, ate: { ...q.ate } })) } : {}) })),
    anotacoes: (model.anotacoes ?? []).map((a) => ({ ...a, vista: { ...a.vista }, pontos: a.pontos.map((p) => ({ ...p })), ...(a.parametros ? { parametros: { ...a.parametros } } : {}), ...(a.revisao ? { revisao: { ...a.revisao } } : {}) })),
    vistasDependentes: (model.vistasDependentes ?? []).map((v) => ({ ...v, recorte: { ...v.recorte } })),
    subRegioes: (model.subRegioes ?? []).map((s) => ({ ...s, pontos: s.pontos.map((p) => ({ ...p })), ...(s.parametros ? { parametros: { ...s.parametros } } : {}) })),
    ambientesDeclarados: (model.ambientesDeclarados ?? []).map((a) => ({ ...a, ...(a.nbr12721 ? { nbr12721: { ...a.nbr12721 } } : {}) })),
    rodapes: (model.rodapes ?? []).map((r) => ({ ...r, pontos: r.pontos.map((p) => ({ ...p })), ...(r.parametros ? { parametros: { ...r.parametros } } : {}) })),
    revestimentos: (model.revestimentos ?? []).map((r) => ({ ...r, pontos: r.pontos.map((p) => ({ ...p })), camadas: clonarCamadas(r.camadas)!, ...(r.parametros ? { parametros: { ...r.parametros } } : {}) })),
    etapas: (model.etapas ?? []).map((e) => ({ ...e })),
    verticesDoTerreno: (model.verticesDoTerreno ?? []).map((v) => ({ ...v, ponto: { ...v.ponto } })),
    quadras: (model.quadras ?? []).map((q) => ({ ...q, pontos: q.pontos.map((p) => ({ ...p })), ...(q.parametros ? { parametros: { ...q.parametros } } : {}) })),
    lotes: (model.lotes ?? []).map((l) => ({ ...l, pontos: l.pontos.map((p) => ({ ...p })), ...(l.parametros ? { parametros: { ...l.parametros } } : {}) })),
    vias: (model.vias ?? []).map((v) => ({ ...v, eixo: v.eixo.map((p) => ({ ...p })), ...(v.parametros ? { parametros: { ...v.parametros } } : {}) })),
    areasPublicas: (model.areasPublicas ?? []).map((a) => ({ ...a, pontos: a.pontos.map((p) => ({ ...p })), ...(a.parametros ? { parametros: { ...a.parametros } } : {}) })),
    areasDeOperacao: (model.areasDeOperacao ?? []).map((a) => ({ ...a, pontos: a.pontos.map((p) => ({ ...p })), ...(a.parametros ? { parametros: { ...a.parametros } } : {}) })),
    blocos: (model.blocos ?? []).map((b) => ({ ...b, pontos: b.pontos.map((p) => ({ ...p })), ...(b.parametros ? { parametros: { ...b.parametros } } : {}) })),
    cameras: (model.cameras ?? []).map((c) => ({ ...c, posicao: { ...c.posicao }, alvo: { ...c.alvo } })),
    muros: (model.muros ?? []).map((m) => ({ ...m, pontos: m.pontos.map((p) => ({ ...p })), portoes: m.portoes.map((g) => ({ ...g })), ...(m.cotasDaBaseMm ? { cotasDaBaseMm: [...m.cotasDaBaseMm] } : {}), ...(m.parametros ? { parametros: { ...m.parametros } } : {}) })),
    // As escolhas copiadas a fundo pela razão de `structures.pontos`: compartilhadas, o upsert do lançamento seguinte
    // reescreveria o registro que o desfazer guardou.
    registrosDeLancamento: (model.registrosDeLancamento ?? []).map((r) => ({ ...r, escolhas: { ...r.escolhas } })),
    grupos: (model.grupos ?? []).map((g) => ({
      ...g,
      pivo: { ...g.pivo },
      origem: { walls: [...g.origem.walls], structures: [...g.origem.structures], labels: [...g.origem.labels] },
      instancias: g.instancias.map((i) => ({ ...i, translacao: { ...i.translacao } })),
    })),
    // Mesma cópia profunda de `structures.pontos`, pelo mesmo motivo.
    stairs: (model.stairs ?? []).map((e) => ({
      ...e,
      pontos: e.pontos.map((p) => ({ ...p })),
    })),
    // Os pontos entram na cópia PROFUNDA pela razão de `stairs.pontos`: um
    // `...t` cru deixaria `a` e `b` compartilhados entre o modelo novo e o
    // antigo, e arrastar uma ponta reescreveria o estado que o desfazer guardou.
    trechos: (model.trechos ?? []).map((t) => ({ ...t, a: { ...t.a }, b: { ...t.b } })),
    terminais: (model.terminais ?? []).map((t) => ({ ...t, at: { ...t.at } })),
    quadros: (model.quadros ?? []).map((q) => ({ ...q, at: { ...q.at } })),
    circuitos: (model.circuitos ?? []).map((c) => ({ ...c })),
    labels: (model.labels ?? []).map((l) => ({ ...l, at: { ...l.at }, ...(l.acabamentos ? { acabamentos: clonarAcabamentos(l.acabamentos)! } : {}), ...(l.nbr12721 ? { nbr12721: { ...l.nbr12721 } } : {}) })),
    spaces: model.spaces.map((s) => ({
      ...s,
      ring: s.ring.map((p) => ({ ...p })),
      holes: s.holes.map((h) => h.map((p) => ({ ...p }))),
    })),
    areaEscrituraMm2: model.areaEscrituraMm2 ?? null,
    // Cópia PROFUNDA da projetada: sem isto, duas revisões compartilhariam o
    // mesmo objeto e editar uma mudaria a outra.
    georreferencia: model.georreferencia
      ? {
          ...model.georreferencia,
          projetada: model.georreferencia.projetada
            ? { ...model.georreferencia.projetada }
            : model.georreferencia.projetada,
        }
      : (model.georreferencia ?? null),
    origemDoProjeto: model.origemDoProjeto
      ? { ...model.origemDoProjeto, noArquivo: model.origemDoProjeto.noArquivo ? { ...model.origemDoProjeto.noArquivo } : model.origemDoProjeto.noArquivo }
      : (model.origemDoProjeto ?? null),
    seq: { ...model.seq },
  };
}

export function findWall(model: BlueprintModel, id: ObjectId): Wall {
  const wall = model.walls.find((w) => w.id === id);
  if (!wall) throw new KernelError('WALL_NOT_FOUND', `Parede inexistente: ${id}`);
  return wall;
}

export function findLevel(model: BlueprintModel, id: ObjectId): Level {
  const level = model.levels.find((l) => l.id === id);
  if (!level) throw new KernelError('LEVEL_NOT_FOUND', `Nível inexistente: ${id}`);
  return level;
}

export function findBoundary(model: BlueprintModel, id: ObjectId): Boundary {
  const boundary = model.boundaries.find((b) => b.id === id);
  if (!boundary) throw new KernelError('BOUNDARY_NOT_FOUND', `Limite inexistente: ${id}`);
  return boundary;
}

export function findStructural(model: BlueprintModel, id: ObjectId): Structural {
  const s = model.structures.find((e) => e.id === id);
  if (!s) throw new KernelError('STRUCTURAL_NOT_FOUND', `Estrutura inexistente: ${id}`);
  return s;
}

export function findCorte(model: BlueprintModel, id: ObjectId): Corte {
  const c = (model.sections ?? []).find((e) => e.id === id);
  if (!c) throw new KernelError('SECTION_NOT_FOUND', `Corte inexistente: ${id}`);
  return c;
}

export function findEixo(model: BlueprintModel, id: ObjectId): Eixo {
  const e = (model.eixos ?? []).find((x) => x.id === id);
  if (!e) throw new KernelError('AXIS_NOT_FOUND', `Eixo inexistente: ${id}`);
  return e;
}

export const MAX_NOME_DE_EIXO = 8;

/** O i-ésimo nome de LETRA de eixo (0 → A … 25 → Z, 26 → A1, 27 → B1…). */
export function letraDoEixo(i: number): string {
  return String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26)) : '');
}

/**
 * O eixo é VERTICAL (corre mais em Y que em X)? A convenção da prancha (07/10/2026, a planta de referência do
 * usuário): vertical ganha LETRA (A, B… da esquerda para a direita), horizontal ganha NÚMERO (1, 2… de cima para baixo).
 */
export function eixoEhVertical(a: Point, b: Point): boolean {
  return Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
}

/** O próximo nome livre da família do eixo — letra para o vertical, número para o horizontal. */
export function proximoNomeDeEixo(usados: ReadonlySet<string>, vertical: boolean): string {
  if (vertical) {
    let i = 0;
    while (usados.has(letraDoEixo(i))) i++;
    return letraDoEixo(i);
  }
  let i = 1;
  while (usados.has(String(i))) i++;
  return String(i);
}

export function findRestricao(model: BlueprintModel, id: ObjectId): Restricao {
  const r = (model.restricoes ?? []).find((x) => x.id === id);
  if (!r) throw new KernelError('CONSTRAINT_NOT_FOUND', `Restrição inexistente: ${id}`);
  return r;
}

/** A peça referenciada por (família, uid), ou `null`. */
export function pecaPorUid(model: BlueprintModel, familia: FamiliaRestringivel, uid: ElementUid): Wall | Structural | Eixo | null {
  if (familia === 'wall') return model.walls.find((w) => w.uid === uid) ?? null;
  if (familia === 'structural') return (model.structures ?? []).find((s) => s.uid === uid) ?? null;
  return (model.eixos ?? []).find((e) => e.uid === uid) ?? null;
}

/**
 * Remove as restrições cujo alvo ou referência não existe mais. Roda ao fim
 * de TODO comando (cauda de `applyCommand`): apagar a parede leva a restrição
 * dela junto, sem cada `Delete*` ter de lembrar.
 */
export function limparRestricoesOrfas(model: BlueprintModel): ObjectId[] {
  const antes = model.restricoes ?? [];
  const vivas = antes.filter(
    (r) => pecaPorUid(model, r.alvo.familia, r.alvo.uid) !== null && (!r.referencia || pecaPorUid(model, r.referencia.familia, r.referencia.uid) !== null),
  );
  if (vivas.length === antes.length) return [];
  const removidas = antes.filter((r) => !vivas.includes(r)).map((r) => r.id);
  model.restricoes = vivas;
  return removidas;
}

export function findUnidade(model: BlueprintModel, id: ObjectId): Unidade {
  const u = (model.unidades ?? []).find((x) => x.id === id);
  if (!u) throw new KernelError('UNIT_NOT_FOUND', `Unidade inexistente: ${id}`);
  return u;
}

/** A unidade a que a etiqueta pertence, ou `null`. */
export function unidadeDaEtiqueta(model: BlueprintModel, labelUid: ElementUid): Unidade | null {
  return (model.unidades ?? []).find((u) => u.etiquetaUids.includes(labelUid)) ?? null;
}

/**
 * Tira das unidades as etiquetas que não existem mais. Roda ao fim de TODO
 * comando (cauda de `applyCommand`): apagar o ambiente (ou a etiqueta) tira o
 * cômodo da unidade sem cada `Delete*` ter de lembrar. A unidade FICA, mesmo
 * vazia — sumir com ela em silêncio esconderia o que a reforma fez.
 */
/** Incêndio E7.4: o dispositivo cuja central sumiu sai do laço (a conferência diz "laço sem central"). */
export function limparLacosOrfos(model: BlueprintModel): ObjectId[] {
  const ids = new Set((model.terminais ?? []).map((t) => t.id));
  const tocadas: ObjectId[] = [];
  for (const t of model.terminais ?? []) {
    if (t.centralAlarmeId != null && !ids.has(t.centralAlarmeId)) {
      t.centralAlarmeId = null;
      tocadas.push(t.id);
    }
  }
  return tocadas;
}

/** Climatização E3.1: a evaporadora cuja condensadora sumiu (ou deixou de ser condensadora) perde o sistema. */
export function limparCondensadorasOrfas(model: BlueprintModel): ObjectId[] {
  const porId = new Map((model.terminais ?? []).map((t) => [t.id, t]));
  const tocadas: ObjectId[] = [];
  for (const t of model.terminais ?? []) {
    if (t.condensadoraId == null) continue;
    const c = porId.get(t.condensadoraId);
    if (!c || !c.tipoHidraulico || !(TIPOS_DE_CONDENSADORA as readonly string[]).includes(c.tipoHidraulico)) {
      t.condensadoraId = null;
      tocadas.push(t.id);
    }
  }
  return tocadas;
}

/** Incêndio E7.2: a placa cujo equipamento sumiu perde o alvo (e a conferência diz "placa sem equipamento"). */
export function limparPlacasOrfas(model: BlueprintModel): ObjectId[] {
  // Só o alvo que SUMIU é limpo; o alvo que existe mas é inválido (outra placa) fica para a invariante recusar.
  const ids = new Set((model.terminais ?? []).map((t) => t.id));
  const tocadas: ObjectId[] = [];
  for (const t of model.terminais ?? []) {
    if (t.alvoId != null && !ids.has(t.alvoId)) {
      t.alvoId = null;
      tocadas.push(t.id);
    }
  }
  return tocadas;
}

/** Incêndio E4.1: a jockey cuja principal sumiu (ou deixou de ser bomba) perde a ligação. */
export function limparBombasOrfas(model: BlueprintModel): ObjectId[] {
  const principais = new Set((model.terminais ?? []).filter((t) => t.tipoHidraulico === 'BOMBA_INCENDIO').map((t) => t.id));
  const tocadas: ObjectId[] = [];
  for (const t of model.terminais ?? []) {
    if (t.bombaPrincipalId != null && !principais.has(t.bombaPrincipalId)) {
      t.bombaPrincipalId = null;
      tocadas.push(t.id);
    }
  }
  return tocadas;
}

export function limparEtiquetasOrfasDasUnidades(model: BlueprintModel): ObjectId[] {
  const vivas = new Set((model.labels ?? []).map((l) => l.uid));
  const tocadas: ObjectId[] = [];
  for (const u of model.unidades ?? []) {
    const filtradas = u.etiquetaUids.filter((uid) => vivas.has(uid));
    if (filtradas.length !== u.etiquetaUids.length) {
      u.etiquetaUids = filtradas;
      tocadas.push(u.id);
    }
  }
  return tocadas;
}

/**
 * NBR 12721 (0.100.0): o acessório cuja vaga/etiqueta/declarado sumiu sai da
 * unidade, e o declarado cuja unidade sumiu fica sem dona (vira comum — e a
 * tela de Áreas mostra). Roda na cauda de TODO comando, como a limpeza das
 * etiquetas: apagar a vaga não precisa lembrar das unidades.
 */
export function limparReferenciasNbr12721(model: BlueprintModel): ObjectId[] {
  const tocadas: ObjectId[] = [];
  const acessiveis = new Set<ElementUid>([
    ...(model.vagas ?? []).map((v) => v.uid),
    ...(model.labels ?? []).map((l) => l.uid),
    ...(model.ambientesDeclarados ?? []).map((a) => a.uid),
  ]);
  for (const u of model.unidades ?? []) {
    if (!u.acessorios) continue;
    // O acessório da unidade de um andar COPIADO sai junto com o andar.
    const copias = new Set(model.levels.filter((l) => l.tipoDeId !== undefined).map((l) => l.uid));
    const vivos = u.acessorios.filter((a) => acessiveis.has(a.uid) && (a.levelUid === undefined || copias.has(a.levelUid)));
    if (vivos.length !== u.acessorios.length) {
      if (vivos.length) u.acessorios = vivos;
      else delete u.acessorios;
      tocadas.push(u.id);
    }
  }
  const unidades = new Set((model.unidades ?? []).map((u) => u.uid));
  for (const a of model.ambientesDeclarados ?? []) {
    if (a.unidadeUid != null && !unidades.has(a.unidadeUid)) {
      a.unidadeUid = null;
      tocadas.push(a.id);
    }
  }
  return tocadas;
}

export function findAmbienteDeclarado(model: BlueprintModel, id: ObjectId): AmbienteDeclarado {
  const a = (model.ambientesDeclarados ?? []).find((x) => x.id === id);
  if (!a) throw new KernelError('DECLARED_SPACE_NOT_FOUND', `Ambiente declarado inexistente: ${id}`);
  return a;
}

export function findVaga(model: BlueprintModel, id: ObjectId): Vaga {
  const v = (model.vagas ?? []).find((x) => x.id === id);
  if (!v) throw new KernelError('PARKING_NOT_FOUND', `Vaga inexistente: ${id}`);
  return v;
}

export function findComponente(model: BlueprintModel, id: ObjectId): Componente {
  const c = (model.componentes ?? []).find((x) => x.id === id);
  if (!c) throw new KernelError('COMPONENT_NOT_FOUND', `Componente inexistente: ${id}`);
  return c;
}

/**
 * A louça liga-se ao PONTO HIDRÁULICO do mesmo lugar (E7.1): o terminal do
 * tipo que a ficha pede, no mesmo pavimento, a até `raioMm` do centro da peça.
 * Derivado — mover a peça ou o ponto refaz a ligação.
 */
/**
 * O PONTO ELÉTRICO do equipamento (E1.2): o terminal elétrico do tipo que a
 * ficha pede, no mesmo pavimento, a até `raioMm` do centro — derivado, como o
 * hidráulico. `null` para peça sem carga ou sem ponto ao alcance.
 */
/**
 * A FICHA DA PEÇA (0.120.0, frente 3c): a ficha do tipo, com o ponto que a peça `OUTRO` declara. Quem decide ponto,
 * símbolo ou família de um componente lê daqui — nunca de `CATALOGO_DE_COMPONENTES[c.tipoId]` direto —, para o tipo
 * genérico pedir o que o modelo dele diz.
 */
export function fichaDaPeca(c: Pick<Componente, 'tipoId' | 'ligaAoPonto' | 'ligaAoPontoEletrico'>): FichaDoComponente {
  const ficha = CATALOGO_DE_COMPONENTES[c.tipoId];
  if (c.tipoId !== 'OUTRO' || (!c.ligaAoPonto && !c.ligaAoPontoEletrico)) return ficha;
  return { ...ficha, ...(c.ligaAoPonto ? { ligaAoPonto: c.ligaAoPonto } : {}), ...(c.ligaAoPontoEletrico ? { ligaAoPontoEletrico: c.ligaAoPontoEletrico } : {}) };
}

export function pontoEletricoDoComponente(model: BlueprintModel, c: Componente, raioMm = 600): Terminal | null {
  const ficha = CATALOGO_DE_COMPONENTES[c.tipoId] ? fichaDaPeca(c) : undefined;
  if (!ficha?.ligaAoPontoEletrico) return null;
  let melhor: { t: Terminal; d: number } | null = null;
  for (const t of model.terminais ?? []) {
    if (t.levelId !== c.levelId || t.disciplina !== 'ELETRICA' || t.tipoEletrico !== ficha.ligaAoPontoEletrico) continue;
    const d = Math.hypot(t.at.x - c.at.x, t.at.y - c.at.y);
    if (d <= raioMm && (!melhor || d < melhor.d)) melhor = { t, d };
  }
  return melhor?.t ?? null;
}

export function pontoHidraulicoDoComponente(model: BlueprintModel, c: Componente, raioMm = 600): Terminal | null {
  const ficha = CATALOGO_DE_COMPONENTES[c.tipoId] ? fichaDaPeca(c) : undefined;
  if (!ficha?.ligaAoPonto) return null;
  let melhor: { t: Terminal; d: number } | null = null;
  for (const t of model.terminais ?? []) {
    if (t.levelId !== c.levelId || t.tipoHidraulico !== ficha.ligaAoPonto) continue;
    const d = Math.hypot(t.at.x - c.at.x, t.at.y - c.at.y);
    if (d <= raioMm && (!melhor || d < melhor.d)) melhor = { t, d };
  }
  return melhor?.t ?? null;
}

export function findNucleo(model: BlueprintModel, id: ObjectId): Nucleo {
  const n = (model.nucleos ?? []).find((x) => x.id === id);
  if (!n) throw new KernelError('CORE_NOT_FOUND', `Núcleo vertical inexistente: ${id}`);
  return n;
}

/**
 * O pavimento mais alto do modelo — a chegada padrão do núcleo sem `ateLevelId`.
 * `null` só sem pavimento nenhum.
 */
export function pavimentoMaisAlto(model: BlueprintModel): Level | null {
  let melhor: Level | null = null;
  for (const l of model.levels) if (!melhor || l.elevationMm > melhor.elevationMm) melhor = l;
  return melhor;
}

/** Os pavimentos que o núcleo atravessa, da partida à chegada, por cota. */
export function pavimentosDoNucleo(model: BlueprintModel, n: Pick<Nucleo, 'levelId' | 'ateLevelId'>): Level[] {
  const partida = model.levels.find((l) => l.id === n.levelId);
  if (!partida) return [];
  const chegada = (n.ateLevelId && model.levels.find((l) => l.id === n.ateLevelId)) || pavimentoMaisAlto(model) || partida;
  const topo = Math.max(partida.elevationMm, chegada.elevationMm);
  return model.levels.filter((l) => l.elevationMm >= partida.elevationMm && l.elevationMm <= topo).sort((a, b) => a.elevationMm - b.elevationMm);
}

export function findGrupo(model: BlueprintModel, id: ObjectId): Grupo {
  const g = (model.grupos ?? []).find((x) => x.id === id);
  if (!g) throw new KernelError('GROUP_NOT_FOUND', `Grupo inexistente: ${id}`);
  return g;
}

/** Uid determinístico da cópia de `srcUid` na instância `instanciaUid` (ou no pavimento vinculado). */
export function uidDaCopia(donoUid: ElementUid, srcUid: ElementUid): ElementUid {
  return uidDeterministico(`vinculo:${donoUid}:${srcUid}`);
}

/**
 * A transformação rígida da instância: espelho e giro em torno do pivô,
 * depois translação. Inteira para inteiros (só múltiplos de 90°).
 */
export function transformarPontoDoGrupo(g: Pick<Grupo, 'pivo'>, i: Pick<InstanciaDeGrupo, 'translacao' | 'rotacaoGraus' | 'espelho'>, p: Point): Point {
  let x = p.x;
  let y = p.y;
  if (i.espelho === 'X') x = 2 * g.pivo.x - x;
  if (i.espelho === 'Y') y = 2 * g.pivo.y - y;
  const dx = x - g.pivo.x;
  const dy = y - g.pivo.y;
  const q = i.rotacaoGraus / 90;
  const cos = [1, 0, -1, 0][q];
  const sen = [0, 1, 0, -1][q];
  return { x: g.pivo.x + dx * cos - dy * sen + i.translacao.x, y: g.pivo.y + dx * sen + dy * cos + i.translacao.y };
}

/** O giro de uma peça (pilar, terminal) depois da transformação da instância. */
export function giroTransformadoDoGrupo(i: Pick<InstanciaDeGrupo, 'rotacaoGraus' | 'espelho'>, giro: number | null | undefined): number {
  const base = giro ?? 0;
  const espelhado = i.espelho === 'NENHUM' ? base : -base;
  return (((espelhado + i.rotacaoGraus) % 360) + 360) % 360;
}

/**
 * Toda cópia de instância viva: uid da cópia → (grupo, instância). É o que
 * a recusa de edição e a invariante "sem corrente" consultam.
 */
export function copiasDeInstancia(model: BlueprintModel): Map<ElementUid, { grupo: Grupo; instancia: InstanciaDeGrupo }> {
  const m = new Map<ElementUid, { grupo: Grupo; instancia: InstanciaDeGrupo }>();
  // PA5 do prédio (14/11/2026): o uid da parede por id, uma vez — o `walls.find` por abertura era quadrático (mil
  // paredes × mil aberturas a cada comando num prédio com grupos de unidades iguais).
  const uidDaParede = (model.grupos ?? []).length ? new Map(model.walls.map((w) => [w.id, w.uid])) : null;
  for (const g of model.grupos ?? []) {
    const paredesDaOrigem = new Set(g.origem.walls);
    const aberturas = model.openings.filter((o) => {
      const uid = uidDaParede!.get(o.wallId);
      return uid !== undefined && paredesDaOrigem.has(uid);
    });
    for (const i of g.instancias) {
      for (const uid of [...g.origem.walls, ...g.origem.structures, ...g.origem.labels, ...aberturas.map((o) => o.uid)]) {
        m.set(uidDaCopia(i.uid, uid), { grupo: g, instancia: i });
      }
    }
  }
  return m;
}

/**
 * Tira das origens as peças que não existem mais. Roda ao fim de TODO comando:
 * apagar a parede a tira do grupo (e a sincronização apaga as cópias dela).
 * O grupo fica, mesmo vazio — sumir com ele em silêncio esconderia o que a
 * edição fez.
 */
export function limparOrigensOrfasDosGrupos(model: BlueprintModel): ObjectId[] {
  const paredes = new Set(model.walls.map((w) => w.uid));
  const estruturas = new Set((model.structures ?? []).map((s) => s.uid));
  const etiquetas = new Set((model.labels ?? []).map((l) => l.uid));
  const tocados: ObjectId[] = [];
  for (const g of model.grupos ?? []) {
    const w = g.origem.walls.filter((u) => paredes.has(u));
    const s = g.origem.structures.filter((u) => estruturas.has(u));
    const l = g.origem.labels.filter((u) => etiquetas.has(u));
    if (w.length !== g.origem.walls.length || s.length !== g.origem.structures.length || l.length !== g.origem.labels.length) {
      g.origem = { walls: w, structures: s, labels: l };
      tocados.push(g.id);
    }
  }
  return tocados;
}

export function findEscada(model: BlueprintModel, id: ObjectId): Escada {
  // `?? []` como no resto do módulo: modelo construído à mão em teste (e
  // payload anterior a 0.14.0) não tem a família.
  const e = (model.stairs ?? []).find((x) => x.id === id);
  if (!e) throw new KernelError('STAIR_NOT_FOUND', `Escada inexistente: ${id}`);
  return e;
}

export function findAgua(model: BlueprintModel, id: ObjectId): Agua {
  // `?? []` como no resto do módulo: modelo construído à mão em teste (e payload
  // anterior a 0.12.0) não tem a família, e procurar nela não pode explodir.
  const r = (model.roofs ?? []).find((e) => e.id === id);
  if (!r) throw new KernelError('ROOF_NOT_FOUND', `Água de telhado inexistente: ${id}`);
  return r;
}

/**
 * O mínimo que `pontasDeslocadas` precisa saber: um id e duas pontas. `thicknessMm` (parede) dá as FACES — a ponta
 * que morre numa delas também é presa (F2-5); divisa não tem.
 */
export interface SegmentoIdentificado {
  id: ObjectId;
  a: Point;
  b: Point;
  thicknessMm?: number;
}

/**
 * ─── A PONTA NA FACE (F2-5, 17/12/2026) ─────────────────────────────────────
 *
 * Desde os vazios entre corpos (kernel 0.131.0) a ponta que para na FACE de outra parede fecha o ambiente, e desde a
 * F2-4 ninguém a leva mais ao eixo: é ligação. Então quando a face se move — a espessura muda, ou a parede é
 * arrastada com junções — a ponta vai junto, pela direção da PRÓPRIA parede (muda de comprimento, nunca de rumo),
 * como o vértice compartilhado sempre foi.
 *
 * Folga de 5 mm em torno da face: a mesma do separador (`trechosDoSeparador`) e do importador. Fora da faixa do
 * eixo (`FAIXA_DE_PRESA_MM`), que é a regra de sempre; dentro da extensão da hospedeira; e cruzando (a paralela
 * que corre rente à face não está ligada a ela).
 */
const FAIXA_DA_FACE_MM = 5;

/** De que face de `host` a ponta `p` (do segmento cuja outra ponta é `fixo`) é ligação: +1 à esquerda de a→b, −1 à direita. */
export function faceOndeAPontaMorre(p: Point, fixo: Point, host: { a: Point; b: Point; thicknessMm: number }): 1 | -1 | null {
  const dx = host.b.x - host.a.x;
  const dy = host.b.y - host.a.y;
  const L = Math.hypot(dx, dy);
  const vx = p.x - fixo.x;
  const vy = p.y - fixo.y;
  const Lv = Math.hypot(vx, vy);
  if (L === 0 || Lv === 0) return null;
  // Distância COM SINAL à reta do eixo, positiva à esquerda (normal (−dy, dx)/L, a de `ESQUERDA`).
  const sd = (-(p.x - host.a.x) * dy + (p.y - host.a.y) * dx) / L;
  if (Math.abs(sd) <= FAIXA_DE_PRESA_MM) return null;
  if (Math.abs(Math.abs(sd) - host.thicknessMm / 2) > FAIXA_DA_FACE_MM) return null;
  const u = ((p.x - host.a.x) * dx + (p.y - host.a.y) * dy) / (L * L);
  if (u < 0 || u > 1) return null;
  if (Math.abs(vx * dy - vy * dx) / (L * Lv) < SENO_MINIMO_CANTO) return null;
  // A parede CHEGA pela face: a outra ponta fica do mesmo lado, fora do corpo.
  const sdFixo = (-(fixo.x - host.a.x) * dy + (fixo.y - host.a.y) * dx) / L;
  if (Math.sign(sdFixo) !== Math.sign(sd) || Math.abs(sdFixo) <= host.thicknessMm / 2) return null;
  return sd > 0 ? 1 : -1;
}

/** Onde a ponta na face `lado` vai parar quando a hospedeira passa a ser `a`→`b` com `espessuraMm`: a reta da ponta × a reta da face. */
export function pontaNaFaceNova(p: Point, fixo: Point, novo: { a: Point; b: Point }, espessuraMm: number, lado: 1 | -1): Point | null {
  const dx = novo.b.x - novo.a.x;
  const dy = novo.b.y - novo.a.y;
  const L = Math.hypot(dx, dy);
  if (L === 0) return null;
  const k = (lado * espessuraMm) / 2 / L;
  const desl = { x: -dy * k, y: dx * k };
  const q = intersecaoDeRetas(fixo, p, { x: novo.a.x + desl.x, y: novo.a.y + desl.y }, { x: novo.b.x + desl.x, y: novo.b.y + desl.y });
  if (!q) return null;
  // Nem colapso nem inversão: a parede não atravessa a si mesma para chegar lá.
  if (q.x === fixo.x && q.y === fixo.y) return null;
  if ((q.x - fixo.x) * (p.x - fixo.x) + (q.y - fixo.y) * (p.y - fixo.y) < 0) return null;
  return q;
}

/**
 * A que distância uma ponta ainda conta como PRESA a um segmento.
 *
 * É `DEFAULT_TOLERANCE_MM` de propósito, e não meia espessura da parede: a
 * autoridade sobre "quem está ligado a quem" neste kernel é o arranjo planar, e
 * ele funde vértices exatamente nessa tolerância. Meia espessura é a régua das
 * ferramentas de REPARO (`encostosSemJuncao`, `cantosEncostados`), que são
 * generosas de propósito porque o usuário pediu para consertar. Um gesto de
 * arraste não pediu nada: usar a régua generosa aqui arrastaria junto uma parede
 * que passa a 7 cm da outra e que ninguém considera encostada.
 */
const FAIXA_DE_PRESA_MM = DEFAULT_TOLERANCE_MM;

/** Uma ponta que perdeu o encontro que tinha. */
export interface PontaDesencostada {
  id: ObjectId;
  end: 'a' | 'b';
}

export interface DeslocamentoDeSegmentos {
  /** Só os segmentos que se mexem, com as pontas novas. */
  destinos: Map<ObjectId, { a: Point; b: Point }>;
  /**
   * Junções que o deslocamento NÃO conseguiu manter. A prévia do arraste desenha
   * um anel de alerta nelas, para o desencosto aparecer ANTES de largar o botão —
   * hoje o usuário só descobre depois, pelo aviso no painel lateral, e às vezes
   * várias edições depois.
   */
  soltas: PontaDesencostada[];
}

/**
 * Distância de um ponto à RETA que passa por `a` e `b` — não ao segmento.
 *
 * A vizinha colinear continua a reta PARA ALÉM da ponta do hospedeiro, então
 * medir contra o segmento a rejeitaria justamente no caso que interessa.
 */
function distanciaAReta(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const comp = Math.hypot(dx, dy);
  if (comp === 0) return Infinity;
  return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / comp;
}

/**
 * Onde cada ponta PARA depois de deslocar um conjunto de segmentos.
 *
 * Devolve só os que se mexem, com as pontas novas. Não altera nada: é a conta,
 * separada de quem a aplica.
 *
 * Existe separada do comando `TranslateEntities` para que a PRÉVIA do arraste e
 * o COMANDO gravado sejam a mesma geometria. Uma prévia que não bate com o
 * resultado ensina o usuário a não confiar nela — e a alternativa, reimplementar
 * a regra no renderizador, é a cópia que diverge em silêncio (foi assim que a
 * regra de ponta livre ficou certa na tela e errada no papel).
 *
 * ⚠️ **Recebe PAREDES E LIMITES juntos, e isso não é generalização gratuita.**
 * Enquanto só olhava paredes, arrastar um bloco com junção mantida deixava para
 * trás qualquer divisa encostada nele — o anel do lote abria e o ambiente
 * derivado sumia, sem erro nenhum na tela. As duas famílias têm de estar na
 * MESMA conta para que a vizinhança seja vista.
 *
 * ## `manterJuncoes` — a diferença entre MANTER e SOLTAR
 *
 * Desligado, o bloco se desprende, mantendo as próprias medidas (o MOVE do CAD).
 * Ligado, a ponta de um segmento NÃO selecionado que estava presa ao bloco
 * acompanha — e o lugar para onde ela vai é **o canto: a interseção da reta
 * dela com a reta NOVA do hospedeiro** (`intersecaoDeRetas`).
 *
 * Sobre a própria reta, a vizinha só pode mudar de COMPRIMENTO, nunca de
 * direção; e terminando na reta nova do hospedeiro, ela continua ENCOSTADA.
 * A regra anterior (até 14/09/2026) projetava o `delta` no eixo da vizinha —
 * dava o mesmo ponto no caso perpendicular exato e errava em todos os outros:
 * um arraste com componente ao longo da parede movida (orto solto, ou a
 * correção do encaixe), ou uma vizinha fora do esquadro, deixava a ponta FORA
 * da reta nova e o canto abria. Relato: *"ao mover uma parede conectada ela
 * está sendo desconectada… a outra estica"*.
 *
 * **A ponta do hospedeiro vai ao canto também.** Quando a junta era na PONTA
 * do segmento movido (canto em L, e não um T no corpo), essa ponta é levada
 * até a interseção — estendida ou aparada, sobre a própria reta nova. É o
 * trim/extend do Revit, e é o que faz um deslize paralelo de uma parede presa
 * nos dois cantos não a tirar do lugar: as juntas seguram. Aparar tem um
 * limite: se expulsaria uma abertura (`reservaDePonta`), a ponta fica rígida e
 * a vizinha morre no corpo do stub — ainda encostada. Estender é sempre
 * possível. As aberturas não saem do lugar do MUNDO: `TranslateEntities`
 * corrige o `offsetMm` pelo que a ponta `a` andou sobre o eixo.
 *
 * Duas consequências:
 *
 * - Um **T no corpo** desliza sobre o corpo (o pé vai ao ponto da reta nova).
 *   Se o corpo sai de baixo dele, não há canto a inventar: a ponta entra em
 *   `soltas` em vez de sumir em silêncio.
 * - Vizinha quase PARALELA (sem interseção confiável) cai na regra antiga da
 *   projeção — não há canto para ir.
 *
 * **Vizinha presa pelas DUAS pontas** (parede que faz ponte entre dois segmentos
 * selecionados) é a exceção: translada pelo `delta` cheio, porque está sendo
 * carregada rigidamente entre dois hospedeiros que andam juntos.
 *
 * "Presa" cobre o vértice compartilhado E o **encosto em T** — ponta que morre no
 * meio do corpo do outro. Casar só por coordenada exata (`pointKey`) era o furo
 * que fazia o modo ESTICAR desencostar justamente nos T, que é o caso para o qual
 * `encostosSemJuncao` existe.
 */
export function pontasDeslocadas(
  segmentos: SegmentoIdentificado[],
  idsSelecionados: ObjectId[],
  delta: Point,
  manterJuncoes: boolean,
  reservaDePonta?: ReservaDePonta,
): DeslocamentoDeSegmentos {
  const selecionados = new Set(idsSelecionados);
  const alvos = segmentos.filter((s) => selecionados.has(s.id));

  const andar = (p: Point): Point => ({ x: p.x + delta.x, y: p.y + delta.y });
  const destinos = new Map<ObjectId, { a: Point; b: Point }>();
  const soltas: PontaDesencostada[] = [];

  for (const s of alvos) destinos.set(s.id, { a: andar(s.a), b: andar(s.b) });

  if (!manterJuncoes || alvos.length === 0) return { destinos, soltas };

  /**
   * A qual selecionado esta ponta está presa — o mais próximo, e em empate o de
   * menor id. Determinismo não é preciosismo aqui: dois arrastes iguais têm de
   * produzir o mesmo modelo, ou o hash do rascunho passa a variar sozinho.
   * A vizinhança é procurada ONDE OS ALVOS ESTAVAM — no lugar novo é justamente
   * onde a vizinha não está.
   */
  const hospedeiroDe = (p: Point): SegmentoIdentificado | null => {
    let melhor: { host: SegmentoIdentificado; d: number } | null = null;
    for (const alvo of alvos) {
      const proj = projecaoNoSegmento(p, alvo.a, alvo.b);
      if (!proj || proj.distanciaMm > FAIXA_DE_PRESA_MM) continue;
      if (!melhor || proj.distanciaMm < melhor.d || (proj.distanciaMm === melhor.d && alvo.id < melhor.host.id)) {
        melhor = { host: alvo, d: proj.distanciaMm };
      }
    }
    return melhor?.host ?? null;
  };

  /** A face de um selecionado (parede) onde esta ponta morre — o de menor id em empate, pelo mesmo motivo. */
  const faceDeSelecionado = (p: Point, fixo: Point): { host: SegmentoIdentificado; lado: 1 | -1 } | null => {
    let melhor: { host: SegmentoIdentificado; lado: 1 | -1 } | null = null;
    for (const alvo of alvos) {
      if (!alvo.thicknessMm) continue;
      const lado = faceOndeAPontaMorre(p, fixo, { a: alvo.a, b: alvo.b, thicknessMm: alvo.thicknessMm });
      if (lado && (!melhor || alvo.id < melhor.host.id)) melhor = { host: alvo, lado };
    }
    return melhor;
  };

  /** Em que PONTA do hospedeiro (como estava) a junta ficava — `null` = no corpo (T). */
  const pontaDoHost = (p: Point, host: SegmentoIdentificado): 'a' | 'b' | null => {
    const da = Math.hypot(p.x - host.a.x, p.y - host.a.y);
    const db = Math.hypot(p.x - host.b.x, p.y - host.b.y);
    if (da > FAIXA_DE_PRESA_MM && db > FAIXA_DE_PRESA_MM) return null;
    return da <= db ? 'a' : 'b';
  };

  /** A ponta nova ainda encosta no hospedeiro, onde quer que ele tenha parado. */
  const aindaEncosta = (p: Point, host: SegmentoIdentificado): boolean => {
    const d = destinos.get(host.id)!;
    const proj = projecaoNoSegmento(p, d.a, d.b);
    return !!proj && proj.distanciaMm <= FAIXA_DE_PRESA_MM;
  };

  /** Os cantos que puxam a ponta de cada hospedeiro, aplicados depois de ver todas as vizinhas. */
  const cantos = new Map<ObjectId, { a: Point[]; b: Point[] }>();
  /** Juntas no CORPO, conferidas só no fim — o hospedeiro pode ter sido estendido até lá. */
  const noCorpo: { id: ObjectId; end: 'a' | 'b'; novo: Point; host: SegmentoIdentificado }[] = [];

  for (const s of segmentos) {
    if (selecionados.has(s.id)) continue;

    const hostA = hospedeiroDe(s.a);
    const hostB = hospedeiroDe(s.b);
    // F2-5: ponta na FACE de um selecionado (só onde não há junta no eixo).
    const faceA = hostA ? null : faceDeSelecionado(s.a, s.b);
    const faceB = hostB ? null : faceDeSelecionado(s.b, s.a);
    if (!hostA && !hostB && !faceA && !faceB) continue;

    // PONTE entre dois selecionados: os dois hospedeiros andaram o mesmo delta,
    // então a ponte é carregada inteira. Projetar cada ponta no eixo dela a
    // encolheria sem que ninguém tenha pedido.
    if ((hostA || faceA) && (hostB || faceB)) {
      destinos.set(s.id, { a: andar(s.a), b: andar(s.b) });
      continue;
    }

    // Presa só pela FACE: vai para a face nova, pela própria reta. Não puxa a ponta do hospedeiro a canto nenhum —
    // a ligação é no corpo dele.
    if (faceA || faceB) {
      const end: 'a' | 'b' = faceA ? 'a' : 'b';
      const f = (faceA ?? faceB)!;
      const fixo = end === 'a' ? s.b : s.a;
      const novo = pontaNaFaceNova(s[end], fixo, { a: andar(f.host.a), b: andar(f.host.b) }, f.host.thicknessMm!, f.lado);
      if (!novo) {
        soltas.push({ id: s.id, end });
        continue;
      }
      destinos.set(s.id, { a: end === 'a' ? novo : s.a, b: end === 'b' ? novo : s.b });
      continue;
    }

    const end: 'a' | 'b' = hostA ? 'a' : 'b';
    const host = (hostA ?? hostB) as SegmentoIdentificado;
    const movel = s[end];
    const fixo = end === 'a' ? s.b : s.a;

    // ── VIZINHA COLINEAR ANDA INTEIRA ────────────────────────────────────────
    //
    // Ela é a CONTINUAÇÃO do segmento movido, na mesma reta. Não há canto para
    // ir, e mover só a ponta a deixaria DIAGONAL — quando ela é uma DIVISA isso
    // muda a medida e o rumo de uma linha da escritura. Andando inteira,
    // comprimento e rumo ficam exatos e a junta se preserva.
    //
    // ⚠️ UM SALTO SÓ, de propósito. A outra ponta dela pode se soltar de quem
    // estiver lá, e isso é reportado em `soltas` como qualquer outro desencosto.
    // Propagar seria empurrar o desenho inteiro a partir de um gesto local, sem
    // regra de parada.
    const colinear =
      projecaoNoSegmento(s.a, host.a, host.b) !== null &&
      distanciaAReta(s.a, host.a, host.b) <= FAIXA_DE_PRESA_MM &&
      distanciaAReta(s.b, host.a, host.b) <= FAIXA_DE_PRESA_MM;
    if (colinear) {
      destinos.set(s.id, { a: andar(s.a), b: andar(s.b) });
      continue;
    }

    // O CANTO: onde a reta da vizinha cruza a reta nova do hospedeiro. Sem
    // canto confiável (quase paralelas), a projeção do delta no eixo dela —
    // que ao menos não a enviesa.
    const canto = intersecaoDeRetas(fixo, movel, andar(host.a), andar(host.b));
    let novo: Point;
    if (canto) {
      novo = canto;
    } else {
      const passo = componenteNoEixo(delta, fixo, movel);
      novo = { x: movel.x + passo.x, y: movel.y + passo.y };
    }

    // COLAPSO. A vizinha encolheria até o comprimento zero, que
    // `assertModelInvariants` recusa com `DEGENERATE_WALL`. Lançar aqui abortaria
    // o gesto inteiro — inclusive a parte que estava certa. A ponta fica onde
    // está e o desencosto é reportado, que é o que o usuário pode agir.
    if (novo.x === fixo.x && novo.y === fixo.y) {
      soltas.push({ id: s.id, end });
      continue;
    }
    // INVERSÃO. O canto caiu do outro lado da ponta fixa: a vizinha teria de
    // atravessar a si mesma para chegar lá. Não é canto, é desencosto.
    if ((novo.x - fixo.x) * (movel.x - fixo.x) + (novo.y - fixo.y) * (movel.y - fixo.y) < 0) {
      soltas.push({ id: s.id, end });
      continue;
    }

    destinos.set(s.id, {
      a: end === 'a' ? novo : s.a,
      b: end === 'b' ? novo : s.b,
    });

    const ponta = canto ? pontaDoHost(movel, host) : null;
    if (ponta) {
      const c = cantos.get(host.id) ?? { a: [], b: [] };
      c[ponta].push(novo);
      cantos.set(host.id, c);
    } else {
      noCorpo.push({ id: s.id, end, novo, host });
    }
  }

  // ── A PONTA DO HOSPEDEIRO VAI AO CANTO ────────────────────────────────────
  //
  // Com mais de um canto na mesma ponta, o mais afastado da outra ponta manda:
  // assim os demais ficam sobre o corpo. Aparar só até onde a reserva da ponta
  // permite (aberturas); estender sempre. Um canto que inverteria o segmento
  // (caiu para trás da outra ponta) não é aplicado.
  for (const host of alvos) {
    const c = cantos.get(host.id);
    if (!c) continue;
    const d = destinos.get(host.id)!;
    const ux = d.b.x - d.a.x;
    const uy = d.b.y - d.a.y;
    const comp = Math.hypot(ux, uy);
    if (comp === 0) continue;
    const reserva = reservaDePonta?.(host.id) ?? null;
    /** Posição ao longo do eixo novo: 0 em `a`, `comp` em `b`. */
    const aoLongo = (p: Point) => ((p.x - d.a.x) * ux + (p.y - d.a.y) * uy) / comp;
    let novoA = d.a;
    let novoB = d.b;
    if (c.a.length > 0) {
      const alvo = c.a.reduce((m, p) => (aoLongo(p) < aoLongo(m) ? p : m));
      const t = aoLongo(alvo); // < 0 estende, > 0 apara
      if (t < comp && (t <= 0 || reserva == null || t <= reserva.a)) novoA = alvo;
    }
    if (c.b.length > 0) {
      const alvo = c.b.reduce((m, p) => (aoLongo(p) > aoLongo(m) ? p : m));
      const t = comp - aoLongo(alvo); // < 0 estende, > 0 apara
      if (aoLongo(alvo) > aoLongo(novoA) && (t <= 0 || reserva == null || t <= reserva.b)) novoB = alvo;
    }
    destinos.set(host.id, { a: novoA, b: novoB });
  }

  for (const j of noCorpo) {
    if (!aindaEncosta(j.novo, j.host)) soltas.push({ id: j.id, end: j.end });
  }

  // Ordem determinística, pelo mesmo motivo do `hospedeiroDe`.
  soltas.sort((x, y) => (x.id === y.id ? x.end.localeCompare(y.end) : x.id.localeCompare(y.id)));
  return { destinos, soltas };
}

/**
 * Quanto de cada ponta de uma parede está LIVRE de abertura, em mm: `a` = o
 * menor `offsetMm`; `b` = o que sobra depois da abertura mais ao fim. É até
 * onde `pontasDeslocadas` pode aparar a ponta sem expulsar uma abertura.
 * `null` para o que não é parede (divisa) — sem limite.
 */
export type ReservaDePonta = (id: ObjectId) => { a: number; b: number } | null;

export function reservaDeAberturas(model: Pick<BlueprintModel, 'walls' | 'openings'>): ReservaDePonta {
  return (id) => {
    const wall = model.walls.find((w) => w.id === id);
    if (!wall) return null;
    const comp = wallLength(wall);
    let a = comp;
    let b = comp;
    for (const o of model.openings) {
      if (o.wallId !== id) continue;
      a = Math.min(a, o.offsetMm);
      b = Math.min(b, comp - (o.offsetMm + o.widthMm));
    }
    return { a: Math.max(0, a), b: Math.max(0, b) };
  };
}

/**
 * Onde as pontas param quando se move UM VÉRTICE, e não um corpo.
 *
 * É outra regra, de propósito. Arrastar o corpo de uma parede exige RECONSTRUIR a
 * junta (a vizinha se ajusta pelo próprio eixo); arrastar um vértice MOVE a
 * junta, e então tudo que estava nele simplesmente vai junto para o lugar novo.
 * Tratar os dois gestos com a mesma conta faria o canto de um retângulo abrir ao
 * ser esticado pela alça — que é exatamente o que o campo de comprimento do
 * painel já evitava à mão, e o gesto não.
 *
 * `de` é o vértice como estava; `para`, onde ele fica. Acompanham:
 *
 * - toda ponta de outro segmento que estava em `de` (dentro da faixa de encosto);
 * - toda ponta que repousava no CORPO do segmento movido, reprojetada no corpo
 *   novo — o T que o casamento por coordenada exata nunca via.
 *
 * Não devolve `soltas`: mover um vértice não desfaz junção nenhuma por
 * construção, ao contrário de mover um corpo.
 */
export function pontasNoVerticeMovido(
  segmentos: SegmentoIdentificado[],
  movidoId: ObjectId,
  de: Point,
  para: Point,
  corpoNovo: { a: Point; b: Point },
): Map<ObjectId, { a: Point; b: Point }> {
  const movido = segmentos.find((s) => s.id === movidoId);
  const faixa = FAIXA_DE_PRESA_MM;
  const saida = new Map<ObjectId, { a: Point; b: Point }>();
  if (de.x === para.x && de.y === para.y) return saida;

  for (const s of segmentos) {
    if (s.id === movidoId) continue;

    const novo: { a?: Point; b?: Point } = {};
    for (const end of ['a', 'b'] as const) {
      const p = s[end];

      // 1. Estava no vértice que se moveu → vai para o lugar novo.
      if (pointKey(p) === pointKey(de) || Math.hypot(p.x - de.x, p.y - de.y) <= faixa) {
        novo[end] = { x: para.x, y: para.y };
        continue;
      }

      // 2. Repousava no CORPO do segmento movido → reencontra o corpo novo. Sem
      //    isto, esticar uma parede que hospeda uma divisória em T deixa a
      //    divisória pendurada no ar — a limitação que o painel documentava.
      if (!movido) continue;
      const antes = projecaoNoSegmento(p, movido.a, movido.b);
      if (!antes || antes.distanciaMm > faixa) continue;
      const depois = projecaoNoSegmento(p, corpoNovo.a, corpoNovo.b);
      if (!depois || depois.distanciaMm <= faixa) continue; // ainda encosta: nada a fazer

      // O pé desliza pelo PRÓPRIO EIXO até o corpo novo — não é o pé da
      // perpendicular. O pé da perpendicular é o ponto mais PRÓXIMO, e ao movê-lo
      // para lá a divisória sai do prumo: uma parede vertical hospedada numa
      // parede que foi inclinada viraria oblíqua também, que é justamente a
      // deformação silenciosa que esta regra existe para não cometer.
      const oposta = end === 'a' ? s.b : s.a;
      const encontro = cantoEntreEixos(oposta, p, corpoNovo.a, corpoNovo.b);
      // Eixos quase paralelos, ou encontro fora do corpo: não há para onde
      // deslizar sem inventar geometria. A ponta fica, e o arranjo passa a
      // acusá-la como solta — que é a verdade.
      if (!encontro) continue;
      const dentro = projecaoNoSegmento(encontro, corpoNovo.a, corpoNovo.b);
      if (!dentro || dentro.distanciaMm > faixa) continue;
      novo[end] = encontro;
    }

    if (!novo.a && !novo.b) continue;
    const a = novo.a ?? s.a;
    const b = novo.b ?? s.b;
    // Ponta que colapsaria o segmento fica onde está: o kernel recusaria o
    // modelo inteiro por comprimento zero, e o gesto do usuário não pediu isso.
    if (a.x === b.x && a.y === b.y) continue;
    saida.set(s.id, { a, b });
  }

  return saida;
}

/** Comprimento do eixo da parede, em mm inteiros. */
/** Os circuitos de um trecho, sempre como lista (ausente = vazio). */
export function circuitosDoTrecho(t: Pick<Trecho, 'circuitoIds'>): ObjectId[] {
  return t.circuitoIds ?? [];
}

export function wallLength(wall: Wall): number {
  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  return Math.round(Math.sqrt(dx * dx + dy * dy));
}

/**
 * Uma ponta de parede é LIVRE quando nada a encosta.
 *
 * Serve ao desenho: em ponta que encontra outra parede, a pincelada precisa ser
 * ESTENDIDA em meia espessura, senão sobra um quadrado vazio no canto externo —
 * o degrau que já apareceu em uso duas vezes, uma na tela e outra no papel.
 *
 * Contar só PONTAS não basta: numa junção em T a divisória termina no MEIO da
 * parede que a recebe, e aquele ponto não é ponta de ninguém. Sem o teste de
 * pertinência ao corpo das outras, ela seria classificada como livre e ganharia
 * um tampo, desenhando uma linha atravessada dentro da junção.
 *
 * Vive no kernel, e não em cada renderizador, porque é GEOMETRIA — não estilo.
 * Duas cópias divergem: foi exatamente o que aconteceu quando a exportação
 * nasceu sem esta regra e o canto voltou a falhar só no papel.
 */
export function isFreeWallEnd(walls: Wall[], p: Point, exceptId: ObjectId): boolean {
  let encontros = 0;
  for (const w of walls) {
    if (w.a.x === p.x && w.a.y === p.y) encontros++;
    if (w.b.x === p.x && w.b.y === p.y) encontros++;
  }
  if (encontros > 1) return false;

  for (const o of walls) {
    if (o.id === exceptId) continue;
    const dx = o.b.x - o.a.x;
    const dy = o.b.y - o.a.y;
    const comp2 = dx * dx + dy * dy;
    if (comp2 === 0) continue;
    let t = ((p.x - o.a.x) * dx + (p.y - o.a.y) * dy) / comp2;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(o.a.x + t * dx - p.x, o.a.y + t * dy - p.y);
    if (d <= o.thicknessMm / 2) return false;
  }
  return true;
}

/**
 * Teto do avanço, em múltiplos de meia espessura. Canto muito agudo pede avanço
 * que tende ao infinito; sem teto vira farpa. Mesmo espírito da mitra do eixo.
 */
const AVANCO_MAX = 4;

/**
 * Quanto a pincelada da parede avança ALÉM do eixo, na ponta que encontra
 * outra — em milímetros.
 *
 * ─── POR QUE NÃO É SEMPRE MEIA ESPESSURA ────────────────────────────────────
 *
 * Era. E meia espessura fecha o canto EXATAMENTE em 90°, que é o ângulo de
 * quase toda planta — por isso passou despercebido. Em qualquer outro ângulo a
 * conta erra: no canto obtuso (o hexágono tem 120°) a pincelada ultrapassa o
 * canto verdadeiro e sobra uma farpa; no agudo, falta e abre um degrau.
 *
 * A conta certa sai da geometria do canto. Com as duas paredes formando ângulo
 * θ no vértice, as faces externas se cruzam a `(t/2)/sen(θ/2)` dele; para a
 * tampa da pincelada passar por esse cruzamento, ela tem de avançar
 * `(t/2)/tg(θ/2)`. Em θ = 90° isso dá meia espessura — ou seja, toda planta
 * ortogonal desenha exatamente como desenhava.
 *
 * ─── ONDE ELA NÃO SE APLICA ─────────────────────────────────────────────────
 *
 * Só há canto quando DUAS paredes se encontram na ponta. Junção em X (três ou
 * mais) não tem um canto único para mitrar: fica meia espessura. Junção em T (a
 * ponta morre no meio da outra) não tem vértice compartilhado: meia espessura,
 * mas nunca além da face de trás da hospedeira (02/12/2026).
 *
 * ─── ESPESSURAS DIFERENTES (02/12/2026) ─────────────────────────────────────
 *
 * No canto, o avanço é pela metade da VIZINHA (em 90°): a de 200 encontrando uma
 * de 150 avança 75, e a de 150 avança 100. Pela própria, uma passava 25 mm da
 * face da outra e a outra deixava degrau — a "saliência" do relato. É a mesma
 * face externa que `mitraDaPonta` (3D) já calculava; as réguas voltam a bater.
 *
 * Vive no kernel, e não em cada renderizador, porque é GEOMETRIA. A regra
 * estava COPIADA na tela e na exportação, com a mesma conta errada nas duas —
 * e cópia de regra geométrica é o que já deixou o canto certo na tela e aberto
 * no papel uma vez.
 */
/**
 * A ponta `end` de `wall` CONTINUA numa paralela (só paralelas a recebem): quanto a pincelada anda até a ponta dela.
 *
 * Folga (a outra começa alguns mm adiante) → a folga, para não sobrar fresta; sobreposição (a outra já começa antes)
 * → 0. Nunca além de meia espessura. Ponta no MEIO de uma paralela (parede dobrada) → 0: o corpo dela já cobre.
 */
function ateAPontaDaContinuacao(walls: Wall[], wall: Wall, end: 'a' | 'b'): number {
  const p = wall[end];
  const longe = end === 'a' ? wall.b : wall.a;
  const comp = Math.hypot(p.x - longe.x, p.y - longe.y);
  if (comp === 0) return 0;
  const fora = { x: (p.x - longe.x) / comp, y: (p.y - longe.y) / comp };
  let maior = 0;
  for (const o of walls) {
    if (o.id === wall.id) continue;
    const dx = o.b.x - o.a.x;
    const dy = o.b.y - o.a.y;
    const comp2 = dx * dx + dy * dy;
    if (comp2 === 0) continue;
    const t = ((p.x - o.a.x) * dx + (p.y - o.a.y) * dy) / comp2;
    if (t > 0 && t < 1) continue;
    const q = t <= 0 ? o.a : o.b;
    // Fora do meio, o ponto da outra mais perto de `p` é a própria ponta `q`: encosta se `p` está no corpo dela.
    if (Math.hypot(q.x - p.x, q.y - p.y) > o.thicknessMm / 2) continue;
    const avanco = (q.x - p.x) * fora.x + (q.y - p.y) * fora.y;
    if (avanco > maior) maior = avanco;
  }
  return Math.min(maior, wall.thicknessMm / 2);
}

export function extensaoDeCanto(walls: Wall[], wall: Wall, end: 'a' | 'b'): number {
  const p = wall[end];
  if (isFreeWallEnd(walls, p, wall.id)) return 0;

  const meia = wall.thicknessMm / 2;

  const vizinhas = walls.filter(
    (o) =>
      o.id !== wall.id &&
      ((o.a.x === p.x && o.a.y === p.y) || (o.b.x === p.x && o.b.y === p.y)),
  );
  // T: a ponta morre no corpo da hospedeira. Meia espessura PRÓPRIA passa da face de trás
  // dela quando esta parede é mais grossa (200 chegando numa de 150 saía 25 mm do outro lado,
  // 02/12/2026); o avanço para na face de trás — a distância é a mesma do recuo até a face.
  //
  // ⚠️ CONTINUAÇÃO não é T (08/12/2026, Banheiro Un. 103): duas paredes em linha, de espessuras diferentes e
  // alinhadas pela FACE, têm os eixos deslocados — as pontas nunca coincidem, e a de cada uma cai no corpo da outra.
  // `recuoAteFace` ignora a vizinha paralela (sem ângulo não há face atravessada) e devolve 0; ler esse 0 como "T
  // sem face" dava meia espessura, e a de 20 subia 100 mm por cima da de 15. Só paralela encostando = a parede
  // continua na outra: a pincelada vai ATÉ A PONTA da outra (fecha a folga de poucos mm) e não passa dela.
  if (vizinhas.length === 0) {
    const ateAFace = recuoAteFace(walls, wall, end);
    return ateAFace > 0 ? Math.min(meia, ateAFace) : ateAPontaDaContinuacao(walls, wall, end);
  }
  if (vizinhas.length !== 1) return meia;

  /** Direção que sai do vértice ao longo do eixo. */
  const versor = (w: Wall) => {
    const longe = w.a.x === p.x && w.a.y === p.y ? w.b : w.a;
    const dx = longe.x - p.x;
    const dy = longe.y - p.y;
    const comp = Math.hypot(dx, dy);
    return comp === 0 ? null : { x: dx / comp, y: dy / comp };
  };

  const u1 = versor(wall);
  const u2 = versor(vizinhas[0]);
  if (!u1 || !u2) return meia;

  const cos = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y));
  const meiaVizinha = vizinhas[0].thicknessMm / 2;
  const teto = Math.max(meia, meiaVizinha) * AVANCO_MAX;
  if (meiaVizinha === meia) {
    const tg = Math.tan(Math.acos(cos) / 2);
    if (!Number.isFinite(tg) || tg <= 1e-9) return teto;
    return Math.min(meia / tg, teto);
  }
  // Espessuras DIFERENTES: a tampa passa pelo cruzamento das duas faces externas, que fica a
  // `(t_vizinha/2 + t_própria/2 · cos θ) / sen θ` do vértice — em 90°, metade DA VIZINHA. Com
  // espessura igual é a mesma `(t/2)/tg(θ/2)` de cima. Negativo (obtuso com a própria bem mais
  // grossa) fica em zero: sobrepor nunca abre buraco.
  const sen = Math.sqrt(Math.max(0, 1 - cos * cos));
  if (sen <= 1e-9) return cos > 0 ? teto : 0;
  return Math.min(Math.max(0, (meiaVizinha + meia * cos) / sen), teto);
}

/**
 * Seno mínimo para uma vizinha CORTAR a face desta parede.
 *
 * O recuo de canto é `(t/2)/sen(θ)`, e isso diverge quando θ→0. Abaixo deste
 * piso as duas paredes são continuação uma da outra, não formam canto, e nada é
 * cortado — recuo zero.
 *
 * 0,14 ≈ 8°. O valor NÃO é novo: era a trava que `recuoDoCanto` (cadeia de
 * cotas) já aplicava, enquanto esta função aqui só barrava colinearidade exata.
 * As duas medem a mesma coisa por caminhos diferentes — a cota da cadeia e o
 * número por parede — e o comentário de `recuoDoCanto` sempre disse que elas não
 * podem divergir. Agora a régua é uma só, e mora aqui.
 */
export const SENO_MINIMO_MITRA = 0.14;

/**
 * RECUO ATÉ A FACE DA VIZINHA — quanto desta parede é engolido pela junção.
 *
 * ⚠️ NÃO confundir com `extensaoDeCanto`. São duas grandezas diferentes, e
 * confundi-las foi um defeito real (reportado em 27/08/2026, com print):
 *
 * | | fórmula | depende de |
 * |---|---|---|
 * | avanço de mitra (DESENHO) | `(t_própria/2) / tg(θ/2)` | espessura PRÓPRIA |
 * | recuo até a face (MEDIDA) | `(t_vizinha/2) / sen(θ)` | espessura da VIZINHA |
 *
 * Com espessura uniforme e canto reto as duas valem `t/2` e coincidem — foi por
 * isso que o erro passou por toda uma bateria de testes: todos usavam espessura
 * uniforme. Numa divisória de 10 cm morrendo numa parede de 30 cm, o recuo é
 * 15 cm (metade DA OUTRA), não 5.
 *
 * Acha a vizinha das duas formas que a junção existe: **vértice compartilhado**
 * (canto) e **pertinência ao corpo** (junção em T, onde a divisória morre no
 * meio da hospedeira e aquele ponto não é ponta de ninguém).
 *
 * Vizinha COLINEAR não conta: sem ângulo não há face atravessada, e dividir por
 * `sen(0)` estouraria.
 */
export function recuoAteFace(walls: Wall[], wall: Wall, end: 'a' | 'b'): number {
  const p = wall[end];
  if (isFreeWallEnd(walls, p, wall.id)) return 0;

  const longe = end === 'a' ? wall.b : wall.a;
  const dx = longe.x - p.x;
  const dy = longe.y - p.y;
  const comp = Math.hypot(dx, dy);
  if (comp === 0) return 0;
  const ux = dx / comp;
  const uy = dy / comp;

  let maior = 0;
  for (const o of walls) {
    if (o.id === wall.id) continue;

    const compartilhaVertice =
      (o.a.x === p.x && o.a.y === p.y) || (o.b.x === p.x && o.b.y === p.y);

    // Junção em T: o vértice cai DENTRO da faixa desenhada da hospedeira.
    const odx = o.b.x - o.a.x;
    const ody = o.b.y - o.a.y;
    const ocomp2 = odx * odx + ody * ody;
    if (ocomp2 === 0) continue;
    let t = ((p.x - o.a.x) * odx + (p.y - o.a.y) * ody) / ocomp2;
    t = Math.max(0, Math.min(1, t));
    const dist = Math.hypot(o.a.x + t * odx - p.x, o.a.y + t * ody - p.y);
    const noCorpo = dist <= o.thicknessMm / 2;

    if (!compartilhaVertice && !noCorpo) continue;

    const ocomp = Math.sqrt(ocomp2);
    // |u × v| = sen do ângulo entre os eixos.
    const sen = Math.abs(ux * (ody / ocomp) - uy * (odx / ocomp));
    // RASANTE NÃO FECHA CANTO — e sem este piso a conta explode.
    //
    // A trava antiga era `sen < 1e-6`, isto é, só colinearidade EXATA. Mas o
    // recuo é `(t/2)/sen`, então ele cresce sem limite quando o ângulo diminui:
    // medido numa parede de 9,00 m com espessura 150, uma vizinha a 1° come
    // 4,29 m e a 0,5° come 8,57 m — sobra "int. 0,43 m" numa parede de nove
    // metros. Em planta gerada de PDF, parede que deveria ser continuação da
    // outra chega com décimos de grau de desvio o tempo todo, e o número
    // interno saía absurdo sem nada na tela denunciando.
    if (sen < SENO_MINIMO_MITRA) continue;

    const recuo = o.thicknessMm / 2 / sen;
    if (recuo > maior) maior = recuo;
  }
  return maior;
}

/**
 * Comprimento da FACE INTERNA da parede — o vão livre entre as faces vizinhas.
 *
 * É o que se constrói e o que se confere com a trena: a parede vai da face de
 * uma vizinha até a face da outra, não de eixo a eixo.
 *
 * ⚠️ Usa `recuoAteFace`, e NÃO `extensaoDeCanto`. A primeira versão desta
 * função usava a segunda, o que fazia o desconto sair pela espessura da própria
 * parede em vez da vizinha — certo só quando todas as paredes têm a mesma
 * espessura. Ver o quadro em `recuoAteFace`.
 *
 * Nunca negativa: numa parede mais curta que os próprios recuos (fragmento
 * entre duas aberturas) o vão livre é zero, não um número negativo.
 */
export function faceInternaMm(walls: Wall[], wall: Wall): number {
  const bruto =
    wallLength(wall) - recuoAteFace(walls, wall, 'a') - recuoAteFace(walls, wall, 'b');
  return Math.max(0, roundToMm(bruto));
}

/** Tolerância de ortogonalidade do laço, em cosseno. ~0,6° de folga. */
const COS_RETO = 0.01;

/**
 * O laço FECHADO de quatro paredes com os quatro cantos retos que contém esta
 * parede — em ordem de percurso. `null` quando não há.
 *
 * Serve ao vínculo entre lados opostos do retângulo: editar um lado tem de
 * mover o LADO inteiro do outro extremo, senão o canto abre e o retângulo vira
 * um quadrilátero irregular.
 *
 * ⚠️ **Só retângulo, e isso é decisão de produto, não preguiça.** Num laço de
 * quatro lados não retos "manter a geometria" não tem definição única — dá
 * para preservar os ângulos, os lados opostos ou a área, e as três dão
 * resultados diferentes. Fora do retângulo, o comportamento antigo continua.
 */
export function retanguloDoLaco(walls: Wall[], wall: Wall): Wall[] | null {
  const doNivel = walls.filter((w) => w.levelId === wall.levelId);
  const mesmo = (p: Point, q: Point) => p.x === q.x && p.y === q.y;

  // Caminha a partir de `wall`, sempre para a ponta ainda não visitada.
  const laco: Wall[] = [wall];
  let atual = wall;
  let vertice = wall.b;

  for (let i = 0; i < 4; i++) {
    const vizinhas = doNivel.filter(
      (o) => o.id !== atual.id && (mesmo(o.a, vertice) || mesmo(o.b, vertice)),
    );
    // Vértice com zero ou mais de uma continuação não é canto de retângulo: é
    // ponta solta ou junção em X, e nos dois casos não há laço único.
    if (vizinhas.length !== 1) return null;
    const proxima = vizinhas[0];
    if (proxima.id === wall.id) {
      // Voltou ao início: o laço fecha aqui.
      return laco.length === 4 && cantosRetos(laco) ? laco : null;
    }
    if (laco.length >= 4) return null;
    laco.push(proxima);
    vertice = mesmo(proxima.a, vertice) ? proxima.b : proxima.a;
    atual = proxima;
  }
  return null;
}

/** Os quatro cantos do laço são retos? */
function cantosRetos(laco: Wall[]): boolean {
  for (let i = 0; i < laco.length; i++) {
    const w = laco[i];
    const prox = laco[(i + 1) % laco.length];
    const u1 = versorDaParede(w);
    const u2 = versorDaParede(prox);
    if (!u1 || !u2) return false;
    if (Math.abs(u1.x * u2.x + u1.y * u2.y) > COS_RETO) return false;
  }
  return true;
}

function versorDaParede(w: Wall): { x: number; y: number } | null {
  const dx = w.b.x - w.a.x;
  const dy = w.b.y - w.a.y;
  const comp = Math.hypot(dx, dy);
  return comp === 0 ? null : { x: dx / comp, y: dy / comp };
}

/**
 * O vértice que precisa andar JUNTO para o retângulo continuar retângulo.
 *
 * Movendo a ponta `ponta` de `wall`, o canto que ela forma anda. Sozinho, isso
 * inclina o lado perpendicular. Transladando também o OUTRO extremo desse lado
 * pelo mesmo vetor, o lado inteiro anda: os dois lados paralelos ao editado
 * ficam com o mesmo comprimento novo e os quatro ângulos seguem retos.
 *
 * `null` quando a parede não está num retângulo — e aí o chamador mantém o
 * comportamento antigo.
 */
export function verticeDeAcompanhamento(
  walls: Wall[],
  wall: Wall,
  ponta: 'a' | 'b',
): Point | null {
  const laco = retanguloDoLaco(walls, wall);
  if (!laco) return null;

  const p = wall[ponta];
  const mesmo = (x: Point, y: Point) => x.x === y.x && x.y === y.y;

  // O lado perpendicular que nasce no vértice que vai andar.
  const perpendicular = laco.find(
    (o) => o.id !== wall.id && (mesmo(o.a, p) || mesmo(o.b, p)),
  );
  if (!perpendicular) return null;

  // O outro extremo desse lado — é ele que translada junto.
  return mesmo(perpendicular.a, p) ? perpendicular.b : perpendicular.a;
}

/**
 * Invariantes do PRD §9.1 que o kernel se recusa a violar.
 * Roda a cada comando aplicado — barato, e transforma bug silencioso em erro.
 */
/**
 * Quais PONTAS de trecho estão PRESAS às peças dadas — e vão junto se elas
 * andarem.
 *
 * ─── O PEDIDO (10/09/2026) ─────────────────────────────────────────────────
 *
 * *"quando um trecho elétrico estiver conectado a um componente, essa conexão
 * deve ser mantida ao mover esse componente, então deve ser movido junto"*
 *
 * Antes, mover uma tomada deixava o eletroduto apontando para onde ela ESTAVA:
 * a ponta ficava no ar, a 30 cm da peça, e o desenho não dizia nada — o clash
 * não acusa cano solto, e o quantitativo conta o mesmo comprimento.
 *
 * ─── ⚠️ O QUE É "CONECTADO" ─────────────────────────────────────────────────
 *
 * A ponta está EXATAMENTE no ponto da peça, em milímetro inteiro, no MESMO
 * pavimento, e a disciplina bate (trecho de água não se prende a tomada;
 * o quadro só prende elétrica). É a igualdade que o encaixe produz — as duas
 * coordenadas saem do mesmo `at`.
 *
 * Sem tolerância, de propósito: "perto" não é conexão. Um trecho que termina a
 * 40 mm de uma tomada foi desenhado assim, e arrastá-lo junto seria decidir
 * pelo projetista que aquilo era um erro dele.
 *
 * Devolve, por trecho, se a ponta `a` e/ou a `b` seguem. Um trecho pode ter as
 * DUAS presas — o pedaço curto entre duas tomadas que andam juntas —, e aí ele
 * anda inteiro.
 *
 * 11/10/2026 (teste do usuário no app real): a EVAPORADORA prende também o dreno
 * de condensado (DRENO_AC), que nasce nela — antes, encostar ou arrastar a
 * evaporadora levava a linha frigorígena e deixava o dreno no lugar antigo, e o
 * gerador, sem reconhecê-lo, lançava um segundo dreno por cima.
 */
export function pontasPresasAsPecas(
  model: BlueprintModel,
  terminalIds: readonly ObjectId[],
  quadroIds: readonly ObjectId[],
): Map<ObjectId, { a: boolean; b: boolean }> {
  const ancoras: { at: Point; levelId: ObjectId; disciplinas: readonly DisciplinaDeRede[] }[] = [];
  const terminais = new Set(terminalIds);
  const quadros = new Set(quadroIds);
  for (const t of model.terminais ?? []) {
    if (!terminais.has(t.id)) continue;
    const comDreno = !!t.tipoHidraulico && (TIPOS_DE_EVAPORADORA as readonly string[]).includes(t.tipoHidraulico) && t.disciplina !== 'DRENO_AC';
    ancoras.push({ at: t.at, levelId: t.levelId, disciplinas: comDreno ? [t.disciplina, 'DRENO_AC'] : [t.disciplina] });
  }
  for (const q of model.quadros ?? []) {
    // O quadro é elétrico por natureza: prende eletroduto, e só.
    if (quadros.has(q.id)) ancoras.push({ at: q.at, levelId: q.levelId, disciplinas: ['ELETRICA'] });
  }
  const presa = (p: Point, t: Trecho) =>
    ancoras.some(
      (a) =>
        a.levelId === t.levelId &&
        a.disciplinas.includes(t.disciplina) &&
        a.at.x === p.x &&
        a.at.y === p.y,
    );

  const saida = new Map<ObjectId, { a: boolean; b: boolean }>();
  if (ancoras.length === 0) return saida;
  for (const t of model.trechos ?? []) {
    const a = presa(t.a, t);
    const b = presa(t.b, t);
    if (a || b) saida.set(t.id, { a, b });
  }
  return saida;
}

/**
 * Quanto anda CADA PONTA de trecho quando a seleção anda `delta` — peças (terminais,
 * quadros) e trechos selecionados. `null` = a ponta fica. O `TranslateEntities` e a
 * prévia do arraste no canvas leem esta função, e só ela: a prévia é o que o comando
 * grava. Três regras, todas para a rede CONTINUAR LIGADA:
 *
 * ─── 1. A PONTA PRESA À PEÇA QUE ANDA vai junto (10/09/2026) ────────────────
 *
 * `pontasPresasAsPecas`.
 *
 * ─── 2. O NÓ DE CHEGADA que só serve à peça vai junto (25/10/2026) ──────────
 *
 * *"Ao mover o interruptor o ponto nao veio junto, pois neste caso o ponto atende
 * somente ao interruptor entao deveria vir junto."* O motor chega a cada ponto por um
 * toco curto no forro (do nó onde a rede da luz chega até o alto da descida). O nó do
 * outro lado do eletroduto preso anda quando SÓ SERVE à peça: nenhuma peça elétrica
 * nem quadro nele e exatamente UM outro eletroduto chegando (o da luz); o trecho
 * vertical no próprio nó (no forro rebaixado, a descida da cota da rede até a do toco)
 * anda inteiro com ele. Derivação fica — o toco estica.
 *
 * Anda o deslocamento INTEIRO. A primeira versão (PR #157) levava só a componente
 * perpendicular ao toco, e o usuário pegou no mesmo dia: *"movi o interruptor para ao
 * lado da porta … o trecho de eletroduto faz um caminho mais longo, sendo que sair
 * direto do ponto de luz no teto e ir diretamente para ele seria o melhor caminho.
 * Isso aconteceu quando mudei o interruptor de uma parede para outra"* — de uma parede
 * para a outra o movimento é AO LONGO do toco, e o nó ficava no canto antigo. Com o nó
 * junto, o eletroduto da luz vai direto ao lugar novo.
 *
 * ─── 3. O TRECHO SELECIONADO não se solta (25/10/2026) ───────────────────────
 *
 * *"é possivel arrastar um trecho do eletroduto e desconecta-lo"*. A ponta que está
 * numa peça (terminal ou quadro da mesma disciplina) fica na peça — anda só se a peça
 * anda junto; a ponta num nó de outros trechos anda e LEVA as pontas deles naquele nó
 * (o vizinho estica). Trecho preso a peças paradas nas duas pontas não sai do lugar.
 */
export function deslocamentoDasPontasPresas(
  model: BlueprintModel,
  terminalIds: readonly ObjectId[],
  quadroIds: readonly ObjectId[],
  delta: Point,
  trechoIds: readonly ObjectId[] = [],
): Map<ObjectId, { a: Point | null; b: Point | null }> {
  const presas = pontasPresasAsPecas(model, terminalIds, quadroIds);
  const saida = new Map<ObjectId, { a: Point | null; b: Point | null }>();
  const mover = (t: Trecho, lado: 'a' | 'b') => {
    const atual = saida.get(t.id) ?? { a: null, b: null };
    saida.set(t.id, { ...atual, [lado]: { ...delta } });
  };
  for (const [id, l] of presas) saida.set(id, { a: l.a ? { ...delta } : null, b: l.b ? { ...delta } : null });
  if (delta.x === 0 && delta.y === 0) return saida;

  const chave = (levelId: ObjectId, p: Point) => `${levelId}|${p.x},${p.y}`;
  const comDisciplina = (levelId: ObjectId, p: Point, d: DisciplinaDeRede) => `${chave(levelId, p)}|${d}`;
  const porNo = new Map<string, Trecho[]>();
  const trechos = new Map<ObjectId, Trecho>();
  for (const t of model.trechos ?? []) {
    trechos.set(t.id, t);
    for (const k of new Set([comDisciplina(t.levelId, t.a, t.disciplina), comDisciplina(t.levelId, t.b, t.disciplina)])) porNo.set(k, [...(porNo.get(k) ?? []), t]);
  }
  // Onde há peça de cada disciplina (a evaporadora prende também o dreno; o quadro, eletroduto).
  const pecas = new Set<string>();
  for (const t of model.terminais ?? []) {
    pecas.add(comDisciplina(t.levelId, t.at, t.disciplina));
    if (t.tipoHidraulico && (TIPOS_DE_EVAPORADORA as readonly string[]).includes(t.tipoHidraulico)) pecas.add(comDisciplina(t.levelId, t.at, 'DRENO_AC'));
  }
  for (const q of model.quadros ?? []) pecas.add(comDisciplina(q.levelId, q.at, 'ELETRICA'));

  // 2. O nó de chegada.
  for (const [id, l] of presas) {
    const t = trechos.get(id);
    if (!t || t.disciplina !== 'ELETRICA' || l.a === l.b) continue;
    const lado: 'a' | 'b' = l.a ? 'b' : 'a';
    const no = t[lado];
    const naPeca = lado === 'a' ? t.b : t.a;
    if ((naPeca.x === no.x && naPeca.y === no.y) || pecas.has(comDisciplina(t.levelId, no, 'ELETRICA'))) continue;
    const noNo = (porNo.get(comDisciplina(t.levelId, no, 'ELETRICA')) ?? []).filter((x) => x.id !== t.id);
    const vertical = (x: Trecho) => x.a.x === x.b.x && x.a.y === x.b.y;
    if (noNo.filter((x) => !vertical(x)).length !== 1 || noNo.some((x) => presas.has(x.id))) continue;
    mover(t, lado);
    for (const u of noNo) {
      if (u.a.x === no.x && u.a.y === no.y) mover(u, 'a');
      if (u.b.x === no.x && u.b.y === no.y) mover(u, 'b');
    }
  }

  // 3. O trecho selecionado: a ponta na peça parada fica; a ponta num nó leva os vizinhos.
  const selecionados = new Set(trechoIds);
  for (const id of trechoIds) {
    const t = trechos.get(id);
    if (!t) continue;
    for (const lado of ['a', 'b'] as const) {
      const p = t[lado];
      const k = comDisciplina(t.levelId, p, t.disciplina);
      if (pecas.has(k)) continue; // na peça: anda só se ela anda (regra 1)
      mover(t, lado);
      for (const u of porNo.get(k) ?? []) {
        if (selecionados.has(u.id)) continue;
        if (u.a.x === p.x && u.a.y === p.y) mover(u, 'a');
        if (u.b.x === p.x && u.b.y === p.y) mover(u, 'b');
      }
    }
  }
  return saida;
}

/**
 * As medidas declaradas de uma peça de instalação.
 *
 * ⚠️ ZERO é recusado, e não só o negativo: uma caixa de largura zero não some
 * da tela — ela vira um traço, e um traço é indistinguível de um quadro visto
 * de perfil. O erro apareceria como desenho estranho, não como erro.
 *
 * Ausente é válido e significa "use o padrão" — é o que todo desenho anterior a
 * 09/09/2026 tem.
 */
function conferirMedidas(
  peca: {
    larguraMm?: number | null;
    alturaMm?: number | null;
    profundidadeMm?: number | null;
    rotacaoGraus?: number | null;
  },
  onde: string,
): void {
  for (const campo of ['larguraMm', 'alturaMm', 'profundidadeMm'] as const) {
    const v = peca[campo];
    if (v == null) continue;
    if (!Number.isFinite(v) || v <= 0) {
      throw new KernelError('BAD_DIMENSION', `${onde}: ${campo} inválido: ${v}`);
    }
    assertIntegerMm(v, `${onde}.${campo}`);
  }
  const giro = peca.rotacaoGraus;
  if (giro != null && (!Number.isInteger(giro) || giro < 0 || giro > 359)) {
    // ⚠️ Recusa 360 e −90 mesmo sendo ângulos legítimos: eles descrevem a mesma
    // peça que 0 e 270 e teriam hash diferente. O comando normaliza antes de
    // chegar aqui; um modelo montado à mão com 360 é um modelo com duas formas
    // de dizer a mesma coisa, e isso é o que esta linha impede.
    throw new KernelError('BAD_ROTATION', `${onde}: rotacaoGraus inválido: ${giro}`);
  }
}

export function assertModelInvariants(model: BlueprintModel): void {
  // Os ids dos pavimentos, uma vez por chamada (PA10a): a conferência "o pavimento existe" percorria a lista a cada peça,
  // e as invariantes rodam a cada comando — no prédio, milhares de comandos sobre dezenas de milhares de peças.
  const idsDeNivel = new Set(model.levels.map((l) => l.id));
  // PA5 do prédio (14/11/2026): as buscas por id, uma vez — a invariante roda a cada comando, e "cada ponto procura o
  // circuito dele" era quadrática (no RL: 5 mil pontos × 2 mil circuitos; 16 s num lote da elétrica).
  const paredePorId = new Map(model.walls.map((w) => [w.id, w]));
  const circuitosDoModelo = new Set((model.circuitos ?? []).map((c) => c.id));
  const circuitoPorId = new Map((model.circuitos ?? []).map((c) => [c.id, c]));
  const quadrosDoModelo = new Set((model.quadros ?? []).map((q) => q.id));
  const unidadesDoModelo = new Set((model.unidades ?? []).map((u) => u.id));
  // ── Identidade ────────────────────────────────────────────────────────────
  //
  // Um uid, um elemento. É a rede que pega o `{ ...original, id }` que copiou
  // uma peça e esqueceu de trocar o uid — o erro que faria duas paredes
  // reivindicarem o mesmo GUID no IFC e a mesma linha em `blueprint_objects`.
  //
  // Elemento SEM uid é tolerado aqui de propósito: o tipo exige o campo (todo
  // caminho de criação do kernel o preenche), mas modelo construído à mão em
  // teste não passa pelos comandos. Na serialização ele sai como `null` e a
  // leitura deriva um — degradação conhecida, nunca silêncio sobre duplicata.
  // Pavimento tipo (E2.1): o tipo existe, não é ele mesmo, e não é vinculado (sem corrente).
  for (const l of model.levels) {
    if (l.tipoDeId === undefined) continue;
    if (l.tipoDeId === l.id) throw new KernelError('BAD_LEVEL_LINK', `Pavimento ${l.id} vinculado a si mesmo`);
    const tipo = model.levels.find((x) => x.id === l.tipoDeId);
    if (!tipo) throw new KernelError('BAD_LEVEL_LINK', `Pavimento ${l.id} vinculado a pavimento inexistente ${l.tipoDeId}`);
    if (tipo.tipoDeId !== undefined) throw new KernelError('BAD_LEVEL_LINK', `Pavimento ${l.id}: o tipo ${tipo.id} também é vinculado — não há corrente de tipos`);
  }
  const uids = new Set<ElementUid>();
  const familias: [string, { id: ObjectId; uid?: ElementUid }[]][] = [
    ['Pavimento', model.levels],
    ['Parede', model.walls],
    ['Abertura', model.openings],
    ['Limite', model.boundaries],
    ['Peça estrutural', model.structures ?? []],
    ['Água de telhado', model.roofs ?? []],
    ['Corte', model.sections ?? []],
    ['Eixo', model.eixos ?? []],
    ['Restrição', model.restricoes ?? []],
    ['Unidade', model.unidades ?? []],
    ['Grupo', model.grupos ?? []],
    ['Núcleo vertical', model.nucleos ?? []],
    ['Vaga', model.vagas ?? []],
    ['Componente', model.componentes ?? []],
    ['Guarda-corpo', model.guardaCorpos ?? []],
    ['Anotação', model.anotacoes ?? []],
    ['Vista dependente', model.vistasDependentes ?? []],
    ['Sub-região', model.subRegioes ?? []],
    ['Ambiente declarado', model.ambientesDeclarados ?? []],
    ['Trecho de rodapé', model.rodapes ?? []],
    ['Trecho de revestimento', model.revestimentos ?? []],
    ['Etapa', model.etapas ?? []],
    ['Quadra', model.quadras ?? []],
    ['Lote', model.lotes ?? []],
    ['Via', model.vias ?? []],
    ['Área pública', model.areasPublicas ?? []],
    ['Área de operação', model.areasDeOperacao ?? []],
    ['Bloco de massa', model.blocos ?? []],
    ['Câmera', model.cameras ?? []],
    ['Muro', model.muros ?? []],
    ['Trecho', model.trechos ?? []],
    ['Terminal', model.terminais ?? []],
    ['Quadro', model.quadros ?? []],
    ['Circuito', model.circuitos ?? []],
    ['Etiqueta', model.labels ?? []],
  ];
  // O tipo do ambiente, quando declarado, tem de ser um da lista.
  for (const l of model.labels ?? []) {
    if (l.tipoDeAmbiente != null && !(TIPOS_DE_AMBIENTE as readonly string[]).includes(l.tipoDeAmbiente)) {
      throw new KernelError('BAD_SPACE_KIND', `Tipo de ambiente inválido em ${l.id}: ${l.tipoDeAmbiente}`);
    }
    // USO (0.102.0): da lista, e o tipo da norma é o DELE — nunca dois valores que se contradizem.
    if (l.uso != null) {
      if (!(USOS_DO_AMBIENTE as readonly string[]).includes(l.uso)) {
        throw new KernelError('BAD_SPACE_KIND', `Uso de ambiente inválido em ${l.id}: ${l.uso}`);
      }
      if (l.tipoDeAmbiente !== TIPO_NBR5410_DO_USO[l.uso]) {
        throw new KernelError('BAD_SPACE_KIND', `Etiqueta ${l.id}: o uso ${l.uso} conta como ${TIPO_NBR5410_DO_USO[l.uso]} na NBR 5410, não ${l.tipoDeAmbiente ?? 'sem tipo'}`);
      }
    }
    // USO DA ORGANIZAÇÃO (0.112.0): só por cima de um uso de base, e um id de verdade.
    if (l.usoDoCatalogo != null) {
      if (l.uso == null) throw new KernelError('BAD_SPACE_KIND', `Etiqueta ${l.id}: uso da organização sem o uso de base`);
      if (typeof l.usoDoCatalogo !== 'string' || l.usoDoCatalogo.length === 0 || l.usoDoCatalogo.length > MAX_CHARS_DO_USO_DO_CATALOGO) {
        throw new KernelError('BAD_SPACE_KIND', `Etiqueta ${l.id}: id do uso da organização inválido`);
      }
    }
    // VAZIO (0.132.0): só `true` (ausente = com piso).
    if (l.semPiso !== undefined && l.semPiso !== true) throw new KernelError('BAD_SPACE_KIND', `Etiqueta ${l.id}: semPiso só pode ser true`);
    // PAREDES INTEIRAS (0.134.0): só `true` (ausente = divide pelo eixo).
    if (l.paredesInteiras !== undefined && l.paredesInteiras !== true) throw new KernelError('BAD_SPACE_KIND', `Etiqueta ${l.id}: paredesInteiras só pode ser true`);
    // DEPARTAMENTO (P2.22): quando declarado, texto aparado, não vazio, até o limite.
    if (l.departamento != null) {
      if (typeof l.departamento !== 'string' || l.departamento.trim() !== l.departamento || l.departamento.length === 0 || l.departamento.length > MAX_CHARS_DO_DEPARTAMENTO) {
        throw new KernelError('BAD_DEPARTMENT', `Departamento inválido em ${l.id}: ${JSON.stringify(l.departamento)}`);
      }
    }
    // ACABAMENTOS (E7.2): lista vazia é erro (use ausente — a razão de
    // `EMPTY_LAYERS`); camada com espessura inteira positiva e função da lista;
    // rebaixo e altura de rodapé em faixas que uma obra real tem.
    const a = l.acabamentos;
    if (a !== undefined) {
      if (!a.piso && !a.forro && a.rodape === undefined && !a.parede && !a.modeloDoPiso && !a.modeloDoForro) {
        throw new KernelError('BAD_FINISH', `Etiqueta ${l.id} com acabamentos vazios — use ausente`);
      }
      const camadasOk = (camadas: CamadaParede[], onde: string) => {
        if (camadas.length === 0) throw new KernelError('BAD_FINISH', `${onde} de ${l.id} sem camadas — use ausente`);
        for (const [i, c] of camadas.entries()) {
          assertIntegerMm(c.espessuraMm, `${l.id}.${onde}[${i}].espessuraMm`);
          if (c.espessuraMm <= 0) throw new KernelError('BAD_FINISH', `Camada ${i + 1} do ${onde} de ${l.id} com espessura não positiva`);
          if (!FUNCOES_DE_CAMADA.includes(c.funcao)) throw new KernelError('BAD_FINISH', `Função de camada inválida no ${onde} de ${l.id}: ${String(c.funcao)}`);
          if (typeof c.itemCode !== 'string' || typeof c.descricao !== 'string') throw new KernelError('BAD_FINISH', `Camada ${i + 1} do ${onde} de ${l.id} sem código/descrição em texto`);
          assertHachuraDaCamada(c.hachura, `Camada ${i + 1} do ${onde} de ${l.id}`);
        }
      };
      if (a.piso) camadasOk(a.piso, 'piso');
      if (a.forro) {
        camadasOk(a.forro.camadas, 'forro');
        assertIntegerMm(a.forro.rebaixoMm, `${l.id}.forro.rebaixoMm`);
        if (a.forro.rebaixoMm < 0 || a.forro.rebaixoMm > MAX_REBAIXO_DE_FORRO_MM) throw new KernelError('BAD_FINISH', `Rebaixo do forro de ${l.id} fora de 0–${MAX_REBAIXO_DE_FORRO_MM} mm`);
      }
      if (a.rodape) {
        assertIntegerMm(a.rodape.alturaMm, `${l.id}.rodape.alturaMm`);
        if (a.rodape.alturaMm <= 0 || a.rodape.alturaMm > MAX_ALTURA_DE_RODAPE_MM) throw new KernelError('BAD_FINISH', `Altura do rodapé de ${l.id} fora de 1–${MAX_ALTURA_DE_RODAPE_MM} mm`);
        if (typeof a.rodape.itemCode !== 'string' || typeof a.rodape.descricao !== 'string') throw new KernelError('BAD_FINISH', `Rodapé de ${l.id} sem código/descrição em texto`);
      }
      // MODELOS e REVESTIMENTO DE PAREDE (13/12/2026): o nome do modelo só com a composição dele; a faixa do
      // revestimento inteira, base ≥ 0 e topo acima da base (ou `null` = até o forro).
      const nomeDoModeloOk = (v: string | undefined, onde: string) => {
        if (v !== undefined && (typeof v !== 'string' || !v || v !== v.trim() || v.length > MAX_NOME_DO_MODELO)) throw new KernelError('BAD_FINISH', `Nome de modelo inválido no ${onde} de ${l.id}`);
      };
      if (a.modeloDoPiso !== undefined && !a.piso) throw new KernelError('BAD_FINISH', `Modelo do piso de ${l.id} sem piso`);
      if (a.modeloDoForro !== undefined && !a.forro) throw new KernelError('BAD_FINISH', `Modelo do forro de ${l.id} sem forro`);
      nomeDoModeloOk(a.modeloDoPiso, 'piso');
      nomeDoModeloOk(a.modeloDoForro, 'forro');
      if (a.parede) {
        camadasOk(a.parede.camadas, 'revestimento de parede');
        assertIntegerMm(a.parede.baseMm, `${l.id}.parede.baseMm`);
        if (a.parede.baseMm < 0) throw new KernelError('BAD_FINISH', `Revestimento de parede de ${l.id} com base negativa`);
        if (a.parede.topoMm !== null) {
          assertIntegerMm(a.parede.topoMm, `${l.id}.parede.topoMm`);
          if (a.parede.topoMm <= a.parede.baseMm || a.parede.topoMm > MAX_ALTURA_DE_REVESTIMENTO_MM) throw new KernelError('BAD_FINISH', `Revestimento de parede de ${l.id}: o topo tem de ficar acima da base e até ${MAX_ALTURA_DE_REVESTIMENTO_MM} mm`);
        }
        nomeDoModeloOk(a.parede.modelo, 'revestimento de parede');
      }
    }
  }

  // CAMADAS DE COBERTURA E LAJE (0.91.0, E1.2 da climatização): mesma régua
  // das camadas de acabamento — nunca lista vazia (use ausente), espessura
  // inteira positiva, função conhecida, código/descrição em texto. Só a LAJE
  // tem camadas entre as peças estruturais.
  const camadasDaPecaOk = (camadas: CamadaParede[], onde: string) => {
    if (camadas.length === 0) throw new KernelError('BAD_LAYER_THICKNESS', `${onde} sem camadas — use ausente`);
    for (const [i, c] of camadas.entries()) {
      assertIntegerMm(c.espessuraMm, `${onde}.camadas[${i}].espessuraMm`);
      if (c.espessuraMm <= 0) throw new KernelError('BAD_LAYER_THICKNESS', `Camada ${i + 1} de ${onde} com espessura não positiva`);
      if (!FUNCOES_DE_CAMADA.includes(c.funcao)) throw new KernelError('BAD_LAYER_THICKNESS', `Função de camada inválida em ${onde}: ${String(c.funcao)}`);
      if (typeof c.itemCode !== 'string' || typeof c.descricao !== 'string') throw new KernelError('BAD_LAYER_THICKNESS', `Camada ${i + 1} de ${onde} sem código/descrição em texto`);
      assertHachuraDaCamada(c.hachura, `Camada ${i + 1} de ${onde}`);
    }
  };
  for (const r of model.roofs ?? []) if (r.camadas) camadasDaPecaOk(r.camadas, `Água ${r.id}`);
  // MODELO e MATERIAL DA PEÇA (13/12/2026): nome aparado e curto; código e descrição em texto não vazio.
  const nomeDePecaOk = (v: string | undefined, onde: string, codigo: string) => {
    if (v !== undefined && (typeof v !== 'string' || !v || v !== v.trim() || v.length > MAX_NOME_DO_MODELO)) throw new KernelError(codigo, `${onde}: nome de modelo inválido`);
  };
  for (const r of model.roofs ?? []) nomeDePecaOk(r.modelo, `Água ${r.id}`, 'BAD_ROOF');
  for (const st of model.structures ?? []) {
    nomeDePecaOk(st.modelo, `Peça ${st.id}`, 'BAD_STRUCTURAL');
    for (const k of ['itemCode', 'descricao'] as const) {
      const v = st[k];
      if (v !== undefined && (typeof v !== 'string' || !v || v !== v.trim())) throw new KernelError('BAD_STRUCTURAL', `Peça ${st.id}: ${k} inválido`);
    }
  }
  for (const st of model.structures ?? []) {
    if (!st.camadas) continue;
    if (st.kind !== 'LAJE') throw new KernelError('BAD_LAYER_THICKNESS', `${st.id} (${st.kind}) não tem camadas — só a laje`);
    camadasDaPecaOk(st.camadas, `Laje ${st.id}`);
  }

  // CLIMATIZAÇÃO (0.92.0, E3.1/E3.2): capacidade, sistema evaporadora → condensadora,
  // par de diâmetros e isolamento — cada um só onde faz sentido.
  const porIdTerminal = new Map((model.terminais ?? []).map((t) => [t.id, t]));
  for (const t of model.terminais ?? []) {
    if (t.capacidadeBtuH != null) {
      if (!t.tipoHidraulico || !(TIPOS_COM_CAPACIDADE as readonly string[]).includes(t.tipoHidraulico)) throw new KernelError('BAD_CAPACITY', `${t.id} (${t.tipoHidraulico ?? t.tipo}) não tem capacidade`);
      if (!Number.isInteger(t.capacidadeBtuH) || t.capacidadeBtuH <= 0) throw new KernelError('BAD_CAPACITY', `Capacidade inválida em ${t.id}: ${String(t.capacidadeBtuH)} BTU/h`);
    }
    if (t.condensadoraId != null) {
      if (!t.tipoHidraulico || !(TIPOS_QUE_LIGAM_NA_CONDENSADORA as readonly string[]).includes(t.tipoHidraulico)) throw new KernelError('BAD_CONDENSER', `${t.id} (${t.tipoHidraulico ?? t.tipo}) não liga em condensadora`);
      const c = porIdTerminal.get(t.condensadoraId);
      if (!c) throw new KernelError('BAD_CONDENSER', `Condensadora inexistente em ${t.id}: ${t.condensadoraId}`);
      if (c.id === t.id || !c.tipoHidraulico || !(TIPOS_DE_CONDENSADORA as readonly string[]).includes(c.tipoHidraulico)) throw new KernelError('BAD_CONDENSER', `${t.condensadoraId} não é condensadora (${c.tipoHidraulico ?? c.tipo})`);
    }
  }
  for (const t of model.trechos ?? []) {
    if (t.bitolaSuccaoMm != null) {
      if (t.disciplina !== 'FRIGORIGENA') throw new KernelError('BAD_PIPE_SIZE', `Diâmetro de sucção fora da linha frigorígena em ${t.id} (${t.disciplina})`);
      if (!Number.isInteger(t.bitolaSuccaoMm) || t.bitolaSuccaoMm <= 0) throw new KernelError('BAD_PIPE_SIZE', `Diâmetro de sucção inválido em ${t.id}: ${String(t.bitolaSuccaoMm)}`);
    }
    if (t.isolamentoMm != null) {
      if (!(['FRIGORIGENA', 'DRENO_AC', 'MECANICA'] as readonly string[]).includes(t.disciplina)) throw new KernelError('BAD_PIPE_SIZE', `Isolamento fora de linha/dreno/duto em ${t.id} (${t.disciplina})`);
      if (!Number.isInteger(t.isolamentoMm) || t.isolamentoMm < 0) throw new KernelError('BAD_PIPE_SIZE', `Isolamento inválido em ${t.id}: ${String(t.isolamentoMm)}`);
    }
    if (t.alturaDutoMm != null) {
      if (t.disciplina !== 'MECANICA') throw new KernelError('BAD_PIPE_SIZE', `Duto retangular fora da mecânica em ${t.id} (${t.disciplina})`);
      if (t.material === 'DUTO_FLEXIVEL') throw new KernelError('BAD_PIPE_SIZE', `Duto flexível não é retangular em ${t.id}`);
      if (!Number.isInteger(t.alturaDutoMm) || t.alturaDutoMm <= 0) throw new KernelError('BAD_PIPE_SIZE', `Altura do duto inválida em ${t.id}: ${String(t.alturaDutoMm)}`);
    }
  }
  for (const t of model.terminais ?? []) {
    if (t.vazaoM3h == null) continue;
    if (!t.tipoHidraulico || !(TIPOS_COM_VAZAO as readonly string[]).includes(t.tipoHidraulico)) throw new KernelError('BAD_FLOW', `${t.id} (${t.tipoHidraulico ?? t.tipo}) não tem vazão de ar`);
    if (!Number.isInteger(t.vazaoM3h) || t.vazaoM3h <= 0) throw new KernelError('BAD_FLOW', `Vazão inválida em ${t.id}: ${String(t.vazaoM3h)} m³/h`);
  }

  // Parâmetros personalizados, nas famílias que os carregam.
  const comParametros: [string, { id: ObjectId; parametros?: Parametros }[]][] = [
    ['Parede', model.walls],
    ['Abertura', model.openings],
    ['Peça estrutural', model.structures ?? []],
    ['Água de telhado', model.roofs ?? []],
    ['Escada', model.stairs ?? []],
    ['Trecho', model.trechos ?? []],
    ['Terminal', model.terminais ?? []],
    ['Quadro', model.quadros ?? []],
  ];
  for (const [nome, itens] of comParametros) {
    for (const item of itens) assertParametros(item.parametros, `${nome} ${item.id}`);
  }

  for (const [nome, itens] of familias) {
    for (const item of itens) {
      if (!item.uid) continue;
      if (!EH_UID.test(item.uid)) {
        throw new KernelError('BAD_UID', `${nome} ${item.id} com uid fora do formato: ${item.uid}`);
      }
      if (uids.has(item.uid)) {
        throw new KernelError('DUPLICATE_UID', `${nome} ${item.id} repete o uid ${item.uid}`);
      }
      uids.add(item.uid);
    }
  }

  for (const wall of model.walls) {
    if (wall.a.x === wall.b.x && wall.a.y === wall.b.y) {
      throw new KernelError('DEGENERATE_WALL', `Parede de comprimento zero: ${wall.id}`);
    }
    // MILÍMETRO INTEIRO (14/12/2026), como o limite logo abaixo: ponta fracionada não casa com a do vizinho no arranjo
    // (0,09 mm bastam), e o ambiente some ou vira outro SEM ERRO. Quem vazar uma fração é pego aqui, no comando.
    for (const [ponta, p] of [
      ['a', wall.a],
      ['b', wall.b],
    ] as const) {
      assertIntegerMm(p.x, `${wall.id}.${ponta}.x`);
      assertIntegerMm(p.y, `${wall.id}.${ponta}.y`);
    }
    // ── A COMPOSIÇÃO ────────────────────────────────────────────────────────
    //
    // Só quando existe: parede sem camadas é homogênea e não tem o que checar.
    //
    // ANTES da checagem de espessura, de propósito: numa parede com camadas a
    // espessura é DERIVADA da soma, então uma lista vazia chega aqui com
    // `thicknessMm` zerado e sairia como `BAD_THICKNESS` — uma mensagem que
    // manda o leitor procurar a espessura, que é justamente o campo que não tem
    // problema nenhum. Parede homogênea de espessura zero continua caindo em
    // `BAD_THICKNESS` logo abaixo, porque este bloco é pulado.
    if (wall.camadas !== undefined) {
      // Lista vazia é ERRO, e não sinônimo de ausente. Duas escritas para o
      // mesmo estado fariam o round-trip do payload parar de fechar byte a byte:
      // `[]` não é emitido no canônico, então voltaria como ausente e o modelo
      // relido não seria idêntico ao que o gravou.
      if (wall.camadas.length === 0) {
        throw new KernelError(
          'EMPTY_LAYERS',
          `Parede ${wall.id} com lista de camadas vazia — use ausente para homogênea`,
        );
      }

      for (const [i, c] of wall.camadas.entries()) {
        if (c.espessuraMm <= 0) {
          throw new KernelError(
            'BAD_LAYER_THICKNESS',
            `Camada ${i + 1} de ${wall.id} com espessura não positiva`,
          );
        }
        assertIntegerMm(c.espessuraMm, `${wall.id}.camadas[${i}].espessuraMm`);
        assertHachuraDaCamada(c.hachura, `Camada ${i + 1} de ${wall.id}`);
      }

      // O INVARIANTE QUE SUSTENTA TUDO. `thicknessMm` continua sendo a única
      // espessura que a geometria lê (cotas, recuo da área de piso, imã, canto
      // mitrado, perfil do IFC); as camadas são a decomposição dela. Se as duas
      // pudessem divergir, a parede seria desenhada com uma medida e orçada com
      // outra, e nada na tela diria qual das duas está errada.
      const soma = somaDasCamadas(wall.camadas);
      if (soma !== wall.thicknessMm) {
        throw new KernelError(
          'LAYERS_THICKNESS_MISMATCH',
          `Camadas de ${wall.id} somam ${soma} mm, mas a parede tem ${wall.thicknessMm} mm`,
        );
      }
    }

    // MODELO DE PAREDE (13/12/2026): só com camadas — o modelo É a composição; nome aparado e curto.
    if (wall.modelo !== undefined) {
      if (!wall.camadas) throw new KernelError('BAD_WALL_MODEL', `Parede ${wall.id} com modelo e sem camadas`);
      if (typeof wall.modelo !== 'string' || !wall.modelo || wall.modelo !== wall.modelo.trim() || wall.modelo.length > MAX_NOME_DO_MODELO) throw new KernelError('BAD_WALL_MODEL', `Parede ${wall.id}: nome de modelo inválido`);
    }

    if (wall.thicknessMm <= 0) {
      throw new KernelError('BAD_THICKNESS', `Espessura não positiva em ${wall.id}`);
    }
    assertIntegerMm(wall.thicknessMm, `${wall.id}.thicknessMm`);
    // PAREDE CURVA (0.48.0): metadado inteiro e com raio positivo. A
    // consistência com as pontas NÃO é invariante — é `retirarArcosDesfeitos`
    // quem tira o metadado de uma faceta que saiu do círculo, para que um
    // payload antigo ou um vértice movido nunca derrubem o modelo inteiro.
    // CORTINA DE VIDRO e BRISE (0.54.0): medidas inteiras e coerentes.
    if (wall.cortina !== undefined) {
      const c = wall.cortina;
      if (!PAINEIS_DE_CORTINA.includes(c.painel)) throw new KernelError('BAD_CURTAIN', `Parede ${wall.id}: painel de cortina desconhecido ${String(c.painel)}`);
      if (!Number.isInteger(c.moduloMm) || c.moduloMm < MIN_MODULO_DE_CORTINA_MM) throw new KernelError('BAD_CURTAIN', `Parede ${wall.id}: módulo da cortina tem de ser inteiro ≥ ${MIN_MODULO_DE_CORTINA_MM} mm`);
      if (!Number.isInteger(c.montanteMm) || c.montanteMm < MIN_MONTANTE_MM || c.montanteMm >= c.moduloMm) throw new KernelError('BAD_CURTAIN', `Parede ${wall.id}: montante tem de ser inteiro entre ${MIN_MONTANTE_MM} mm e o módulo`);
    }
    if (wall.brise !== undefined) {
      const b = wall.brise;
      if (!ORIENTACOES_DE_BRISE.includes(b.orientacao)) throw new KernelError('BAD_BRISE', `Parede ${wall.id}: orientação de brise desconhecida ${String(b.orientacao)}`);
      if (b.lado !== 'ESQUERDA' && b.lado !== 'DIREITA') throw new KernelError('BAD_BRISE', `Parede ${wall.id}: lado do brise tem de ser ESQUERDA ou DIREITA`);
      if (!Number.isInteger(b.laminaMm) || b.laminaMm < MIN_LAMINA_DE_BRISE_MM) throw new KernelError('BAD_BRISE', `Parede ${wall.id}: lâmina do brise tem de ser inteira ≥ ${MIN_LAMINA_DE_BRISE_MM} mm`);
      if (!Number.isInteger(b.passoMm) || b.passoMm < b.laminaMm) throw new KernelError('BAD_BRISE', `Parede ${wall.id}: passo do brise tem de ser inteiro ≥ lâmina`);
      if (!Number.isInteger(b.afastamentoMm) || b.afastamentoMm < 0) throw new KernelError('BAD_BRISE', `Parede ${wall.id}: afastamento do brise tem de ser inteiro ≥ 0`);
    }
    if (wall.arco !== undefined) {
      if (!Number.isInteger(wall.arco.raioMm) || wall.arco.raioMm <= 0) {
        throw new KernelError('BAD_ARC', `Raio do arco inválido em ${wall.id}: ${wall.arco.raioMm}`);
      }
      assertIntegerMm(wall.arco.centro.x, `${wall.id}.arco.centro.x`);
      assertIntegerMm(wall.arco.centro.y, `${wall.id}.arco.centro.y`);
    }
  }

  const seen = new Set<ObjectId>();
  for (const opening of model.openings) {
    if (seen.has(opening.id)) {
      throw new KernelError('DUPLICATE_ID', `Abertura duplicada: ${opening.id}`);
    }
    seen.add(opening.id);

    const wall = paredePorId.get(opening.wallId);
    if (!wall) {
      // §9.1: cada abertura tem no máximo uma parede hospedeira na mesma versão.
      throw new KernelError('ORPHAN_OPENING', `Abertura ${opening.id} sem parede hospedeira`);
    }

    const limit = wallLength(wall);
    if (opening.offsetMm < 0 || opening.offsetMm + opening.widthMm > limit) {
      throw new KernelError(
        'OPENING_OUT_OF_BOUNDS',
        `Abertura ${opening.id} excede a parede ${wall.id} (${opening.offsetMm}+${opening.widthMm} > ${limit})`,
      );
    }

    // A abertura também tem que caber na ALTURA da parede, e isso não é
    // preciosismo: o quantitativo desconta `largura × altura` da face
    // (`quantities.ts`), então uma porta mais alta que a parede produziria área
    // líquida e VOLUME NEGATIVOS — número absurdo saindo calado, no orçamento.
    //
    // A trava nasce agora porque só agora a altura virou editável. Enquanto ela
    // era um 2100 fixo dentro de uma parede de 2800, o caso era inalcançável.
    if (opening.heightMm <= 0) {
      throw new KernelError('BAD_OPENING_HEIGHT', `Altura não positiva em ${opening.id}`);
    }
    if (opening.sillMm < 0) {
      throw new KernelError('BAD_SILL', `Peitoril negativo em ${opening.id}`);
    }
    if (opening.sillMm + opening.heightMm > wall.heightMm) {
      throw new KernelError(
        'OPENING_TALLER_THAN_WALL',
        `Abertura ${opening.id} não cabe na altura da parede ${wall.id} (${opening.sillMm}+${opening.heightMm} > ${wall.heightMm})`,
      );
    }

    // Esquadria sem NOME não é tipo — é um item solto sem como ser chamado no
    // quadro. `itemCode` vazio é legítimo (tipo nomeado antes de escolher o
    // item, como a camada sem material); nome vazio não. E vão livre não tem
    // esquadria por definição: não há caixilho a comprar.
    if (opening.esquadria) {
      if (!opening.esquadria.nome.trim()) {
        throw new KernelError('BAD_ESQUADRIA', `Esquadria de ${opening.id} sem nome`);
      }
      if (opening.kind === 'passage') {
        throw new KernelError('BAD_ESQUADRIA', `Vão livre ${opening.id} não tem esquadria`);
      }
      // 0.118.0: parte conhecida, código sem espaço.
      normalizarMateriaisDaEsquadria(opening.esquadria.materiais, opening.id);
    }
    // VIDRO (0.91.0): as faixas, e vão livre não tem vidro — não há o que sombrear.
    if (opening.vidro) {
      if (opening.kind === 'passage') throw new KernelError('BAD_VIDRO', `Vão livre ${opening.id} não tem vidro`);
      normalizarVidro(opening.vidro, opening.id);
    }
    // CONFIGURAÇÃO (0.98.0): só porta/janela, folhas somando 100 %, bandeira cabendo no vão.
    if (opening.configuracao) normalizarConfiguracao(opening.configuracao, opening.kind, opening.heightMm, opening.id);
    if (opening.configuracao && opening.kind === 'sliding' && opening.embutida) {
      throw new KernelError('BAD_CONFIGURACAO', `Porta de correr embutida ${opening.id} não tem folhas configuradas (0.110.0)`);
    }
  }

  // Duas aberturas não podem ocupar o mesmo trecho da mesma parede.
  const byWall = new Map<ObjectId, Opening[]>();
  for (const opening of model.openings) {
    const list = byWall.get(opening.wallId) ?? [];
    list.push(opening);
    byWall.set(opening.wallId, list);
  }
  for (const [wallId, list] of byWall) {
    const sorted = [...list].sort((x, y) => x.offsetMm - y.offsetMm);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (prev.offsetMm + prev.widthMm > curr.offsetMm) {
        throw new KernelError(
          'OPENING_OVERLAP',
          `Aberturas ${prev.id} e ${curr.id} se sobrepõem na parede ${wallId}`,
        );
      }
    }
  }

  // ── Limites ──────────────────────────────────────────────────────────────
  //
  // Este laço faltava. Enquanto `AddBoundary` não tinha chamador na UI, um
  // limite degenerado era inalcançável; agora que se desenha terreno, ele passa
  // a ser um clique duplo no mesmo vértice. Limite de comprimento zero entra no
  // arranjo planar como aresta nula e some do anel do lote SEM ERRO — a área
  // sairia menor e nada na tela explicaria por quê.
  const idsDeLimite = new Set<ObjectId>();
  for (const b of model.boundaries) {
    if (idsDeLimite.has(b.id)) {
      throw new KernelError('DUPLICATE_ID', `Limite duplicado: ${b.id}`);
    }
    idsDeLimite.add(b.id);

    if (b.a.x === b.b.x && b.a.y === b.b.y) {
      throw new KernelError('DEGENERATE_BOUNDARY', `Limite de comprimento zero: ${b.id}`);
    }
    for (const [ponta, p] of [
      ['a', b.a],
      ['b', b.b],
    ] as const) {
      assertIntegerMm(p.x, `${b.id}.${ponta}.x`);
      assertIntegerMm(p.y, `${b.id}.${ponta}.y`);
    }
    if (!idsDeNivel.has(b.levelId)) {
      throw new KernelError('LEVEL_NOT_FOUND', `Limite ${b.id} num nível inexistente: ${b.levelId}`);
    }
    // Restrição do lote: só a RESTRICAO tem faixa, e tem sempre.
    if (b.kind === 'RESTRICAO') {
      if (!b.restricao || !TIPOS_DE_RESTRICAO_DO_LOTE.includes(b.restricao.tipo)) throw new KernelError('BAD_RESTRICTION', `Limite ${b.id}: restrição sem tipo conhecido`);
      if (!Number.isInteger(b.restricao.faixaMm) || b.restricao.faixaMm <= 0) throw new KernelError('BAD_RESTRICTION', `Limite ${b.id}: faixa tem de ser inteira e positiva`);
    } else if (b.restricao) {
      throw new KernelError('BAD_RESTRICTION', `Limite ${b.id}: só a restrição tem faixa`);
    }

    // Medida de escritura: mesma disciplina de milímetro inteiro do resto do
    // kernel. Não é preciosismo — ela é SUBTRAÍDA da medida desenhada para dar a
    // divergência, e um 12000,4 ali produziria um Δ fracionário que nenhuma das
    // duas medidas tem. `null` é ausência e passa direto: não se compara desenho
    // com escritura que ninguém informou.
    // SIGEF (0.60.0): tipo de limite do catálogo; documentos curtos.
    if (b.tipoDeLimite != null && !(TIPOS_DE_LIMITE as readonly string[]).includes(b.tipoDeLimite)) {
      throw new KernelError('BAD_LIMIT_TYPE', `Limite ${b.id}: tipo de limite desconhecido ${String(b.tipoDeLimite)}`);
    }
    for (const k of ['confrontanteCns', 'confrontanteMatricula', 'confrontanteDocumento'] as const) {
      const t = b[k];
      if (t != null && (typeof t !== 'string' || t.length > MAX_DOCUMENTO_DO_CONFRONTANTE)) {
        throw new KernelError('BAD_LIMIT_TYPE', `Limite ${b.id}: ${k} maior que ${MAX_DOCUMENTO_DO_CONFRONTANTE} caracteres`);
      }
    }
    if (b.medidaEscrituraMm !== null && b.medidaEscrituraMm !== undefined) {
      assertIntegerMm(b.medidaEscrituraMm, `${b.id}.medidaEscrituraMm`);
      if (b.medidaEscrituraMm <= 0) {
        throw new KernelError(
          'BAD_MEDIDA_ESCRITURA',
          `Medida de escritura não positiva em ${b.id}: ${b.medidaEscrituraMm}`,
        );
      }
    }
  }

  // ── Estrutura ────────────────────────────────────────────────────────────
  //
  // As três travas daqui existem porque as três produzem NÚMERO ERRADO CALADO
  // no orçamento, não erro na tela: cardinalidade errada faz o volume ler um
  // ponto que não existe e sair `NaN`; medida não positiva devolve volume zero
  // ou negativo numa peça desenhada; e nível inexistente tira a peça do
  // quantitativo sem tirá-la do desenho.
  const idsDeEstrutura = new Set<ObjectId>();
  for (const s of model.structures ?? []) {
    if (idsDeEstrutura.has(s.id)) {
      throw new KernelError('DUPLICATE_ID', `Estrutura duplicada: ${s.id}`);
    }
    idsDeEstrutura.add(s.id);

    const forma = FORMA_ESTRUTURAL[s.kind];
    if (!forma) {
      throw new KernelError('BAD_STRUCTURAL_KIND', `Tipo estrutural desconhecido em ${s.id}: ${s.kind}`);
    }

    const minimo = pontosEsperados(s.kind);
    const cardinalidadeOk = forma === 'AREA' ? s.pontos.length >= minimo : s.pontos.length === minimo;
    if (!cardinalidadeOk) {
      throw new KernelError(
        'BAD_STRUCTURAL_POINTS',
        `${nomeDoTipoEstrutural(s.kind)} ${s.id} tem ${s.pontos.length} vértice(s); a forma ${forma} exige ${forma === 'AREA' ? `pelo menos ${minimo}` : minimo}`,
      );
    }

    s.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${s.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${s.id}.pontos[${i}].y`);
    });

    // Eixo de comprimento zero: a viga sairia com volume zero e continuaria
    // desenhada. Mesma armadilha que `DEGENERATE_BOUNDARY` cobre no limite.
    if (forma === 'LINHA' && pointKey(s.pontos[0]) === pointKey(s.pontos[1])) {
      throw new KernelError('DEGENERATE_STRUCTURAL', `${s.id} tem eixo de comprimento zero`);
    }

    // `larguraMm` não se aplica à laje (a área sai do anel), então só é exigida
    // nas outras duas formas. `alturaMm` é exigida sempre: é espessura na laje.
    if (s.alturaMm <= 0) {
      throw new KernelError('BAD_STRUCTURAL_SIZE', `Altura não positiva em ${s.id}`);
    }
    assertIntegerMm(s.alturaMm, `${s.id}.alturaMm`);
    assertIntegerMm(s.baseMm, `${s.id}.baseMm`);

    if (forma !== 'AREA') {
      if (s.larguraMm <= 0) {
        throw new KernelError('BAD_STRUCTURAL_SIZE', `Largura não positiva em ${s.id}`);
      }
      assertIntegerMm(s.larguraMm, `${s.id}.larguraMm`);
    }
    if (forma === 'PONTO' && !s.circular) {
      if (s.profundidadeMm <= 0) {
        throw new KernelError('BAD_STRUCTURAL_SIZE', `Profundidade não positiva em ${s.id}`);
      }
      assertIntegerMm(s.profundidadeMm, `${s.id}.profundidadeMm`);
    }

    if (!idsDeNivel.has(s.levelId)) {
      throw new KernelError(
        'LEVEL_NOT_FOUND',
        `Estrutura ${s.id} num nível inexistente: ${s.levelId}`,
      );
    }

    // SEÇÃO POR ANDAR: só o pilar do tipo a tem, uma por cópia dele.
    if (s.porAndar) {
      if (s.kind !== 'PILAR') throw new KernelError('BAD_STRUCTURAL', `${s.id} (${s.kind}) não tem seção por andar — só o pilar`);
      const andares = new Set(s.porAndar.map((a) => a.levelId));
      if (andares.size === 0 || andares.size !== s.porAndar.length) throw new KernelError('BAD_STRUCTURAL', `${s.id}: seção por andar vazia ou repetida`);
      for (const a of s.porAndar) {
        if (model.levels.find((l) => l.id === a.levelId)?.tipoDeId !== s.levelId) throw new KernelError('BAD_STRUCTURAL', `${s.id}: ${a.levelId} não é cópia do pavimento do pilar`);
        for (const k of ['larguraMm', 'profundidadeMm', 'dx', 'dy'] as const) assertIntegerMm(a[k], `${s.id}.porAndar.${k}`);
        if (a.larguraMm <= 0 || (!s.circular && a.profundidadeMm <= 0)) throw new KernelError('BAD_STRUCTURAL_SIZE', `Seção não positiva em ${s.id}`);
      }
    }
  }

  // ── Telhado ──────────────────────────────────────────────────────────────
  //
  // Todas as travas daqui são da mesma família das da estrutura: produzem
  // NÚMERO ERRADO CALADO, não erro na tela. Um `beiralIndex` fora da faixa faz
  // `planoDaAgua` ler `pontos[undefined]` e a cota inteira sair `NaN`; área
  // projetada zero (vértices colineares) dá telhado sem área que continua
  // desenhado; e inclinação absurda por erro de digitação — 300 em vez de 30 —
  // produz um telhado de doze metros de altura que o 3D mostra e o quantitativo
  // aceita.
  const idsDeAgua = new Set<ObjectId>();
  for (const r of model.roofs ?? []) {
    if (idsDeAgua.has(r.id)) {
      throw new KernelError('DUPLICATE_ID', `Água de telhado duplicada: ${r.id}`);
    }
    idsDeAgua.add(r.id);

    if (r.pontos.length < 3) {
      throw new KernelError(
        'BAD_ROOF_POINTS',
        `Água ${r.id} tem ${r.pontos.length} vértice(s); um plano exige pelo menos 3`,
      );
    }
    // COBERTURA POR EXTRUSÃO (0.49.0): eixo inteiro e não degenerado.
    if (r.extrusao !== undefined) {
      assertIntegerMm(r.extrusao.a.x, `${r.id}.extrusao.a.x`);
      assertIntegerMm(r.extrusao.a.y, `${r.id}.extrusao.a.y`);
      assertIntegerMm(r.extrusao.b.x, `${r.id}.extrusao.b.x`);
      assertIntegerMm(r.extrusao.b.y, `${r.id}.extrusao.b.y`);
      if (r.extrusao.a.x === r.extrusao.b.x && r.extrusao.a.y === r.extrusao.b.y) {
        throw new KernelError('BAD_EXTRUSION', `Eixo de extrusão degenerado em ${r.id}`);
      }
    }
    r.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${r.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${r.id}.pontos[${i}].y`);
    });

    if (!Number.isInteger(r.beiralIndex) || r.beiralIndex < 0 || r.beiralIndex >= r.pontos.length) {
      throw new KernelError(
        'BAD_ROOF_EDGE',
        `Água ${r.id} aponta o beiral no lado ${r.beiralIndex}, e ela tem ${r.pontos.length} lados`,
      );
    }

    // O lado do beiral precisa ter comprimento: é dele que sai a direção do
    // caimento, e um lado nulo deixaria a água sem para onde subir.
    const proximo = r.pontos[(r.beiralIndex + 1) % r.pontos.length];
    if (pointKey(r.pontos[r.beiralIndex]) === pointKey(proximo)) {
      throw new KernelError('DEGENERATE_ROOF', `Água ${r.id} tem beiral de comprimento zero`);
    }

    // Área zero = todos os vértices colineares. O polígono não fecha superfície
    // nenhuma, e o telhado entraria no orçamento com 0,00 m².
    if (polygonArea(r.pontos) <= 0) {
      throw new KernelError('DEGENERATE_ROOF', `Água ${r.id} tem área projetada zero`);
    }

    if (!Number.isFinite(r.inclinacaoPct) || r.inclinacaoPct < 0) {
      throw new KernelError(
        'BAD_ROOF_SLOPE',
        `Inclinação negativa em ${r.id}: ${r.inclinacaoPct}%`,
      );
    }
    if (r.inclinacaoPct > AGUA_INCLINACAO_MAX_PCT) {
      throw new KernelError(
        'BAD_ROOF_SLOPE',
        `Inclinação de ${r.inclinacaoPct}% em ${r.id} passa do teto de ${AGUA_INCLINACAO_MAX_PCT}% — confira se não faltou dividir por 10`,
      );
    }

    if (r.espessuraMm <= 0) {
      throw new KernelError('BAD_ROOF_SIZE', `Espessura não positiva em ${r.id}`);
    }
    assertIntegerMm(r.espessuraMm, `${r.id}.espessuraMm`);
    assertIntegerMm(r.baseMm, `${r.id}.baseMm`);

    if (!idsDeNivel.has(r.levelId)) {
      throw new KernelError('LEVEL_NOT_FOUND', `Água ${r.id} num nível inexistente: ${r.levelId}`);
    }
  }

  // ── Corte ────────────────────────────────────────────────────────────────
  //
  // Duas travas, e as duas produzem desenho vazio em vez de erro: linha de
  // comprimento zero não define plano nenhum (a normal sai indefinida e a vista
  // inteira some), e um lado que não é 'ESQUERDA' nem 'DIREITA' faria a
  // classificação cair no ramo errado e mostrar a metade que devia ser
  // descartada — um corte que parece um corte e mostra a casa ao contrário.
  // Restrições: tipo conhecido, alvo/referência existentes e da família admitida, valor quando exigido.
  for (const r of model.restricoes ?? []) {
    const ex = EXIGENCIAS_DA_RESTRICAO[r.tipo];
    if (!ex) throw new KernelError('BAD_CONSTRAINT', `Restrição ${r.id}: tipo desconhecido ${String(r.tipo)}`);
    if (!pecaPorUid(model, r.alvo.familia, r.alvo.uid)) throw new KernelError('BAD_CONSTRAINT', `Restrição ${r.id}: alvo inexistente`);
    if (ex.referencia === null) {
      if (r.referencia) throw new KernelError('BAD_CONSTRAINT', `Restrição ${r.id}: ${r.tipo} não tem referência`);
    } else {
      if (!r.referencia || !ex.referencia.includes(r.referencia.familia)) {
        throw new KernelError('BAD_CONSTRAINT', `Restrição ${r.id}: ${r.tipo} pede referência ${ex.referencia.join('/')}`);
      }
      if (!pecaPorUid(model, r.referencia.familia, r.referencia.uid)) throw new KernelError('BAD_CONSTRAINT', `Restrição ${r.id}: referência inexistente`);
      if (r.referencia.familia === r.alvo.familia && r.referencia.uid === r.alvo.uid) throw new KernelError('BAD_CONSTRAINT', `Restrição ${r.id}: a peça não pode referenciar a si mesma`);
    }
    if (ex.valor) {
      if (r.valorMm === undefined || !Number.isInteger(r.valorMm) || r.valorMm < 0) throw new KernelError('BAD_CONSTRAINT', `Restrição ${r.id}: ${r.tipo} pede valorMm inteiro ≥ 0`);
    } else if (r.valorMm !== undefined) {
      throw new KernelError('BAD_CONSTRAINT', `Restrição ${r.id}: ${r.tipo} não tem valor`);
    }
  }

  // Unidades: número único e curto, tipologia curta, etiquetas existentes e em uma unidade só.
  {
    const numeros = new Set<string>();
    const etiquetas = new Set<string>();
    const vivas = new Set((model.labels ?? []).map((l) => l.uid));
    for (const u of model.unidades ?? []) {
      if (typeof u.numero !== 'string' || !u.numero || u.numero !== u.numero.trim() || u.numero.length > MAX_NUMERO_DE_UNIDADE) {
        throw new KernelError('BAD_UNIT', `Unidade ${u.id}: número vazio, com espaços nas pontas ou maior que ${MAX_NUMERO_DE_UNIDADE} caracteres`);
      }
      if (numeros.has(u.numero)) throw new KernelError('BAD_UNIT', `Unidade ${u.id}: já existe a unidade "${u.numero}"`);
      numeros.add(u.numero);
      if (u.tipologia != null && (typeof u.tipologia !== 'string' || u.tipologia.length > MAX_TIPOLOGIA_DE_UNIDADE)) {
        throw new KernelError('BAD_UNIT', `Unidade ${u.id}: tipologia maior que ${MAX_TIPOLOGIA_DE_UNIDADE} caracteres`);
      }
      if (typeof u.pcd !== 'boolean') throw new KernelError('BAD_UNIT', `Unidade ${u.id}: pcd tem de ser booleano`);
      for (const uid of u.etiquetaUids) {
        if (!vivas.has(uid)) throw new KernelError('BAD_UNIT', `Unidade ${u.id}: etiqueta inexistente ${uid}`);
        if (etiquetas.has(uid)) throw new KernelError('BAD_UNIT', `Unidade ${u.id}: a etiqueta ${uid} já pertence a outra unidade`);
        etiquetas.add(uid);
      }
    }

    // NBR 12721 (0.100.0): classificação válida; ambiente declarado com área
    // inteira positiva, pavimento e dona existentes; acessório que aponta para
    // vaga/etiqueta/declarado vivo, de UMA unidade só e que não é privativo de
    // ninguém — senão a área entraria duas vezes (o ACC_VAL_003 do motor
    // antigo, aqui recusado na origem).
    const unidadesVivas = new Set((model.unidades ?? []).map((u) => u.uid));
    for (const l of model.labels ?? []) {
      if (l.nbr12721 !== undefined) classificacaoNbr12721Valida(l.nbr12721, `Etiqueta ${l.id}`);
    }
    const declaradosComDona = new Set<ElementUid>();
    for (const a of model.ambientesDeclarados ?? []) {
      if (!idsDeNivel.has(a.levelId)) throw new KernelError('BAD_DECLARED_SPACE', `Ambiente declarado ${a.id}: pavimento inexistente`);
      if (typeof a.nome !== 'string' || !a.nome || a.nome !== a.nome.trim() || a.nome.length > MAX_NOME_DE_AMBIENTE_DECLARADO) {
        throw new KernelError('BAD_DECLARED_SPACE', `Ambiente declarado ${a.id}: nome vazio, com espaços nas pontas ou maior que ${MAX_NOME_DE_AMBIENTE_DECLARADO} caracteres`);
      }
      if (!Number.isInteger(a.areaMm2) || a.areaMm2 <= 0) throw new KernelError('BAD_DECLARED_SPACE', `Ambiente declarado ${a.id}: área tem de ser mm² inteiro positivo (${a.areaMm2})`);
      if (a.unidadeUid != null) {
        if (!unidadesVivas.has(a.unidadeUid)) throw new KernelError('BAD_DECLARED_SPACE', `Ambiente declarado ${a.id}: unidade inexistente ${a.unidadeUid}`);
        declaradosComDona.add(a.uid);
      }
      if (a.nbr12721 !== undefined) classificacaoNbr12721Valida(a.nbr12721, `Ambiente declarado ${a.id}`);
    }
    const acessiveis = new Set<ElementUid>([
      ...(model.vagas ?? []).map((v) => v.uid),
      ...(model.labels ?? []).map((l) => l.uid),
      ...(model.ambientesDeclarados ?? []).map((a) => a.uid),
    ]);
    const jaVinculados = new Set<ElementUid>();
    for (const u of model.unidades ?? []) {
      for (const ac of u.acessorios ?? []) {
        if (!acessiveis.has(ac.uid)) throw new KernelError('BAD_UNIT', `Unidade ${u.id}: acessório inexistente ${ac.uid}`);
        if (ac.levelUid !== undefined && !model.levels.some((l) => l.uid === ac.levelUid && l.tipoDeId !== undefined)) {
          throw new KernelError('BAD_UNIT', `Unidade ${u.id}: o acessório ${ac.uid} aponta para um pavimento que não existe ou não é cópia do tipo`);
        }
        if (typeof ac.afetaPrivativa !== 'boolean' || typeof ac.afetaCoeficiente !== 'boolean') throw new KernelError('BAD_UNIT', `Unidade ${u.id}: acessório ${ac.uid} sem os dois indicadores booleanos`);
        if (jaVinculados.has(ac.uid)) throw new KernelError('BAD_UNIT', `Unidade ${u.id}: o acessório ${ac.uid} já está vinculado (a esta ou a outra unidade)`);
        if (etiquetas.has(ac.uid) || declaradosComDona.has(ac.uid)) throw new KernelError('BAD_UNIT', `Unidade ${u.id}: o acessório ${ac.uid} já é privativo de uma unidade — contaria duas vezes`);
        jaVinculados.add(ac.uid);
      }
    }
  }

  // Grupos: nome curto, pavimento da origem existente, peças da origem existentes e daquele
  // pavimento, em UM grupo só e nunca cópia de instância (sem corrente); instância com giro
  // de 90°, espelho conhecido, translação inteira e pavimento existente que não é cópia (E2.1).
  {
    const copias = copiasDeInstancia(model);
    const emOrigem = new Set<ElementUid>();
    const paredePorUid = new Map(model.walls.map((w) => [w.uid, w]));
    const estruturaPorUid = new Map((model.structures ?? []).map((s) => [s.uid, s]));
    const etiquetaPorUid = new Map((model.labels ?? []).map((l) => [l.uid, l]));
    for (const g of model.grupos ?? []) {
      if (typeof g.nome !== 'string' || !g.nome.trim() || g.nome.length > MAX_NOME_DE_GRUPO) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: nome vazio ou maior que ${MAX_NOME_DE_GRUPO} caracteres`);
      if (!idsDeNivel.has(g.levelId)) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: pavimento inexistente`);
      if (!Number.isInteger(g.pivo.x) || !Number.isInteger(g.pivo.y)) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: pivô não inteiro`);
      const conferir = (uid: ElementUid, peca: { levelId: ObjectId } | undefined, familia: string) => {
        if (!peca) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: ${familia} de origem inexistente ${uid}`);
        if (peca.levelId !== g.levelId) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: ${familia} de origem em outro pavimento`);
        if (copias.has(uid)) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: ${familia} de origem é cópia de instância (sem corrente de grupos)`);
        if (emOrigem.has(uid)) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: ${familia} já pertence à origem de outro grupo`);
        emOrigem.add(uid);
      };
      for (const u of g.origem.walls) conferir(u, paredePorUid.get(u), 'parede');
      for (const u of g.origem.structures) conferir(u, estruturaPorUid.get(u), 'peça estrutural');
      for (const u of g.origem.labels) conferir(u, etiquetaPorUid.get(u), 'etiqueta');
      const uidsDeInstancia = new Set<string>();
      for (const i of g.instancias) {
        if (uidsDeInstancia.has(i.uid)) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: instância repetida`);
        uidsDeInstancia.add(i.uid);
        if (!(ROTACOES_DO_GRUPO as readonly number[]).includes(i.rotacaoGraus)) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: giro de instância tem de ser 0, 90, 180 ou 270`);
        if (!ESPELHOS_DO_GRUPO.includes(i.espelho)) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: espelho desconhecido ${String(i.espelho)}`);
        if (!Number.isInteger(i.translacao.x) || !Number.isInteger(i.translacao.y)) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: translação não inteira`);
        const nivel = model.levels.find((l) => l.id === i.levelId);
        if (!nivel) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: instância em pavimento inexistente`);
        if (nivel.tipoDeId !== undefined) throw new KernelError('BAD_GROUP', `Grupo ${g.id}: instância em pavimento cópia "${nivel.name}" — instancie no tipo`);
      }
    }
  }

  // INCÊNDIO (0.84.0): proteção da escada da lista; marcas da porta da lista, sem repetição, na ordem, nunca vazia.
  for (const e of model.stairs ?? []) {
    if (e.protecao !== undefined && !(PROTECOES_DE_ESCADA as readonly string[]).includes(e.protecao)) throw new KernelError('BAD_STAIR_PROTECTION', `Escada ${e.id}: proteção desconhecida ${String(e.protecao)}`);
  }
  for (const o of model.openings) {
    if (o.emergencia === undefined) continue;
    const ordem = o.emergencia.map((x) => (MARCAS_DE_EMERGENCIA as readonly string[]).indexOf(x));
    if (o.emergencia.length === 0 || ordem.some((k, i) => k < 0 || (i > 0 && k <= ordem[i - 1]))) throw new KernelError('BAD_EMERGENCY_MARKS', `Abertura ${o.id}: marcas de emergência inválidas ${JSON.stringify(o.emergencia)}`);
  }
  // Rampa de veículos (0.104.0): só rampa.
  for (const e of model.stairs ?? []) {
    if (e.veicular !== undefined && (e.veicular !== true || e.tipo !== 'RAMPA')) throw new KernelError('BAD_STAIR_TYPE', `Escada ${e.id}: só a rampa pode ser de veículos`);
    // Patamar real (0.128.0): a marca só `true`; o comprimento, mm inteiro positivo.
    if (e.comPatamares !== undefined && e.comPatamares !== true) throw new KernelError('BAD_STAIR', `Escada ${e.id}: comPatamares só pode ser true`);
    if (e.patamarMm !== undefined && !(Number.isInteger(e.patamarMm) && e.patamarMm > 0)) throw new KernelError('BAD_STAIR', `Escada ${e.id}: o patamar tem de ser mm inteiro positivo`);
    // Blondel (0.135.0): mm inteiro numa faixa que só pega digitação errada (cm no lugar de mm), não a norma.
    if (e.alvoBlondelMm !== undefined && !(Number.isInteger(e.alvoBlondelMm) && e.alvoBlondelMm >= 500 && e.alvoBlondelMm <= 800)) throw new KernelError('BAD_STAIR', `Escada ${e.id}: o alvo de Blondel tem de ser mm inteiro entre 500 e 800`);
    assertMateriaisNaFormaNormal(e.materiais, PARTES_DA_ESCADA, `Escada ${e.id}`, 'BAD_STAIR');
  }
  // Escada de acesso (0.103.0): cota inteira, diferente do piso, e sem chegada declarada.
  for (const e of model.stairs ?? []) {
    if (e.desdeCotaMm === undefined) continue;
    if (!Number.isInteger(e.desdeCotaMm)) throw new KernelError('BAD_STAIR_LEVELS', `Escada ${e.id}: a cota da calçada tem de ser mm inteiro`);
    if (e.ateLevelId) throw new KernelError('BAD_STAIR_LEVELS', `Escada ${e.id}: a escada de acesso não tem pavimento de chegada`);
    const piso = model.levels.find((l) => l.id === e.levelId);
    if (piso && piso.elevationMm === e.desdeCotaMm) throw new KernelError('BAD_STAIR_LEVELS', `Escada ${e.id}: a calçada está na cota do piso — não há desnível`);
  }
  // Escada multiandares: a chegada declarada existe e está ACIMA da partida.
  for (const e of model.stairs ?? []) {
    if (e.ateLevelId) {
      const partida = model.levels.find((l) => l.id === e.levelId);
      const chegada = model.levels.find((l) => l.id === e.ateLevelId);
      if (!chegada) throw new KernelError('BAD_STAIR_LEVELS', `Escada ${e.id}: pavimento de chegada inexistente`);
      if (partida && chegada.elevationMm <= partida.elevationMm) throw new KernelError('BAD_STAIR_LEVELS', `Escada ${e.id}: a chegada tem de estar acima da partida`);
    }
  }

  // Núcleos verticais: polígono simples inteiro, pavimentos existentes (chegada acima), medidas do elevador só no elevador.
  for (const n of model.nucleos ?? []) {
    if (!TIPOS_DE_NUCLEO.includes(n.tipo)) throw new KernelError('BAD_CORE', `Núcleo ${n.id}: tipo desconhecido ${String(n.tipo)}`);
    if (n.ring.length < 3) throw new KernelError('BAD_CORE', `Núcleo ${n.id}: o contorno precisa de pelo menos 3 vértices`);
    n.ring.forEach((p, i) => {
      assertIntegerMm(p.x, `${n.id}.ring[${i}].x`);
      assertIntegerMm(p.y, `${n.id}.ring[${i}].y`);
    });
    if (!isSimplePolygon(n.ring) || Math.abs(polygonArea(n.ring)) <= 0) throw new KernelError('BAD_CORE', `Núcleo ${n.id}: contorno degenerado ou que se cruza`);
    const partida = model.levels.find((l) => l.id === n.levelId);
    if (!partida) throw new KernelError('BAD_CORE', `Núcleo ${n.id}: pavimento de partida inexistente`);
    if (n.ateLevelId) {
      const chegada = model.levels.find((l) => l.id === n.ateLevelId);
      if (!chegada) throw new KernelError('BAD_CORE', `Núcleo ${n.id}: pavimento de chegada inexistente`);
      if (chegada.elevationMm < partida.elevationMm) throw new KernelError('BAD_CORE', `Núcleo ${n.id}: a chegada tem de estar acima da partida`);
    }
    for (const [k, v] of [['pocoMm', n.pocoMm], ['casaDeMaquinasMm', n.casaDeMaquinasMm], ['capacidade', n.capacidade]] as const) {
      if (v == null) continue;
      if (n.tipo !== 'ELEVADOR') throw new KernelError('BAD_CORE', `Núcleo ${n.id}: ${k} só existe no elevador`);
      if (!Number.isInteger(v) || v < 0) throw new KernelError('BAD_CORE', `Núcleo ${n.id}: ${k} tem de ser inteiro ≥ 0`);
    }
    if (n.disciplina != null) {
      if (n.tipo !== 'SHAFT') throw new KernelError('BAD_CORE', `Núcleo ${n.id}: disciplina só existe no shaft`);
      if (!DISCIPLINAS.includes(n.disciplina)) throw new KernelError('BAD_CORE', `Núcleo ${n.id}: disciplina desconhecida ${String(n.disciplina)}`);
    }
  }

  // Vagas: pavimento existente, tipo conhecido, medidas inteiras positivas, giro inteiro em [0, 360).
  for (const v of model.vagas ?? []) {
    if (!idsDeNivel.has(v.levelId)) throw new KernelError('BAD_PARKING', `Vaga ${v.id}: pavimento inexistente`);
    if (!TIPOS_DE_VAGA.includes(v.tipo)) throw new KernelError('BAD_PARKING', `Vaga ${v.id}: tipo desconhecido ${String(v.tipo)}`);
    assertIntegerMm(v.at.x, `${v.id}.at.x`);
    assertIntegerMm(v.at.y, `${v.id}.at.y`);
    if (!Number.isInteger(v.larguraMm) || v.larguraMm <= 0 || !Number.isInteger(v.comprimentoMm) || v.comprimentoMm <= 0) throw new KernelError('BAD_PARKING', `Vaga ${v.id}: largura e comprimento têm de ser inteiros positivos`);
    if (!Number.isInteger(v.rotacaoGraus) || v.rotacaoGraus < 0 || v.rotacaoGraus >= 360) throw new KernelError('BAD_PARKING', `Vaga ${v.id}: giro tem de ser inteiro em [0, 360)`);
    if (v.numero != null && (typeof v.numero !== 'string' || v.numero.length > 12)) throw new KernelError('BAD_PARKING', `Vaga ${v.id}: número maior que 12 caracteres`);
  }

  // Componentes: pavimento existente, tipo do catálogo, família coerente, medidas inteiras positivas, giro em [0, 360), rótulo curto.
  for (const c of model.componentes ?? []) {
    if (!idsDeNivel.has(c.levelId)) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: pavimento inexistente`);
    const ficha = CATALOGO_DE_COMPONENTES[c.tipoId] as FichaDoComponente | undefined;
    if (!ficha) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: tipo desconhecido ${String(c.tipoId)}`);
    if (!FAMILIAS_DE_COMPONENTE.includes(c.familia)) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: família desconhecida ${String(c.familia)}`);
    assertIntegerMm(c.at.x, `${c.id}.at.x`);
    assertIntegerMm(c.at.y, `${c.id}.at.y`);
    for (const k of ['larguraMm', 'profundidadeMm', 'alturaMm'] as const) {
      if (!Number.isInteger(c[k]) || c[k] <= 0) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: ${k} tem de ser inteiro positivo`);
    }
    if (!Number.isInteger(c.rotacaoGraus) || c.rotacaoGraus < 0 || c.rotacaoGraus >= 360) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: giro tem de ser inteiro em [0, 360)`);
    if (c.cotaMm != null && (!Number.isInteger(c.cotaMm) || c.cotaMm < 0)) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: cotaMm tem de ser inteiro ≥ 0`);
    if (c.rotulo != null && (typeof c.rotulo !== 'string' || c.rotulo.length > MAX_ROTULO_DE_COMPONENTE)) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: rótulo maior que ${MAX_ROTULO_DE_COMPONENTE} caracteres`);
    // FAMÍLIAS ANINHADAS (0.52.0): o pai existe, é conjunto, está no mesmo pavimento e não é a própria peça; conjunto não é filho de conjunto.
    if (c.paiUid !== undefined) {
      const pai = (model.componentes ?? []).find((x) => x.uid === c.paiUid);
      if (!pai || pai.id === c.id) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: conjunto-pai inexistente`);
      if (!ehConjunto(pai.tipoId)) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: o pai ${pai.id} não é um conjunto`);
      if (pai.levelId !== c.levelId) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: o conjunto está noutro pavimento`);
      if (ehConjunto(c.tipoId)) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: conjunto dentro de conjunto`);
    }
    // MODELO (0.120.0): nome e item aparados e não vazios; o ponto declarado só no OUTRO, de um tipo que existe.
    if (c.modelo !== undefined && (typeof c.modelo !== 'string' || !c.modelo || c.modelo !== c.modelo.trim() || c.modelo.length > MAX_NOME_DO_MODELO)) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: nome de modelo inválido`);
    for (const k of ['itemCode', 'descricao'] as const) {
      const v = c[k];
      if (v !== undefined && (typeof v !== 'string' || !v || v !== v.trim())) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: ${k} inválido`);
    }
    if ((c.ligaAoPonto !== undefined || c.ligaAoPontoEletrico !== undefined) && c.tipoId !== 'OUTRO') throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: só o tipo Outro declara o ponto que pede`);
    if (c.ligaAoPonto !== undefined && !(TIPOS_DE_PONTO_HIDRAULICO as readonly string[]).includes(c.ligaAoPonto)) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: ponto hidráulico desconhecido ${String(c.ligaAoPonto)}`);
    if (c.ligaAoPontoEletrico !== undefined && !(TIPOS_DE_PONTO_ELETRICO as readonly string[]).includes(c.ligaAoPontoEletrico)) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: ponto elétrico desconhecido ${String(c.ligaAoPontoEletrico)}`);
    assertMateriaisNaFormaNormal(c.materiais, PARTES_DO_COMPONENTE[c.tipoId] ?? [], `Componente ${c.id}`, 'BAD_COMPONENT');
    // ÁGUA QUENTE (0.123.0): booleano, só nos tipos com a escolha.
    if (c.aguaQuente !== undefined && (typeof c.aguaQuente !== 'boolean' || !temEscolhaDeAguaQuente(c.tipoId))) throw new KernelError('BAD_COMPONENT', `Componente ${c.id}: só a banheira e o bidê escolhem a água quente`);
  }

  // Anotações (E8.1): vista existente (pavimento / corte / direção), tipo e traço da lista, pontos mínimos e inteiros, texto onde é obrigatório, hachura só na hachura.
  for (const a of model.anotacoes ?? []) {
    if (!TIPOS_DE_ANOTACAO.includes(a.tipo)) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: tipo desconhecido ${String(a.tipo)}`);
    const vista = a.vista as { tipo: string; levelId?: ObjectId; corteId?: ObjectId; direcao?: string };
    if (vista.tipo === 'PLANTA' && !idsDeNivel.has(vista.levelId ?? '')) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: pavimento inexistente`);
    else if (vista.tipo === 'CORTE' && !(model.sections ?? []).some((c) => c.id === vista.corteId)) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: corte inexistente`);
    else if (vista.tipo === 'ELEVACAO' && !['FRENTE', 'FUNDOS', 'LATERAL_DIREITA', 'LATERAL_ESQUERDA'].includes(vista.direcao ?? '')) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: elevação desconhecida`);
    else if (!['PLANTA', 'CORTE', 'ELEVACAO'].includes(vista.tipo)) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: vista desconhecida`);
    if (!Array.isArray(a.pontos) || a.pontos.length < PONTOS_MINIMOS_DA_ANOTACAO[a.tipo]) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: ${ROTULO_DO_TIPO_DE_ANOTACAO[a.tipo]} pede ${PONTOS_MINIMOS_DA_ANOTACAO[a.tipo]} ponto(s)`);
    for (const [i, p] of a.pontos.entries()) {
      assertIntegerMm(p.x, `${a.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${a.id}.pontos[${i}].y`);
    }
    if ((a.tipo === 'TEXTO' || a.tipo === 'LEADER') && !(typeof a.texto === 'string' && a.texto.trim().length > 0)) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: ${ROTULO_DO_TIPO_DE_ANOTACAO[a.tipo]} sem texto`);
    if (a.texto != null && (typeof a.texto !== 'string' || a.texto.length > MAX_TEXTO_DE_ANOTACAO)) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: texto maior que ${MAX_TEXTO_DE_ANOTACAO} caracteres`);
    if (!Number.isInteger(a.alturaMm) || a.alturaMm <= 0) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: altura do texto tem de ser inteira e positiva`);
    if (!TRACOS_DA_ANOTACAO.includes(a.traco)) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: traço desconhecido ${String(a.traco)}`);
    if (a.hachura != null && (a.tipo !== 'HACHURA' || !PADROES_DE_HACHURA.includes(a.hachura))) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: padrão de hachura só na região hachurada e da lista`);
    if (a.tipo === 'HACHURA' && a.hachura == null) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: região hachurada sem padrão`);
    if (!Number.isInteger(a.rotacaoGraus) || a.rotacaoGraus < 0 || a.rotacaoGraus >= 360) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: giro tem de ser inteiro em [0, 360)`);
    if (a.cor != null && !/^#[0-9a-fA-F]{6}$/.test(a.cor)) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: cor tem de ser #rrggbb`);
    // F7 (0.97.0): material, fundo e plano só na região hachurada; tracejado e ordem inteiros.
    if ((a.material !== undefined || a.fundo !== undefined || a.plano !== undefined) && a.tipo !== 'HACHURA') {
      throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: material, fundo e plano só na região hachurada`);
    }
    assertHachuraDaCamada(a.material, `Anotação ${a.id}`);
    if (a.fundo !== undefined && !/^#[0-9a-fA-F]{6}$/.test(a.fundo)) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: fundo tem de ser #rrggbb`);
    if (a.tracejadoMm !== undefined && !(Array.isArray(a.tracejadoMm) && a.tracejadoMm.length === 2 && a.tracejadoMm.every((v) => Number.isInteger(v) && v > 0))) {
      throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: tracejado tem de ser [traço, espaço] inteiros positivos`);
    }
    if (a.plano !== undefined && a.plano !== 'FUNDO') throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: plano desconhecido ${String(a.plano)}`);
    if (a.ordem !== undefined && !Number.isInteger(a.ordem)) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: ordem tem de ser inteira`);
    // COTA LINEAR (0.95.0): o primeiro e o último ponto MEDIDOS não coincidem — sem isso não há direção.
    if (a.tipo === 'COTA_LINEAR') {
      const p0 = a.pontos[0];
      const pn = a.pontos[a.pontos.length - 2];
      if (p0.x === pn.x && p0.y === pn.y) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: cota linear com o primeiro e o último ponto medidos no mesmo lugar`);
    }
    // NUVEM DE REVISÃO (0.50.0): toda nuvem tem revisão; nenhuma outra tem.
    if (a.tipo === 'NUVEM') {
      if (!a.revisao || !Number.isInteger(a.revisao.numero) || a.revisao.numero < 1) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: nuvem de revisão pede número de revisão inteiro ≥ 1`);
      if (typeof a.revisao.data !== 'string' || !DATA_ISO_DA_REVISAO.test(a.revisao.data)) throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: data da revisão tem de ser AAAA-MM-DD`);
    } else if (a.revisao !== undefined) {
      throw new KernelError('BAD_ANNOTATION', `Anotação ${a.id}: só a nuvem de revisão leva revisão`);
    }
  }

  // Guarda-corpos (E7.3): pavimento existente, tipo e material da lista, ≥ 2 vértices inteiros sem trecho nulo, altura inteira positiva, rótulo curto.
  // TRECHO DE RODAPÉ (0.55.0): pavimento vivo, ≥ 2 vértices inteiros, altura na faixa.
  for (const r of model.rodapes ?? []) {
    if (!idsDeNivel.has(r.levelId)) throw new KernelError('BAD_BASEBOARD', `Rodapé ${r.id}: pavimento inexistente`);
    if (!Array.isArray(r.pontos) || r.pontos.length < 2) throw new KernelError('BAD_BASEBOARD', `Rodapé ${r.id}: precisa de 2 vértices ou mais`);
    r.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${r.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${r.id}.pontos[${i}].y`);
    });
    if (!Number.isInteger(r.alturaMm) || r.alturaMm < 1 || r.alturaMm > MAX_ALTURA_DE_RODAPE_MM) throw new KernelError('BAD_BASEBOARD', `Rodapé ${r.id}: altura tem de ser inteira entre 1 e ${MAX_ALTURA_DE_RODAPE_MM} mm`);
    if (typeof r.itemCode !== 'string' || typeof r.descricao !== 'string') throw new KernelError('BAD_BASEBOARD', `Rodapé ${r.id}: item e descrição têm de ser texto`);
  }
  // TRECHO DE REVESTIMENTO (13/12/2026): pavimento vivo, ≥ 2 vértices inteiros, faixa inteira e coerente, camadas
  // válidas, nome de modelo aparado e curto.
  for (const r of model.revestimentos ?? []) {
    const onde = `Revestimento ${r.id}`;
    if (!idsDeNivel.has(r.levelId)) throw new KernelError('BAD_WALL_FINISH', `${onde}: pavimento inexistente`);
    if (!Array.isArray(r.pontos) || r.pontos.length < 2) throw new KernelError('BAD_WALL_FINISH', `${onde}: precisa de 2 vértices ou mais`);
    r.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${r.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${r.id}.pontos[${i}].y`);
    });
    if (!Number.isInteger(r.baseMm) || r.baseMm < 0) throw new KernelError('BAD_WALL_FINISH', `${onde}: base tem de ser inteira e ≥ 0`);
    if (r.topoMm !== null && (!Number.isInteger(r.topoMm) || r.topoMm <= r.baseMm || r.topoMm > MAX_ALTURA_DE_REVESTIMENTO_MM)) throw new KernelError('BAD_WALL_FINISH', `${onde}: o topo tem de ficar acima da base e até ${MAX_ALTURA_DE_REVESTIMENTO_MM} mm`);
    if (!Array.isArray(r.camadas) || r.camadas.length === 0) throw new KernelError('BAD_WALL_FINISH', `${onde}: sem camadas`);
    for (const [i, c] of r.camadas.entries()) {
      if (!Number.isInteger(c.espessuraMm) || c.espessuraMm <= 0) throw new KernelError('BAD_WALL_FINISH', `${onde}: camada ${i + 1} com espessura não positiva`);
      if (!FUNCOES_DE_CAMADA.includes(c.funcao)) throw new KernelError('BAD_WALL_FINISH', `${onde}: função de camada inválida`);
      if (typeof c.itemCode !== 'string' || typeof c.descricao !== 'string') throw new KernelError('BAD_WALL_FINISH', `${onde}: camada ${i + 1} sem código/descrição em texto`);
      assertHachuraDaCamada(c.hachura, `Camada ${i + 1} de ${onde}`);
    }
    if (r.modelo !== undefined && (typeof r.modelo !== 'string' || !r.modelo || r.modelo !== r.modelo.trim() || r.modelo.length > MAX_NOME_DO_MODELO)) throw new KernelError('BAD_WALL_FINISH', `${onde}: nome de modelo inválido`);
  }
  // SUB-REGIÃO (0.53.0): pavimento vivo, material da lista, contorno inteiro com ≥ 3 vértices, nome curto.
  for (const s of model.subRegioes ?? []) {
    if (!idsDeNivel.has(s.levelId)) throw new KernelError('BAD_SUBREGION', `Sub-região ${s.id}: pavimento inexistente`);
    if (!MATERIAIS_DE_SUB_REGIAO.includes(s.material)) throw new KernelError('BAD_SUBREGION', `Sub-região ${s.id}: material desconhecido ${String(s.material)}`);
    if (!Array.isArray(s.pontos) || s.pontos.length < 3) throw new KernelError('BAD_SUBREGION', `Sub-região ${s.id}: o contorno precisa de pelo menos 3 vértices`);
    s.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${s.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${s.id}.pontos[${i}].y`);
    });
    if (s.nome != null && (typeof s.nome !== 'string' || s.nome.length > MAX_NOME_DE_SUB_REGIAO)) throw new KernelError('BAD_SUBREGION', `Sub-região ${s.id}: nome maior que ${MAX_NOME_DE_SUB_REGIAO} caracteres`);
  }
  // VÉRTICE DO TERRENO (0.59.0): ponto inteiro, nome curto, sigma positivo.
  for (const v of model.verticesDoTerreno ?? []) {
    assertIntegerMm(v.ponto.x, `vértice ${v.nome}.ponto.x`);
    assertIntegerMm(v.ponto.y, `vértice ${v.nome}.ponto.y`);
    if (typeof v.nome !== 'string' || v.nome.trim().length === 0 || v.nome.length > MAX_NOME_DE_VERTICE) {
      throw new KernelError('BAD_VERTEX', `Vértice: nome vazio ou maior que ${MAX_NOME_DE_VERTICE} caracteres`);
    }
    if (v.tipo != null && !['M', 'P', 'V'].includes(v.tipo)) throw new KernelError('BAD_VERTEX', `Vértice ${v.nome}: tipo desconhecido ${String(v.tipo)}`);
    if (v.sigmaMm != null && (!Number.isFinite(v.sigmaMm) || v.sigmaMm < 0)) throw new KernelError('BAD_VERTEX', `Vértice ${v.nome}: sigma tem de ser positivo`);
    for (const k of ['sigmaEMm', 'sigmaNMm', 'sigmaHMm'] as const) {
      const s = v[k];
      if (s != null && (!Number.isFinite(s) || s < 0)) throw new KernelError('BAD_VERTEX', `Vértice ${v.nome}: ${k} tem de ser positivo`);
    }
    if (v.altitudeM != null && !Number.isFinite(v.altitudeM)) throw new KernelError('BAD_VERTEX', `Vértice ${v.nome}: altitude não é número`);
  }
  // LOTEAMENTO (0.58.0): pavimento vivo, contorno inteiro, nome/numero curtos,
  // quadra existente, testada dentro da lista de arestas, via com eixo aberto.
  for (const q of model.quadras ?? []) {
    if (!idsDeNivel.has(q.levelId)) throw new KernelError('BAD_BLOCK', `Quadra ${q.id}: pavimento inexistente`);
    if (!Array.isArray(q.pontos) || q.pontos.length < 3) throw new KernelError('BAD_BLOCK', `Quadra ${q.id}: o contorno precisa de pelo menos 3 vértices`);
    q.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${q.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${q.id}.pontos[${i}].y`);
    });
    if (typeof q.nome !== 'string' || q.nome.trim().length === 0 || q.nome.length > MAX_NOME_DE_QUADRA) throw new KernelError('BAD_BLOCK', `Quadra ${q.id}: nome vazio ou maior que ${MAX_NOME_DE_QUADRA} caracteres`);
  }
  for (const l of model.lotes ?? []) {
    if (!idsDeNivel.has(l.levelId)) throw new KernelError('BAD_PLOT', `Lote ${l.id}: pavimento inexistente`);
    if (l.quadraId != null && !(model.quadras ?? []).some((q) => q.id === l.quadraId)) throw new KernelError('BAD_PLOT', `Lote ${l.id}: quadra inexistente ${l.quadraId}`);
    if (!TIPOS_DE_LOTE.includes(l.tipo)) throw new KernelError('BAD_PLOT', `Lote ${l.id}: tipo desconhecido ${String(l.tipo)}`);
    if (!Array.isArray(l.pontos) || l.pontos.length < 3) throw new KernelError('BAD_PLOT', `Lote ${l.id}: o contorno precisa de pelo menos 3 vértices`);
    l.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${l.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${l.id}.pontos[${i}].y`);
    });
    if (typeof l.numero !== 'string' || l.numero.trim().length === 0 || l.numero.length > MAX_NUMERO_DE_LOTE) throw new KernelError('BAD_PLOT', `Lote ${l.id}: número vazio ou maior que ${MAX_NUMERO_DE_LOTE} caracteres`);
    if (l.testadaIndex != null && (!Number.isInteger(l.testadaIndex) || l.testadaIndex < 0 || l.testadaIndex >= l.pontos.length)) {
      throw new KernelError('BAD_PLOT', `Lote ${l.id}: testada ${String(l.testadaIndex)} fora das ${l.pontos.length} arestas`);
    }
  }
  for (const v of model.vias ?? []) {
    if (!idsDeNivel.has(v.levelId)) throw new KernelError('BAD_STREET', `Via ${v.id}: pavimento inexistente`);
    if (!Array.isArray(v.eixo) || v.eixo.length < 2) throw new KernelError('BAD_STREET', `Via ${v.id}: o eixo precisa de pelo menos 2 vértices`);
    v.eixo.forEach((p, i) => {
      assertIntegerMm(p.x, `${v.id}.eixo[${i}].x`);
      assertIntegerMm(p.y, `${v.id}.eixo[${i}].y`);
    });
    if (!Number.isInteger(v.larguraMm) || v.larguraMm < 1 || v.larguraMm > MAX_LARGURA_DE_VIA_MM) throw new KernelError('BAD_STREET', `Via ${v.id}: largura tem de ser inteira entre 1 e ${MAX_LARGURA_DE_VIA_MM} mm`);
    if (!Number.isInteger(v.calcadaMm) || v.calcadaMm < 0 || v.calcadaMm * 2 >= v.larguraMm) throw new KernelError('BAD_STREET', `Via ${v.id}: as duas calçadas têm de caber na caixa de ${v.larguraMm} mm`);
    if (typeof v.nome !== 'string' || v.nome.trim().length === 0 || v.nome.length > MAX_NOME_DE_VIA) throw new KernelError('BAD_STREET', `Via ${v.id}: nome vazio ou maior que ${MAX_NOME_DE_VIA} caracteres`);
  }
  for (const a of model.areasPublicas ?? []) {
    if (!idsDeNivel.has(a.levelId)) throw new KernelError('BAD_PUBLIC_AREA', `Área pública ${a.id}: pavimento inexistente`);
    if (!TIPOS_DE_AREA_PUBLICA.includes(a.tipo)) throw new KernelError('BAD_PUBLIC_AREA', `Área pública ${a.id}: tipo desconhecido ${String(a.tipo)}`);
    if (!Array.isArray(a.pontos) || a.pontos.length < 3) throw new KernelError('BAD_PUBLIC_AREA', `Área pública ${a.id}: o contorno precisa de pelo menos 3 vértices`);
    a.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${a.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${a.id}.pontos[${i}].y`);
    });
    if (a.nome != null && (typeof a.nome !== 'string' || a.nome.length > MAX_NOME_DE_AREA_PUBLICA)) throw new KernelError('BAD_PUBLIC_AREA', `Área pública ${a.id}: nome maior que ${MAX_NOME_DE_AREA_PUBLICA} caracteres`);
  }
  // ÁREA DE OPERAÇÃO (0.83.0): pavimento vivo, >= 3 vértices inteiros, risco da lista, nome curto e aparado.
  for (const a of model.areasDeOperacao ?? []) {
    if (!idsDeNivel.has(a.levelId)) throw new KernelError('BAD_OPERATION_AREA', `Área de operação ${a.id}: pavimento inexistente`);
    if (!Array.isArray(a.pontos) || a.pontos.length < 3) throw new KernelError('BAD_OPERATION_AREA', `Área de operação ${a.id}: o contorno precisa de pelo menos 3 vértices`);
    a.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${a.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${a.id}.pontos[${i}].y`);
    });
    if (a.risco !== undefined && !(RISCOS_DE_SPRINKLER as readonly string[]).includes(a.risco)) throw new KernelError('BAD_OPERATION_AREA', `Área de operação ${a.id}: risco desconhecido ${String(a.risco)}`);
    if (a.nome !== undefined && (typeof a.nome !== 'string' || a.nome.trim() !== a.nome || a.nome.length === 0 || a.nome.length > MAX_NOME_DE_AREA_DE_OPERACAO)) throw new KernelError('BAD_OPERATION_AREA', `Área de operação ${a.id}: nome vazio, com espaço nas pontas ou maior que ${MAX_NOME_DE_AREA_DE_OPERACAO}`);
  }
  // BLOCO DE MASSA (0.90.0): pavimento vivo, >= 3 vértices inteiros, nome curto e aparado,
  // uso da lista, pavimentos e piso a piso inteiros dentro dos limites, cota inteira.
  // CÂMERA (0.99.0): pavimento vivo e o resto por `assertCamera`.
  for (const c of model.cameras ?? []) {
    if (!idsDeNivel.has(c.levelId)) throw new KernelError('BAD_CAMERA', `Câmera ${c.id}: pavimento inexistente`);
    assertCamera(c);
  }
  // MURO (0.104.0): pavimento vivo e o resto por `assertMuro`.
  for (const m of model.muros ?? []) {
    if (!idsDeNivel.has(m.levelId)) throw new KernelError('BAD_MURO', `Muro ${m.id}: pavimento inexistente`);
    assertMuro(m);
  }
  for (const b of model.blocos ?? []) {
    if (!idsDeNivel.has(b.levelId)) throw new KernelError('BAD_MASS', `Bloco ${b.id}: pavimento inexistente`);
    if (!Array.isArray(b.pontos) || b.pontos.length < 3) throw new KernelError('BAD_MASS', `Bloco ${b.id}: o contorno precisa de pelo menos 3 vértices`);
    b.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${b.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${b.id}.pontos[${i}].y`);
    });
    if (typeof b.nome !== 'string' || b.nome.trim() !== b.nome || b.nome.length === 0 || b.nome.length > MAX_NOME_DE_BLOCO) throw new KernelError('BAD_MASS', `Bloco ${b.id}: nome vazio, com espaço nas pontas ou maior que ${MAX_NOME_DE_BLOCO}`);
    if (!(USOS_DO_BLOCO as readonly string[]).includes(b.uso)) throw new KernelError('BAD_MASS', `Bloco ${b.id}: uso desconhecido ${String(b.uso)}`);
    if (!Number.isInteger(b.pavimentos) || b.pavimentos < 1 || b.pavimentos > MAX_PAVIMENTOS_DO_BLOCO) throw new KernelError('BAD_MASS', `Bloco ${b.id}: pavimentos tem de ser inteiro em [1, ${MAX_PAVIMENTOS_DO_BLOCO}]`);
    if (!Number.isInteger(b.peDireitoMm) || b.peDireitoMm < PE_DIREITO_MIN_DO_BLOCO_MM || b.peDireitoMm > PE_DIREITO_MAX_DO_BLOCO_MM) throw new KernelError('BAD_MASS', `Bloco ${b.id}: piso a piso fora de [${PE_DIREITO_MIN_DO_BLOCO_MM}, ${PE_DIREITO_MAX_DO_BLOCO_MM}] mm`);
    assertIntegerMm(b.cotaBaseMm, `${b.id}.cotaBaseMm`);
  }
  // VISTA DEPENDENTE (0.51.0): pavimento vivo, nome, recorte inteiro e não degenerado, escala inteira.
  for (const v of model.vistasDependentes ?? []) {
    if (!idsDeNivel.has(v.levelId)) throw new KernelError('BAD_DEPENDENT_VIEW', `Vista dependente ${v.id}: pavimento inexistente`);
    if (typeof v.nome !== 'string' || v.nome.trim().length === 0 || v.nome.length > MAX_NOME_DE_VISTA_DEPENDENTE) throw new KernelError('BAD_DEPENDENT_VIEW', `Vista dependente ${v.id}: nome vazio ou maior que ${MAX_NOME_DE_VISTA_DEPENDENTE}`);
    for (const k of ['minX', 'minY', 'maxX', 'maxY'] as const) assertIntegerMm(v.recorte[k], `${v.id}.recorte.${k}`);
    if (v.recorte.minX >= v.recorte.maxX || v.recorte.minY >= v.recorte.maxY) throw new KernelError('BAD_DEPENDENT_VIEW', `Vista dependente ${v.id}: recorte degenerado`);
    if (!Number.isInteger(v.denominador) || v.denominador < 1) throw new KernelError('BAD_DEPENDENT_VIEW', `Vista dependente ${v.id}: escala tem de ser inteira ≥ 1`);
  }
  for (const g of model.guardaCorpos ?? []) {
    if (!idsDeNivel.has(g.levelId)) throw new KernelError('BAD_RAILING', `Guarda-corpo ${g.id}: pavimento inexistente`);
    if (!TIPOS_DE_GUARDA_CORPO.includes(g.tipo)) throw new KernelError('BAD_RAILING', `Guarda-corpo ${g.id}: tipo desconhecido ${String(g.tipo)}`);
    if (!MATERIAIS_DE_GUARDA_CORPO.includes(g.material)) throw new KernelError('BAD_RAILING', `Guarda-corpo ${g.id}: material desconhecido ${String(g.material)}`);
    if (!Array.isArray(g.pontos) || g.pontos.length < 2) throw new KernelError('BAD_RAILING', `Guarda-corpo ${g.id}: precisa de 2 vértices ou mais`);
    for (const [i, p] of g.pontos.entries()) {
      assertIntegerMm(p.x, `${g.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${g.id}.pontos[${i}].y`);
      if (i > 0 && p.x === g.pontos[i - 1].x && p.y === g.pontos[i - 1].y) throw new KernelError('BAD_RAILING', `Guarda-corpo ${g.id}: trecho ${i} de comprimento zero`);
    }
    if (!Number.isInteger(g.alturaMm) || g.alturaMm <= 0) throw new KernelError('BAD_RAILING', `Guarda-corpo ${g.id}: altura tem de ser inteira e positiva`);
    if (typeof g.itemCode !== 'string' || typeof g.descricao !== 'string') throw new KernelError('BAD_RAILING', `Guarda-corpo ${g.id}: código/descrição têm de ser texto`);
    if (g.rotulo != null && (typeof g.rotulo !== 'string' || g.rotulo.length > MAX_ROTULO_DE_GUARDA_CORPO)) throw new KernelError('BAD_RAILING', `Guarda-corpo ${g.id}: rótulo maior que ${MAX_ROTULO_DE_GUARDA_CORPO} caracteres`);
  }

  // FASES DE REFORMA (E10.2): valor fora da lista é recusado; `NOVO` explícito é tolerado (o canônico o apaga).
  for (const p of [...model.walls, ...model.openings, ...(model.structures ?? []), ...(model.componentes ?? [])]) {
    if (p.fase !== undefined && !FASES_DE_REFORMA.includes(p.fase)) throw new KernelError('BAD_PHASE', `${p.id}: fase de reforma inválida ${String(p.fase)}`);
  }
  // ETAPAS DE OBRA (0.57.0): nome, ordem inteira, referências existentes e demolição depois do nascimento.
  const ordemDaEtapa = new Map<ObjectId, number>();
  for (const e of model.etapas ?? []) {
    if (typeof e.nome !== 'string' || e.nome.trim().length === 0 || e.nome.length > MAX_NOME_DE_ETAPA) throw new KernelError('BAD_STAGE', `Etapa ${e.id}: nome inválido`);
    if (!Number.isInteger(e.ordem)) throw new KernelError('BAD_STAGE', `Etapa ${e.id}: ordem tem de ser inteira`);
    ordemDaEtapa.set(e.id, e.ordem);
  }
  for (const p of [...model.walls, ...model.openings, ...(model.structures ?? []), ...(model.componentes ?? [])]) {
    if (p.etapaId != null && !ordemDaEtapa.has(p.etapaId)) throw new KernelError('BAD_STAGE', `${p.id}: etapa inexistente ${p.etapaId}`);
    if (p.demolidaEmEtapaId != null && !ordemDaEtapa.has(p.demolidaEmEtapaId)) throw new KernelError('BAD_STAGE', `${p.id}: etapa de demolição inexistente ${p.demolidaEmEtapaId}`);
    if (p.etapaId != null && p.demolidaEmEtapaId != null && (ordemDaEtapa.get(p.demolidaEmEtapaId) ?? 0) <= (ordemDaEtapa.get(p.etapaId) ?? 0)) throw new KernelError('BAD_STAGE', `${p.id}: a demolição tem de vir depois da etapa em que a peça nasce`);
  }

  // Eixos: comprimento não nulo, nome curto, coordenadas inteiras.
  const idsDeEixo = new Set<ObjectId>();
  for (const e of model.eixos ?? []) {
    if (idsDeEixo.has(e.id)) throw new KernelError('DUPLICATE_ID', `Eixo duplicado: ${e.id}`);
    idsDeEixo.add(e.id);
    if (e.a.x === e.b.x && e.a.y === e.b.y) throw new KernelError('DEGENERATE_AXIS', `Eixo ${e.id} tem comprimento zero`);
    if (typeof e.nome !== 'string' || e.nome.length > MAX_NOME_DE_EIXO || e.nome !== e.nome.trim()) {
      throw new KernelError('BAD_AXIS_NAME', `Eixo ${e.id}: nome inválido "${e.nome}"`);
    }
    assertIntegerMm(e.a.x, `${e.id}.a.x`);
    assertIntegerMm(e.a.y, `${e.id}.a.y`);
    assertIntegerMm(e.b.x, `${e.id}.b.x`);
    assertIntegerMm(e.b.y, `${e.id}.b.y`);
  }

  const idsDeCorte = new Set<ObjectId>();
  for (const c of model.sections ?? []) {
    if (idsDeCorte.has(c.id)) {
      throw new KernelError('DUPLICATE_ID', `Corte duplicado: ${c.id}`);
    }
    idsDeCorte.add(c.id);

    if (c.a.x === c.b.x && c.a.y === c.b.y) {
      throw new KernelError('DEGENERATE_SECTION', `Corte ${c.id} tem comprimento zero`);
    }
    for (const [ponta, p] of [
      ['a', c.a],
      ['b', c.b],
    ] as const) {
      assertIntegerMm(p.x, `${c.id}.${ponta}.x`);
      assertIntegerMm(p.y, `${c.id}.${ponta}.y`);
    }

    if (c.olharPara !== 'ESQUERDA' && c.olharPara !== 'DIREITA') {
      throw new KernelError(
        'BAD_SECTION_SIDE',
        `Corte ${c.id} olha para "${c.olharPara}" — só ESQUERDA ou DIREITA`,
      );
    }
  }


  // ── Escada e rampa ───────────────────────────────────────────────────────
  //
  // As travas param o que produziria DESENHO PLAUSÍVEL E ERRADO, e nada além
  // disso. Percurso de um ponto só não define direção nenhuma; largura não
  // positiva desenha uma escada de espessura zero que o 3D some e o
  // quantitativo aceita com 0,00 m²; alvo de espelho zero faz a contagem de
  // degraus dividir por zero e sair infinita.
  //
  // ⚠️ O que NÃO está aqui é proposital: Blondel (2·espelho + piso entre 630 e
  // 650 mm) e o espelho de 160–180 mm da NBR 9050 são AVISO no painel, não
  // recusa. Uma escada fora dessa faixa é ruim, não é indesenhável — e recusar
  // travaria o usuário no meio do traçado, quando o percurso ainda está curto
  // porque ele ainda está desenhando. É a mesma escolha das pontas soltas.
  const idsDeEscada = new Set<ObjectId>();
  for (const e of model.stairs ?? []) {
    if (idsDeEscada.has(e.id)) {
      throw new KernelError('DUPLICATE_ID', `Escada duplicada: ${e.id}`);
    }
    idsDeEscada.add(e.id);

    if (e.pontos.length < 2) {
      throw new KernelError(
        'BAD_STAIR_POINTS',
        `${e.tipo === 'RAMPA' ? 'Rampa' : 'Escada'} ${e.id} tem ${e.pontos.length} vértice(s); um percurso exige pelo menos 2`,
      );
    }
    e.pontos.forEach((p, i) => {
      assertIntegerMm(p.x, `${e.id}.pontos[${i}].x`);
      assertIntegerMm(p.y, `${e.id}.pontos[${i}].y`);
    });

    // Comprimento zero = todos os vértices no mesmo lugar. Não há por onde
    // subir, e o desenho sairia como um retângulo parado no chão.
    let comprimento = 0;
    for (let i = 0; i + 1 < e.pontos.length; i++) {
      comprimento += Math.hypot(
        e.pontos[i + 1].x - e.pontos[i].x,
        e.pontos[i + 1].y - e.pontos[i].y,
      );
    }
    if (comprimento <= 0) {
      throw new KernelError(
        'DEGENERATE_STAIR',
        `${e.tipo === 'RAMPA' ? 'Rampa' : 'Escada'} ${e.id} tem percurso de comprimento zero`,
      );
    }

    if (e.larguraMm <= 0) {
      throw new KernelError('BAD_STAIR_WIDTH', `Largura não positiva em ${e.id}`);
    }
    assertIntegerMm(e.larguraMm, `${e.id}.larguraMm`);

    if (!Number.isFinite(e.alvoEspelhoMm) || e.alvoEspelhoMm <= 0 || e.alvoEspelhoMm > 1000) {
      throw new KernelError(
        'BAD_STAIR_RISER',
        `Alvo de espelho de ${e.alvoEspelhoMm} mm em ${e.id} — o campo é o espelho de UM degrau, em milímetro`,
      );
    }
    assertIntegerMm(e.alvoEspelhoMm, `${e.id}.alvoEspelhoMm`);

    if (e.tipo !== 'ESCADA' && e.tipo !== 'RAMPA') {
      throw new KernelError('BAD_STAIR_KIND', `Tipo "${e.tipo}" em ${e.id} — só ESCADA ou RAMPA`);
    }

    if (!idsDeNivel.has(e.levelId)) {
      throw new KernelError('LEVEL_NOT_FOUND', `Escada ${e.id} num nível inexistente: ${e.levelId}`);
    }
  }

  // ── INSTALAÇÕES ───────────────────────────────────────────────────────────
  //
  // ⚠️ A cota NÃO é validada por faixa, e é de propósito: ela pode ser negativa
  // (esgoto enterrado sai abaixo do piso) e pode passar do pé-direito (o trecho
  // que atravessa a laje para o pavimento de cima). Um teto aqui recusaria
  // desenho correto — a checagem que faz sentido é o comprimento.
  const idsDeTrecho = new Set<ObjectId>();
  for (const t of model.trechos ?? []) {
    if (idsDeTrecho.has(t.id)) {
      throw new KernelError('DUPLICATE_ID', `Trecho duplicado: ${t.id}`);
    }
    idsDeTrecho.add(t.id);

    assertIntegerMm(t.a.x, `${t.id}.a.x`);
    assertIntegerMm(t.a.y, `${t.id}.a.y`);
    assertIntegerMm(t.b.x, `${t.id}.b.x`);
    assertIntegerMm(t.b.y, `${t.id}.b.y`);
    assertIntegerMm(t.cotaAMm, `${t.id}.cotaAMm`);
    assertIntegerMm(t.cotaBMm, `${t.id}.cotaBMm`);

    // ⚠️ O comprimento é medido EM TRÊS DIMENSÕES. Conferir só a planta
    // aceitaria a PRUMADA como degenerada — e prumada é o trecho mais comum de
    // uma instalação, o que sobe pela parede.
    if (t.a.x === t.b.x && t.a.y === t.b.y && t.cotaAMm === t.cotaBMm) {
      throw new KernelError(
        'DEGENERATE_RUN',
        `Trecho ${t.id} tem comprimento zero — as duas pontas estão no mesmo lugar e na mesma cota`,
      );
    }

    if (!Number.isFinite(t.bitolaMm) || t.bitolaMm <= 0) {
      throw new KernelError('BAD_RUN_GAUGE', `Bitola não positiva em ${t.id}`);
    }
    assertIntegerMm(t.bitolaMm, `${t.id}.bitolaMm`);

    if (!DISCIPLINAS.includes(t.disciplina)) {
      throw new KernelError('BAD_DISCIPLINE', `Disciplina "${t.disciplina}" em ${t.id}`);
    }

    if (!idsDeNivel.has(t.levelId)) {
      throw new KernelError('LEVEL_NOT_FOUND', `Trecho ${t.id} num nível inexistente: ${t.levelId}`);
    }

    const circuitosDoTrechoAqui = t.circuitoIds ?? [];
    if (circuitosDoTrechoAqui.length > 0) {
      if (t.disciplina !== 'ELETRICA') {
        throw new KernelError(
          'BAD_RUN_CIRCUIT',
          `Trecho ${t.id} é ${t.disciplina} e não pode ter circuito`,
        );
      }
      if (new Set(circuitosDoTrechoAqui).size !== circuitosDoTrechoAqui.length) {
        throw new KernelError('BAD_RUN_CIRCUIT', `Trecho ${t.id} repete circuito`);
      }
      for (const cid of circuitosDoTrechoAqui) {
        if (!circuitosDoModelo.has(cid)) {
          throw new KernelError(
            'CIRCUIT_NOT_FOUND',
            `Trecho ${t.id} aponta para um circuito inexistente: ${cid}`,
          );
        }
      }
    }
    if (t.condutores != null && (!Number.isInteger(t.condutores) || t.condutores < 1)) {
      // ⚠️ Zero condutores é um eletroduto vazio, que não alimenta nada e ainda
      // assim sairia desenhado como se alimentasse.
      throw new KernelError('BAD_CONDUCTORS', `Condutores inválidos em ${t.id}: ${t.condutores}`);
    }
    if (t.material != null) {
      // Material é de CANO de água: eletroduto, esgoto e duto têm outra conversa.
      if (!(MATERIAIS_DA_DISCIPLINA[t.disciplina] ?? []).includes(t.material)) {
        throw new KernelError('BAD_PIPE_MATERIAL', `Material inválido em ${t.id}: ${t.material} (${t.disciplina})`);
      }
    }
    // CALHA (0.67.0): só pluvial; a retangular tem altura inteira positiva e a meia-cana não tem.
    if (t.secaoCalha != null) {
      if (!(SECOES_DE_CALHA as readonly string[]).includes(t.secaoCalha) || t.disciplina !== 'PLUVIAL') {
        throw new KernelError('BAD_GUTTER', `Calha inválida em ${t.id}: ${t.secaoCalha} (${t.disciplina})`);
      }
    }
    const querAltura = t.secaoCalha === 'RETANGULAR';
    if (querAltura ? !(Number.isInteger(t.alturaCalhaMm) && (t.alturaCalhaMm as number) > 0) : t.alturaCalhaMm != null) {
      throw new KernelError('BAD_GUTTER', `Altura da calha inválida em ${t.id}: ${String(t.alturaCalhaMm)} (${t.secaoCalha ?? 'tubo'})`);
    }
  }

  const idsDeTerminal = new Set<ObjectId>();
  for (const t of model.terminais ?? []) {
    if (idsDeTerminal.has(t.id)) {
      throw new KernelError('DUPLICATE_ID', `Terminal duplicado: ${t.id}`);
    }
    idsDeTerminal.add(t.id);

    assertIntegerMm(t.at.x, `${t.id}.at.x`);
    assertIntegerMm(t.at.y, `${t.id}.at.y`);
    assertIntegerMm(t.cotaMm, `${t.id}.cotaMm`);

    if (!DISCIPLINAS.includes(t.disciplina)) {
      throw new KernelError('BAD_DISCIPLINE', `Disciplina "${t.disciplina}" em ${t.id}`);
    }

    // O tipo é texto livre, mas não pode ser VAZIO: um terminal sem tipo é um
    // ponto no desenho que ninguém sabe comprar.
    if (!t.tipo || !t.tipo.trim()) {
      throw new KernelError('BAD_TERMINAL_KIND', `Terminal ${t.id} sem tipo`);
    }

    if (!idsDeNivel.has(t.levelId)) {
      throw new KernelError(
        'LEVEL_NOT_FOUND',
        `Terminal ${t.id} num nível inexistente: ${t.levelId}`,
      );
    }

    // ⚠️ O circuito tem de EXISTIR. Um ponto apontando para circuito apagado
    // não some da tela: ele fica alimentado por nada, e some do quadro de
    // cargas — a soma sai menor sem ninguém saber por quê.
    if (t.circuitoId && !circuitosDoModelo.has(t.circuitoId)) {
      throw new KernelError(
        'CIRCUIT_NOT_FOUND',
        `Terminal ${t.id} aponta para um circuito inexistente: ${t.circuitoId}`,
      );
    }
    // E4.3: o vínculo com o quadro (entrada/medidor) exige o quadro e o tipo certo.
    if (t.quadroId) {
      if (!quadrosDoModelo.has(t.quadroId)) throw new KernelError('BOARD_NOT_FOUND', `Terminal ${t.id} aponta para um quadro inexistente: ${t.quadroId}`);
      if (t.tipoEletrico !== 'ENTRADA_SERVICO' && t.tipoEletrico !== 'MEDIDOR') throw new KernelError('BAD_TERMINAL_KIND', `Terminal ${t.id} (${t.tipoEletrico ?? 'sem tipo'}) não se liga a quadro — só entrada de serviço e medidor`);
    }
    // E4.4: só o MEDIDOR (e, 0.108.0, o HIDRÔMETRO) mede uma unidade — e ela existe.
    if (t.unidadeId) {
      if (t.tipoEletrico !== 'MEDIDOR' && t.tipoHidraulico !== 'HIDROMETRO') throw new KernelError('BAD_TERMINAL_KIND', `Terminal ${t.id} (${t.tipoEletrico ?? t.tipoHidraulico ?? 'sem tipo'}) não mede unidade — só o medidor e o hidrômetro`);
      if (!unidadesDoModelo.has(t.unidadeId)) throw new KernelError('BAD_UNIT', `Terminal ${t.id} aponta para unidade inexistente: ${t.unidadeId}`);
    }
    // 0.107.0: o pavimento da unidade medida só com a unidade, e ele existe.
    if (t.unidadeLevelId) {
      if (!t.unidadeId) throw new KernelError('BAD_UNIT', `Terminal ${t.id} tem o pavimento da unidade sem a unidade`);
      if (!idsDeNivel.has(t.unidadeLevelId)) throw new KernelError('LEVEL_NOT_FOUND', `Terminal ${t.id} aponta para um pavimento inexistente: ${t.unidadeLevelId}`);
    }
    if (t.potenciaW != null && (!Number.isFinite(t.potenciaW) || t.potenciaW < 0)) {
      throw new KernelError('BAD_POWER', `Potência inválida em ${t.id}: ${t.potenciaW}`);
    }
    conferirMedidas(t, `Terminal ${t.id}`);
    if (t.interruptor != null) {
      if (!(TIPOS_DE_INTERRUPTOR as readonly string[]).includes(t.interruptor)) {
        throw new KernelError('BAD_SWITCH_KIND', `Variante de interruptor inválida em ${t.id}: ${t.interruptor}`);
      }
      if (t.tipoEletrico !== 'INTERRUPTOR') {
        throw new KernelError('BAD_SWITCH_KIND', `Variante de interruptor num ponto que não é interruptor: ${t.id}`);
      }
    }
    if (t.comando != null && t.comando.length > 4) {
      // Uma LETRA, não um texto: ela é escrita ao lado do símbolo, num espaço
      // do tamanho de um caractere. Quatro já é folga.
      throw new KernelError('BAD_COMMAND', `Comando muito longo em ${t.id}: "${t.comando}"`);
    }
    if (t.comandoGlobal && !t.comando?.trim()) {
      throw new KernelError('BAD_COMMAND', `Comando global sem letra em ${t.id}`);
    }
    if (t.tipoEletrico != null) {
      if (t.disciplina !== 'ELETRICA') {
        throw new KernelError(
          'BAD_POINT_KIND',
          `Terminal ${t.id} é ${t.disciplina} e não pode ter tipo elétrico`,
        );
      }
      if (!(TIPOS_DE_PONTO_ELETRICO as readonly string[]).includes(t.tipoEletrico)) {
        throw new KernelError(
          'BAD_POINT_KIND',
          `Tipo elétrico inválido em ${t.id}: ${t.tipoEletrico}`,
        );
      }
    }
    // O tipo HIDRÁULICO só nas disciplinas que o admitem — um chuveiro de
    // esgoto existe, um vaso sanitário de água quente não.
    if (t.tipoHidraulico != null) {
      const admitidas = DISCIPLINAS_DO_PONTO_HIDRAULICO[t.tipoHidraulico];
      if (!admitidas) {
        throw new KernelError('BAD_POINT_KIND', `Tipo hidráulico inválido em ${t.id}: ${t.tipoHidraulico}`);
      }
      if (!admitidas.includes(t.disciplina)) {
        throw new KernelError(
          'BAD_POINT_KIND',
          `Terminal ${t.id} é ${t.disciplina} e não pode ser ${t.tipoHidraulico}`,
        );
      }
    }
    // Volume só no reservatório, e em litros inteiros positivos.
    if (t.volumeL != null) {
      if (t.tipoHidraulico !== 'RESERVATORIO') {
        throw new KernelError('BAD_VOLUME', `Terminal ${t.id} não é reservatório e não pode ter volume`);
      }
      if (!Number.isInteger(t.volumeL) || t.volumeL <= 0) {
        throw new KernelError('BAD_VOLUME', `Volume inválido em ${t.id}: ${t.volumeL}`);
      }
    }
    // Papel e forma (E4.2): só no reservatório, e só do vocabulário.
    if (t.papelReservatorio != null || t.formaReservatorio != null) {
      if (t.tipoHidraulico !== 'RESERVATORIO') {
        throw new KernelError('BAD_RESERVOIR', `Terminal ${t.id} não é reservatório e não pode ter papel nem forma`);
      }
      if (t.papelReservatorio != null && !(PAPEIS_DO_RESERVATORIO as readonly string[]).includes(t.papelReservatorio)) {
        throw new KernelError('BAD_RESERVOIR', `Papel de reservatório inválido em ${t.id}: ${t.papelReservatorio}`);
      }
      if (t.formaReservatorio != null && !(FORMAS_DO_RESERVATORIO as readonly string[]).includes(t.formaReservatorio)) {
        throw new KernelError('BAD_RESERVOIR', `Forma de reservatório inválida em ${t.id}: ${t.formaReservatorio}`);
      }
    }
    // Bomba (incêndio E4.1): curva e NPSH só nas bombas de incêndio; principal só na jockey.
    if (t.curvaBomba != null || t.npshrMm != null) {
      if (t.tipoHidraulico !== 'BOMBA_INCENDIO' && t.tipoHidraulico !== 'BOMBA_JOCKEY') {
        throw new KernelError('BAD_PUMP', `Terminal ${t.id} não é bomba de incêndio e não pode ter curva nem NPSH`);
      }
      if (t.npshrMm != null && (!Number.isInteger(t.npshrMm) || t.npshrMm <= 0)) {
        throw new KernelError('BAD_PUMP', `NPSH requerido inválido em ${t.id}: ${t.npshrMm}`);
      }
      if (t.curvaBomba != null) {
        const c = t.curvaBomba;
        if (!Array.isArray(c) || c.length < PONTOS_MINIMOS_DA_CURVA) {
          throw new KernelError('BAD_PUMP', `A curva da bomba ${t.id} precisa de ${PONTOS_MINIMOS_DA_CURVA} pontos ou mais`);
        }
        for (let i = 0; i < c.length; i++) {
          const p = c[i];
          if (!Number.isInteger(p.vazaoLmin) || p.vazaoLmin < 0 || !Number.isInteger(p.alturaMm) || p.alturaMm <= 0) {
            throw new KernelError('BAD_PUMP', `Ponto ${i + 1} da curva da bomba ${t.id} inválido`);
          }
          if (i > 0 && (p.vazaoLmin <= c[i - 1].vazaoLmin || p.alturaMm > c[i - 1].alturaMm)) {
            throw new KernelError('BAD_PUMP', `A curva da bomba ${t.id} tem de ter vazão crescente e altura que não sobe (ponto ${i + 1})`);
          }
        }
      }
    }
    if (t.bombaPrincipalId != null) {
      if (t.tipoHidraulico !== 'BOMBA_JOCKEY') {
        throw new KernelError('BAD_PUMP', `Só a bomba jockey tem bomba principal (${t.id})`);
      }
      const p = (model.terminais ?? []).find((x) => x.id === t.bombaPrincipalId);
      if (!p || p.tipoHidraulico !== 'BOMBA_INCENDIO') {
        throw new KernelError('BAD_PUMP', `A principal da jockey ${t.id} não é uma bomba de incêndio`);
      }
    }
    // RTI (incêndio E3.2): só na caixa de água fria, inteira, positiva e dentro do volume.
    if (t.volumeRtiL != null) {
      if (t.tipoHidraulico !== 'RESERVATORIO' || t.disciplina !== 'AGUA_FRIA') {
        throw new KernelError('BAD_RTI', `Terminal ${t.id} não é caixa de água fria e não pode ter reserva de incêndio`);
      }
      if (!Number.isInteger(t.volumeRtiL) || t.volumeRtiL <= 0 || (t.volumeL != null && t.volumeRtiL > t.volumeL)) {
        throw new KernelError('BAD_RTI', `Reserva de incêndio inválida em ${t.id}: ${t.volumeRtiL} L`);
      }
    }
    // Sprinkler (incêndio E1.1): K e posição só no sprinkler, e só do vocabulário.
    if (t.fatorK != null || t.posicaoSprinkler != null) {
      if (t.tipoHidraulico !== 'SPRINKLER') {
        throw new KernelError('BAD_SPRINKLER', `Terminal ${t.id} não é sprinkler e não pode ter fator K nem posição`);
      }
      if (t.fatorK != null && (!Number.isInteger(t.fatorK) || t.fatorK <= 0 || t.fatorK > FATOR_K_MAXIMO)) {
        throw new KernelError('BAD_SPRINKLER', `Fator K inválido em ${t.id}: ${t.fatorK}`);
      }
      if (t.posicaoSprinkler != null && !(POSICOES_DO_SPRINKLER as readonly string[]).includes(t.posicaoSprinkler)) {
        throw new KernelError('BAD_SPRINKLER', `Posição de sprinkler inválida em ${t.id}: ${t.posicaoSprinkler}`);
      }
    }
    // Laço de alarme (incêndio E7.4): a central só em detector, acionador e avisador, e tem de ser uma central.
    if (t.centralAlarmeId != null) {
      if (!t.tipoHidraulico || !TIPOS_DO_LACO_DE_ALARME.includes(t.tipoHidraulico)) throw new KernelError('BAD_ALARM_LOOP', `Terminal ${t.id} não entra em laço de alarme`);
      const c = (model.terminais ?? []).find((x) => x.id === t.centralAlarmeId);
      if (!c || c.tipoHidraulico !== 'CENTRAL_ALARME') throw new KernelError('BAD_ALARM_LOOP', `A central do laço de ${t.id} não é uma central de alarme`);
    }
    // Luminária de emergência (incêndio E7.3): autonomia só nela, inteira entre 1 e 600 min.
    if (t.autonomiaMin != null) {
      if (t.tipoHidraulico !== 'LUMINARIA_EMERGENCIA') throw new KernelError('BAD_EMERGENCY_LIGHT', `Terminal ${t.id} não é luminária de emergência e não pode ter autonomia`);
      if (!Number.isInteger(t.autonomiaMin) || t.autonomiaMin < 1 || t.autonomiaMin > 600) throw new KernelError('BAD_EMERGENCY_LIGHT', `Autonomia inválida em ${t.id}: ${t.autonomiaMin}`);
    }
    // Placa (incêndio E7.2): código e alvo só na placa; o alvo é um terminal de incêndio que não é placa.
    if (t.codigoPlaca != null || t.alvoId != null) {
      if (t.tipoHidraulico !== 'PLACA') throw new KernelError('BAD_SIGN', `Terminal ${t.id} não é placa e não pode ter código nem alvo`);
      if (t.codigoPlaca != null && !PADRAO_DO_CODIGO_DE_PLACA.test(t.codigoPlaca)) throw new KernelError('BAD_SIGN', `Código de placa inválido em ${t.id}: ${t.codigoPlaca}`);
      if (t.alvoId != null) {
        const alvo = (model.terminais ?? []).find((x) => x.id === t.alvoId);
        if (!alvo || alvo.disciplina !== 'INCENDIO' || alvo.tipoHidraulico === 'PLACA') throw new KernelError('BAD_SIGN', `O alvo da placa ${t.id} não é um equipamento de incêndio`);
      }
    }
    // Extintor (incêndio E7.1): agente, carga e capacidade só no extintor, e só válidos.
    if (t.agenteExtintor != null || t.cargaExtintorKg != null || t.capacidadeExtintora != null) {
      if (t.tipoHidraulico !== 'EXTINTOR') throw new KernelError('BAD_EXTINGUISHER', `Terminal ${t.id} não é extintor e não pode ter agente, carga nem capacidade`);
      if (t.agenteExtintor != null && !(AGENTES_EXTINTORES as readonly string[]).includes(t.agenteExtintor)) throw new KernelError('BAD_EXTINGUISHER', `Agente inválido em ${t.id}: ${t.agenteExtintor}`);
      if (t.cargaExtintorKg != null && (!Number.isFinite(t.cargaExtintorKg) || t.cargaExtintorKg <= 0 || t.cargaExtintorKg > 200)) throw new KernelError('BAD_EXTINGUISHER', `Carga inválida em ${t.id}: ${t.cargaExtintorKg}`);
      if (t.capacidadeExtintora != null && !capacidadeExtintoraValida(t.capacidadeExtintora)) throw new KernelError('BAD_EXTINGUISHER', `Capacidade extintora inválida em ${t.id}: ${t.capacidadeExtintora}`);
    }
  }

  // ── QUADROS E CIRCUITOS ───────────────────────────────────────────────────
  const idsDeQuadro = new Set<ObjectId>();
  const idsDeDR = new Set<ObjectId>();
  for (const q of model.quadros ?? []) {
    if (idsDeQuadro.has(q.id)) throw new KernelError('DUPLICATE_ID', `Quadro duplicado: ${q.id}`);
    idsDeQuadro.add(q.id);
    assertIntegerMm(q.at.x, `${q.id}.at.x`);
    assertIntegerMm(q.at.y, `${q.id}.at.y`);
    assertIntegerMm(q.cotaMm, `${q.id}.cotaMm`);
    if (!q.nome || !q.nome.trim()) {
      throw new KernelError('BAD_BOARD_NAME', `Quadro ${q.id} sem nome`);
    }
    if (!idsDeNivel.has(q.levelId)) {
      throw new KernelError('LEVEL_NOT_FOUND', `Quadro ${q.id} num nível inexistente: ${q.levelId}`);
    }
    conferirMedidas(q, `Quadro ${q.id}`);
    if (q.ligacao != null && !(LIGACOES_DO_CIRCUITO as readonly string[]).includes(q.ligacao)) {
      throw new KernelError('BAD_BOARD_LINK', `Ligação inválida no quadro ${q.id}: ${q.ligacao}`);
    }
    if (q.tensaoV != null && (!Number.isFinite(q.tensaoV) || q.tensaoV <= 0)) {
      throw new KernelError('BAD_BOARD_VALUE', `tensaoV inválida no quadro ${q.id}: ${q.tensaoV}`);
    }
    if (q.alimentadorM != null && (!Number.isFinite(q.alimentadorM) || q.alimentadorM < 0)) {
      throw new KernelError('BAD_BOARD_VALUE', `alimentadorM inválido no quadro ${q.id}: ${q.alimentadorM}`);
    }
    // Hierarquia (E4.1): tipo do catálogo; pai existe, não é ele mesmo e não fecha ciclo.
    if (q.tipo != null && !(TIPOS_DE_QUADRO as readonly string[]).includes(q.tipo)) throw new KernelError('BAD_BOARD_VALUE', `tipo inválido no quadro ${q.id}: ${q.tipo}`);
    if (q.quadroPaiId != null) {
      if (q.quadroPaiId === q.id) throw new KernelError('BAD_BOARD_VALUE', `Quadro ${q.id} alimentado por ele mesmo`);
      if (!(model.quadros ?? []).some((x) => x.id === q.quadroPaiId)) throw new KernelError('BOARD_NOT_FOUND', `Quadro ${q.id} alimentado por quadro inexistente: ${q.quadroPaiId}`);
      const vistos = new Set<ObjectId>([q.id]);
      let atual: ObjectId | null = q.quadroPaiId;
      while (atual) {
        if (vistos.has(atual)) throw new KernelError('BAD_BOARD_VALUE', `Ciclo de alimentação entre quadros passando por ${q.id}`);
        vistos.add(atual);
        atual = (model.quadros ?? []).find((x) => x.id === atual)?.quadroPaiId ?? null;
      }
    }
    // Uso coletivo (E4.4): a unidade do quadro existe.
    if (q.unidadeId && !(model.unidades ?? []).some((u) => u.id === q.unidadeId)) throw new KernelError('BAD_UNIT', `Quadro ${q.id} aponta para unidade inexistente: ${q.unidadeId}`);
    // Icn (E3.3): finita e positiva quando declarada.
    if (q.icnKa != null && (!Number.isFinite(q.icnKa) || q.icnKa <= 0)) throw new KernelError('BAD_BOARD_VALUE', `icnKa inválida no quadro ${q.id}: ${q.icnKa}`);
    // DPS (E3.2): classe do catálogo, números finitos e positivos quando declarados.
    if (q.dps) {
      if (!(CLASSES_DE_DPS as readonly string[]).includes(q.dps.classe)) throw new KernelError('BAD_BOARD_VALUE', `classe de DPS inválida no quadro ${q.id}: ${q.dps.classe}`);
      for (const [k, v] of [['upKv', q.dps.upKv], ['inKa', q.dps.inKa], ['disjuntorDesconexaoA', q.dps.disjuntorDesconexaoA]] as const) {
        if (v != null && (!Number.isFinite(v) || v <= 0)) throw new KernelError('BAD_BOARD_VALUE', `${k} inválido no DPS do quadro ${q.id}: ${v}`);
      }
    }
    // DRs (E3.1): id único, valores do catálogo, circuitos DESTE quadro, geral sem lista.
    for (const d of q.drs ?? []) {
      if (idsDeQuadro.has(d.id) || idsDeDR.has(d.id)) throw new KernelError('DUPLICATE_ID', `DR duplicado: ${d.id}`);
      idsDeDR.add(d.id);
      if (d.inA != null && (!Number.isFinite(d.inA) || d.inA <= 0)) throw new KernelError('BAD_BOARD_VALUE', `In inválido no DR ${d.id}: ${d.inA}`);
      if (!(CORRENTES_DIFERENCIAIS_MA as readonly number[]).includes(d.idnMa)) throw new KernelError('BAD_BOARD_VALUE', `IΔn inválida no DR ${d.id}: ${d.idnMa}`);
      if (d.polos != null && !(POLOS_DO_DR as readonly number[]).includes(d.polos)) throw new KernelError('BAD_BOARD_VALUE', `polos inválidos no DR ${d.id}: ${d.polos}`);
      if (d.geral && d.circuitoIds.length > 0) throw new KernelError('BAD_BOARD_VALUE', `DR geral ${d.id} não lista circuitos`);
      if (new Set(d.circuitoIds).size !== d.circuitoIds.length) throw new KernelError('BAD_BOARD_VALUE', `DR ${d.id} repete circuito`);
      for (const cid of d.circuitoIds) {
        const c = circuitoPorId.get(cid);
        if (!c) throw new KernelError('CIRCUIT_NOT_FOUND', `DR ${d.id} cita circuito inexistente: ${cid}`);
        if (c.quadroId !== q.id) throw new KernelError('BAD_BOARD_VALUE', `DR ${d.id} do quadro ${q.id} cita circuito ${cid} de outro quadro`);
      }
    }
  }

  const idsDeCircuito = new Set<ObjectId>();
  for (const c of model.circuitos ?? []) {
    if (idsDeCircuito.has(c.id)) {
      throw new KernelError('DUPLICATE_ID', `Circuito duplicado: ${c.id}`);
    }
    idsDeCircuito.add(c.id);
    if (!c.nome || !c.nome.trim()) {
      throw new KernelError('BAD_CIRCUIT_NAME', `Circuito ${c.id} sem nome`);
    }
    // ⚠️ Circuito ÓRFÃO não existe: ele é o que um disjuntor DE UM QUADRO
    // protege. Sem quadro, não há disjuntor, e o "circuito" é uma etiqueta solta
    // que apareceria no quadro de cargas de ninguém.
    if (!quadrosDoModelo.has(c.quadroId)) {
      throw new KernelError(
        'BOARD_NOT_FOUND',
        `Circuito ${c.id} num quadro inexistente: ${c.quadroId}`,
      );
    }
    for (const [campo, v] of [
      ['tensaoV', c.tensaoV],
      ['disjuntorA', c.disjuntorA],
      ['secaoMm2', c.secaoMm2],
    ] as const) {
      if (v != null && (!Number.isFinite(v) || v <= 0)) {
        throw new KernelError('BAD_CIRCUIT_VALUE', `${campo} inválido em ${c.id}: ${v}`);
      }
    }
    if (c.ligacao != null && !(LIGACOES_DO_CIRCUITO as readonly string[]).includes(c.ligacao)) {
      throw new KernelError('BAD_CIRCUIT_LINK', `Ligação inválida em ${c.id}: ${c.ligacao}`);
    }
    if (c.fase != null && !(FASES_DO_CIRCUITO as readonly string[]).includes(c.fase)) {
      throw new KernelError('BAD_CIRCUIT_PHASE', `Fase inválida em ${c.id}: ${c.fase}`);
    }
    if (c.curva != null && !(CURVAS_DO_DISJUNTOR as readonly string[]).includes(c.curva)) {
      throw new KernelError('BAD_CIRCUIT_VALUE', `Curva inválida em ${c.id}: ${c.curva}`);
    }
  }

  // Área da escritura, quando informada. Inteira porque é mm², e positiva porque
  // lote de área zero não existe em matrícula nenhuma. Sem o teto de
  // `assertIntegerMm`: aquele limite é de COORDENADA, e uma área o ultrapassa
  // por construção.
  const areaEscritura = model.areaEscrituraMm2;
  if (areaEscritura !== null && areaEscritura !== undefined) {
    if (!Number.isSafeInteger(areaEscritura) || areaEscritura <= 0) {
      throw new KernelError(
        'BAD_AREA_ESCRITURA',
        `Área de escritura deve ser mm² inteiro positivo; recebido ${areaEscritura}`,
      );
    }
  }
}
