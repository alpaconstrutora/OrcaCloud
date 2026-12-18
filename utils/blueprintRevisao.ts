/**
 * A REVISÃO que um arquivo exportado cita (18/12/2026). `null` = o DESENHO ATUAL, ainda não publicado — pedido do
 * usuário: exportar o que está na tela, sem ter de publicar antes. O arquivo diz isso por extenso; "versão 0" seria uma
 * versão que não existe.
 */
export type RevisaoExportada = number | null;

/** "versão 3" ou "desenho atual (não publicado)". */
export function rotuloDaRevisao(revisao: RevisaoExportada): string {
  return revisao === null ? 'desenho atual (não publicado)' : `versão ${revisao}`;
}

/** Para nome de arquivo: "v3" ou "desenho-atual". */
export function sufixoDaRevisao(revisao: RevisaoExportada): string {
  return revisao === null ? 'desenho-atual' : `v${revisao}`;
}
