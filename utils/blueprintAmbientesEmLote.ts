/**
 * TELA AMBIENTES (05/12/2026, plano `docs/planos/2026-12-05-tela-de-ambientes.md`): o que a tabela
 * filtra e os comandos que a edição — de uma linha ou em lote — manda ao kernel.
 *
 * As mesmas regras que o cartão do painel lateral usava, num lugar só:
 *  - o USO mora na etiqueta: com etiqueta, `SetSpaceLabelProps`; sem, `NameSpace` com o rótulo que a
 *    lista já mostra (classificar cria a etiqueta);
 *  - a UNIDADE também: `SetUnidadeDoAmbiente` leva o rótulo, que vira o nome da etiqueta quando o
 *    ambiente ainda não tem uma (o kernel recusa sem nome).
 */
import { copiasDeInstancia, type BlueprintModel, type Command, type TipoDeAmbiente, type UsoDoAmbiente } from './blueprintKernel';

/** Abaixo disto o ambiente é "pequeno" — sobra de importação, shaft, vão entre paredes. */
export const AREA_PEQUENA_M2 = 1;

/** O que a tela precisa de cada ambiente (o editor deriva; ver o memo `ambientes`). */
export interface LinhaDoAmbiente {
  id: string;
  nome: string;
  rotulo: string;
  etiquetaId: string | null;
  unidadeId: string | null;
  uso: UsoDoAmbiente | null;
  /** O uso criado pela organização por cima de `uso` (id em `blueprint_usos_de_ambiente`), ou ausente/`null`. */
  usoDoCatalogo?: string | null;
  tipoDeAmbiente: TipoDeAmbiente | null;
  areaM2: number;
  perimetroM: number;
  /** Ambiente vazio — buraco, sem piso (kernel 0.132.0): a área dele fica à parte da útil. Ausente = com piso. */
  semPiso?: boolean;
  /** Paredes inteiras (kernel 0.134.0): a área comum fica com a parede toda contra outra área comum. Ausente = eixo. */
  paredesInteiras?: boolean;
}

export type FiltroDosAmbientes = 'TODOS' | 'SEM_UNIDADE' | 'SEM_USO' | 'PEQUENOS';

/** `classificado`: o mesmo critério do contador e do "próximo a classificar" (uso de catálogo excluído = sem uso). */
export function filtrarAmbientes<L extends LinhaDoAmbiente>(linhas: readonly L[], filtro: FiltroDosAmbientes, classificado: (l: L) => boolean = (l) => !!l.uso): L[] {
  switch (filtro) {
    case 'SEM_UNIDADE':
      return linhas.filter((l) => l.unidadeId == null);
    case 'SEM_USO':
      return linhas.filter((l) => !classificado(l));
    case 'PEQUENOS':
      return linhas.filter((l) => l.areaM2 < AREA_PEQUENA_M2);
    default:
      return [...linhas];
  }
}

/** O que gravar: o uso do kernel e, se é um uso criado pela organização, o id dele. */
export interface EscolhaDeUso {
  uso: UsoDoAmbiente;
  usoDoCatalogo: string | null;
}

export function comandosDeUso(linhas: readonly LinhaDoAmbiente[], ids: ReadonlySet<string>, escolha: UsoDoAmbiente | EscolhaDeUso | null): Command[] {
  const e: EscolhaDeUso | null = typeof escolha === 'string' ? { uso: escolha, usoDoCatalogo: null } : escolha;
  const uso = e?.uso ?? null;
  const doCatalogo = e?.usoDoCatalogo ?? null;
  // O uso criado só vai quando há um; o padrão (sem ele) já derruba o criado no kernel.
  const campos = doCatalogo ? { uso, usoDoCatalogo: doCatalogo } : { uso };
  return linhas
    .filter((l) => ids.has(l.id) && ((l.uso ?? null) !== uso || (l.usoDoCatalogo ?? null) !== doCatalogo))
    .map((l): Command => (l.etiquetaId ? { type: 'SetSpaceLabelProps', labelId: l.etiquetaId, ...campos } : { type: 'NameSpace', spaceId: l.id, name: l.rotulo, ...campos }));
}

