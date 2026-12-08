/**
 * CORTAR TRECHO DE PAREDE (07/12/2026) — pedido: *"como criar uma divisão em uma parede para gerar união de ambientes?
 * Como cortar / dividir paredes?"* Parede selecionada, dois cliques ao longo dela: o trecho entre eles sai, com o
 * `DeleteWallStretch` do Unir e do Excluir vão (a parede vira dois pedaços, ou um se o corte chega à ponta). Os
 * cliques valem pela PROJEÇÃO no eixo, presa às pontas — mirar exatamente no eixo não é trabalho do usuário. Se o
 * corte juntar cômodos com nome, fica o do maior (`planoComNomesJuntados`); as aberturas que o trecho leva junto
 * vão em `aberturas`, para o editor perguntar antes. Puro: sem React.
 */
import { aberturasQueSaemDoTrecho, type BlueprintModel, type Command, type ObjectId, type Point } from './blueprintKernel';
import { planoComNomesJuntados, type PlanoComNomesJuntados } from './blueprintUnirAmbientes';

export type PlanoDeCortarTrecho = PlanoComNomesJuntados & { aberturas: ObjectId[] } | { motivo: string };

export function planoDeCortarTrecho(model: BlueprintModel, wallId: ObjectId, p: Point, q: Point): PlanoDeCortarTrecho {
  const w = model.walls.find((x) => x.id === wallId);
  if (!w) return { motivo: 'A parede não existe mais.' };
  if (w.arco) return { motivo: 'Parede curva: o corte de trecho só vale em parede reta.' };
  const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  const aoLongo = (r: Point) => Math.round(Math.min(len, Math.max(0, ((r.x - w.a.x) * (w.b.x - w.a.x) + (r.y - w.a.y) * (w.b.y - w.a.y)) / len)));
  const [deMm, ateMm] = [aoLongo(p), aoLongo(q)].sort((x, y) => x - y);
  if (ateMm - deMm < 1) return { motivo: 'Clique em dois pontos diferentes ao longo da parede.' };
  const trechos = [{ deMm, ateMm }];
  const gesto: Command[] = [{ type: 'DeleteWallStretch', wallId, trechos }];
  return { ...planoComNomesJuntados(model, gesto), aberturas: aberturasQueSaemDoTrecho(wallId, w, model.openings, trechos) };
}
