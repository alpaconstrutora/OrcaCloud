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
import type { Command, TipoDeAmbiente, UsoDoAmbiente } from './blueprintKernel';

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
  tipoDeAmbiente: TipoDeAmbiente | null;
  areaM2: number;
  perimetroM: number;
}

export type FiltroDosAmbientes = 'TODOS' | 'SEM_UNIDADE' | 'SEM_USO' | 'PEQUENOS';

export function filtrarAmbientes<L extends LinhaDoAmbiente>(linhas: readonly L[], filtro: FiltroDosAmbientes): L[] {
  switch (filtro) {
    case 'SEM_UNIDADE':
      return linhas.filter((l) => l.unidadeId == null);
    case 'SEM_USO':
      return linhas.filter((l) => l.uso == null);
    case 'PEQUENOS':
      return linhas.filter((l) => l.areaM2 < AREA_PEQUENA_M2);
    default:
      return [...linhas];
  }
}

export function comandosDeUso(linhas: readonly LinhaDoAmbiente[], ids: ReadonlySet<string>, uso: UsoDoAmbiente | null): Command[] {
  return linhas
    .filter((l) => ids.has(l.id) && (l.uso ?? null) !== uso)
    .map((l): Command => (l.etiquetaId ? { type: 'SetSpaceLabelProps', labelId: l.etiquetaId, uso } : { type: 'NameSpace', spaceId: l.id, name: l.rotulo, uso }));
}

export function comandosDeUnidade(linhas: readonly LinhaDoAmbiente[], ids: ReadonlySet<string>, unidadeId: string | null): Command[] {
  return linhas
    .filter((l) => ids.has(l.id) && (l.unidadeId ?? null) !== unidadeId)
    .map((l): Command => ({ type: 'SetUnidadeDoAmbiente', spaceId: l.id, unidadeId, nome: l.rotulo }));
}
