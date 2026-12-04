/**
 * LANDING DA OPORTUNIDADE — regras puras (E1, docs/planos/2026-12-04-oportunidade-landing-plano.md).
 *
 * A apresentação persuasiva de uma oportunidade, aberta só por link pessoal: `/apresentacao/<token>` para quem ainda
 * não é investidor, ou de dentro do Portal do Investidor (o token do portal nunca vai na URL). O banco decide o que sai
 * (supabase/migrations/aplicar_20271204200000_landing_da_oportunidade.sql); aqui só endereço, textos e travas.
 */
import { linkWhatsApp, numeroDoWhatsApp } from './linkWhatsApp';

/** Textos da landing que o gestor escreve na oportunidade (`investor_opportunities.landing`). */
export interface LandingDaOportunidadeConfig {
    /** As frases de impacto, uma por tela, na ordem. */
    frases?: string[];
}

/** `/apresentacao/<64 hex>` → o token; qualquer outra coisa → null. */
export function tokenDaLanding(pathname: string): string | null {
    const m = pathname.match(/^\/apresentacao\/([0-9a-f]{64})\/?$/i);
    return m ? m[1].toLowerCase() : null;
}

/** O endereço que o gestor manda. */
export const urlDaLanding = (token: string, origem: string = window.location.origin) => `${origem}/apresentacao/${token}`;

/** As frases escritas, sem as vazias; sem nenhuma, o subtítulo da oportunidade; sem ele, nenhuma. */
export function frasesDaLanding(op: { landing?: LandingDaOportunidadeConfig | null; subtitle?: string | null }): string[] {
    const frases = (op.landing?.frases ?? []).map(f => (f ?? '').trim()).filter(Boolean);
    if (frases.length) return frases;
    const sub = (op.subtitle ?? '').trim();
    return sub ? [sub] : [];
}

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Por que o "Tenho interesse" ainda não pode ir: sem valor, ou abaixo do ticket mínimo. null = pode.
 * Fonte única (04/12/2026): o card do Portal do Investidor usa a mesma regra.
 */
export function motivoDoValorDaLanding(valor: number | null | undefined, ticketMin: number | null | undefined): string | null {
    if (valor == null || !(Number(valor) > 0)) return 'Informe quanto você pretende investir.';
    if (ticketMin && Number(valor) < Number(ticketMin)) return `O ticket mínimo é ${reais(Number(ticketMin))}.`;
    return null;
}

/** Telefone com DDD (10 dígitos ou mais). null = pode. */
export function motivoDoTelefone(telefone: string): string | null {
    return (telefone ?? '').replace(/\D/g, '').length < 10 ? 'Informe um telefone com DDD.' : null;
}

/** O texto que já vai escrito na conversa do WhatsApp. */
export const mensagemDeInteresse = ({ nome, titulo, valor }: { nome: string; titulo: string; valor: number }) =>
    `Olá! Sou ${nome} e tenho interesse em "${titulo}", com aporte de ${reais(valor)}.`;

/** De onde veio o interesse, para o painel do gestor: "via link de <nome>"; null = não veio pela apresentação. */
export function origemDoInteresse(i: { landing_link_id?: string | null; link_da_landing?: { nome: string } | null }): string | null {
    if (!i.landing_link_id) return null;
    const nome = i.link_da_landing?.nome?.trim();
    return nome ? `via link de ${nome}` : 'via link da apresentação';
}

/** A conversa com o contato da captação; sem número cadastrado, não há para onde mandar (null). */
export function linkDoWhatsappDaLanding(contato: string | null | undefined, texto: string): string | null {
    return numeroDoWhatsApp(contato) ? linkWhatsApp(contato, texto) : null;
}
