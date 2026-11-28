import React from 'react';

/**
 * §6.13 do guia (docs/ui_ux_guia_unificado.md): o detalhe de uma linha expandida numa tabela que rola na
 * horizontal acompanha a rolagem (`sticky` à esquerda) e não passa da área VISÍVEL da tabela.
 *
 * O limite vem do contêiner que rola (`.overflow-auto` do StandardTable ou `.overflow-x-auto` de tabela feita
 * à mão), não da tela: com `100vw` o texto passava ~100 px da área num notebook de 1280 (Rotinas automáticas,
 * 16/11/2026), e no Portal do Investidor, a 390 px, o "Tenho interesse" ficava em x=364–519 numa tela de 378
 * (28/11/2026) — a linha aberta herdava os 820 px mínimos da tabela.
 *
 * `folga` = o deslocamento à esquerda (`className`, ex. `left-3` = 12) + a mesma folga à direita.
 */
export function DetalheVisivel({ id, rotulo, className = 'left-3', folga = 24, children }: {
    id?: string;
    rotulo: string;
    /** Deslocamento sticky (Tailwind `left-*`) — combine com a `folga`. */
    className?: string;
    folga?: number;
    children: React.ReactNode;
}) {
    const ref = React.useRef<HTMLDivElement>(null);
    const [maximo, setMaximo] = React.useState<number | null>(null);
    React.useLayoutEffect(() => {
        const rolagem = ref.current?.closest<HTMLElement>('.overflow-auto, .overflow-x-auto');
        if (!rolagem) return;
        const medir = () => { if (rolagem.clientWidth > 0) setMaximo(Math.min(768, rolagem.clientWidth - folga)); };
        medir();
        if (typeof ResizeObserver === 'undefined') return;
        const observador = new ResizeObserver(medir);
        observador.observe(rolagem);
        return () => observador.disconnect();
    }, [folga]);
    return (
        <div
            ref={ref}
            id={id}
            role="region"
            aria-label={rotulo}
            className={`sticky max-w-3xl ${className}`}
            style={maximo ? { maxWidth: `${maximo}px` } : undefined}
        >
            {children}
        </div>
    );
}

export default DetalheVisivel;
