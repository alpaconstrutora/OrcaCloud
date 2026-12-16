/**
 * TIPOS DE ELEMENTO — tipo × instância para estrutura, ponto de instalação,
 * escada e telhado (18/09/2026, roadmap E1.1: *"Tipo × instância — P0"*).
 *
 * ─── A DECISÃO QUE JÁ EXISTIA, GENERALIZADA ─────────────────────────────────
 *
 * Parede (`CamadaParede`) e esquadria (`Esquadria`) decidiram, e o kernel
 * documenta nos dois cabeçalhos: o tipo é MOLDE no catálogo da organização, a
 * peça carrega o VALOR COPIADO no payload canônico, e "duas peças são do mesmo
 * tipo" é uma pergunta de ASSINATURA — nunca um `tipoId` no snapshot, que
 * faria "o pilar P3 da revisão 2" mudar de seção quando alguém editasse o
 * catálogo hoje. Este módulo estende exatamente isso às outras famílias, sem
 * campo novo no kernel e sem bump: só define **quais propriedades de cada
 * família são "o tipo"**, como extraí-las de uma peça, como aplicá-las de volta
 * e como assiná-las.
 *
 * O que entra no tipo é o que se repete de peça para peça e não depende de onde
 * ela está: seção, altura, base, classificação, potência, cota, largura da
 * escada, inclinação do telhado. Posição, rotação, pavimento, rótulo e vínculo
 * (circuito, parede) ficam de fora — são da instância.
 */
import type {
  AcabamentosDoAmbiente,
  Agua,
  CamadaParede,
  Componente,
  Escada,
  GuardaCorpo,
  MateriaisDaPeca,
  MaterialDeGuardaCorpo,
  Muro,
  ParteDaEscada,
  ParteDoComponente,
  PecaDoGuardaCorpo,
  Rodape,
  Structural,
  Terminal,
  TipoDeGuardaCorpo,
  TipoDeMuro,
  TipoDePontoEletrico,
  TipoDePontoHidraulico,
  TipoDeVaga,
  Vaga,
} from './blueprintKernel';
import {
  CATALOGO_DE_COMPONENTES,
  clonarAcabamentos,
  ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM,
  PARTES_DA_ESCADA,
  PARTES_DO_COMPONENTE,
  temEscolhaDeAguaQuente,
  ROTULO_DO_MATERIAL_DE_GUARDA_CORPO,
  ROTULO_DO_TIPO_DE_GUARDA_CORPO,
  ROTULO_DO_TIPO_DE_MURO,
  ROTULO_DO_TIPO_DE_VAGA,
  nomeDoTipoEstrutural,
} from './blueprintKernel';
import { materiaisDasPartes } from './blueprintPartesDoComponente';

export type FamiliaDeTipo = 'ESTRUTURA' | 'TERMINAL' | 'ESCADA' | 'TELHADO' | 'COMPONENTE' | 'PISO' | 'FORRO' | 'GUARDA_CORPO' | 'MURO' | 'VAGA' | 'PAREDE' | 'REVESTIMENTO';

export const ROTULO_DA_FAMILIA_DE_TIPO: Record<FamiliaDeTipo, string> = {
  ESTRUTURA: 'estrutura',
  TERMINAL: 'ponto de instalação',
  ESCADA: 'escada / rampa',
  TELHADO: 'água de telhado',
  COMPONENTE: 'componente (mobiliário, louça…)',
  PISO: 'piso (camadas + rodapé)',
  FORRO: 'forro (camadas + rebaixo)',
  GUARDA_CORPO: 'guarda-corpo / corrimão',
  MURO: 'muro / grade',
  VAGA: 'vaga',
  PAREDE: 'parede (camadas)',
  REVESTIMENTO: 'revestimento de parede',
};

/**
 * COMPOSIÇÃO DA CAMADA (C3 de `docs/planos/2026-12-16-materiais-em-composicoes.md`, 16/12/2026): o "código de
 * classificação" da camada, como no tipo de parede do Revit — a composição de Engenharia › Composições (SINAPI ou base
 * própria) que o orçamento usa para a camada, e em que grandeza a Planta a mede. É do CADASTRO do modelo: a peça
 * desenhada não a tem (fica fora da assinatura) e o kernel nunca a vê.
 */
