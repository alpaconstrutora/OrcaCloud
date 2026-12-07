/**
 * EXCLUIR VÃO LIVRE (07/12/2026) — *"ao excluir um vão o app deve perguntar ao usuário se gera parede ou não"*.
 *
 * A abertura é um furo numa parede que corre por baixo dela: apagar só a abertura (`DeleteOpening`) deixa a parede
 * inteira — é o "fechar com parede". Deixar ABERTO é tirar também o trecho de parede do vão (`DeleteWallStretch`, o
 * mesmo comando do Unir): os cômodos dos dois lados viram um só. Só o vão livre pergunta; porta, janela e correr saem
 * fechando com parede, como sempre.
 */
import type { BlueprintModel, Command, ObjectId, Opening } from './blueprintKernel';

/** Os vãos livres entre as aberturas dadas, na ordem do modelo. */
export function vaosLivres(model: BlueprintModel, openingIds: readonly ObjectId[]): Opening[] {
  const ids = new Set(openingIds);
  return model.openings.filter((o) => ids.has(o.id) && o.kind === 'passage');
}

/**
 * O lote que exclui as aberturas. Com `vaoAberto`, cada vão livre leva o trecho de parede dele — UM
 * `DeleteWallStretch` por parede, com todos os trechos dela (o primeiro troca o id da parede, e um segundo comando
 * procuraria uma parede que não existe mais). As outras aberturas saem ANTES, pelo mesmo motivo.
 */
export function comandosDeExcluirAberturas(model: BlueprintModel, openingIds: readonly ObjectId[], vaoAberto: boolean): Command[] {
  const ids = new Set(openingIds);
  const aberturas = model.openings.filter((o) => ids.has(o.id));
  const abrir = vaoAberto ? aberturas.filter((o) => o.kind === 'passage') : [];
  const fechar = aberturas.filter((o) => !abrir.includes(o));
  const porParede = new Map<ObjectId, { deMm: number; ateMm: number }[]>();
  for (const o of abrir) porParede.set(o.wallId, [...(porParede.get(o.wallId) ?? []), { deMm: o.offsetMm, ateMm: o.offsetMm + o.widthMm }]);
  return [
    ...fechar.map((o): Command => ({ type: 'DeleteOpening', openingId: o.id })),
    ...[...porParede].map(([wallId, trechos]): Command => ({ type: 'DeleteWallStretch', wallId, trechos: trechos.sort((p, q) => p.deMm - q.deMm) })),
  ];
}
