// utils/blueprintSugestaoDeItem.ts
//
// SUGERIR E CONFIRMAR O DE-PARA (F3 do plano planta → orçamento, 13/12/2026).
//
// A cobertura (P2.55) diz o que a planta mede e não vira linha; o "Vincular item" (P2.56) abre o catálogo já
// buscando a palavra certa. Faltava o passo do meio: PROPOR um item e uma etapa para cada medida sem de-para, para o
// engenheiro conferir e confirmar em lote. Nada vira linha sem a confirmação — esta função só propõe.
//
// Três regras, cada uma com teste:
//   1. Item só com unidade COMPATÍVEL com a dimensão da medida (a mesma trava da geração, com equivalência). Sem
//      candidato compatível a medida fica "sem sugestão" — nunca um palpite que a prévia recusaria.
//   2. Etapa pela FAMÍLIA da medida → a fase da EAP do orçamento com nome equivalente. Sem equivalente, uma fase NOVA
//      com o nome da família (o aplicar cria o caminho na EAP) — nunca "Geral".
//   3. Medida cujas peças JÁ têm código (camadas da parede, esquadrias com tipo, tubos e peças das instalações) não é
//      sugerida: o de-para contaria a mesma coisa duas vezes (ver gerarLancamentos* em blueprintBudget.ts).

import { MEDIDAS, resolverUnidadeDaMedida, type Dimensao } from './blueprintBudget';
import type { EquivalenciasPorItem } from './equivalenciaUnidades';
import { termoDeBuscaDaMedida } from './blueprintCoberturaOrcamento';
import type { WBSGroup } from '../types';

/** Família da medida: o nome da fase nova e as palavras que a acham na EAP (em ordem de preferência). */
interface EtapaDaFamilia {
  familia: string;
  chaves: readonly string[];
}

const FUNDACOES: EtapaDaFamilia = { familia: 'Fundações', chaves: ['fundac', 'estrutura'] };
const ESTRUTURA: EtapaDaFamilia = { familia: 'Estrutura', chaves: ['estrutura'] };
const ALVENARIA: EtapaDaFamilia = { familia: 'Alvenaria e vedações', chaves: ['alvenaria', 'vedac', 'fechamento'] };
const REVESTIMENTOS: EtapaDaFamilia = { familia: 'Revestimentos', chaves: ['revestimento', 'acabamento'] };
const PISOS: EtapaDaFamilia = { familia: 'Pisos', chaves: ['piso', 'revestimento', 'acabamento'] };
const COBERTURA: EtapaDaFamilia = { familia: 'Cobertura', chaves: ['cobertura', 'telhado'] };
const IMPERMEABILIZACAO: EtapaDaFamilia = { familia: 'Impermeabilização', chaves: ['impermeabiliza', 'cobertura'] };
const ESQUADRIAS: EtapaDaFamilia = { familia: 'Esquadrias', chaves: ['esquadria', 'vidro', 'fachada'] };
const SERRALHERIA: EtapaDaFamilia = { familia: 'Serralheria', chaves: ['serralheria', 'guarda', 'esquadria', 'acabamento'] };
const HIDRO: EtapaDaFamilia = { familia: 'Instalações hidrossanitárias', chaves: ['hidross', 'hidraul', 'instalac'] };
const ELETRICA: EtapaDaFamilia = { familia: 'Instalações elétricas', chaves: ['eletric', 'instalac'] };
const CLIMATIZACAO: EtapaDaFamilia = { familia: 'Climatização', chaves: ['ar condicionado', 'climatiza', 'instalac'] };
const TERRAPLENAGEM: EtapaDaFamilia = { familia: 'Terraplenagem', chaves: ['terraplen', 'preliminar'] };
const DEMOLICOES: EtapaDaFamilia = { familia: 'Demolições', chaves: ['demoli'] };
const MUROS: EtapaDaFamilia = { familia: 'Muros', chaves: ['muro', 'externa', 'alvenaria'] };

