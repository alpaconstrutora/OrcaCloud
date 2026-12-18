/**
 * Pilha das camadas abertas (`Sheet` e `Modal`), da mais antiga à mais recente. `Escape` fecha
 * SÓ a do topo: um seletor em drawer (`ClientSelect`) aberto por cima de um formulário em `Sheet`
 * não pode derrubar os dois com uma tecla — antes, cada um ouvia `keydown` em `document` por conta
 * própria e todos fechavam. O `Modal` entrou em 18/12/2026: o Esc numa pergunta (`useConfirm`,
 * `useEscolha`) feita por uma gaveta fechava também a gaveta.
 */
const pilha: symbol[] = [];

/** Põe a camada no topo; devolve a saída dela. */
export function entrarNaPilha(id: symbol): () => void {
  pilha.push(id);
  return () => {
    const i = pilha.lastIndexOf(id);
    if (i >= 0) pilha.splice(i, 1);
  };
}

export const noTopoDaPilha = (id: symbol): boolean => pilha[pilha.length - 1] === id;
