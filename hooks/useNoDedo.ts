import { useSyncExternalStore } from 'react';

const CONSULTA = '(pointer: coarse)';

/**
 * `true` quando o ponteiro principal é o DEDO (tablet, celular) — a mesma consulta da variante
 * `pointer-coarse:` do Tailwind, para o JS decidir junto com o CSS (11/12/2026, Planta no tablet:
 * o painel lateral vira gaveta sobre o desenho só no dedo).
 *
 * Sem `matchMedia` (jsdom, testes) responde `false`: o padrão é o computador.
 */
export function useNoDedo(): boolean {
    return useSyncExternalStore(
        (avisar) => {
            if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
            const mq = window.matchMedia(CONSULTA);
            mq.addEventListener('change', avisar);
            return () => mq.removeEventListener('change', avisar);
        },
        () => (typeof window === 'undefined' || typeof window.matchMedia !== 'function' ? false : window.matchMedia(CONSULTA).matches),
        () => false,
    );
}
