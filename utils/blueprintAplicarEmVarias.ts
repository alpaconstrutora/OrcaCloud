/**
 * APLICAR UM MODELO A VÁRIAS PEÇAS (18/12/2026, `docs/planos/2026-12-18-modelo-em-varias-pecas.md`): o que é comum a
 * parede, porta, janela e demais componentes — o lugar (pavimento, unidade, torre, projeto) e a leitura dos ambientes em
 * volta da peça. Puro; cada família diz quais são as peças e monta os comandos.
 */
import type { BlueprintModel, ObjectId, Space } from './blueprintKernel';
import { noAmbiente } from './blueprintAmbienteAberto';

export type LugarDasPecas =
  | { tipo: 'PAVIMENTO'; levelId: ObjectId }
  | { tipo: 'UNIDADE'; unidadeId: ObjectId }
  | { tipo: 'TORRE'; torreId: string }
  | { tipo: 'PROJETO' };

export interface LeituraDaPeca {
  id: ObjectId;
  levelId: ObjectId;
  unidades: ReadonlySet<ObjectId>;
  torres: ReadonlySet<string>;
}

/** As peças do lugar. `travadas`: as da outra torre no pavimento aberto, que a planta não deixa editar. */
export function pecasDoLugar<T extends LeituraDaPeca>(leituras: readonly T[], lugar: LugarDasPecas, travadas?: ReadonlySet<string> | null): T[] {
  switch (lugar.tipo) {
    case 'PAVIMENTO':
      return leituras.filter((l) => l.levelId === lugar.levelId && !travadas?.has(l.id));
    case 'UNIDADE':
      return leituras.filter((l) => l.unidades.has(lugar.unidadeId));
    case 'TORRE':
      return leituras.filter((l) => l.torres.has(lugar.torreId));
    case 'PROJETO':
      return [...leituras];
  }
}

/** O ambiente do pavimento que contém o ponto, ou null. A caixa de cada um sai uma vez só. */
export function leitorDeAmbientes(model: BlueprintModel, levelId: ObjectId): (p: { x: number; y: number }) => Space | null {
  const espacos = model.spaces
    .filter((s) => s.levelId === levelId)
    .map((s) => ({
      s,
      x0: Math.min(...s.ring.map((p) => p.x)),
      x1: Math.max(...s.ring.map((p) => p.x)),
      y0: Math.min(...s.ring.map((p) => p.y)),
      y1: Math.max(...s.ring.map((p) => p.y)),
    }));
  return (p) => espacos.find((e) => p.x >= e.x0 && p.x <= e.x1 && p.y >= e.y0 && p.y <= e.y1 && noAmbiente(e.s, p))?.s ?? null;
}
