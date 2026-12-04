import React from 'react';

/** `prefers-reduced-motion: reduce` da pessoa (lido na montagem). Sem matchMedia, false. */
export function useMovimentoReduzido(): boolean {
    return React.useMemo(
        () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        [],
    );
}
