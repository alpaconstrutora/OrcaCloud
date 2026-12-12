import { useSyncExternalStore } from 'react';

/**
 * MODO CANETA da Planta Inteligente (11/12/2026, pedido do usuário: "a planta também está
 * adaptada para tablet com caneta?").
 *
 * Ligado: a CANETA usa a ferramenta e o DEDO só navega (1 dedo move a vista, pinça dá zoom) —
 * o padrão dos apps de desenho no tablet. Sem isso, a mão apoiada na tela enquanto se desenha
 * virava um segundo "mouse" da ferramenta (laço, mover peça) junto com a caneta.
 *
 * Três estados guardados NO APARELHO (`localStorage` — é escolha do tablet, não da planta):
 *   - `null`  — nunca decidido: liga SOZINHO na 1ª vez que a caneta encosta no desenho;
 *   - `true`  — ligado (pela caneta ou pelo botão "Caneta");
 *   - `false` — o usuário DESLIGOU no botão: a caneta não religa sozinha; só o botão religa.
 *
 * Um só estado para o editor inteiro (planta, elevações/cortes e o botão): store de módulo,
 * lido com `useSyncExternalStore`.
 */
const CHAVE = 'blueprint:modoCaneta';

type Valor = boolean | null;

function ler(): Valor {
  try {
    const v = localStorage.getItem(CHAVE);
    return v === 'ligado' ? true : v === 'desligado' ? false : null;
  } catch {
    return null;
  }
}

let atual: Valor = typeof window === 'undefined' ? null : ler();
const ouvintes = new Set<() => void>();

function gravar(v: Valor) {
  atual = v;
  try {
    if (v === null) localStorage.removeItem(CHAVE);
    else localStorage.setItem(CHAVE, v ? 'ligado' : 'desligado');
  } catch {
    // sem localStorage (modo privado): vale só nesta aba
  }
  ouvintes.forEach((f) => f());
}

/** `null` = nunca decidido. Para quem precisa saber se o botão deve aparecer. */
export function modoCanetaAtual(): Valor {
  return atual;
}

/** A caneta encostou no desenho: liga, a não ser que o usuário já tenha decidido. */
export function canetaEncostou() {
  if (atual === null) gravar(true);
}

export function definirModoCaneta(ligado: boolean) {
  gravar(ligado);
}

/** Só para testes: volta ao "nunca decidido". */
export function esquecerModoCaneta() {
  gravar(null);
}

export function useModoCaneta(): Valor {
  return useSyncExternalStore(
    (avisar) => {
      ouvintes.add(avisar);
      return () => ouvintes.delete(avisar);
    },
    () => atual,
    () => null,
  );
}