/**
 * Toda medida do catálogo tem família — o teste percorre `MEDIDAS` e falha com medida nova sem entrada aqui, em vez de
 * ela cair calada numa etapa genérica.
 */
export const ETAPA_DA_MEDIDA: Readonly<Record<string, EtapaDaFamilia>> = {
  AREA_PISO: PISOS,
  AREA_PISO_COM_PERDA: PISOS,
  COMPRIMENTO_RODAPE: PISOS,
  AREA_RODAPE: PISOS,
  AREA_SUBREGIAO: PISOS,
  AREA_CONSTRUIDA: ESTRUTURA,
  PERIMETRO: ALVENARIA,
  COMPRIMENTO_PAREDE: ALVENARIA,
  VOLUME_ALVENARIA: ALVENARIA,
  AREA_PAREDE_UMA_FACE: REVESTIMENTOS,
  AREA_PAREDE_DUAS_FACES: REVESTIMENTOS,
  AREA_CORTINA: ESQUADRIAS,
  COMPRIMENTO_MONTANTE: ESQUADRIAS,
  AREA_BRISE: ESQUADRIAS,
  CONTAGEM_PORTAS: ESQUADRIAS,
  CONTAGEM_JANELAS: ESQUADRIAS,
  AREA_ESQUADRIAS: ESQUADRIAS,
  PORTAO_GARAGEM: ESQUADRIAS,
  PORTAO_PEDESTRE: ESQUADRIAS,
  AREA_GUARDA_CORPO: SERRALHERIA,
  COMPRIMENTO_GUARDA_CORPO: SERRALHERIA,
  COMPRIMENTO_CORRIMAO: SERRALHERIA,
  AREA_ESCADA: ESTRUTURA,
  DEGRAUS: ESTRUTURA,
  VOLUME_CONCRETO_PILAR: ESTRUTURA,
  VOLUME_CONCRETO_VIGA: ESTRUTURA,
  VOLUME_CONCRETO_LAJE: ESTRUTURA,
  AREA_FORMA_PILAR: ESTRUTURA,
  AREA_FORMA_VIGA: ESTRUTURA,
  AREA_FORMA_LAJE: ESTRUTURA,
  CONTAGEM_PILARES: ESTRUTURA,
  PESO_ACO_PILAR: ESTRUTURA,
  PESO_ACO_VIGA: ESTRUTURA,
  PESO_ACO_LAJE: ESTRUTURA,
  PESO_ACO_TOTAL: ESTRUTURA,
  VOLUME_CONCRETO_FUNDACAO: FUNDACOES,
  AREA_FORMA_FUNDACAO: FUNDACOES,
  PESO_ACO_FUNDACAO: FUNDACOES,
  COMPRIMENTO_ESTACA: FUNDACOES,
  CONTAGEM_ESTACAS: FUNDACOES,
  AREA_TELHADO: COBERTURA,
  AREA_TELHADO_PROJETADA: COBERTURA,
  COMPRIMENTO_CALHA: COBERTURA,
  AREA_LAJE_DESCOBERTA: IMPERMEABILIZACAO,
  COMPRIMENTO_TUBO_AGUA_FRIA: HIDRO,
  COMPRIMENTO_TUBO_AGUA_QUENTE: HIDRO,
  COMPRIMENTO_TUBO_ESGOTO: HIDRO,
  COMPRIMENTO_TUBO_PLUVIAL: HIDRO,
  CONTAGEM_PONTOS_HIDRAULICOS: HIDRO,
  CONTAGEM_CONEXOES: HIDRO,
  COMPRIMENTO_ELETRODUTO: ELETRICA,
  COMPRIMENTO_CONDUTOR: ELETRICA,
  CONTAGEM_PONTOS_ELETRICOS: ELETRICA,
  CONTAGEM_QUADROS: ELETRICA,
  CONTAGEM_DISJUNTORES: ELETRICA,
  CONTAGEM_DR: ELETRICA,
  CONTAGEM_DPS: ELETRICA,
  COMPRIMENTO_DUTO: CLIMATIZACAO,
  AREA_CHAPA_DUTO: CLIMATIZACAO,
  COMPRIMENTO_TUBO_FRIGORIGENA: CLIMATIZACAO,
  COMPRIMENTO_TUBO_DRENO_AC: CLIMATIZACAO,
  CONTAGEM_EQUIPAMENTOS_CLIMATIZACAO: CLIMATIZACAO,
  CONTAGEM_TERMINAIS_DE_AR: CLIMATIZACAO,
  VOLUME_CORTE: TERRAPLENAGEM,
  VOLUME_ATERRO: TERRAPLENAGEM,
  DEMOLICAO_ABERTURAS: DEMOLICOES,
  DEMOLICAO_AREA_PAREDE: DEMOLICOES,
  DEMOLICAO_VOLUME_ALVENARIA: DEMOLICOES,
  DEMOLICAO_VOLUME_CONCRETO: DEMOLICOES,
  COMPRIMENTO_MURO: MUROS,
  AREA_MURO_ALVENARIA: MUROS,
  AREA_MURO_ARRIMO: MUROS,
  AREA_MURO_GRADE: MUROS,
};

