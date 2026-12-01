/**
 * "Há versão nova no ar?" — sem depender do service worker.
 *
 * ─── POR QUE ISTO EXISTE ────────────────────────────────────────────────────
 *
 * Medido em 01/12/2026: duas correções da Planta Inteligente no ar desde as
 * 21:43 e as 22:22 (UTC), e às 23:34 o usuário — DEPOIS de recarregar —
 * importou de novo com o código antigo (a parede que a correção movia estava
 * na posição antiga, no banco). A recarga automática de `index.tsx` só dispara
 * quando um SERVICE WORKER novo assume; quando ele não troca, ou a página veio
 * do cache de navegação (NetworkFirst com 4 s de limite), a aba fica no código
 * velho sem ninguém saber.
 *
 * Aqui a pergunta vai direto ao servidor: o `index.html` do ar aponta para qual
 * bundle? Se não é o que esta aba carregou, há versão nova. O `fetch` do
 * próprio código não é navegação, então o SW não o atende do cache.
 */
import { CACHE_NAVEGACAO } from './cacheDeNavegacao';

const BUNDLE = /\/assets\/index-[\w-]+\.js/;

/** O bundle de entrada citado num `index.html`, ou null (dev, página de erro). */
export function bundleDoHtml(html: string): string | null {
  return html.match(BUNDLE)?.[0] ?? null;
}

/** O bundle de entrada que ESTA aba carregou, ou null (dev). */
export function bundleCarregado(doc: Document = document): string | null {
  for (const s of Array.from(doc.scripts)) {
    const m = s.src.match(BUNDLE);
    if (m) return m[0];
  }
  return null;
}

/**
 * O bundle do ar, quando difere do desta aba; null quando é o mesmo ou quando
 * não dá para saber (sem rede, dev, resposta sem bundle). Na dúvida, não avisa.
 */
export async function bundleNovoNoAr(carregado = bundleCarregado()): Promise<string | null> {
  if (!carregado) return null;
  try {
    const r = await fetch(`/?versao=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const noAr = bundleDoHtml(await r.text());
    return noAr && noAr !== carregado ? noAr : null;
  } catch {
    return null;
  }
}

/**
 * Recarrega pegando a versão nova: apaga antes a página guardada pelo SW — sem
 * isso, se a rede demorar mais que o limite do NetworkFirst, a recarga cai de
 * novo no HTML velho.
 */
export async function recarregarNaVersaoNova(): Promise<void> {
  try {
    if ('caches' in window) await caches.delete(CACHE_NAVEGACAO);
  } finally {
    window.location.reload();
  }
}
