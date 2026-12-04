import React from 'react';
import { MessageCircle } from 'lucide-react';
import Button from '../ui/Button';
import { espelhoPublicoService } from '../../services/espelhoPublicoService';
import { celularValido, mascaraDoCelular, mensagemParaOCorretor, textoDoConsentimento } from '../../utils/espelhoPublico';

/**
 * "CHAMAR CORRETOR" na ficha da unidade da página do comprador (E3 de
 * docs/planos/2026-12-02-espelho-publico-do-comprador.md). Decisões do usuário: o comprador vira lead DO CORRETOR dono do
 * link, com 30 dias de proteção (A1), e o formulário PEDE O CELULAR antes de abrir o WhatsApp (A2).
 *
 * Celular obrigatório, nome opcional, autorização marcada; o texto aceito vai gravado com o pedido. O WhatsApp abre por
 * um link que o comprador toca (abrir sozinho depois de esperar o servidor é bloqueado no celular).
 */

const CAMPO = 'w-full h-9 px-3 rounded-[6px] bg-white border border-gray-300 text-sm text-gray-900 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20';
const ROTULO = 'text-xs font-semibold text-slate-500';

export const ChamarCorretor: React.FC<{
    token: string;
    corretor: { nome: string | null; tem_telefone: boolean };
    empreendimento: string;
    propertyId: string | null;
    unidade: string | null;
}> = ({ token, corretor, empreendimento, propertyId, unidade }) => {
    const [aberto, setAberto] = React.useState(false);
    const [celular, setCelular] = React.useState('');
    const [nome, setNome] = React.useState('');
    const [autorizo, setAutorizo] = React.useState(false);
    const [enviando, setEnviando] = React.useState(false);
    const [erro, setErro] = React.useState('');
    const [whatsapp, setWhatsapp] = React.useState<string | null>(null);

    const consentimento = textoDoConsentimento(corretor.nome, empreendimento);
    const motivo = !celularValido(celular)
        ? 'Informe um celular com DDD, como (11) 98765-4321.'
        : !autorizo
            ? 'Marque a autorização de contato para continuar.'
            : null;

    if (!corretor.tem_telefone) {
        return (
            <div className="w-full space-y-1">
                <span title="O corretor ainda não tem WhatsApp cadastrado." className="inline-block">
                    <Button type="button" disabled>
                        <MessageCircle className="w-[15px] h-[15px]" />
                        Chamar corretor
                    </Button>
                </span>
                <p className="text-xs text-gray-500">O corretor ainda não tem WhatsApp cadastrado.</p>
            </div>
        );
    }

    if (whatsapp) {
        const href = `${whatsapp}?text=${encodeURIComponent(mensagemParaOCorretor(empreendimento, unidade))}`;
        return (
            <div className="w-full space-y-2" role="status">
                <p className="text-sm text-gray-900">Pronto! {corretor.nome || 'O corretor'} recebeu o seu contato.</p>
                <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] font-medium text-[13px] bg-emerald-600 text-white hover:bg-emerald-700"
                >
                    <MessageCircle className="w-[15px] h-[15px]" />
                    Abrir o WhatsApp
                </a>
            </div>
        );
    }

    if (!aberto) {
        return (
            <Button type="button" onClick={() => setAberto(true)}>
                <MessageCircle className="w-[15px] h-[15px]" />
                Chamar corretor
            </Button>
        );
    }

    const enviar = async (e: React.FormEvent) => {
        e.preventDefault();
        if (motivo || enviando) return;
        setEnviando(true);
        setErro('');
        try {
            const r = await espelhoPublicoService.chamarCorretor(token, { celular, nome, propertyId, consentimento });
            if (r.ok) setWhatsapp(r.whatsapp);
            else setErro(r.motivo);
        } catch (err) {
            console.error('[ChamarCorretor]', err);
            setErro('Não foi possível enviar agora. Confira a sua conexão e tente de novo.');
        } finally {
            setEnviando(false);
        }
    };

    return (
        <form onSubmit={enviar} aria-label="Chamar corretor" className="w-full space-y-2.5 rounded-[10px] border border-gray-200 p-3">
            <p className="text-sm font-semibold text-gray-900">Falar com {corretor.nome || 'o corretor'}</p>
            <label className="block">
                <span className={ROTULO}>Celular com DDD</span>
                <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    required
                    value={celular}
                    onChange={(e) => setCelular(mascaraDoCelular(e.target.value))}
                    placeholder="(11) 98765-4321"
                    className={`mt-1 ${CAMPO}`}
                />
            </label>
            <label className="block">
                <span className={ROTULO}>Seu nome (opcional)</span>
                <input type="text" autoComplete="name" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} className={`mt-1 ${CAMPO}`} />
            </label>
            <label className="flex items-start gap-2 text-[13px] text-gray-700">
                <input type="checkbox" checked={autorizo} onChange={(e) => setAutorizo(e.target.checked)} className="mt-0.5 w-4 h-4 shrink-0" />
                <span>{consentimento}</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
                <span title={motivo ?? undefined} className="inline-block">
                    <Button type="submit" disabled={!!motivo || enviando}>
                        <MessageCircle className="w-[15px] h-[15px]" />
                        {enviando ? 'Enviando…' : 'Enviar e falar no WhatsApp'}
                    </Button>
                </span>
                <Button type="button" variant="secondary" onClick={() => setAberto(false)} disabled={enviando}>Cancelar</Button>
            </div>
            {motivo && !erro && <p className="text-xs text-gray-500" data-testid="chamar-motivo">{motivo}</p>}
            {erro && <p role="alert" className="text-[13px] text-red-700">{erro}</p>}
        </form>
    );
};

export default ChamarCorretor;
