/** Redução de imagem no navegador (docs/planos/2026-12-15-pagina-de-venda.md, F1): o que entra e o tamanho que sai. */
import { describe, expect, it } from 'vitest';
import { motivoDaEntrada, tamanhoReduzido, TAMANHO_MAXIMO_DE_ENTRADA } from '../utils/imagemParaWebp';

describe('motivoDaEntrada', () => {
  it('aceita JPG, PNG e WEBP até 40 MB (o render 4K em PNG passa de 5 MB e é reduzido depois)', () => {
    expect(motivoDaEntrada({ type: 'image/png', size: 15 * 1024 * 1024 })).toBeNull();
    expect(motivoDaEntrada({ type: 'image/jpeg', size: 1 })).toBeNull();
    expect(motivoDaEntrada({ type: 'image/webp', size: TAMANHO_MAXIMO_DE_ENTRADA })).toBeNull();
  });

  it('recusa outro tipo, arquivo vazio e acima de 40 MB, dizendo por quê', () => {
    expect(motivoDaEntrada({ type: 'application/pdf', size: 10 })).toMatch(/JPG, PNG ou WEBP/);
    expect(motivoDaEntrada({ type: 'image/png', size: 0 })).toMatch(/vazio/);
    expect(motivoDaEntrada({ type: 'image/png', size: TAMANHO_MAXIMO_DE_ENTRADA + 1 })).toMatch(/40 MB/);
  });
});

describe('tamanhoReduzido', () => {
  it('mantém a proporção e nunca amplia', () => {
    expect(tamanhoReduzido(3840, 2160, 1920)).toEqual({ largura: 1920, altura: 1080 });
    expect(tamanhoReduzido(5000, 3000, 3840)).toEqual({ largura: 3840, altura: 2304 });
    expect(tamanhoReduzido(1600, 900, 3840)).toEqual({ largura: 1600, altura: 900 });
  });
});