/**
 * As primeiras linhas do rótulo do ambiente na planta (06/12/2026): *"Na visualização em planta o uso do ambiente
 * deve ser exibido. Inserir em exibir se o usuário deseja mostrar o nome original do ambiente"*. FONTE ÚNICA do
 * editor e da tela Ambientes.
 *   - com uso, a 1ª linha é o uso; sem, `semUso` (a tela: "a classificar") ou, sem ele, o próprio nome;
 *   - `nomeOriginal` acrescenta o nome ("Ambiente 6") abaixo — só quando ele já não é o que está escrito.
 */
export function primeirasLinhasDoRotulo(
  a: { rotulo: string; rotuloDoUso: string | null },
  opcoes: { nomeOriginal: boolean; semUso?: string },
): string[] {
  const primeira = a.rotuloDoUso ?? opcoes.semUso ?? a.rotulo;
  return opcoes.nomeOriginal && a.rotulo !== primeira ? [primeira, a.rotulo] : [primeira];
}

/**
 * EXCLUIR UM USO CRIADO (revisão de 06/12/2026): os ambientes que o usam voltam a "a classificar" — mas o kernel
 * RECUSA editar a cópia (pavimento vinculado ao tipo, instância de grupo), e um lote com uma cópia não apagava nada.
 * O comando vai só às etiquetas de ORIGEM; a propagação limpa as cópias. `ambientes` conta todas (as cópias também
 * voltam) — é o número que a confirmação mostra.
 */
export function comandosParaExcluirUso(model: BlueprintModel, ...ids: string[]): { comandos: Command[]; ambientes: number } {
  const todas = model.labels.filter((l) => l.usoDoCatalogo != null && ids.includes(l.usoDoCatalogo));
  if (todas.length === 0) return { comandos: [], ambientes: 0 };
  const vinculados = new Set(model.levels.filter((l) => l.tipoDeId !== undefined).map((l) => l.id));
  const copias = copiasDeInstancia(model);
  const origens = todas.filter((l) => !vinculados.has(l.levelId) && !copias.has(l.uid));
  return { comandos: origens.map((l): Command => ({ type: 'SetSpaceLabelProps', labelId: l.id, uso: null })), ambientes: todas.length };
}

/**
 * VAZIO — SEM PISO (17/12/2026): os comandos que ligam (`true`) ou desligam a marca nos ambientes `ids` — só nos que
 * mudam. Sem etiqueta, ligar dá ao ambiente o nome que a tela mostra (como o Uso faz); desligar nele não tem o que fazer.
 */
export function comandosDoPiso(linhas: readonly LinhaDoAmbiente[], ids: ReadonlySet<string>, semPiso: boolean): Command[] {
  return linhas
    .filter((l) => ids.has(l.id) && !!l.semPiso !== semPiso && (l.etiquetaId || semPiso))
    .map((l): Command => (l.etiquetaId ? { type: 'SetSpaceLabelProps', labelId: l.etiquetaId, semPiso } : { type: 'NameSpace', spaceId: l.id, name: l.rotulo, semPiso: true }));
}

/**
 * PAREDES INTEIRAS (18/12/2026): só a área comum — com etiqueta (nome) e sem unidade — leva a marca; o resto dos
 * marcados fica de fora (contra unidade quem fica com a parede é a unidade). Só o que muda.
 */
export function comandosDasParedesInteiras(linhas: readonly LinhaDoAmbiente[], ids: ReadonlySet<string>, ligar: boolean): Command[] {
  return linhas
    .filter((l) => ids.has(l.id) && eAreaComum(l) && !!l.paredesInteiras !== ligar)
    .map((l): Command => ({ type: 'SetSpaceLabelProps', labelId: l.etiquetaId!, paredesInteiras: ligar }));
}

/** Área comum na tela Ambientes: com nome (etiqueta) e sem unidade. */
export function eAreaComum(l: LinhaDoAmbiente): boolean {
  return l.etiquetaId != null && l.nome !== '' && l.unidadeId == null;
}

export function comandosDeUnidade(linhas: readonly LinhaDoAmbiente[], ids: ReadonlySet<string>, unidadeId: string | null): Command[] {
  return linhas
    .filter((l) => ids.has(l.id) && (l.unidadeId ?? null) !== unidadeId)
    .map((l): Command => ({ type: 'SetUnidadeDoAmbiente', spaceId: l.id, unidadeId, nome: l.rotulo }));
}

