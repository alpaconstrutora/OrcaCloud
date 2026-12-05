import React from 'react';
import { Loader2 } from 'lucide-react';
import './landing.css';
import { landingService, type DadosDaLanding } from '../../services/landingDaOportunidadeService';
import LandingDaOportunidade from './LandingDaOportunidade';
import LandingInteresse from './LandingInteresse';
import { AvisoDaLanding, CaptacaoEncerrada } from './LandingAvisos';

/**
 * `/apresentacao/<token>` — sem login. O banco decide tudo (RPC SECURITY DEFINER): link desligado/vencido = null,
 * oportunidade despublicada ou captação vencida = encerrada.
 */
const LandingPublica: React.FC<{ token: string }> = ({ token }) => {
    const [dados, setDados] = React.useState<DadosDaLanding | null | undefined>(undefined);
    const [falhou, setFalhou] = React.useState(false);
    const [tentativa, setTentativa] = React.useState(0);

    React.useEffect(() => {
        let vivo = true;
        setFalhou(false);
        landingService.ler(token)
            .then(d => { if (vivo) setDados(d); })
            .catch(() => { if (vivo) setFalhou(true); });
        return () => { vivo = false; };
    }, [token, tentativa]);

    if (falhou) return (
        <AvisoDaLanding titulo="Não foi possível abrir a apresentação.">
            <button type="button" onClick={() => setTentativa(t => t + 1)} className="text-[color:var(--landing-ouro)] underline underline-offset-4">Tentar de novo</button>
        </AvisoDaLanding>
    );
    if (dados === undefined) return (
        <main className="landing flex min-h-[100svh] items-center justify-center" aria-busy="true">
            <Loader2 aria-label="Carregando" className="h-6 w-6 animate-spin text-[color:var(--landing-ouro)]" />
        </main>
    );
    if (dados === null) return (
        <AvisoDaLanding titulo="Este link não está mais disponível.">
            <p>Peça um novo link a quem enviou a apresentação.</p>
        </AvisoDaLanding>
    );
    if (dados.estado === 'encerrada') return <CaptacaoEncerrada titulo={dados.oportunidade.title} contatoWhatsapp={dados.oportunidade.contato_whatsapp} />;

    const op = dados.oportunidade;
    return (
        <LandingDaOportunidade dados={dados} rodape={
            <LandingInteresse titulo={op.title} ticketMin={op.ticket_min ?? null} contatoWhatsapp={op.contato_whatsapp ?? null}
                inicial={dados.destinatario} enviar={d => landingService.registrarInteresse(token, d)} />
        } />
    );
};

export default LandingPublica;