export type MedirCamadaEm = 'AREA' | 'VOLUME' | 'COMPRIMENTO';
export interface ComposicaoDaCamada {
  codigo: string;
  /** Cache de tela, como a `descricao` da camada. */
  descricao: string;
  /** A unidade da composição no catálogo (M2, M3, M…). */
  unidade: string;
  medirEm: MedirCamadaEm;
}

export interface PropriedadesDeEstrutura {
  familia: 'ESTRUTURA';
  kind: Structural['kind'];
  larguraMm: number;
  profundidadeMm: number;
  alturaMm: number;
  baseMm: number;
  circular: boolean;
  /** MODELOS DE COMPOSIÇÃO (13/12/2026): só na LAJE, de cima para baixo. Ausente = o modelo não declara. */
  camadas?: CamadaParede[];
  /** C3 de materiais-em-composicoes (16/12/2026): a composição de orçamento de cada camada, na ordem de `camadas`. */
  composicoesDasCamadas?: (ComposicaoDaCamada | null)[];
  /** O material da peça ("Concreto fck 30"): item de orçamento e descrição. Ausente = o de-para de sempre. */
  itemCode?: string;
  descricao?: string;
  /** VARIAÇÕES: os modelos de mesma família e mesmo `grupo` são as variações de um modelo. */
  grupo?: string;
}
export interface PropriedadesDeTerminal {
  familia: 'TERMINAL';
  disciplina: Terminal['disciplina'];
  tipo: string;
  cotaMm: number;
  tipoEletrico?: Terminal['tipoEletrico'];
  tipoHidraulico?: Terminal['tipoHidraulico'];
  potenciaW?: number | null;
  interruptor?: Terminal['interruptor'];
  larguraMm?: number | null;
  alturaMm?: number | null;
  profundidadeMm?: number | null;
  volumeL?: number | null;
  /**
   * Incêndio E1.4: o fator K e a posição do sprinkler. Só entram quando
   * DECLARADOS (undefined fora disso) — `null` entraria na assinatura e mudaria
   * a de todo tipo de ponto já salvo.
   */
  fatorK?: number;
  posicaoSprinkler?: Terminal['posicaoSprinkler'];
  /** Climatização E3.1: a capacidade (BTU/h) do equipamento — o tipo salvo é o modelo comercial. Só quando declarada. */
  capacidadeBtuH?: number;
  /**
   * Incêndio E4.1: a curva Q×H e o NPSH requerido da bomba — o CADASTRO DE
   * BOMBAS é o tipo salvo da organização (nome = fabricante e modelo). Só
   * quando declarados, pela mesma razão do K.
   */
  curvaBomba?: { vazaoLmin: number; alturaMm: number }[];
  npshrMm?: number;
}
export interface PropriedadesDeEscada {
  familia: 'ESCADA';
  tipo: Escada['tipo'];
  larguraMm: number;
  alvoEspelhoMm: number;
  /** Frente 3c, entrega 2: o código do material de cada parte (DEGRAU/ESPELHO). Ausente = nenhum. */
  materiais?: MateriaisDaPeca<ParteDaEscada>;
  /** VARIAÇÕES (frente 3c): os modelos de mesma família e mesmo `grupo` são as variações de um modelo. */
  grupo?: string;
}
export interface PropriedadesDeTelhado {
  familia: 'TELHADO';
  inclinacaoPct: number;
  baseMm: number;
  espessuraMm: number;
  /** MODELOS DE COMPOSIÇÃO (13/12/2026): a composição de cima para baixo; a soma é a espessura. */
  camadas?: CamadaParede[];
  /** C3 de materiais-em-composicoes (16/12/2026): a composição de orçamento de cada camada, na ordem de `camadas`. */
  composicoesDasCamadas?: (ComposicaoDaCamada | null)[];
  grupo?: string;
}
export interface PropriedadesDeComponente {
  familia: 'COMPONENTE';
  tipoId: Componente['tipoId'];
  familiaDoComponente: Componente['familia'];
  larguraMm: number;
  profundidadeMm: number;
  alturaMm: number;
  /** Frente 3c: a altura do piso (evaporadora, exaustor). Ausente = o modelo não declara — a peça fica com a dela. */
  cotaMm?: number;
  /** Frente 3c: o item de orçamento do modelo. */
  itemCode?: string;
  descricao?: string;
  /** Frente 3c: só com `tipoId: 'OUTRO'` — o ponto que a peça genérica pede. */
  ligaAoPonto?: TipoDePontoHidraulico;
  ligaAoPontoEletrico?: TipoDePontoEletrico;
  /** Frente 3c, entrega 2: o código do material de cada parte do tipo de base. Ausente = nenhum. */
  materiais?: MateriaisDaPeca<ParteDoComponente>;
  /** 12/12/2026 (kernel 0.123.0): só na banheira e no bidê — o modelo pede (ou não) água quente. Ausente = o padrão. */
  aguaQuente?: boolean;
  /** VARIAÇÕES (frente 3c): os modelos de mesma família e mesmo `grupo` são as variações de um modelo. */
  grupo?: string;
}
/**
 * PISO e FORRO (E7.2): a composição do ambiente como tipo da organização —
 * "porcelanato 10 mm sobre contrapiso 50 + rodapé 7 cm" salvo uma vez e
 * aplicado ambiente a ambiente. O rodapé anda com o piso (é o mesmo material
 * que sobe a parede); `null` = o tipo declara "sem rodapé"; ausente = pela
 * política. O forro leva o rebaixo, que é o que muda o pé-direito útil.
 */
