/**
 * Reduz uma imagem no navegador antes de subir (docs/planos/2026-12-15-pagina-de-venda.md, F1). O render 4K da
 * fachada chega como PNG de 15 MB; o app sobe no máximo 5 MB por imagem. Aqui ela vira WebP (ou JPEG, no navegador
 * que não gera WebP — o Safari devolve PNG ao pedir WebP) com a largura limitada, sem biblioteca: canvas do navegador.
 */

/** Entrada aceita antes da redução (o que sobe continua abaixo de 5 MB). */
export const TAMANHO_MAXIMO_DE_ENTRADA = 40 * 1024 * 1024;
export const TAMANHO_MAXIMO_DE_SAIDA = 5 * 1024 * 1024;
const TIPOS = ['image/jpeg', 'image/png', 'image/webp'];

/** Por que o arquivo não serve. null = serve. */
export function motivoDaEntrada(arquivo: Pick<File, 'type' | 'size'>): string | null {
    if (!TIPOS.includes(arquivo.type)) return 'Envie uma imagem JPG, PNG ou WEBP.';
    if (arquivo.size === 0) return 'O arquivo está vazio.';
    if (arquivo.size > TAMANHO_MAXIMO_DE_ENTRADA) return 'A imagem passa de 40 MB.';
    return null;
}

/** O tamanho de saída para uma largura máxima, mantendo a proporção (nunca amplia). */
export function tamanhoReduzido(largura: number, altura: number, larguraMaxima: number): { largura: number; altura: number } {
    if (largura <= larguraMaxima) return { largura, altura };
    return { largura: larguraMaxima, altura: Math.round(altura * larguraMaxima / largura) };
}

export interface ImagemReduzida { blob: Blob; extensao: 'webp' | 'jpg'; largura: number; altura: number }

function paraBlob(tela: HTMLCanvasElement, tipo: string, qualidade: number): Promise<Blob | null> {
    return new Promise(resolve => tela.toBlob(resolve, tipo, qualidade));
}

/** Decodifica a imagem e devolve uma versão de no máximo `larguraMaxima` px, abaixo de 5 MB. */
export async function reduzirImagem(fonte: ImageBitmap, larguraMaxima: number): Promise<ImagemReduzida> {
    const { largura, altura } = tamanhoReduzido(fonte.width, fonte.height, larguraMaxima);
    const tela = document.createElement('canvas');
    tela.width = largura;
    tela.height = altura;
    const k = tela.getContext('2d');
    if (!k) throw new Error('O navegador não conseguiu preparar a imagem.');
    k.imageSmoothingQuality = 'high';
    k.drawImage(fonte, 0, 0, largura, altura);
    for (const qualidade of [0.86, 0.78, 0.68]) {
        const webp = await paraBlob(tela, 'image/webp', qualidade);
        const blob = webp?.type === 'image/webp' ? webp : await paraBlob(tela, 'image/jpeg', qualidade + 0.04);
        if (!blob) break;
        if (blob.size <= TAMANHO_MAXIMO_DE_SAIDA) {
            return { blob, extensao: blob.type === 'image/webp' ? 'webp' : 'jpg', largura, altura };
        }
    }
    throw new Error('Não foi possível deixar a imagem abaixo de 5 MB.');
}
