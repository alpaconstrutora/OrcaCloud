/**
 * Link `wa.me` — a conversa do WhatsApp aberta pelo navegador de quem clica.
 *
 * Fonte única (30/11/2026). Até aqui havia três cópias da mesma conta, que agora
 * delegam a esta:
 * - `services/docGen/envio.ts` (envio de ofício)
 * - `utils/contatoEPrazoDaOportunidade.ts` (contato da oportunidade no Portal do Investidor)
 * - `utils/proPainelResumo.ts` (ÒPURA Pro)
 *
 * Não é o envio automático pela API do WhatsApp da empresa (`whatsappService`,
 * `whatsappOpenwaService`): aqui só se monta o endereço; quem envia é a pessoa.
 */

/** Só os dígitos; número brasileiro sem DDI (10 ou 11 dígitos) ganha o 55. Vazio = sem número. Puro. */
export function numeroDoWhatsApp(telefone: string | null | undefined): string {
    const d = (telefone ?? '').replace(/\D/g, '');
    if (!d) return '';
    return d.length === 10 || d.length === 11 ? `55${d}` : d;
}

/**
 * Link com o texto pronto. Sem número, sai `https://wa.me/?text=…`: o WhatsApp
 * abre pedindo para escolher o contato. Puro.
 */
export function linkWhatsApp(telefone: string | null | undefined, texto: string): string {
    return `https://wa.me/${numeroDoWhatsApp(telefone)}?text=${encodeURIComponent(texto)}`;
}
