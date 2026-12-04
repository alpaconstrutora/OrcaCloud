import React from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import './landing.css';
import { landingService, type DadosDaLanding } from '../../services/landingDaOportunidadeService';
import { investorPortalTokenService } from '../../services/investorPortalTokenService';
import LandingDaOportunidade from './LandingDaOportunidade';
import LandingInteresse from './LandingInteresse';
import { AvisoDaLanding, CaptacaoEncerrada } from './LandingAvisos';

/**
 * A apresentação aberta de DENTRO do Portal do Investidor (landing, E1): tela cheia sobre o portal. O token do portal
 * fica na memória — nunca vai para endereço, link ou texto. O interesse segue o caminho de hoje do investidor
 * (fn_investor_portal_submit_interest, um por investidor na oportunidade).
 */
const LandingNoPortal: React.FC<{ portalToken: string; opportunityId: string; onVoltar: () => void }> = ({ portalToken, opportunityId, onVoltar }) => {
    const [dados, setDados] = React.useState<DadosDaLanding | null | undefined>(undefined);
    const [falhou, setFalhou] = React.useState(false);

    React.useEffect(() => {
        let vivo = true;
        landingService.lerPeloPortal(portalToken, opportunityId)
            .then(d => { if (vivo) setDados(d); })
            .catch(() => { if (vivo) setFalhou(true); });
        return () => { vivo = false; };
    }, [portalToken, opportunityId]);

    // O portal por baixo não rola; Esc volta.
    React.useEffect(() => {
        const antes = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onVoltar(); };
        window.addEventListener('keydown', tecla);
        return () => { document.body.style.overflow = antes; window.removeEventListener('keydown', tecla); };
    }, [onVoltar]);

    const voltar = (
        <button type="button" onClick={onVoltar}
            className="landing fixed left-4 top-4 z-[60] inline-flex h-10 items-center gap-2 rounded-sm border border-[color:var(--landing-linha)] bg-[#0e0d0b]/80 px-4 text-sm text-[color:var(--landing-texto)] backdrop-blur hover:border-[color:var(--landing-ouro)]">
            <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Voltar ao portal
        </button>
    );

    let conteudo: React.ReactNode;
    if (falhou) conteudo = <AvisoDaLanding titulo="Não foi possível abrir a apresentação." />;
    else if (dados === undefined) conteudo = (
        <main className="landing flex min-h-[100svh] items-center justify-center" aria-busy="true">
            <Loader2 aria-label="Carregando" className="h-6 w-6 animate-spin text-[color:var(--landing-ouro)]" />
        </main>
    );
    else if (dados === null) conteudo = <AvisoDaLanding titulo="Esta apresentação não está disponível." />;
    else if (dados.estado === 'encerrada') conteudo = <CaptacaoEncerrada titulo={dados.oportunidade.title} contatoWhatsapp={dados.oportunidade.contato_whatsapp} />;
    else {
        const op = dados.oportunidade;
        conteudo = (
            <LandingDaOportunidade dados={dados} rodape={
                <LandingInteresse titulo={op.title} ticketMin={op.ticket_min ?? null} contatoWhatsapp={op.contato_whatsapp ?? null}
                    inicial={dados.destinatario}
                    enviar={async d => {
                        await investorPortalTokenService.submitInterestByToken(portalToken, {
                            opportunityId, name: d.nome, phone: d.telefone, role: 'investidor',
                            message: 'Interesse pela apresentação (Portal do Investidor).', valor: d.valor,
                        });
                    }} />
            } />
        );
    }

    return (
        <div role="dialog" aria-modal="true" aria-label="Apresentação da oportunidade" className="fixed inset-0 z-50 overflow-y-auto bg-[#0e0d0b]">
            {voltar}
            {conteudo}
        </div>
    );
};

export default LandingNoPortal;