export interface PropriedadesDePiso {
  familia: 'PISO';
  camadas: CamadaParede[];
  /** C3 de materiais-em-composicoes (16/12/2026): a composição de orçamento de cada camada, na ordem de `camadas`. */
  composicoesDasCamadas?: (ComposicaoDaCamada | null)[];
  rodape?: Rodape | null;
  grupo?: string;
}
export interface PropriedadesDeForro {
  familia: 'FORRO';
  camadas: CamadaParede[];
  /** C3 de materiais-em-composicoes (16/12/2026): a composição de orçamento de cada camada, na ordem de `camadas`. */
  composicoesDasCamadas?: (ComposicaoDaCamada | null)[];
  rebaixoMm: number;
  grupo?: string;
}
/**
 * MODELO DE PAREDE (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`): a "família de sistema"
 * do Revit — a composição em camadas da FACE EXTERNA para a INTERNA (bloco, chapisco, reboco…). Aplicar põe a face
 * externa do lado de fora do prédio (`camadasOrientadas`); a parede guarda o NOME em `modelo` (kernel 0.125.0).
 * `camadaQueVaria` (índice) é a camada cuja espessura muda de variação para variação (bloco 9/14/19 na mesma família).
 */
export type FuncaoDaParede = 'EXTERNA' | 'INTERNA' | 'FUNDACAO' | 'ARRIMO' | 'SHAFT';
export const FUNCOES_DA_PAREDE: readonly FuncaoDaParede[] = ['EXTERNA', 'INTERNA', 'FUNDACAO', 'ARRIMO', 'SHAFT'];
export const ROTULO_DA_FUNCAO_DA_PAREDE: Record<FuncaoDaParede, string> = {
  EXTERNA: 'Externa',
  INTERNA: 'Interna',
  FUNDACAO: 'Fundação',
  ARRIMO: 'Arrimo',
  SHAFT: 'Shaft',
};
export interface PropriedadesDeParede {
  familia: 'PAREDE';
  funcaoDaParede: FuncaoDaParede;
  camadas: CamadaParede[];
  /** C3 de materiais-em-composicoes (16/12/2026): a composição de orçamento de cada camada, na ordem de `camadas`. */
  composicoesDasCamadas?: (ComposicaoDaCamada | null)[];
  marca?: string;
  camadaQueVaria?: number;
  grupo?: string;
}
/**
 * MODELO DE REVESTIMENTO DE PAREDE (13/12/2026): o acabamento que o AMBIENTE declara (pintura, cerâmica até o teto,
 * barrado de 1,50) — da parede para fora. `alturaMm` null = até o forro/teto; número = barrado a partir do piso.
 */
export interface PropriedadesDeRevestimento {
  familia: 'REVESTIMENTO';
  camadas: CamadaParede[];
  /** C3 de materiais-em-composicoes (16/12/2026): a composição de orçamento de cada camada, na ordem de `camadas`. */
  composicoesDasCamadas?: (ComposicaoDaCamada | null)[];
  alturaMm: number | null;
  grupo?: string;
}
/**
 * GUARDA-CORPO, MURO e VAGA (Modelos de componentes, 09/12/2026): até aqui eram enums fixos; agora o modelo é tipo da
 * organização. O que entra é o que se repete de peça para peça — o percurso (pontos), os portões e o número da vaga
 * são da instância. O NOME do modelo vai para a peça em `modelo` (kernel 0.117.0), fora da assinatura.
 */
