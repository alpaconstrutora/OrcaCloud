import { useSyncExternalStore } from 'react';

/**
 * `true` quando a janela tem pelo menos `px` de largura — o mesmo corte dos
 * prefixos do Tailwind (`md` = 768, `lg` = 1024), para o JS decidir junto com o CSS.
 *
 * Sem `matchMedia` (jsdom, testes) responde `true`: o padrão é o computador.
 */
export function useLarguraMinima(px: number): boolean {
    const consulta = `(min-width: ${px}px)`;
    return useSyncExternalStore(
        (avisar) => {
            if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
            const mq = window.matchMedia(consulta);
            mq.addEventListener('change', avisar);
            return () => mq.removeEventListener('change', avisar);
        },
        () => (typeof window === 'undefined' || typeof window.matchMedia !== 'function') ? true : window.matchMedia(consulta).matches,
        () => true,
    );
}
