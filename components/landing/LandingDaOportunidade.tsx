import React from 'react';
import './landing.css';
import type { DadosDaLanding } from '../../services/landingDaOportunidadeService';
import type { ImovibRisk } from '../../types/imovib';
import { frasesDaLanding } from '../../utils/landingDaOportunidade';
import LandingAbertura from './LandingAbertura';
import LandingFrases from './LandingFrases';
import LandingLocal from './LandingLocal';
import LandingNumeros from './LandingNumeros';
import LandingCronograma from './LandingCronograma';
import LandingRiscos from './LandingRiscos';

/** Fora dos buscadores enquanto a página está aberta: o link é pessoal. */
function useForaDosBuscadores() {
    React.useEffect(() => {
        const meta = document.createElement('meta');
        meta.name = 'robots';
        meta.content = 'noindex';
        document.head.appendChild(meta);
        return () => meta.remove();
    }, []);
}

/**
 * LANDING DA OPORTUNIDADE (E1, docs/planos/2026-12-04-oportunidade-landing-design.md): a peça de venda, na ordem do
 * desenho — abertura, frases, onde fica, os números, cronograma, riscos — e o `rodape` (o "Tenho interesse").
 * Números, cronograma e riscos vêm da versão publicada; sem versão, a página fica com abertura, frases e local.
 */
const LandingDaOportunidade: React.FC<{ dados: Extract<DadosDaLanding, { estado: 'ativa' }>; rodape: React.ReactNode }> = ({ dados, rodape }) => {
    useForaDosBuscadores();
    const { oportunidade: op, versao } = dados;
    const frases = frasesDaLanding(op);

    return (
        <main className="landing min-h-screen">
            <LandingAbertura op={op} />
            {frases.length > 0 && <LandingFrases frases={frases} />}
            <LandingLocal local={op.local} />
            {versao && (
                <>
                    <LandingNumeros versao={versao} />
                    <LandingCronograma marcos={versao.calculo?.graficos?.marcos} />
                    <LandingRiscos riscos={versao.relatorio?.riscos as ImovibRisk[] | undefined} />
                </>
            )}
            {rodape}
        </main>
    );
};

export default LandingDaOportunidade;