export interface PropriedadesDeGuardaCorpo {
  familia: 'GUARDA_CORPO';
  tipo: TipoDeGuardaCorpo;
  material: MaterialDeGuardaCorpo;
  alturaMm: number;
  espessuraMm: number;
  itemCode: string;
  descricao: string;
  /**
   * Guarda-corpo por peças (10/12/2026): a lista de peças do modelo. Aplicar o modelo a copia; modelo SEM lista não
   * apaga a da peça. Fica FORA da assinatura (`assinaturaDoTipo`): editar as peças de um guarda-corpo não o tira da
   * contagem de usos do modelo.
   */
  pecas?: PecaDoGuardaCorpo[];
  /** VARIAÇÕES (12/12/2026, editor comum): os modelos de mesma família e mesmo `grupo` são as variações de um modelo. */
  grupo?: string;
}
export interface PropriedadesDeMuro {
  familia: 'MURO';
  tipo: TipoDeMuro;
  alturaMm: number;
  espessuraMm: number;
  /** Só na mureta com grade. */
  alturaDaMuretaMm?: number;
  /** VARIAÇÕES (12/12/2026, editor comum): os modelos de mesma família e mesmo `grupo` são as variações de um modelo. */
  grupo?: string;
}
export interface PropriedadesDeVaga {
  familia: 'VAGA';
  tipo: TipoDeVaga;
  larguraMm: number;
  comprimentoMm: number;
  /** VARIAÇÕES (12/12/2026, editor comum): os modelos de mesma família e mesmo `grupo` são as variações de um modelo. */
  grupo?: string;
}
export type PropriedadesDoTipo =
  | PropriedadesDeEstrutura
  | PropriedadesDeTerminal
  | PropriedadesDeEscada
  | PropriedadesDeTelhado
  | PropriedadesDeComponente
  | PropriedadesDePiso
  | PropriedadesDeForro
  | PropriedadesDeGuardaCorpo
  | PropriedadesDeMuro
  | PropriedadesDeVaga
  | PropriedadesDeParede
  | PropriedadesDeRevestimento;

// ─── Extrair da instância ────────────────────────────────────────────────────

export function propriedadesDaEstrutura(s: Structural): PropriedadesDeEstrutura {
  return {
    familia: 'ESTRUTURA',
    kind: s.kind,
    larguraMm: s.larguraMm,
    profundidadeMm: s.profundidadeMm,
    alturaMm: s.alturaMm,
    baseMm: s.baseMm,
    circular: !!s.circular,
    ...(s.camadas?.length ? { camadas: s.camadas.map((c) => ({ ...c })) } : {}),
    ...(s.itemCode ? { itemCode: s.itemCode } : {}),
    ...(s.descricao ? { descricao: s.descricao } : {}),
  };
}
export function propriedadesDoTerminal(t: Terminal): PropriedadesDeTerminal {
  return {
    familia: 'TERMINAL',
    disciplina: t.disciplina,
    tipo: t.tipo,
    cotaMm: t.cotaMm,
    tipoEletrico: t.tipoEletrico ?? undefined,
    tipoHidraulico: t.tipoHidraulico ?? undefined,
    potenciaW: t.potenciaW ?? null,
    interruptor: t.interruptor ?? undefined,
    larguraMm: t.larguraMm ?? null,
    alturaMm: t.alturaMm ?? null,
    profundidadeMm: t.profundidadeMm ?? null,
    volumeL: t.volumeL ?? null,
    fatorK: t.fatorK ?? undefined,
    posicaoSprinkler: t.posicaoSprinkler ?? undefined,
    capacidadeBtuH: t.capacidadeBtuH ?? undefined,
    curvaBomba: t.curvaBomba ? t.curvaBomba.map((p) => ({ ...p })) : undefined,
    npshrMm: t.npshrMm ?? undefined,
  };
}
export function propriedadesDaEscada(e: Escada): PropriedadesDeEscada {
  return { familia: 'ESCADA', tipo: e.tipo, larguraMm: e.larguraMm, alvoEspelhoMm: e.alvoEspelhoMm, ...(e.materiais ? { materiais: { ...e.materiais } } : {}) };
}
export function propriedadesDoTelhado(a: Agua): PropriedadesDeTelhado {
  return { familia: 'TELHADO', inclinacaoPct: a.inclinacaoPct, baseMm: a.baseMm, espessuraMm: a.espessuraMm, ...(a.camadas?.length ? { camadas: a.camadas.map((c) => ({ ...c })) } : {}) };
}

