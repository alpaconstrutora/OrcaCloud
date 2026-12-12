/**
 * Situação do link público de um portal (cliente, corretor, investidor,
 * parceiro, fornecedor), vista pela tela que o gera.
 *
 * O link vale quando `is_active` E `expires_at` ainda no futuro — é a mesma
 * regra das RPCs que o portal chama ao abrir (`*_portal_get_data`). Até
 * 11/12/2026 as telas do app olhavam só `is_active`: um link vencido (90 dias)
 * aparecia em verde como "Link ativo" enquanto o portal respondia "Link
 * inválido ou expirado" ao corretor (caso Geraldo Salles, Alpa, vencido em
 * 26/10). Toda tela que mostra o link usa esta função, nunca `is_active` sozinho.
 */
export type SituacaoDoLink = 'ativo' | 'vencido' | 'nenhum';

export interface LinkDoPortal {
    is_active?: boolean | null;
    expires_at?: string | null;
}

export function situacaoDoLinkDoPortal(
    link: LinkDoPortal | null | undefined,
    agora: number = Date.now(),
): SituacaoDoLink {
    if (!link?.is_active) return 'nenhum';
    const vence = link.expires_at ? Date.parse(link.expires_at) : NaN;
    return Number.isFinite(vence) && vence > agora ? 'ativo' : 'vencido';
}
