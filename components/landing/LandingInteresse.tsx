import React from 'react';
import { CheckCircle2, Loader2, MessageCircle } from 'lucide-react';
import MoneyCentsInput from '../ui/MoneyCentsInput';
import {
    linkDoWhatsappDaLanding, mensagemDeInteresse, motivoDoTelefone, motivoDoValorDaLanding,
} from '../../utils/landingDaOportunidade';

interface Props {
    titulo: string;
    ticketMin: number | null;
    contatoWhatsapp: string | null;
    /** Para quem o link foi gerado — editável: o link pode ter sido encaminhado (D12). */
    inicial: { nome: string; telefone: string | null } | null;
    /** Grava o interesse; rejeita com a mensagem a mostrar. */
    enviar: (d: { nome: string; telefone: string; valor: number }) => Promise<void>;
}

const campo = 'mt-2 h-12 w-full rounded-sm border border-[color:var(--landing-linha)] bg-transparent px-4 text-lg text-[color:var(--landing-texto)] placeholder:text-[color:var(--landing-texto-2)]/60 focus:border-[color:var(--landing-ouro)] focus:outline-none';

/**
 * "Tenho interesse": registra (valor pretendido + contato) e abre a conversa no WhatsApp do contato da captação.
 * No computador é a última seção; no celular um botão fixo no rodapé leva até ela.
 */
const LandingInteresse: React.FC<Props> = ({ titulo, ticketMin, contatoWhatsapp, inicial, enviar }) => {
    const [nome, setNome] = React.useState(inicial?.nome ?? '');
    const [telefone, setTelefone] = React.useState(inicial?.telefone ?? '');
    const [valor, setValor] = React.useState('');
    const [enviando, setEnviando] = React.useState(false);
    const [erro, setErro] = React.useState<string | null>(null);
    const [whatsDoEnvio, setWhatsDoEnvio] = React.useState<string | null | undefined>(undefined);

    const numero = valor === '' ? null : Number(valor);
    const motivo = !nome.trim() ? 'Informe seu nome.' : motivoDoTelefone(telefone) ?? motivoDoValorDaLanding(numero, ticketMin);
    const enviado = whatsDoEnvio !== undefined;

    const submeter = async (e: React.FormEvent) => {
        e.preventDefault();
        if (motivo || enviando || numero == null) return;
        setEnviando(true);
        setErro(null);
        try {
            await enviar({ nome: nome.trim(), telefone: telefone.trim(), valor: numero });
            const link = linkDoWhatsappDaLanding(contatoWhatsapp, mensagemDeInteresse({ nome: nome.trim(), titulo, valor: numero }));
            if (link) window.open(link, '_blank', 'noopener');
            setWhatsDoEnvio(link);
        } catch (err) {
            setErro(err instanceof Error ? err.message : 'Não foi possível registrar seu interesse. Tente de novo.');
        } finally {
            setEnviando(false);
        }
    };

    return (
        <>
            <section id="interesse" aria-label="Tenho interesse" className="mx-auto max-w-6xl px-6 pb-36 pt-24 sm:px-10 sm:pb-32 sm:pt-32">
                <h2 className="landing-serifa text-4xl sm:text-5xl">Quer participar?</h2>
                {enviado ? (
                    <div role="status" className="mt-10 max-w-xl">
                        <p className="flex items-start gap-3 text-lg">
                            <CheckCircle2 aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-[color:var(--landing-ouro)]" />
                            <span>{whatsDoEnvio ? 'Interesse registrado. Abrimos o WhatsApp para você falar com a equipe.' : 'Interesse registrado. A equipe vai falar com você.'}</span>
                        </p>
                        {whatsDoEnvio && (
                            <a href={whatsDoEnvio} target="_blank" rel="noopener noreferrer"
                                className="mt-6 inline-flex items-center gap-2 text-[color:var(--landing-ouro)] underline underline-offset-4">
                                <MessageCircle aria-hidden="true" className="h-4 w-4" /> Abrir o WhatsApp de novo
                            </a>
                        )}
                    </div>
                ) : (
                    <form onSubmit={submeter} noValidate className="mt-10 grid max-w-2xl gap-6">
                        <p className="text-[color:var(--landing-texto-2)]">Deixe o valor que pretende investir. A equipe responde pelo WhatsApp.</p>
                        <label className="block text-sm text-[color:var(--landing-texto-2)]">Seu nome
                            <input className={campo} value={nome} onChange={e => setNome(e.target.value)} autoComplete="name" maxLength={200} />
                        </label>
                        <label className="block text-sm text-[color:var(--landing-texto-2)]">Seu telefone (WhatsApp)
                            <input className={campo} value={telefone} onChange={e => setTelefone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" maxLength={40} />
                        </label>
                        <label className="block text-sm text-[color:var(--landing-texto-2)]">Quanto pretende investir
                            <MoneyCentsInput className={`${campo} landing-numero`} value={valor} onChange={setValor}
                                placeholder={ticketMin ? `mínimo ${Number(ticketMin).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : '0,00'} />
                        </label>
                        {erro && <p role="alert" className="text-[#f0b8a8]">{erro}</p>}
                        <div>
                            <span className="inline-flex" title={motivo ?? undefined}>
                                <button type="submit" disabled={!!motivo || enviando} title={motivo ?? undefined}
                                    className="inline-flex h-12 items-center gap-2 rounded-sm bg-[color:var(--landing-ouro)] px-8 text-base font-medium text-[#0e0d0b] transition-colors hover:bg-[#d8bd85] disabled:cursor-not-allowed disabled:opacity-45">
                                    {enviando && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                                    Tenho interesse
                                </button>
                            </span>
                            {motivo && <p className="mt-3 text-sm text-[color:var(--landing-texto-2)]">{motivo}</p>}
                        </div>
                    </form>
                )}
            </section>
            {!enviado && (
                <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[color:var(--landing-linha)] bg-[#0e0d0b]/92 p-4 backdrop-blur sm:hidden"
                    style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
                    <a href="#interesse" className="flex h-12 w-full items-center justify-center rounded-sm bg-[color:var(--landing-ouro)] text-base font-medium text-[#0e0d0b]">
                        Quero participar
                    </a>
                </div>
            )}
        </>
    );
};

export default LandingInteresse;
