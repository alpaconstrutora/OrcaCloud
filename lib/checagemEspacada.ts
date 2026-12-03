/**
 * Checagem de "há versão nova?" que só bate no servidor quando faz sentido:
 * com a aba VISÍVEL e se a última checagem foi há mais de `intervaloMinimoMs`.
 *
 * ─── POR QUE EXISTE ─────────────────────────────────────────────────────────
 *
 * 03/12/2026: a conta Hobby do Vercel estourou 1M de requisições no mês e o
 * site foi pausado. A causa principal foram os chunks sem cache longo (ver
 * `public/_headers`), mas as checagens de versão somavam por conta própria:
 * o service worker (`index.tsx`) e o aviso de versão nova
 * (`components/AvisoVersaoNova.tsx`) perguntavam ao servidor a CADA volta para
 * a aba — e o timer seguia disparando em aba escondida o dia inteiro. Quem
 * troca de aba dezenas de vezes por hora fazia dezenas de requisições inúteis.
 *
 * Aba escondida não pergunta; ao voltar, pergunta se a última resposta já
 * passou do intervalo mínimo.
 */
export function criarChecagemEspacada(
  checar: () => void | Promise<void>,
  intervaloMinimoMs: number,
  agora: () => number = Date.now,
): () => void {
  let ultima = -Infinity;
  return () => {
    if (document.visibilityState !== 'visible') return;
    if (agora() - ultima < intervaloMinimoMs) return;
    ultima = agora();
    void checar();
  };
}
