/**
 * VARIAÇÕES DOS MODELOS DE MÓVEL, LOUÇA E ESCADA — editor de modelos, frente 3c (11/12/2026,
 * `docs/planos/2026-12-11-componentes-com-modelo.md`).
 *
 * O mesmo desenho das variações da esquadria (3b, `blueprintVariacoesDeEsquadria`): o modelo "Vaso R" (o GRUPO) agrupa
 * as variações "Vaso R · 40", "Vaso R · 45"… O COMUM — tipo de base, item de orçamento, cota e, no Outro, o ponto que
 * pede — vale para todas; as medidas são de cada variação. Cada variação continua uma linha completa de
 * `blueprint_element_types` com `propriedades.grupo`: é o NOME dela que vai para a peça, e o kernel não muda.
 */
import { PARTES_DA_ESCADA, PARTES_DO_COMPONENTE, temEscolhaDeAguaQuente } from './blueprintKernel';
import type { TipoDoCatalogo } from './blueprintCatalogoDeTipos';
import { materiaisDasPartes } from './blueprintPartesDoComponente';
import type { PropriedadesDeComponente, PropriedadesDeEscada, PropriedadesDoTipo } from './blueprintTipos';

export { nomeDaVariacao } from './blueprintVariacoesDeEsquadria';

export type FamiliaComVariacoes = 'COMPONENTE' | 'ESCADA';

export type ComumDoComponente = Pick<PropriedadesDeComponente, 'tipoId' | 'familiaDoComponente' | 'itemCode' | 'descricao' | 'ligaAoPonto' | 'ligaAoPontoEletrico' | 'aguaQuente'> & {
  /** 0 = o modelo não declara a cota (a peça fica com a dela). */
  cotaMm: number;
  /** Entrega 2: o material de cada parte (`{}` = nenhum). Parte fora do tipo de base é descartada ao gravar. */
  materiais?: Partial<Record<string, string>>;
};
export type ComumDaEscada = Pick<PropriedadesDeEscada, 'tipo' | 'alvoEspelhoMm'> & {
  /** Entrega 2: DEGRAU/ESPELHO (`{}` = nenhum). A rampa guarda o espelho e o ignora. */
  materiais?: Partial<Record<string, string>>;
};

/** Uma linha da tabela de variações; `id` null = nova (ainda não gravada). Escada: só a largura. */
export interface VariacaoDoCatalogo {
  id: string | null;
  nome: string;
  larguraMm: number;
  profundidadeMm?: number;
  alturaMm?: number;
}

const COMPONENTE_MIN_MM = 100;
const COMPONENTE_MAX_MM = 10000;
const ESCADA_MIN_MM = 600;
const ESCADA_MAX_MM = 3000;
const ESPELHO_MIN_MM = 150;
const ESPELHO_MAX_MM = 200;

const grupoDe = (t: TipoDoCatalogo): string | undefined => (t.propriedades as { grupo?: string }).grupo;
const larguraDe = (t: TipoDoCatalogo): number => (t.propriedades as { larguraMm?: number }).larguraMm ?? 0;

