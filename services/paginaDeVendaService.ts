import { supabase } from '../lib/supabase';
import { storageService } from './storageService';
import { motivoDaEntrada, reduzirImagem } from '../utils/imagemParaWebp';
import {
    paginaDeVendaDoEmpreendimento, type ImagemDaPagina, type PaginaFachadaQueAcende,
} from '../utils/paginaDeVenda/fachadaQueAcende';

/**
 * PÁGINA DE VENDA (docs/planos/2026-12-15-pagina-de-venda.md, F1) — a configuração mora em
 * `empreendimentos.pagina_de_venda` (jsonb, uma por empreendimento); as imagens no bucket público
 * `empreendimento-midia`, sob a organização dona do empreendimento (as policies do bucket exigem a org na 1ª pasta).
 * Quem vê é o público dos links (F2), sempre por RPC.
 */

const BUCKET = 'empreendimento-midia';
const LARGURA_GRANDE = 3840;
const LARGURA_CELULAR = 1920;

export interface ImagemEnviada { imagem: ImagemDaPagina; largura: number; altura: number }

/** Os caminhos no bucket que uma página usa. */
export function caminhosDaPagina(p: PaginaFachadaQueAcende | null): string[] {
    if (!p) return [];
    return [p.imagens.noite, p.imagens.acesa, p.imagens.dia]
        .flatMap(i => (i ? [i.path, i.path_celular] : []))
        .filter((c): c is string => !!c);
}

export const paginaDeVendaService = {
    /** A página gravada; null = o empreendimento ainda não tem (ou o formato é desconhecido). */
    async ler(empreendimentoId: string): Promise<PaginaFachadaQueAcende | null> {
        const { data, error } = await supabase.from('empreendimentos').select('pagina_de_venda').eq('id', empreendimentoId).maybeSingle();
        if (error) throw error;
        return paginaDeVendaDoEmpreendimento((data as { pagina_de_venda?: unknown } | null)?.pagina_de_venda ?? null);
    },

    /**
     * Grava a página inteira (null tira a página) e devolve o que ficou no banco. Sem linha devolvida = sem permissão
     * (a RLS não acusa erro no UPDATE que não alcança nenhuma linha).
     */
    async gravar(empreendimentoId: string, pagina: PaginaFachadaQueAcende | null): Promise<PaginaFachadaQueAcende | null> {
        const { data, error } = await supabase.from('empreendimentos')
            .update({ pagina_de_venda: pagina })
            .eq('id', empreendimentoId)
            .select('pagina_de_venda');
        if (error) throw error;
        if (!data || data.length === 0) throw new Error('Não foi possível gravar a página de venda: o empreendimento não está ao seu alcance.');
        return paginaDeVendaDoEmpreendimento((data[0] as { pagina_de_venda?: unknown }).pagina_de_venda ?? null);
    },

    /**
     * Reduz a imagem no navegador (grande até 3840 px; celular até 1920 px) e sobe as duas. Falhou no meio: apaga o
     * que já tinha subido.
     */
    async enviarImagem(organizationId: string, empreendimentoId: string, arquivo: File): Promise<ImagemEnviada> {
        const motivo = motivoDaEntrada(arquivo);
        if (motivo) throw new Error(motivo);
        const fonte = await createImageBitmap(arquivo);
        try {
            const grande = await reduzirImagem(fonte, LARGURA_GRANDE);
            const celular = await reduzirImagem(fonte, LARGURA_CELULAR);
            const base = `${organizationId}/${empreendimentoId}/pagina-de-venda/${crypto.randomUUID()}`;
            const path = `${base}.${grande.extensao}`;
            const pathCelular = `${base}-m.${celular.extensao}`;
            const tipo = (e: string) => (e === 'webp' ? 'image/webp' : 'image/jpeg');
            await storageService.upsertFile(BUCKET, path, grande.blob, tipo(grande.extensao));
            try {
                await storageService.upsertFile(BUCKET, pathCelular, celular.blob, tipo(celular.extensao));
            } catch (e) {
                await storageService.remove(BUCKET, [path]).catch(() => undefined);
                throw e;
            }
            return {
                imagem: {
                    url: storageService.getPublicUrl(BUCKET, path), path,
                    url_celular: storageService.getPublicUrl(BUCKET, pathCelular), path_celular: pathCelular,
                },
                largura: grande.largura,
                altura: grande.altura,
            };
        } finally {
            fonte.close();
        }
    },

    /** Apaga arquivos que não ficaram em nenhuma página gravada. Falha só avisa: o arquivo órfão não trava a tela. */
    async apagarArquivos(caminhos: string[]): Promise<void> {
        if (caminhos.length === 0) return;
        await storageService.remove(BUCKET, caminhos).catch(e => console.warn('[paginaDeVenda] arquivos não apagados', e));
    },
};
