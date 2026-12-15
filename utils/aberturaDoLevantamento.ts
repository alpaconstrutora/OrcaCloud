/**
 * "Abrir no orçamento" da Planta (F3b dos 5 níveis, 15/12/2026): a Planta pede, o orçamento atende.
 *
 * A Planta navega até o orçamento de destino (o AppRouter carrega o projeto e troca a vista); quando o editor do
 * orçamento acha a planta dele, abre a tela "Levantamento da Planta" se houver pedido PARA ELE. O pedido vive na sessão
 * da aba (sobrevive à carga preguiçosa do editor) e é consumido na primeira leitura — reabrir o orçamento depois não
 * reabre a tela.
 */
const CHAVE = 'orcamento:abrir-levantamento';

export function pedirAberturaDoLevantamento(orcamentoId: string): void {
  try {
    sessionStorage.setItem(CHAVE, orcamentoId);
  } catch {
    // Sem sessionStorage (modo privado restrito): o orçamento abre, só sem a tela — a pessoa clica em "Planta".
  }
}

/** `true` (uma vez) se a Planta pediu para abrir a tela neste orçamento. */
export function consumirAberturaDoLevantamento(orcamentoId: string): boolean {
  try {
    if (sessionStorage.getItem(CHAVE) !== orcamentoId) return false;
    sessionStorage.removeItem(CHAVE);
    return true;
  } catch {
    return false;
  }
}
