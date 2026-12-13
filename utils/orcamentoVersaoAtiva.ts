import type { BudgetEntry, ProjectSettings } from '../types';

/**
 * Copia os itens vivos do orçamento para a versão ativa (`settings.versions`).
 *
 * Toda gravação de `projects.budget` tem de passar por aqui. A versão ativa é o
 * que "Carregar versão" restaura: se ela ficar com os itens antigos, reabrir a
 * versão desfaz em silêncio o que foi gravado por fora do editor (até 13/12/2026
 * o "Aplicar no orçamento" da Planta não espelhava, e a versão ficava sem as
 * linhas da planta).
 *
 * Sem versão ativa (ou sem versões), devolve os settings como vieram.
 */
export function espelharNaVersaoAtiva(settings: ProjectSettings, budget: BudgetEntry[]): ProjectSettings {
  if (!settings.activeVersionId || (settings.versions?.length ?? 0) === 0) return settings;
  return {
    ...settings,
    versions: settings.versions!.map((v) =>
      v.id === settings.activeVersionId ? { ...v, budget: JSON.parse(JSON.stringify(budget)) } : v,
    ),
  };
}
