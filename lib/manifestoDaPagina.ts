/**
 * Qual manifest (`<link rel="manifest">`) a página oferece para "instalar como app".
 *
 * O build (`vite-plugin-pwa`, `vite.config.ts`) injeta em TODA rota o manifest do
 * app interno ("Opura", `start_url: '/'`). Quem instala a partir de uma página
 * pública precisa do manifest DELA, senão o app instalado abre no login interno:
 * - ÒPURA Pro → `/pro.webmanifest` (`components/pro/ProPublico.tsx`);
 * - Portal do Cliente → `/portal-cliente.webmanifest` (`ClientPortalTokenGate`, App.tsx).
 *
 * `null` TIRA o manifest da página: o iPhone, sem manifest, guarda no ícone o
 * endereço da própria página (plano 2026-11-30-portal-cliente-link-whatsapp-qr-instalar, parte 3).
 *
 * Devolve a função que volta ao manifest de antes (para o `return` do useEffect).
 */
export function trocarManifesto(href: string | null): () => void {
    if (typeof document === 'undefined') return () => {};
    const atual = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const anterior = atual?.getAttribute('href') ?? null;

    if (href === null) {
        atual?.remove();
    } else if (atual) {
        atual.setAttribute('href', href);
    } else {
        const novo = document.createElement('link');
        novo.rel = 'manifest';
        novo.href = href;
        document.head.appendChild(novo);
    }

    return () => {
        const agora = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
        if (anterior === null) { agora?.remove(); return; }
        if (agora) { agora.setAttribute('href', anterior); return; }
        const volta = document.createElement('link');
        volta.rel = 'manifest';
        volta.href = anterior;
        document.head.appendChild(volta);
    };
}
