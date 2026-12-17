import React from 'react';
import './landing.css';
import type { DadosDaLanding } from '../../services/landingDaOportunidadeService';
import { frasesDaLanding, vistasDaLanding } from '../../utils/landingDaOportunidade';
import LandingAbertura from './LandingAbertura';
import LandingFrases from './LandingFrases';
import LandingLocal from './LandingLocal';
import LandingVistas from './LandingVistas';
import LandingNumeros from './LandingNumeros';
import LandingCronograma from './LandingCronograma';
import LandingRiscos from './LandingRiscos';
import FachadaQueAcende from '../paginaDeVenda/FachadaQueAcende';
import { paginaDeVendaPublica } from '../../utils/paginaDeVenda/fachadaQueAcende';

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
 * desenho — abertura, a página de venda (F2 de docs/planos/2026-12-15-pagina-de-venda.md, se publicada), frases, vistas (E2), onde fica, os números, cronograma, riscos — e o `rodape` (o "Tenho interesse").
 * Números, cronograma e riscos vêm da versão publicada; sem versão, a página fica com abertura, frases e local.
 */
const LandingDaOportunidade: React.FC<{ dados: Extract<DadosDaLanding, { estado: 'ativa' }>; rodape: React.ReactNode }> = ({ dados, rodape }) => {
    useForaDosBuscadores();
    const { oportunidade: op, versao } = dados;
    const frases = frasesDaLanding(op);
    const vistas = vistasDaLanding(op);
    const paginaDeVenda = React.useMemo(() => paginaDeVendaPublica(op.pagina_de_venda), [op.pagina_de_venda]);

    return (
        <main className="landing min-h-screen">
            <LandingAbertura op={op} />
            {paginaDeVenda && (
                <FachadaQueAcende pagina={paginaDeVenda.pagina} unidades={paginaDeVenda.unidades} plantas={paginaDeVenda.plantas}
                    nomeDoEmpreendimento={op.local?.empreendimento_nome || op.title} />
            )}
            {frases.length > 0 && <LandingFrases frases={frases} />}
            {vistas.length > 0 && <LandingVistas vistas={vistas} areas={op.areas_de_lazer ?? []} unidades={op.unidades_da_fachada ?? []} />}
            <LandingLocal local={op.local} />
            {versao && (
                <>
                    <LandingNumeros versao={versao} />
                    <LandingCronograma marcos={versao.calculo?.graficos?.marcos} />
                    <LandingRiscos riscos={versao.relatorio?.riscos} />
                </>
            )}
            {rodape}
        </main>
    );
};

export default LandingDaOportunidade;