// ── Cores da planta na tela Ambientes (06/12/2026) ─────────────────────────────────────────────────────
// *"ficou ruim para classificar o uso … tem que ficar abrindo a tela de ambiente fechar para voltar a planta"*:
// a tela ganhou a planta grande, e as cores mostram o progresso — branco = falta classificar.

/** Uma cor clara por uso (os botões de uso usam a mesma — servem de legenda). FONTE ÚNICA. */
export const COR_DO_USO: Record<UsoDoAmbiente, string> = {
  SALA: '#fed7aa',
  VARANDA: '#fecdd3',
  ESCRITORIO: '#fbcfe8',
  DORMITORIO: '#ddd6fe',
  SUITE: '#e9d5ff',
  BANHEIRO: '#a5f3fc',
  LAVABO: '#99f6e4',
  COZINHA: '#bbf7d0',
  AREA_DE_SERVICO: '#d9f99d',
  CIRCULACAO: '#e2e8f0',
  GARAGEM: '#d6d3d1',
  DEPOSITO: '#e7e5e4',
  OUTRO: '#cbd5e1',
};
export const COR_MARCADO = '#93c5fd';
export const COR_SOB_O_MOUSE = '#fcd34d';
export const COR_A_CLASSIFICAR = '#ffffff';

/**
 * A cor de cada cômodo na planta da tela: sob o mouse > marcado > cor do uso > branco (a classificar). `corDoUso`
 * é a do catálogo da organização (`null` = a classificar, ou uso excluído); sem ela, a cor padrão do uso.
 */
export function coresDaTela(
  linhas: readonly LinhaDoAmbiente[],
  marcados: ReadonlySet<string>,
  sobOMouse: string | null,
  corDoUso: (l: LinhaDoAmbiente) => string | null = (l) => (l.uso ? COR_DO_USO[l.uso] : null),
): Map<string, string> {
  return new Map(linhas.map((l) => [l.id, l.id === sobOMouse ? COR_SOB_O_MOUSE : marcados.has(l.id) ? COR_MARCADO : (corDoUso(l) ?? COR_A_CLASSIFICAR)]));
}

// ── Classificar em sequência (06/12/2026) ─────────────────────────────────────────────────────────────────
const COMPARAR_NOMES = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

/**
 * A ordem em que o "próximo a classificar" anda: a do agrupamento padrão da tela — por unidade (área comum / sem
 * unidade por último) e, dentro dela, pelo nome com número natural ("Ambiente 2" antes de "Ambiente 10").
 */
export function ordemParaClassificar<L extends LinhaDoAmbiente>(linhas: readonly L[], rotuloDaUnidade: ReadonlyMap<string, string>): L[] {
  const unidade = (l: L) => (l.unidadeId ? (rotuloDaUnidade.get(l.unidadeId) ?? l.unidadeId) : null);
  return [...linhas].sort((a, b) => {
    const ua = unidade(a);
    const ub = unidade(b);
    if (ua !== ub) {
      if (ua === null) return 1;
      if (ub === null) return -1;
      const c = COMPARAR_NOMES.compare(ua, ub);
      if (c !== 0) return c;
    }
    return COMPARAR_NOMES.compare(a.rotulo, b.rotulo);
  });
}

/**
 * O primeiro SEM uso depois de `depoisDe` (no fim, volta ao começo). `ignorar` = os que acabaram de ser
 * classificados — as linhas só chegam atualizadas no render seguinte. `null` = não sobrou nenhum.
 */
export function proximoAClassificar(
  ordem: readonly LinhaDoAmbiente[],
  depoisDe: string | null,
  ignorar: ReadonlySet<string>,
  /** Padrão: tem uso. A tela passa a regra do catálogo (uso criado que foi excluído = a classificar). */
  classificado: (l: LinhaDoAmbiente) => boolean = (l) => !!l.uso,
): string | null {
  const n = ordem.length;
  const i = depoisDe ? ordem.findIndex((l) => l.id === depoisDe) : -1;
  for (let k = 1; k <= n; k++) {
    const l = ordem[(((i + k) % n) + n) % n];
    if (!classificado(l) && !ignorar.has(l.id)) return l.id;
  }
  return null;
}
