/**
 * O desenho da planta da unidade em PNG, no navegador (P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md):
 * o mesmo `DesenhistaCanvas` do PNG da exportação, numa folha do tamanho da caixa do desenho, fundo branco. `pxPorMm`
 * menor = imagem menor (a do andar inteiro, P2, não pode passar do lado máximo).
 */
import { DesenhistaCanvas } from '../../services/blueprintExportService';
import { desenharNaCaixa, PX_POR_MM_DA_PLANTA, tamanhoDaImagem, type DesenhoDaPlanta } from '../../utils/espelhoPlantaDaPlanta';

export async function pngDaPlanta(desenho: DesenhoDaPlanta, pxPorMm = PX_POR_MM_DA_PLANTA): Promise<Blob> {
  const { largura, altura } = tamanhoDaImagem(desenho, pxPorMm);
  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Este navegador não desenha em canvas: não há como gerar a imagem da planta.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, largura, altura);
  desenharNaCaixa(new DesenhistaCanvas(ctx, pxPorMm * 25.4), desenho);
  return new Promise((ok, falha) =>
    canvas.toBlob((blob) => (blob ? ok(blob) : falha(new Error('O navegador não gerou a imagem da planta.'))), 'image/png'),
  );
}
