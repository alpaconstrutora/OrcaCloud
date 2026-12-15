import type { BudgetEntry } from '../types/budget';
import { linhaDoEscopo } from './blueprintBudget';

/**
 * O lado da Engenharia das linhas que a Planta Inteligente manda ao orçamento (F4, 13/12/2026).
 *
 * As linhas da Planta têm id determinístico `bp:{estudo}:…` (ver `prefixoDoEstudo`); as medidas à mão
 * sobre a planta de fundo, `bp:{estudo}:med:…`. O orçamento só olha o id — não há outra marca de origem
 * na linha, e é o mesmo id que o envio usa para substituir em vez de empilhar.
 */

export type OrigemDaPlanta = 'PLANTA' | 'PLANTA_MEDIDO';

/** O estudo que gerou a linha, ou `null` se a linha não veio da Planta. */
export function estudoDaLinha(id: string | number | undefined | null): string | null {
  const m = /^bp:([^:]+):/.exec(String(id ?? ''));
  return m ? m[1] : null;
}

/** De onde a linha veio: derivada da planta, medida à mão sobre ela, ou `null` (outra origem). */
export function origemDaPlanta(id: string | number | undefined | null): OrigemDaPlanta | null {
  const estudo = estudoDaLinha(id);
  if (!estudo) return null;
  return linhaDoEscopo(String(id), estudo, 'MEDIDO') ? 'PLANTA_MEDIDO' : 'PLANTA';
}

export const ROTULO_DA_ORIGEM_DA_PLANTA: Record<OrigemDaPlanta, string> = {
  PLANTA: 'Planta',
  PLANTA_MEDIDO: 'Planta · medido',
};

export const AJUDA_DA_ORIGEM_DA_PLANTA: Record<OrigemDaPlanta, string> = {
  PLANTA: 'Linha gerada do quantitativo da Planta Inteligente: reenviar a planta substitui esta linha',
  PLANTA_MEDIDO: 'Linha medida à mão sobre a planta de fundo (Medições): só muda se a medição for refeita',
};

/** Os estudos que já mandaram linha a este orçamento, na ordem em que aparecem. */
export function estudosNoOrcamento(budget: readonly BudgetEntry[]): string[] {
  const vistos = new Set<string>();
  for (const e of budget) {
    const s = estudoDaLinha(e.id);
    if (s) vistos.add(s);
  }
  return [...vistos];
}

/**
 * A versão publicada (id do snapshot) de onde saíram as linhas DERIVADAS deste estudo — `null` se o
 * orçamento não tem nenhuma. As medidas à mão ficam de fora: não se recalculam de versão nova.
 *
 * Um envio substitui todas as derivadas de uma vez, então elas trazem o mesmo snapshot; se por algum
 * motivo vierem misturadas, vale o da maioria (a minoria seria resto de envio antigo).
 */
export function snapshotDasLinhasDaPlanta(budget: readonly BudgetEntry[], studyId: string): string | null {
  const contagem = new Map<string, number>();
  for (const e of budget) {
    if (!linhaDoEscopo(String(e.id), studyId, 'DERIVADO')) continue;
    const s = e.calculationMemory?.variables?.snapshot;
    if (typeof s === 'string' && s) contagem.set(s, (contagem.get(s) ?? 0) + 1);
  }
  let melhor: string | null = null;
  let n = 0;
  for (const [s, c] of contagem) if (c > n) [melhor, n] = [s, c];
  return melhor;
}

/**
 * A planta publicou versão depois do envio de ALGUMA linha derivada? Só afirma quando sabe: sem linha derivada, ou sem
 * versão publicada, não há o que comparar (`false`).
 *
 * Desde a F3 dos 5 níveis (15/12/2026) a tela do levantamento atualiza linha a linha: o orçamento pode ter linhas de
 * versões diferentes, e basta uma de versão anterior para haver o que atualizar (a maioria esconderia a minoria).
 */
export function plantaComVersaoNova(
  budget: readonly BudgetEntry[],
  studyId: string,
  ultimoSnapshotId: string | null | undefined,
): boolean {
  if (!ultimoSnapshotId) return false;
  return budget.some((e) => {
    if (!linhaDoEscopo(String(e.id), studyId, 'DERIVADO')) return false;
    const s = e.calculationMemory?.variables?.snapshot;
    return typeof s === 'string' && !!s && s !== ultimoSnapshotId;
  });
}