/** Onde a linha cai: os nomes que o BudgetEditor casa (`entry.group === grupo.name`, `entry.phase === fase.name`). */
export interface EtapaSugerida {
  budget_group: string;
  phase: string;
  /** A fase não existe na EAP: o aplicar a cria (`garantirCaminhosNaWbs`). */
  nova: boolean;
}

/** Grupo usado quando o orçamento não tem EAP nenhuma — o mesmo nome que o de-para manual sempre usou. */
export const GRUPO_SEM_EAP = 'Planta Inteligente';

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** As fases da EAP, na ordem dela, para o seletor de etapa. */
export function fasesDaEap(wbs: readonly WBSGroup[]): { budget_group: string; phase: string }[] {
  return wbs.flatMap((g) => (g.phases ?? []).map((p) => ({ budget_group: g.name, phase: p.name })));
}

/**
 * A etapa da medida na EAP do orçamento. Para cada palavra da família, em ordem: a fase cujo nome a tem; senão o
 * GRUPO cujo nome a tem (a primeira fase dele — caso real de 13/12: "06. ALVENARIA E VEDAÇÃO › 06.01. Paredes", onde a
 * palavra está no grupo e não na fase). Nada achado: fase nova com o nome da família.
 */
export function etapaNaEap(medidaId: string, wbs: readonly WBSGroup[]): EtapaSugerida {
  const etapa = ETAPA_DA_MEDIDA[medidaId] ?? { familia: 'Planta Inteligente', chaves: [] };
  const fases = fasesDaEap(wbs);
  for (const chave of etapa.chaves) {
    const achada = fases.find((f) => normalizar(f.phase).includes(chave));
    if (achada) return { ...achada, nova: false };
    const grupo = wbs.find((g) => normalizar(g.name).includes(chave));
    if (grupo) {
      const primeira = grupo.phases?.[0];
      return primeira
        ? { budget_group: grupo.name, phase: primeira.name, nova: false }
        : { budget_group: grupo.name, phase: etapa.familia, nova: true };
    }
  }
  return { budget_group: wbs[0]?.name ?? GRUPO_SEM_EAP, phase: etapa.familia, nova: true };
}

/** O que a prévia mostra de uma linha gerada — só o id importa aqui. */
export interface LinhaGerada {
  id: string;
}

const MEDIDA_DO_TUBO: Readonly<Record<string, string>> = {
  AGUA_FRIA: 'COMPRIMENTO_TUBO_AGUA_FRIA',
  AGUA_QUENTE: 'COMPRIMENTO_TUBO_AGUA_QUENTE',
  ESGOTO: 'COMPRIMENTO_TUBO_ESGOTO',
  PLUVIAL: 'COMPRIMENTO_TUBO_PLUVIAL',
  FRIGORIGENA: 'COMPRIMENTO_TUBO_FRIGORIGENA',
  DRENO_AC: 'COMPRIMENTO_TUBO_DRENO_AC',
  ELETRICA: 'COMPRIMENTO_ELETRODUTO',
  MECANICA: 'COMPRIMENTO_DUTO',
};

