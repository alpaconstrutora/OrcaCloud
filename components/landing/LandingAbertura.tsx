import React from 'react';
import { OPPORTUNITY_TYPE_LABELS } from '../../services/investorPortalService';
import type { OportunidadeDaLanding } from '../../services/landingDaOportunidadeService';
import { nomeParaOInvestidor } from '../../utils/nomeParaOInvestidor';
import type { MidiaDaCapa } from '../../utils/capaDaOportunidade';
import { useMovimentoReduzido } from './useMovimentoReduzido';

/** A 1ª mídia da capa; sem capa, a imagem escolhida (thumbnail); sem nada, null (fundo liso). */
function midiaDaAbertura(op: OportunidadeDaLanding): MidiaDaCapa | null {
    const primeira = op.capa_midias?.[0];
    if (primeira?.url) return primeira;
    return op.thumbnail_url ? { url: op.thumbnail_url, tipo: 'IMAGEM', segundos: null } : null;
}

/** Tela cheia: o render (ou vídeo) aproximando devagar, com o nome, o tipo e a cidade por cima. */
const LandingAbertura: React.FC<{ op: OportunidadeDaLanding }> = ({ op }) => {
    const reduz = useMovimentoReduzido();
    const midia = midiaDaAbertura(op);
    const nome = nomeParaOInvestidor(op);
    const tipo = op.opportunity_type ? OPPORTUNITY_TYPE_LABELS[op.opportunity_type] : null;
    const cidade = [op.local?.cidade, op.local?.uf].filter(Boolean).join(', ');
    const linha = [tipo, cidade].filter(Boolean).join(' · ');
    const classeDaMidia = `absolute inset-0 h-full w-full object-cover ${reduz ? '' : 'landing-aproxima'}`;

    return (
        <section aria-label="Abertura" className="relative flex min-h-[100svh] items-end overflow-hidden">
            {midia && (midia.tipo === 'VIDEO' ? (
                <video data-testid="midia-da-abertura" className={classeDaMidia} src={midia.url}
                    autoPlay={!reduz} muted loop playsInline aria-hidden="true" />
            ) : (
                <img data-testid="midia-da-abertura" className={classeDaMidia} src={midia.url} alt="" />
            ))}
            {/* Escurece de baixo para cima: o texto lê em qualquer render. */}
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#0e0d0b] via-[#0e0d0b]/55 to-[#0e0d0b]/10" />
            <div className="relative mx-auto w-full max-w-6xl px-6 pb-16 sm:px-10 sm:pb-24">
                <h1 className="landing-serifa text-[2.75rem] leading-[1.02] sm:text-7xl lg:text-8xl">{nome}</h1>
                {linha && <p className="mt-5 text-base text-[color:var(--landing-texto-2)] sm:text-lg">{linha}</p>}
                <div aria-hidden="true" className="mt-8 h-px w-24 bg-[color:var(--landing-ouro)]" />
            </div>
        </section>
    );
};

export default LandingAbertura;
