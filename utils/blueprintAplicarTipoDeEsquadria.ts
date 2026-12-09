/**
 * APLICAR UM TIPO DO CATÁLOGO a uma abertura — kind, medidas, esquadria, vidro e folhas — num LOTE: um passo
 * de desfazer. Aplicar só a esquadria e deixar a porta em 90×210 quando o tipo diz 80×210 produziria uma P1
 * que não é P1; e "aplicar o tipo é aplicá-lo inteiro" (uma J1 não é J1 com outro vidro).
 *
 * Saiu de `BlueprintEditor` (03/12/2026) para ser testável: as folhas só iam em porta e janela, e o tipo de
 * PORTA DE CORRER de duas folhas (kernel 0.110.0) chegava sem elas — a "PC1" aplicada virava de deslizar,
 * com outra assinatura, noutra linha do quadro (achado da revisão).
 */
import type { BlueprintModel, Command, ObjectId } from './blueprintKernel';
import { comandosComLadoDaFolha } from './blueprintFolhas';
import type { TipoDeEsquadria } from '../services/blueprintOpeningTypeService';

export function comandosParaAplicarTipo(
  openingId: ObjectId,
  tipo: Pick<TipoDeEsquadria, 'nome' | 'kind' | 'widthMm' | 'heightMm' | 'sillMm' | 'embutida' | 'itemCode' | 'descricao' | 'vidro' | 'configuracao'> & {
    materiais?: TipoDeEsquadria['materiais'];
  },
): Command[] {
  return [
    { type: 'SetOpeningKind', openingId, kind: tipo.kind, embutida: tipo.embutida },
    { type: 'SetOpeningSize', openingId, widthMm: tipo.widthMm, heightMm: tipo.heightMm, sillMm: tipo.sillMm },
    // Frente 3a: o material por parte vai junto (o kernel tira o vazio) — tipo sem materiais limpa os da peça.
    { type: 'SetOpeningEsquadria', openingId, esquadria: { nome: tipo.nome, itemCode: tipo.itemCode, descricao: tipo.descricao, materiais: { ...(tipo.materiais ?? {}) } } },
    // E1.1 da climatização: o tipo leva o vidro junto — e um tipo SEM vidro limpa o da abertura.
    { type: 'SetOpeningVidro', openingId, vidro: tipo.vidro ?? null },
    // F8 / 0.110.0: as folhas idem — tipo sem folhas volta ao desenho padrão (na de correr, a de deslizar).
    // Todo tipo do catálogo tem caixilho (vão livre não entra no catálogo).
    { type: 'SetOpeningConfiguracao', openingId, configuracao: tipo.configuracao ?? null },
  ];
}

/**
 * O LOTE DO EDITOR ao aplicar um tipo (05/12/2026): o tipo inteiro e, no MESMO lote (um Ctrl+Z), os giros que
 * tiram a folha recolhida da de deslizar/embutida de cima de parede ou de outra abertura — como mover,
 * redimensionar e trocar o tipo pela barra já fazem (`comandosComLadoDaFolha`).
 */
export function comandosParaAplicarTipoNoModelo(
  model: BlueprintModel,
  openingId: ObjectId,
  tipo: Parameters<typeof comandosParaAplicarTipo>[1],
): Command[] {
  return comandosComLadoDaFolha(model, openingId, comandosParaAplicarTipo(openingId, tipo));
}
