/**
 * Barra inferior × folha "Mais" dos portais no CELULAR — a regra é uma só para
 * todos os portais (Corretor, Cliente): até `lugares` abas cabem todas na barra,
 * sem "Mais"; acima disso a barra fica com as `lugares - 1` primeiras e o resto
 * vai para "Mais".
 *
 * `ordem` é a prioridade do celular de cada portal (o que vem primeiro na rua);
 * só entra o que está em `habilitadas`, e id fora de `ordem` não entra.
 *
 * Por que em um lugar só (29/11/2026, plano 2026-11-29-portal-cliente-celular):
 * o Portal do Cliente fazia a conta à mão com "sempre 4 + Mais", e um cliente
 * com 3 abas via 3 abas + um "Mais" que só continha a Ajuda.
 */
export const LUGARES_NA_BARRA = 5;

export function dividirNaBarra<T extends string>(
  habilitadas: readonly string[],
  ordem: readonly T[],
  lugares: number = LUGARES_NA_BARRA,
): { barra: T[]; mais: T[] } {
  const todas = ordem.filter(id => habilitadas.includes(id));
  if (todas.length <= lugares) return { barra: todas, mais: [] };
  return { barra: todas.slice(0, lugares - 1), mais: todas.slice(lugares - 1) };
}