// ─── Assinatura e rótulo ─────────────────────────────────────────────────────

/**
 * A assinatura é o JSON com as chaves em ordem fixa e `null`/`undefined`
 * normalizados — duas peças com as mesmas propriedades têm a mesma string, e é
 * isso que responde "quantas peças são deste tipo" sem id nenhum.
 */
export function assinaturaDoTipo(p: PropriedadesDoTipo): string {
  const plano = p as unknown as Record<string, unknown>;
  // Vazio (null/undefined) NÃO entra: o catálogo devolve JSON, que perde as
  // chaves undefined, e a assinatura de ida tem de ser a de volta.
  return Object.keys(plano)
    // `pecas` (guarda-corpo) fica fora: é detalhe do modelo, não o que diz "esta peça é deste modelo". `grupo` (3c) é
    // do cadastro — a peça não o tem.
    // `marca` e `camadaQueVaria` (paredes) também: são do cadastro. `composicoesDasCamadas` (C3, 16/12/2026) idem.
    .filter((k) => plano[k] !== undefined && k !== 'pecas' && k !== 'grupo' && k !== 'marca' && k !== 'camadaQueVaria' && k !== 'composicoesDasCamadas')
    .sort()
    // Composições (piso/forro) são arrays de objetos: `String()` daria
    // "[object Object]" e todo piso teria a mesma assinatura. JSON com as
    // chaves ordenadas é estável na ida e na volta do banco. `null` fica
    // explícito onde tem significado (rodapé "sem").
    .map((k) => `${k}=${plano[k] === null ? 'null' : typeof plano[k] === 'object' ? JSON.stringify(plano[k], (_c, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v as object).sort().reduce<Record<string, unknown>>((o, kk) => ((o[kk] = (v as Record<string, unknown>)[kk]), o), {}) : v)) : String(plano[k])}`)
    .join('|');
}

const m = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');
const cm = (mm: number) => String(Math.round(mm / 10));

/** O que o seletor mostra ao lado do nome — as medidas que distinguem o tipo. */
export function resumoDoTipo(p: PropriedadesDoTipo): string {
  switch (p.familia) {
    case 'ESTRUTURA':
      return p.circular
        ? `${nomeDoTipoEstrutural(p.kind)} Ø${cm(p.larguraMm)} · ${m(p.alturaMm)} m`
        : `${nomeDoTipoEstrutural(p.kind)} ${cm(p.larguraMm)}×${cm(p.profundidadeMm || p.alturaMm)} · ${m(p.alturaMm)} m`;
    case 'TERMINAL':
      return `${p.tipo}${p.potenciaW ? ` ${p.potenciaW} VA` : ''}${p.fatorK ? ` · K ${p.fatorK}` : ''}${p.capacidadeBtuH ? ` · ${p.capacidadeBtuH.toLocaleString('pt-BR')} BTU/h` : ''}${p.curvaBomba ? ` · curva ${p.curvaBomba.length} pontos` : ''} · ${cm(p.cotaMm)} cm`;
    case 'ESCADA':
      return `${p.tipo === 'RAMPA' ? 'Rampa' : 'Escada'} ${m(p.larguraMm)} m${p.tipo === 'ESCADA' ? ` · espelho ${p.alvoEspelhoMm} mm` : ''}`;
    case 'TELHADO':
      return `${p.inclinacaoPct} % · base ${m(p.baseMm)} m`;
    case 'COMPONENTE':
      return `${CATALOGO_DE_COMPONENTES[p.tipoId]?.rotulo ?? p.tipoId} ${cm(p.larguraMm)}×${cm(p.profundidadeMm)} · ${m(p.alturaMm)} m`;
    case 'PISO':
      return `${resumoDasCamadas(p.camadas)}${p.rodape === null ? ' · sem rodapé' : p.rodape ? ` · rodapé ${cm(p.rodape.alturaMm)} cm` : ''}`;
    case 'FORRO':
      return `${resumoDasCamadas(p.camadas)} · rebaixo ${cm(p.rebaixoMm)} cm`;
    case 'GUARDA_CORPO':
      return `${ROTULO_DO_TIPO_DE_GUARDA_CORPO[p.tipo]} · ${ROTULO_DO_MATERIAL_DE_GUARDA_CORPO[p.material]} · h ${m(p.alturaMm)} m`;
    case 'MURO':
      return `${ROTULO_DO_TIPO_DE_MURO[p.tipo]} · h ${m(p.alturaMm)} m · esp. ${cm(p.espessuraMm)} cm${p.alturaDaMuretaMm ? ` · mureta ${m(p.alturaDaMuretaMm)} m` : ''}`;
    case 'VAGA':
      return `${ROTULO_DO_TIPO_DE_VAGA[p.tipo]} · ${m(p.larguraMm)} × ${m(p.comprimentoMm)} m`;
    case 'PAREDE':
      return `${ROTULO_DA_FUNCAO_DA_PAREDE[p.funcaoDaParede] ?? p.funcaoDaParede} · ${resumoDasCamadas(p.camadas)}`;
    case 'REVESTIMENTO':
      return `${resumoDasCamadas(p.camadas)} · ${p.alturaMm === null ? 'até o teto' : `barrado ${m(p.alturaMm)} m`}`;
  }
}

