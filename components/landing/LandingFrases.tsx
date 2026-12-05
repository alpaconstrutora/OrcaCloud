import React from 'react';
import { useMovimentoReduzido } from './useMovimentoReduzido';

/** Uma frase por tela; entra quando chega à vista. Sem observador ou com movimento reduzido, já visível. */
const Frase: React.FC<{ texto: string }> = ({ texto }) => {
    const reduz = useMovimentoReduzido();
    const anima = !reduz && typeof window !== 'undefined' && 'IntersectionObserver' in window;
    const ref = React.useRef<HTMLParagraphElement>(null);
    const [visivel, setVisivel] = React.useState(!anima);

    React.useEffect(() => {
        if (!anima || !ref.current) return;
        const obs = new IntersectionObserver(entradas => {
            if (entradas.some(e => e.isIntersecting)) { setVisivel(true); obs.disconnect(); }
        }, { threshold: 0.4 });
        obs.observe(ref.current);
        return () => obs.disconnect();
    }, [anima]);

    return (
        <div className="flex min-h-[70svh] items-center">
            <p ref={ref} data-visivel={visivel} className="landing-frase landing-serifa mx-auto max-w-4xl px-6 text-center text-[2rem] leading-[1.15] sm:px-10 sm:text-5xl lg:text-6xl">
                {texto}
            </p>
        </div>
    );
};

/** A tese do gestor, frase a frase. */
const LandingFrases: React.FC<{ frases: string[] }> = ({ frases }) => (
    <section aria-label="A proposta">
        {frases.map((f, i) => <Frase key={i} texto={f} />)}
    </section>
);

export default LandingFrases;
