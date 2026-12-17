import { supabase } from '../lib/supabase';
import type { CondicaoDeTabela } from '../utils/condicaoDeTabela';
import type { ImovelDoEstoque } from '../utils/espelhoDoEstoque';
import type { EstruturaDoEspelho } from './espelhoDeVendasService';

/**
 * ESPELHO PÚBLICO DO COMPRADOR (E2 de docs/planos/2026-12-02-espelho-publico-do-comprador.md).
 *
 * O link é do CORRETOR, por empreendimento: ele gera no Portal do Corretor (pelo token do portal) e manda ao cliente,
 * que abre `/espelho/<token>` sem login. Tudo por RPC SECURITY DEFINER — o anônimo nunca lê tabela direto.
 * Migration: supabase/migrations/aplicar_20271204154449_espelho_publico.sql.
 */

export interface EspelhoPublico extends EstruturaDoEspelho {
    empreendimento: { id: string; nome: string; incorporadora: string | null; logo_url: string | null };
    corretor: { nome: string | null; creci: string | null; tem_telefone: boolean };
    /** As unidades do prédio que o corretor vê, só com as colunas que o 3D lê; situação em 3 valores + UNAVAILABLE. */
    imoveis: ImovelDoEstoque[];
    /** A condição de tabela do Plano de vendas ativo do prédio (E1); null = o plano não publica. */
    condicao: CondicaoDeTabela | null;
    /** Página de venda (F2): a cena do empreendimento, se publicada — ler com `paginaDeVendaPublica`. */
    pagina_de_venda?: unknown;
}

export interface LinkDoEspelho {
    token: string;
    building_id: string;
    criado_em: string;
}

type Resposta<T> = ({ valid: true } & T) | { valid: false; motivo?: string } | null;

/** O endereço que o corretor manda ao cliente. */
export const urlDoEspelhoPublico = (token: string, origem: string = window.location.origin) => `${origem}/espelho/${token}`;

/** `/espelho/<64 hex>` → o token; qualquer outra coisa → null. */
export function tokenDoEspelhoPublico(pathname: string): string | null {
    const m = pathname.match(/^\/espelho\/([0-9a-f]{64})\/?$/i);
    return m ? m[1].toLowerCase() : null;
}

export const espelhoPublicoService = {
    /** O que o comprador vê. Link inexistente, revogado ou de corretor sem acesso = null. */
    async ler(token: string): Promise<EspelhoPublico | null> {
        const { data, error } = await supabase.rpc('fn_espelho_publico_get', { p_token: token });
        if (error) throw error;
        const res = data as Resposta<Omit<EspelhoPublico, 'torres' | 'plantas' | 'decorado'> & Partial<EstruturaDoEspelho>>;
        if (!res?.valid) return null;
        return {
            ...res,
            imoveis: res.imoveis ?? [],
            torres: res.torres ?? [],
            plantas: res.plantas ?? [],
            decorado: res.decorado ?? [],
            condicao: res.condicao ?? null,
        };
    },

    /** Os links ativos do corretor dono do token do portal. */
    async meusLinks(portalToken: string): Promise<LinkDoEspelho[]> {
        const { data, error } = await supabase.rpc('fn_broker_espelho_links_listar', { p_token: portalToken });
        if (error) throw error;
        const res = data as Resposta<{ links: LinkDoEspelho[] }>;
        if (!res?.valid) throw new Error('Seu acesso ao portal venceu. Peça um novo link à incorporadora.');
        return res.links ?? [];
    },

    /** O link deste empreendimento: devolve o ativo, ou cria um. */
    async gerarLink(portalToken: string, buildingId: string): Promise<LinkDoEspelho> {
        const { data, error } = await supabase.rpc('fn_broker_espelho_link_gerar', { p_token: portalToken, p_building_id: buildingId });
        if (error) throw error;
        const res = data as Resposta<LinkDoEspelho>;
        if (!res?.valid) throw new Error((res && 'motivo' in res && res.motivo) || 'Seu acesso ao portal venceu. Peça um novo link à incorporadora.');
        return { token: res.token, building_id: res.building_id, criado_em: res.criado_em };
    },

    /**
     * "Chamar corretor" (E3): grava o comprador como lead do corretor dono do link (30 dias de proteção) e devolve o
     * `wa.me` dele. Recusa (link morto, celular inválido, limite) volta como `motivo`, pronto para a tela.
     */
    async chamarCorretor(token: string, pedido: { celular: string; nome: string; propertyId: string | null; consentimento: string }): Promise<{ ok: true; whatsapp: string } | { ok: false; motivo: string }> {
        const { data, error } = await supabase.rpc('fn_espelho_publico_contato', {
            p_token: token, p_celular: pedido.celular, p_nome: pedido.nome, p_property_id: pedido.propertyId, p_consentimento: pedido.consentimento,
        });
        if (error) throw error;
        const res = data as { ok?: boolean; whatsapp?: string; motivo?: string } | null;
        return res?.ok && res.whatsapp ? { ok: true, whatsapp: res.whatsapp } : { ok: false, motivo: res?.motivo || 'Não foi possível chamar o corretor. Tente de novo.' };
    },

    /** Desliga o link: quem tiver o endereço passa a ver "link desativado". */
    async revogarLink(portalToken: string, linkToken: string): Promise<void> {
        const { data, error } = await supabase.rpc('fn_broker_espelho_link_revogar', { p_token: portalToken, p_link_token: linkToken });
        if (error) throw error;
        if (!(data as Resposta<{ revogado: boolean }>)?.valid) throw new Error('Seu acesso ao portal venceu. Peça um novo link à incorporadora.');
    },
};