/** As variações do grupo nesta família, pela largura. Modelo antigo sem `grupo` não entra (o editor o trata). */
export function variacoesDoGrupoDoCatalogo<T extends TipoDoCatalogo>(tipos: readonly T[], familia: FamiliaComVariacoes, grupo: string): T[] {
  return tipos
    .filter((t) => t.familia === familia && grupoDe(t) === grupo)
    .sort((a, b) => larguraDe(a) - larguraDe(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** O que gravar: uma linha por variação, com o comum, as medidas dela e o grupo. */
export function propriedadesDasVariacoes(
  familia: FamiliaComVariacoes,
  grupo: string,
  comum: ComumDoComponente | ComumDaEscada,
  variacoes: readonly VariacaoDoCatalogo[],
): { id: string | null; nome: string; propriedades: PropriedadesDoTipo }[] {
  const g = grupo.trim();
  return variacoes.map((v) => {
    if (familia === 'ESCADA') {
      const c = comum as ComumDaEscada;
      const materiais = materiaisDasPartes(c.materiais, PARTES_DA_ESCADA);
      const p: PropriedadesDeEscada = { familia: 'ESCADA', tipo: c.tipo, alvoEspelhoMm: c.alvoEspelhoMm, larguraMm: v.larguraMm, ...(materiais ? { materiais } : {}), grupo: g };
      return { id: v.id, nome: v.nome.trim(), propriedades: p };
    }
    const c = comum as ComumDoComponente;
    const item = c.itemCode?.trim();
    const descricao = c.descricao?.trim();
    const materiais = materiaisDasPartes(c.materiais, PARTES_DO_COMPONENTE[c.tipoId] ?? []);
    const p: PropriedadesDeComponente = {
      familia: 'COMPONENTE',
      tipoId: c.tipoId,
      familiaDoComponente: c.familiaDoComponente,
      larguraMm: v.larguraMm,
      profundidadeMm: v.profundidadeMm ?? 0,
      alturaMm: v.alturaMm ?? 0,
      ...(c.cotaMm > 0 ? { cotaMm: c.cotaMm } : {}),
      ...(item ? { itemCode: item } : {}),
      ...(descricao ? { descricao } : {}),
      ...(c.tipoId === 'OUTRO' && c.ligaAoPonto ? { ligaAoPonto: c.ligaAoPonto } : {}),
      ...(c.tipoId === 'OUTRO' && c.ligaAoPontoEletrico ? { ligaAoPontoEletrico: c.ligaAoPontoEletrico } : {}),
      ...(materiais ? { materiais } : {}),
      ...(temEscolhaDeAguaQuente(c.tipoId) && typeof c.aguaQuente === 'boolean' ? { aguaQuente: c.aguaQuente } : {}),
      grupo: g,
    };
    return { id: v.id, nome: v.nome.trim(), propriedades: p };
  });
}

/**
 * O primeiro motivo para o Gravar ficar desligado, ou null. `todos` são os modelos da organização (o próprio grupo
 * incluído: o nome de uma variação já gravada, pelo id, não conta como repetido). O nome só colide dentro da família —
 * a mesma regra de `validarNomeDeTipo`.
 */
export function validarGrupoDoCatalogo(
  familia: FamiliaComVariacoes,
  grupo: string,
  comum: ComumDoComponente | ComumDaEscada,
  variacoes: readonly VariacaoDoCatalogo[],
  todos: readonly Pick<TipoDoCatalogo, 'id' | 'familia' | 'nome'>[],
  /** Ids que esta mesma gravação exclui — a gravação exclui antes de criar, então o nome deles fica livre. */
  excluidos: readonly string[] = [],
): string | null {
  if (!grupo.trim()) return 'Dê um nome ao modelo';
  if (variacoes.length === 0) return 'O modelo precisa de pelo menos uma variação';
  const ids = new Set([...variacoes.map((v) => v.id).filter(Boolean), ...excluidos]);
  const vistos = new Set<string>();
  const [min, max] = familia === 'ESCADA' ? [ESCADA_MIN_MM, ESCADA_MAX_MM] : [COMPONENTE_MIN_MM, COMPONENTE_MAX_MM];
  const fora = (mm: number | undefined) => mm === undefined || !Number.isFinite(mm) || mm < min || mm > max;
  const faixa = `entre ${min / 10} e ${max / 10} cm`;
  for (const v of variacoes) {
    const nome = v.nome.trim();
    if (!nome) return 'Dê um nome a cada variação';
    const chave = nome.toLowerCase();
    if (vistos.has(chave)) return `Duas variações com o nome '${nome}'`;
    vistos.add(chave);
    if (todos.some((t) => t.familia === familia && t.nome.trim().toLowerCase() === chave && !ids.has(t.id))) return `Já existe um modelo '${nome}' nesta família`;
    if (fora(v.larguraMm)) return `'${nome}': largura ${faixa}`;
    if (familia === 'COMPONENTE') {
      if (fora(v.profundidadeMm)) return `'${nome}': profundidade ${faixa}`;
      if (fora(v.alturaMm)) return `'${nome}': altura ${faixa}`;
    }
  }
  if (familia === 'ESCADA') {
    const e = (comum as ComumDaEscada).alvoEspelhoMm;
    if (!Number.isFinite(e) || e < ESPELHO_MIN_MM || e > ESPELHO_MAX_MM) return `Espelho entre ${ESPELHO_MIN_MM / 10} e ${ESPELHO_MAX_MM / 10} cm`;
    return null;
  }
  const c = comum as ComumDoComponente;
  if ((c.ligaAoPonto || c.ligaAoPontoEletrico) && c.tipoId !== 'OUTRO') return 'Só o tipo Outro declara o ponto que pede';
  if (typeof c.aguaQuente === 'boolean' && !temEscolhaDeAguaQuente(c.tipoId)) return 'Só a banheira e o bidê escolhem a água quente';
  if (!Number.isFinite(c.cotaMm) || c.cotaMm < 0) return 'Cota não pode ser negativa';
  return null;
}