/** "Porcelanato 10 + argamassa 5 + contrapiso 50 (65 mm)". */
export function resumoDasCamadas(camadas: CamadaParede[]): string {
  const total = camadas.reduce((s, c) => s + c.espessuraMm, 0);
  return `${camadas.map((c) => `${c.descricao || c.funcao.toLowerCase()} ${c.espessuraMm}`).join(' + ')} (${total} mm)`;
}

/** Nome sugerido ao salvar — o usuário edita antes de gravar. */
export function nomeSugeridoDoTipo(p: PropriedadesDoTipo): string {
  return resumoDoTipo(p);
}

// ─── Aplicar de volta: os campos que os comandos `Set*Props` aceitam ─────────

export function camposDaEstrutura(p: PropriedadesDeEstrutura) {
  return {
    larguraMm: p.larguraMm,
    profundidadeMm: p.profundidadeMm,
    alturaMm: p.alturaMm,
    baseMm: p.baseMm,
    circular: p.circular,
    // O material vai só quando o modelo declara (modelo antigo não apaga o da peça); as camadas, só na laje.
    ...(p.itemCode ? { itemCode: p.itemCode, descricao: p.descricao ?? null } : {}),
    ...(p.camadas?.length ? { camadas: p.camadas.map((c) => ({ ...c })) } : {}),
  };
}
export function camposDoTerminal(p: PropriedadesDeTerminal) {
  return {
    tipo: p.tipo,
    cotaMm: p.cotaMm,
    tipoEletrico: p.tipoEletrico ?? null,
    tipoHidraulico: p.tipoHidraulico ?? null,
    potenciaW: p.potenciaW ?? null,
    interruptor: p.interruptor ?? null,
    larguraMm: p.larguraMm ?? null,
    alturaMm: p.alturaMm ?? null,
    profundidadeMm: p.profundidadeMm ?? null,
    volumeL: p.volumeL ?? null,
    // O tipo SEM K aplicado a um sprinkler devolve o K da ficha — aplicar um tipo é copiar tudo.
    fatorK: p.fatorK ?? null,
    posicaoSprinkler: p.posicaoSprinkler ?? null,
    capacidadeBtuH: p.capacidadeBtuH ?? null,
    curvaBomba: p.curvaBomba ? p.curvaBomba.map((x) => ({ ...x })) : null,
    npshrMm: p.npshrMm ?? null,
  };
}

