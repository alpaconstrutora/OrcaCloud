import React from 'react';
import { MessageCircle } from 'lucide-react';
import './landing.css';
import { linkDoWhatsappDaLanding } from '../../utils/landingDaOportunidade';

/** Página curta, escura, com uma frase (link que não vale, captação encerrada, erro). */
export const AvisoDaLanding: React.FC<{ titulo: string; children?: React.ReactNode }> = ({ titulo, children }) => (
    <main className="landing flex min-h-[100svh] items-center">
        <div className="mx-auto max-w-2xl px-6 sm:px-10">
            <p className="landing-serifa text-3xl leading-tight sm:text-5xl">{titulo}</p>
            <div className="mt-8 text-[color:var(--landing-texto-2)]">{children}</div>
        </div>
    </main>
);

/** Captação encerrada (despublicada ou prazo vencido): só o título e, se houver, a conversa com a equipe. */
export const CaptacaoEncerrada: React.FC<{ titulo: string; contatoWhatsapp: string | null; children?: React.ReactNode }> = ({ titulo, contatoWhatsapp, children }) => {
    const whats = linkDoWhatsappDaLanding(contatoWhatsapp, `Olá! Recebi a apresentação de "${titulo}".`);
    return (
        <AvisoDaLanding titulo={`A captação de ${titulo} foi encerrada.`}>
            {whats && (
                <a href={whats} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-[color:var(--landing-ouro)] underline underline-offset-4">
                    <MessageCircle aria-hidden="true" className="h-4 w-4" /> Falar com a equipe no WhatsApp
                </a>
            )}
            {children}
        </AvisoDaLanding>
    );
};