/**
 * Medidas que as peças com código JÁ levam ao orçamento, lidas das linhas que a prévia gerou: medida → por quê.
 *
 * Lê o id (`bp:{estudo}:camada:…`, `…:esquadria:…`, `…:instalacao:tubo:{disciplina}:…`) e não o modelo: é a mesma
 * fonte que a prévia mostra, então "pulada porque já tem código" nunca discorda do que vai ao orçamento.
 */
export function medidasCobertasPorCodigo(linhas: readonly LinhaGerada[], studyId: string): Map<string, string> {
  const prefixo = `bp:${studyId}:`;
  const cobertas = new Map<string, string>();
  const marcar = (medidas: readonly string[], porque: string) => medidas.forEach((m) => cobertas.has(m) || cobertas.set(m, porque));
  for (const l of linhas) {
    if (!l.id.startsWith(prefixo)) continue;
    const partes = l.id.slice(prefixo.length).split(':');
    if (partes[0] === 'camada') {
      marcar(['VOLUME_ALVENARIA', 'AREA_PAREDE_UMA_FACE', 'AREA_PAREDE_DUAS_FACES'], 'as camadas das paredes já têm código');
    } else if (partes[0] === 'esquadria') {
      marcar(['CONTAGEM_PORTAS', 'CONTAGEM_JANELAS', 'AREA_ESQUADRIAS'], 'as esquadrias com tipo já têm item');
    } else if (partes[0] === 'instalacao' && partes[1] === 'tubo') {
      // `instalacao:tubo:{disciplina}:{material}:{secaoCalha}:…` — com seção é calha.
      const medida = partes[4] ? 'COMPRIMENTO_CALHA' : MEDIDA_DO_TUBO[partes[2]];
      if (medida) marcar([medida], 'os tubos desta rede já têm código');
    } else if (partes[0] === 'instalacao' && (partes[1] === 'peca' || partes[1] === 'composicao')) {
      const medida = partes[2] === 'ELETRICA' ? 'CONTAGEM_PONTOS_ELETRICOS' : 'CONTAGEM_PONTOS_HIDRAULICOS';
      marcar([medida], 'as peças desta rede já têm código ou composição');
    }
  }
  return cobertas;
}

/** Um candidato do catálogo (SINAPI ou base própria), como a busca devolve. */
export interface CandidatoDoCatalogo {
  code: string;
  description: string;
  unit?: string | null;
  price?: number | null;
  /** `COMPOSITION`/`SERVICE` (serviço) ou `INPUT` (insumo) — a sugestão prefere serviço. */
  type?: string | null;
}

/** Insumo (material solto) só entra se não houver serviço compatível: quantidade da planta se orça em serviço. */
const ehInsumo = (c: CandidatoDoCatalogo) => c.type === 'INPUT';

/** Preço maior que zero na referência (UF/encargos/competência) em que a busca rodou. */
export const temPreco = (c: { price?: number | null }) => (c.price ?? 0) > 0;

/** A medida que a cobertura apontou sem de-para. */
export interface MedidaSemItem {
  medidaId: string;
  rotulo: string;
  dimensao: Dimensao;
  quantidade: number;
}

export interface SugestaoDoDePara extends MedidaSemItem {
  /** O melhor candidato com unidade compatível; `null` = nenhum casou (ver `semItemPorque`). */
  item: CandidatoDoCatalogo | null;
  /**
   * FORTE: o nome do item começa pelo termo buscado e é serviço — a tela já marca. FRACO: casou a unidade, mas o nome
   * não começa pelo termo (ou é insumo) — a tela mostra desmarcado, "confira" (caso real de 13/12: comprimento de
   * parede × "CHUMBAMENTO LINEAR EM ALVENARIA…").
   */
  palpite: 'FORTE' | 'FRACO' | null;
  /** Por que o palpite é FRACO, na língua da tela; `null` quando é FORTE ou não há item. */
  fracoPorque: string | null;
  semItemPorque: string | null;
  etapa: EtapaSugerida;
}