export function camposDaEscada(p: PropriedadesDeEscada) {
  // Os materiais vão sempre (aplicar o modelo é copiar os dele, ou nenhum — como item e descrição), só os das partes do
  // tipo: linha do cadastro com parte de fora faria o kernel recusar o comando inteiro (pequenos da 3c, 12/12/2026).
  return { tipo: p.tipo, larguraMm: p.larguraMm, alvoEspelhoMm: p.alvoEspelhoMm, materiais: materiaisDasPartes(p.materiais, PARTES_DA_ESCADA) ?? null };
}
export function camposDoTelhado(p: PropriedadesDeTelhado) {
  return { inclinacaoPct: p.inclinacaoPct, baseMm: p.baseMm, espessuraMm: p.espessuraMm, ...(p.camadas?.length ? { camadas: p.camadas.map((c) => ({ ...c })) } : {}) };
}
export function propriedadesDoComponente(c: Componente): PropriedadesDeComponente {
  return {
    familia: 'COMPONENTE',
    tipoId: c.tipoId,
    familiaDoComponente: c.familia,
    larguraMm: c.larguraMm,
    profundidadeMm: c.profundidadeMm,
    alturaMm: c.alturaMm,
    ...(c.cotaMm ? { cotaMm: c.cotaMm } : {}),
    ...(c.itemCode ? { itemCode: c.itemCode } : {}),
    ...(c.descricao ? { descricao: c.descricao } : {}),
    ...(c.ligaAoPonto ? { ligaAoPonto: c.ligaAoPonto } : {}),
    ...(c.ligaAoPontoEletrico ? { ligaAoPontoEletrico: c.ligaAoPontoEletrico } : {}),
    ...(c.materiais ? { materiais: { ...c.materiais } } : {}),
    ...(typeof c.aguaQuente === 'boolean' ? { aguaQuente: c.aguaQuente } : {}),
  };
}
/**
 * Frente 3c: o que o modelo muda na peça. NUNCA o `tipoId` (o tipo de base da peça não muda por modelo) nem o ponto —
 * esse só vai à peça OUTRO (`comandoDoModelo`). A cota vai só quando o modelo a declara (modelo antigo não zera a
 * evaporadora); item e descrição vão sempre (aplicar um modelo é copiar o item dele, ou nenhum).
 */
export function camposDoComponente(p: PropriedadesDeComponente) {
  return {
    familia: p.familiaDoComponente,
    larguraMm: p.larguraMm,
    profundidadeMm: p.profundidadeMm,
    alturaMm: p.alturaMm,
    ...(p.cotaMm !== undefined ? { cotaMm: p.cotaMm || null } : {}),
    itemCode: p.itemCode ?? null,
    descricao: p.descricao ?? null,
    materiais: materiaisDasPartes(p.materiais, PARTES_DO_COMPONENTE[p.tipoId] ?? []) ?? null,
    // 12/12/2026: a escolha da água quente vai sempre na banheira/bidê (o modelo sem ela devolve a peça ao padrão);
    // noutro tipo, nem a chave (o kernel recusaria).
    ...(temEscolhaDeAguaQuente(p.tipoId) ? { aguaQuente: typeof p.aguaQuente === 'boolean' ? p.aguaQuente : null } : {}),
  };
}

// ─── Piso e forro (E7.2): tipo ↔ acabamentos da etiqueta ─────────────────────

export function propriedadesDoPiso(a: AcabamentosDoAmbiente | undefined): PropriedadesDePiso {
  return { familia: 'PISO', camadas: (a?.piso ?? []).map((c) => ({ ...c })), ...(a && a.rodape !== undefined ? { rodape: a.rodape ? { ...a.rodape } : null } : {}) };
}
export function propriedadesDoForro(a: AcabamentosDoAmbiente | undefined): PropriedadesDeForro {
  return { familia: 'FORRO', camadas: (a?.forro?.camadas ?? []).map((c) => ({ ...c })), rebaixoMm: a?.forro?.rebaixoMm ?? 0 };
}
/**
 * Aplica o modelo de PISO por cima dos acabamentos atuais: troca o piso (e o rodapé, se o modelo o declara) e grava o
 * nome em `modeloDoPiso`. Forro, revestimento de parede e os nomes deles ficam. Sem `nome` (aplicar um tipo antigo),
 * o nome anterior sai — a composição deixou de ser a dele.
 */
