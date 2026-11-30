/**
 * Capa da oportunidade com VÁRIAS mídias (30/11/2026, pedido do usuário: "permita upload de vídeo"; "permita mais de
 * uma imagem ou vídeo com transição automática com ajuste de tempo de cada transição").
 *
 * Mora em `investor_opportunities.capa_midias` (lista JSON). `thumbnail_url` continua sendo a 1ª IMAGEM da lista: as
 * listas e miniaturas (gestor, portal, Credit Room) mostram a capa num <img> — vídeo ali quebrava (item 29, 28/11).
 * Sem lista, a capa é a de antes: `thumbnail_url` ou a primeira foto do empreendimento. Puro.
 */

export type TipoDaMidia = 'IMAGEM' | 'VIDEO';

export interface MidiaDaCapa {
    url: string;
    tipo: TipoDaMidia;
    /** Tempo na tela, em segundos. Imagem sem valor = o padrão; vídeo sem valor = até o fim do vídeo. */
    segundos: number | null;
}

export const SEGUNDOS_PADRAO_DA_IMAGEM = 6;
export const SEGUNDOS_MINIMOS = 2;
export const SEGUNDOS_MAXIMOS = 60;

/** Vídeo pela extensão do arquivo (o bucket só aceita MP4). */
export function tipoPelaUrl(url: string): TipoDaMidia {
    return /\.mp4$/i.test(url.split('?')[0]) ? 'VIDEO' : 'IMAGEM';
}

/** O que o campo de tempo aceita: inteiro entre o mínimo e o máximo; vazio ou inválido = null. */
export function segundosValidos(v: unknown): number | null {
    // null/undefined/'' = sem tempo (Number(null) é 0 — viraria o mínimo e o vídeo "até o fim" passaria em 2 s).
    if (v == null || (typeof v === 'string' && v.trim() === '')) return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    return Math.min(SEGUNDOS_MAXIMOS, Math.max(SEGUNDOS_MINIMOS, Math.round(n)));
}

/** Lista gravada → mídias válidas (o que vier torto do banco fica de fora). */
export function lerMidiasDaCapa(bruto: unknown): MidiaDaCapa[] {
    if (!Array.isArray(bruto)) return [];
    const out: MidiaDaCapa[] = [];
    for (const m of bruto) {
        const url = typeof m?.url === 'string' ? m.url.trim() : '';
        if (!url) continue;
        const tipo: TipoDaMidia = m?.tipo === 'VIDEO' || m?.tipo === 'IMAGEM' ? m.tipo : tipoPelaUrl(url);
        out.push({ url, tipo, segundos: segundosValidos(m?.segundos) });
    }
    return out;
}

/** As mídias que a capa mostra: a lista; sem lista, a capa de antes (uma imagem). */
export function midiasDaCapa(o: { capa_midias?: unknown; thumbnail_url?: string | null; fotos?: { url: string }[] | null }): MidiaDaCapa[] {
    const lista = lerMidiasDaCapa(o.capa_midias);
    if (lista.length) return lista;
    const url = o.thumbnail_url?.trim() || o.fotos?.[0]?.url || null;
    return url ? [{ url, tipo: tipoPelaUrl(url), segundos: null }] : [];
}

/** A 1ª imagem da lista — vai em `thumbnail_url` (listas e miniaturas só mostram imagem). */
export function primeiraImagem(midias: readonly MidiaDaCapa[]): string | null {
    return midias.find(m => m.tipo === 'IMAGEM')?.url ?? null;
}

/** Quanto tempo a mídia fica na tela antes de passar; null = vídeo até o fim. */
export function tempoNaTela(m: MidiaDaCapa): number | null {
    if (m.tipo === 'VIDEO') return m.segundos;
    return m.segundos ?? SEGUNDOS_PADRAO_DA_IMAGEM;
}
