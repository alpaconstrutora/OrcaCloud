/**
 * "Instalar no celular" do Portal do Cliente (plano 2026-11-30-portal-cliente-link-whatsapp-qr-instalar, parte 3).
 *
 * - Android/Chrome: o navegador avisa que dá para instalar (`beforeinstallprompt`);
 *   o pedido é guardado AQUI, no carregamento do módulo, porque o aviso pode chegar
 *   antes de o portal terminar de carregar. O botão o dispara depois.
 * - iPhone/iPad: não existe aviso nem pedido; o cliente usa "Compartilhar ›
 *   Adicionar à Tela de Início" e o portal só mostra os passos.
 *
 * O banner do app interno (`components/PWAInstallPrompt.tsx`) tem o próprio
 * ouvinte; os dois convivem (o portal pelo link nem monta aquele banner).
 */
import React from 'react';

interface PedidoDeInstalacao extends Event {
    prompt(): Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let pedidoGuardado: PedidoDeInstalacao | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach(f => f());

if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        pedidoGuardado = e as PedidoDeInstalacao;
        avisar();
    });
    window.addEventListener('appinstalled', () => { pedidoGuardado = null; avisar(); });
}

/** iPhone/iPad — inclusive o iPad que se apresenta como Mac. */
export function ehAparelhoApple(nav: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> = navigator): boolean {
    return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

/** Já está rodando como app instalado (aberto pelo ícone da tela inicial)? */
export function rodandoInstalado(): boolean {
    if (typeof window === 'undefined') return false;
    const nav = navigator as Navigator & { standalone?: boolean };
    return nav.standalone === true || !!window.matchMedia?.('(display-mode: standalone)').matches;
}

export type JeitoDeInstalar = 'pedido' | 'passos-apple' | 'nenhum';

export function useInstalarPortal() {
    const [, redesenhar] = React.useReducer((n: number) => n + 1, 0);
    React.useEffect(() => {
        ouvintes.add(redesenhar);
        return () => { ouvintes.delete(redesenhar); };
    }, []);

    const instalado = rodandoInstalado();
    const jeito: JeitoDeInstalar = instalado ? 'nenhum'
        : pedidoGuardado ? 'pedido'
        : ehAparelhoApple() ? 'passos-apple'
        : 'nenhum';

    /** Abre o pedido do navegador. `true` = o cliente aceitou. */
    const pedirInstalacao = React.useCallback(async (): Promise<boolean> => {
        const pedido = pedidoGuardado;
        if (!pedido) return false;
        await pedido.prompt();
        const { outcome } = await pedido.userChoice;
        pedidoGuardado = null;
        avisar();
        return outcome === 'accepted';
    }, []);

    return { instalado, jeito, pedirInstalacao };
}