export function aplicarTipoDePiso(atual: AcabamentosDoAmbiente | undefined, p: PropriedadesDePiso, nome?: string): AcabamentosDoAmbiente {
  const { piso: _p, modeloDoPiso: _m, ...resto } = clonarAcabamentos(atual) ?? {};
  const out: AcabamentosDoAmbiente = resto;
  if (p.camadas.length > 0) {
    out.piso = p.camadas.map((c) => ({ ...c }));
    if (nome) out.modeloDoPiso = nome;
  }
  if (p.rodape !== undefined) out.rodape = p.rodape ? { ...p.rodape } : null;
  return out;
}
/** Aplica o modelo de FORRO por cima dos acabamentos atuais: troca o forro e `modeloDoForro`; o resto fica. */
export function aplicarTipoDeForro(atual: AcabamentosDoAmbiente | undefined, p: PropriedadesDeForro, nome?: string): AcabamentosDoAmbiente {
  const { forro: _f, modeloDoForro: _m, ...resto } = clonarAcabamentos(atual) ?? {};
  const out: AcabamentosDoAmbiente = resto;
  if (p.camadas.length > 0) {
    out.forro = { camadas: p.camadas.map((c) => ({ ...c })), rebaixoMm: p.rebaixoMm };
    if (nome) out.modeloDoForro = nome;
  }
  return out;
}
/**
 * Aplica o modelo de REVESTIMENTO DE PAREDE ao ambiente (13/12/2026): a faixa vai do piso (base 0) até a altura do
 * modelo — `null` = até o forro/teto; número = barrado. Piso, forro e rodapé ficam.
 */
export function aplicarTipoDeRevestimento(atual: AcabamentosDoAmbiente | undefined, p: PropriedadesDeRevestimento, nome?: string): AcabamentosDoAmbiente {
  const { parede: _r, ...resto } = clonarAcabamentos(atual) ?? {};
  const out: AcabamentosDoAmbiente = resto;
  if (p.camadas.length > 0) out.parede = { camadas: p.camadas.map((c) => ({ ...c })), baseMm: 0, topoMm: p.alturaMm, ...(nome ? { modelo: nome } : {}) };
  return out;
}
/** As propriedades do revestimento declarado no ambiente — o que "Salvar modelo" grava. */
export function propriedadesDoRevestimento(a: AcabamentosDoAmbiente | undefined): PropriedadesDeRevestimento {
  return { familia: 'REVESTIMENTO', camadas: (a?.parede?.camadas ?? []).map((c) => ({ ...c })), alturaMm: a?.parede?.topoMm ?? null };
}

// ─── Guarda-corpo, muro e vaga (Modelos de componentes, 09/12/2026) ─────────

export function propriedadesDoGuardaCorpo(g: GuardaCorpo): PropriedadesDeGuardaCorpo {
  return {
    familia: 'GUARDA_CORPO',
    tipo: g.tipo,
    material: g.material,
    alturaMm: g.alturaMm,
    espessuraMm: g.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM,
    itemCode: g.itemCode,
    descricao: g.descricao,
    ...(g.pecas?.length ? { pecas: g.pecas.map((p) => ({ ...p, de: { ...p.de }, ate: { ...p.ate } })) } : {}),
  };
}
export function camposDoGuardaCorpo(p: PropriedadesDeGuardaCorpo) {
  // Sem lista no modelo, a chave nem vai: a lista que a peça já tem fica.
  return { tipo: p.tipo, material: p.material, alturaMm: p.alturaMm, espessuraMm: p.espessuraMm, itemCode: p.itemCode, descricao: p.descricao, ...(p.pecas?.length ? { pecas: p.pecas } : {}) };
}
export function propriedadesDoMuro(mu: Muro): PropriedadesDeMuro {
  return { familia: 'MURO', tipo: mu.tipo, alturaMm: mu.alturaMm, espessuraMm: mu.espessuraMm, ...(mu.alturaDaMuretaMm !== undefined ? { alturaDaMuretaMm: mu.alturaDaMuretaMm } : {}) };
}
export function camposDoMuro(p: PropriedadesDeMuro) {
  return { tipo: p.tipo, alturaMm: p.alturaMm, espessuraMm: p.espessuraMm, ...(p.alturaDaMuretaMm !== undefined ? { alturaDaMuretaMm: p.alturaDaMuretaMm } : {}) };
}
export function propriedadesDaVaga(v: Vaga): PropriedadesDeVaga {
  return { familia: 'VAGA', tipo: v.tipo, larguraMm: v.larguraMm, comprimentoMm: v.comprimentoMm };
}
export function camposDaVaga(p: PropriedadesDeVaga) {
  return { tipo: p.tipo, larguraMm: p.larguraMm, comprimentoMm: p.comprimentoMm };
}
