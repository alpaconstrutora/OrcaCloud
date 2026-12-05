import React from 'react';
import {
    celulasDaFachada, ROTULO_DA_SITUACAO, type CelulaDaFachada, type FachadaDaVista, type UnidadeDaFachada,
} from '../../utils/landingFachada';

/** As células que se desenham: só as de unidade que o servidor devolveu (apagada ou fora do empreendimento → some; a que mudou de torre no mesmo empreendimento continua — o editor a mostra como "unidade de outra torre"). */
export function celulasComUnidade(fachadas: readonly FachadaDaVista[] | undefined, unidades: readonly UnidadeDaFachada[]) {
    const porId = new Map(unidades.map(u => [u.id, u]));
    return (fachadas ?? []).flatMap(f => {
        const cs = celulasDaFachada(f);
        const linhas = f.celulas.length;
        return cs.flatMap(c => {
            const unidade = c.unit_id ? porId.get(c.unit_id) : undefined;
            return unidade ? [{ fachada: f.id, celula: c, unidade, deBaixo: linhas - 1 - c.linha }] : [];
        });
    });
}

const pontos = (c: CelulaDaFachada) => c.pontos.map(p => `${p.x},${p.y}`).join(' ');

/**
 * LANDING E3 (docs/planos/2026-12-05-oportunidade-landing-e3-plano.md, Task 3): as unidades sobre o render da
 * fachada, na situação de hoje. SVG em fração da imagem (viewBox 0–1, sem manter proporção), dentro do quadro que
 * aproxima — acompanha a imagem em qualquer largura. Indisponível aparece só como contorno, sem cartão.
 */
const FachadaNaVista: React.FC<{
    fachadas: FachadaDaVista[] | undefined;
    unidades: UnidadeDaFachada[];
    /** O id da unidade com o cartão aberto. */
    aberta: string | null;
    reduz: boolean;
    onAbrir: (id: string, el: SVGElement) => void;
}> = ({ fachadas, unidades, aberta, reduz, onAbrir }) => {
    const celulas = celulasComUnidade(fachadas, unidades);
    if (celulas.length === 0) return null;
    return (
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            {celulas.map(({ fachada, celula, unidade, deBaixo }) => {
                const chave = `${fachada}-${celula.linha}-${celula.coluna}`;
                const acende = reduz ? '' : ' landing-celula-acende';
                const estilo = reduz ? undefined : { animationDelay: `${Math.min(deBaixo * 80, 2000)}ms` };
                if (unidade.situacao === 'indisponivel') {
                    return <polygon key={chave} aria-hidden="true" points={pontos(celula)} vectorEffect="non-scaling-stroke"
                        data-situacao="indisponivel" className={`landing-celula${acende}`} style={estilo} />;
                }
                const abrir = (el: SVGElement) => onAbrir(unidade.id, el);
                return (
                    <polygon key={chave} role="button" tabIndex={0} points={pontos(celula)} vectorEffect="non-scaling-stroke"
                        aria-label={`Unidade ${unidade.nome}, ${ROTULO_DA_SITUACAO[unidade.situacao]}`}
                        aria-expanded={aberta === unidade.id}
                        data-situacao={unidade.situacao}
                        className={`landing-celula${acende}`} style={estilo}
                        onClick={e => abrir(e.currentTarget)}
                        onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(e.currentTarget); }
                        }} />
                );
            })}
        </svg>
    );
};

export default FachadaNaVista;
