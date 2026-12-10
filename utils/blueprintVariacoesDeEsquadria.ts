/**
 * VARIAÇÕES DE UM MODELO DE ESQUADRIA — editor de modelos, frente 3b (09/12/2026).
 *
 * Pedido: "um editor de componentes do mesmo jeito que o revit tem editor de … família e materiais". Como família e
 * tipos do Revit: o modelo "P1" (o GRUPO) agrupa variações "P1 · 70", "P1 · 80"… O COMUM — tipo, peitoril, embutida,
 * folhas, vidro e item de orçamento — vale para todas; largura e altura são de cada variação. Cada variação continua
 * uma linha completa de `blueprint_opening_types` com o `grupo`: é o NOME dela que vai para a peça, e o kernel, o
 * quantitativo e o orçamento não mudam.
 */
import { normalizarConfiguracao } from './blueprintKernel';
import { semPanoPadrao } from './blueprintFolhas';
import type { DadosDoTipoDeEsquadria, TipoDeEsquadria } from '../services/blueprintOpeningTypeService';

export type ComumDoGrupo = Pick<TipoDeEsquadria, 'kind' | 'sillMm' | 'embutida' | 'itemCode' | 'descricao' | 'vidro' | 'configuracao'> & {
  /** Material por parte (frente 3a): comum a todas as variações, como o item de orçamento. */
  materiais?: TipoDeEsquadria['materiais'];
};

/** Uma linha da tabela de variações; `id` null = nova (ainda não gravada). */
export interface Variacao {
  id: string | null;
  nome: string;
  widthMm: number;
  heightMm: number;
}

const MEDIDA_MIN_MM = 300;
const MEDIDA_MAX_MM = 6000;

const emCm = (mm: number) => String(Math.round(mm / 5) / 2).replace('.', ',');

/** As variações do grupo, pela largura (e altura). */
export function variacoesDoGrupo<T extends Pick<TipoDeEsquadria, 'grupo' | 'widthMm' | 'heightMm' | 'nome'>>(tipos: readonly T[], grupo: string): T[] {
  return tipos
    .filter((t) => t.grupo === grupo)
    .sort((a, b) => a.widthMm - b.widthMm || a.heightMm - b.heightMm || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** O nome sugerido: "P1 · 80"; com a altura quando ela distingue a variação: "J2 · 100 × 150". */
export function nomeDaVariacao(grupo: string, larguraMm: number, alturaMm?: number): string {
  return `${grupo.trim()} · ${emCm(larguraMm)}${alturaMm !== undefined ? ` × ${emCm(alturaMm)}` : ''}`;
}

export function comumDoTipo(t: ComumDoGrupo): ComumDoGrupo {
  return { kind: t.kind, sillMm: t.sillMm, embutida: t.embutida, itemCode: t.itemCode, descricao: t.descricao, vidro: t.vidro, configuracao: t.configuracao, materiais: { ...(t.materiais ?? {}) } };
}

/** O que gravar: uma linha por variação, com o comum, as medidas dela e o grupo. */
export function dadosDasVariacoes(grupo: string, comum: ComumDoGrupo, variacoes: readonly Variacao[]): DadosDoTipoDeEsquadria[] {
  // Pano igual ao padrão não vai (frente 3a): separaria o mesmo modelo em duas assinaturas.
  const base = comumDoTipo(comum);
  const configuracao = base.configuracao ? semPanoPadrao(base.kind, base.configuracao) : base.configuracao;
  return variacoes.map((v) => ({ ...base, configuracao, nome: v.nome.trim(), widthMm: v.widthMm, heightMm: v.heightMm, grupo: grupo.trim() }));
}

/**
 * O primeiro motivo para o Gravar ficar desligado, ou null. `todos` são os modelos da organização (o próprio grupo
 * incluído: o nome de uma variação já gravada, pelo id, não conta como repetido).
 */
export function validarGrupo(
  grupo: string,
  comum: ComumDoGrupo,
  variacoes: readonly Variacao[],
  todos: readonly Pick<TipoDeEsquadria, 'id' | 'nome'>[],
): string | null {
  if (!grupo.trim()) return 'Dê um nome ao modelo';
  if (variacoes.length === 0) return 'O modelo precisa de pelo menos uma variação';
  const ids = new Set(variacoes.map((v) => v.id).filter(Boolean));
  const vistos = new Set<string>();
  for (const v of variacoes) {
    const nome = v.nome.trim();
    if (!nome) return 'Dê um nome a cada variação';
    if (vistos.has(nome)) return `Duas variações com o nome '${nome}'`;
    vistos.add(nome);
    if (todos.some((t) => t.nome.trim() === nome && !ids.has(t.id))) return `Já existe um modelo '${nome}' na organização`;
    const fora = (mm: number) => !Number.isFinite(mm) || mm < MEDIDA_MIN_MM || mm > MEDIDA_MAX_MM;
    if (fora(v.widthMm)) return `'${nome}': largura entre ${MEDIDA_MIN_MM / 10} e ${MEDIDA_MAX_MM / 10} cm`;
    if (fora(v.heightMm)) return `'${nome}': altura entre ${MEDIDA_MIN_MM / 10} e ${MEDIDA_MAX_MM / 10} cm`;
    // As folhas pela regra do kernel, na altura de CADA variação (a bandeira precisa deixar folha embaixo dela).
    if (comum.configuracao && !(comum.kind === 'sliding' && comum.embutida)) {
      try {
        normalizarConfiguracao(comum.configuracao, comum.kind, v.heightMm, `'${nome}'`);
      } catch (e) {
        return `Folhas: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
  }
  if (!Number.isFinite(comum.sillMm) || comum.sillMm < 0) return 'Peitoril não pode ser negativo';
  // Frente 3a: as partes se medem pelas folhas desenhadas — sem elas o orçamento só avisaria. A embutida nunca tem folhas
  // (o serviço grava sem elas, mesmo que o estado do editor guarde as de antes de ligar "embutida").
  const temMateriais = Object.values(comum.materiais ?? {}).some((c) => c?.trim());
  if (temMateriais && comum.kind === 'sliding' && comum.embutida) return 'Porta de correr embutida não tem folhas desenhadas — tire os materiais por parte';
  if (temMateriais && !comum.configuracao) return 'Configure as folhas para orçar as partes';
  return null;
}
