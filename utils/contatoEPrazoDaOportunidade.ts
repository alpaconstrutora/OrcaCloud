import type { InvestorOpportunity } from '../services/investorPortalService';
import { numeroDoWhatsApp } from './linkWhatsApp';

/**
 * Itens 21 e 28 do plano docs/planos/2026-11-28-portal-investidor-captacao.md (decisões do usuário em 29/11/2026).
 * - 21: o contato humano fica "Em cada oportunidade" (Oportunidades › Editar › WhatsApp do contato).
 * - 28: o prazo da captação é campo da oportunidade (`captacao_ate`).
 * Puros — o portal e a gestão leem daqui.
 */

/** Só dígitos com DDI; vazio = sem contato. A conta mora em `utils/linkWhatsApp.ts`. */
export { numeroDoWhatsApp };

/** Link do botão "Falar no WhatsApp"; null quando a oportunidade não tem contato (o botão não aparece). */
export function linkDoContato(o: Pick<InvestorOpportunity, 'contato_whatsapp'>, nome: string): string | null {
    const numero = numeroDoWhatsApp(o.contato_whatsapp);
    if (numero.length < 12) return null;
    return `https://wa.me/${numero}?text=${encodeURIComponent(`Olá! Vi a oportunidade ${nome} no portal do investidor e gostaria de conversar.`)}`;
}

/** "Captação até 31/03/2027" — dd/mm/aaaa da data pura (sem passar por fuso). null sem prazo. */
export function textoDoPrazo(o: Pick<InvestorOpportunity, 'captacao_ate'>): string | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(o.captacao_ate ?? '');
    return m ? `Captação até ${m[3]}/${m[2]}/${m[1]}` : null;
}
