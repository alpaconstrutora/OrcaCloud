import React from 'react';
import { Loader2, MessageCircle } from 'lucide-react';
import './landing.css';
import { landingService, type DadosDaLanding } from '../../services/landingDaOportunidadeService';
import { linkDoWhatsappDaLanding } from '../../utils/landingDaOportunidade';
import LandingDaOportunidade from './LandingDaOportunidade';
import LandingInteresse from './LandingInteresse';

/** Página curta, escura, com uma frase (link que não vale, captação encerrada, erro). */
const Aviso: React.FC<{ titulo: string; children?: React.ReactNode }> = ({ titulo, children }) => (
    <main className="landing flex min-h-[100svh] items-center">
        <div className="mx-auto max-w-2xl px-6 sm:px-10">
            <p className="landing-serifa text-3xl leading-tight sm:text-5xl">{titulo}</p>
            <div className="mt-8 text-[color:var(--landing-texto-2)]">{children}</div>
        </div>
    </main>
);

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
        <Aviso titulo="Não foi possível abrir a apresentação.">
            <button type="button" onClick={() => setTentativa(t => t + 1)} className="text-[color:var(--landing-ouro)] underline underline-offset-4">Tentar de novo</button>
        </Aviso>
    );
    if (dados === undefined) return (
        <main className="landing flex min-h-[100svh] items-center justify-center" aria-busy="true">
            <Loader2 aria-label="Carregando" className="h-6 w-6 animate-spin text-[color:var(--landing-ouro)]" />
        </main>
    );
    if (dados === null) return (
        <Aviso titulo="Este link não está mais disponível.">
            <p>Peça um novo link a quem enviou a apresentação.</p>
        </Aviso>
    );
    if (dados.estado === 'encerrada') {
        const whats = linkDoWhatsappDaLanding(dados.oportunidade.contato_whatsapp, `Olá! Recebi a apresentação de "${dados.oportunidade.title}".`);
        return (
            <Aviso titulo={`A captação de ${dados.oportunidade.title} foi encerrada.`}>
                {whats && (
                    <a href={whats} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-[color:var(--landing-ouro)] underline underline-offset-4">
                        <MessageCircle aria-hidden="true" className="h-4 w-4" /> Falar com a equipe no WhatsApp
                    </a>
                )}
            </Aviso>
        );
    }

    const op = dados.oportunidade;
    return (
        <LandingDaOportunidade dados={dados} rodape={
            <LandingInteresse titulo={op.title} ticketMin={op.ticket_min ?? null} contatoWhatsapp={op.contato_whatsapp ?? null}
                inicial={dados.destinatario} enviar={d => landingService.registrarInteresse(token, d)} />
        } />
    );
};

export default LandingPublica;