export interface ResultadoDaSugestao {
  sugestoes: SugestaoDoDePara[];
  /** Medidas deixadas de fora por já terem código nas peças — com o motivo, para a tela dizer. */
  puladas: { medidaId: string; rotulo: string; porque: string }[];
}

/** O item serve para a medida? A mesma trava da geração (unidade + equivalência). */
export function itemServeParaMedida(
  item: { code: string; unit?: string | null },
  dimensao: Dimensao,
  equivalencias: EquivalenciasPorItem = new Map(),
): boolean {
  return resolverUnidadeDaMedida(item, [dimensao], equivalencias) !== null;
}

/**
 * Para cada medida sem item: o item e a etapa na EAP. Item: entre os compatíveis, na ordem da busca, primeiro o
 * serviço cujo nome COMEÇA pelo termo; depois qualquer serviço; insumo só sem serviço (caso real de 13/12:
 * "comprimento de parede" pegava "TELA DE AÇO… PARA ALVENARIA", um insumo, à frente das composições).
 * Medida coberta por código vai para `puladas`.
 */
export function sugerirItensDasMedidas(
  medidas: readonly MedidaSemItem[],
  candidatosPorMedida: ReadonlyMap<string, readonly CandidatoDoCatalogo[]>,
  wbs: readonly WBSGroup[],
  cobertas: ReadonlyMap<string, string> = new Map(),
  equivalencias: EquivalenciasPorItem = new Map(),
): ResultadoDaSugestao {
  const sugestoes: SugestaoDoDePara[] = [];
  const puladas: ResultadoDaSugestao['puladas'] = [];
  for (const m of medidas) {
    const porque = cobertas.get(m.medidaId);
    if (porque) {
      puladas.push({ medidaId: m.medidaId, rotulo: m.rotulo, porque });
      continue;
    }
    const candidatos = candidatosPorMedida.get(m.medidaId) ?? [];
    const compativeis = candidatos.filter((c) => itemServeParaMedida(c, m.dimensao, equivalencias));
    const termo = normalizar(termoDeBuscaDaMedida(m.medidaId, m.rotulo));
    const comeca = (c: CandidatoDoCatalogo) => normalizar(c.description).trimStart().startsWith(termo);
    // ⚠️ FORTE exige PREÇO na referência do orçamento (F5, Garden 13/12/2026): "GUARDA-CORPO DE VIDRO…" vinha
    // marcado com R$ 0,00 em MG/12-2025 e virava linha de R$ 0 que a cobertura contava como "com preço".
    const forte = compativeis.find((c) => !ehInsumo(c) && comeca(c) && temPreco(c));
    const item =
      forte ??
      compativeis.find((c) => !ehInsumo(c) && temPreco(c)) ??
      compativeis.find((c) => !ehInsumo(c)) ??
      compativeis[0] ??
      null;
    sugestoes.push({
      ...m,
      item,
      palpite: item ? (forte ? 'FORTE' : 'FRACO') : null,
      fracoPorque:
        !item || forte
          ? null
          : !temPreco(item)
            ? 'o item não tem preço na referência do orçamento'
            : ehInsumo(item)
              ? 'é insumo, não serviço'
              : 'o nome não começa pelo que a medida procura',
      semItemPorque: item
        ? null
        : candidatos.length === 0
          ? 'a busca no catálogo não achou item'
          : `nenhum dos ${candidatos.length} item(ns) achados é cotado em ${m.dimensao.toLowerCase()}`,
      etapa: etapaNaEap(m.medidaId, wbs),
    });
  }
  return { sugestoes, puladas };
}

/** Medidas do catálogo sem família — o teste exige lista vazia. */
export function medidasSemFamilia(): string[] {
  return MEDIDAS.map((m) => m.id).filter((id) => !ETAPA_DA_MEDIDA[id]);
}
