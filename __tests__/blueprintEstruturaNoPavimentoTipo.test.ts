/**
 * PILARES / VIGAS / LAJES AUTOMÁTICAS NUM PAVIMENTO TIPO COM CÓPIAS (16/12/2026).
 *
 * Pedido: *"Pilares, vigas e lajes automáticas não estão sendo lançados … Lancei no pavimento 1 da torre B e falhou"*.
 * No Garden, "Torre B · Pavimento 1" tem 6 cópias vivas: cada `AddStructural` no tipo nasce também nas cópias (a
 * sincronização dá um id a cada uma), e a previsão `str_<seq+k>` errava a partir do 2º pilar — a prova recusava o
 * lote inteiro ("ids previstos … diferem dos criados"), e as vigas marcariam "cede" em peças de outra cópia.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, type BlueprintModel, type Command, type ObjectId } from '../utils/blueprintKernel';
import { conferirPlanoDePilares, idsPrevistosDeEstrutura, planejarPilares } from '../utils/blueprintPilaresAutomaticos';
import {
  conferirPlanoDeLajes,
  conferirPlanoDeVigas,
  planejarLajes,
  planejarVigas,
} from '../utils/blueprintVigasLajesAutomaticas';

function parede(levelId: ObjectId, x1: number, y1: number, x2: number, y2: number): Command {
  return { type: 'AddWall', levelId, a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, thicknessMm: 150, heightMm: 2800 };
}

/** Uma sala 6 × 4 m com parede no meio, num pavimento tipo com 2 cópias vivas. */
function tipoComCopias(): { m: BlueprintModel; tipo: ObjectId } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const tipo = m.levels[0].id;
  m = applyBatch(m, [
    parede(tipo, 0, 0, 6000, 0),
    parede(tipo, 6000, 0, 6000, 4000),
    parede(tipo, 6000, 4000, 0, 4000),
    parede(tipo, 0, 4000, 0, 0),
    parede(tipo, 0, 2000, 6000, 2000),
    { type: 'AddLevel', name: 'Pavimento 1 1', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: tipo },
    { type: 'AddLevel', name: 'Pavimento 1 2', elevationMm: 5600, defaultHeightMm: 2800, tipoDeId: tipo },
  ]).model;
  return { m, tipo };
}

const doTipo = (m: BlueprintModel, tipo: ObjectId, ids: string[]) =>
  ids.filter((id) => m.structures.find((s) => s.id === id)?.levelId === tipo);

describe('estrutura automática no pavimento tipo com cópias', () => {
  it('os ids previstos contam as cópias: o 2º pilar do tipo vem depois das cópias do 1º', () => {
    const { m, tipo } = tipoComCopias();
    expect(idsPrevistosDeEstrutura(m, 2, tipo)).toEqual(['str_0001', 'str_0004']);
    const outro = applyCommand(m, { type: 'AddLevel', name: 'Solto', elevationMm: 9000, defaultHeightMm: 2800 }).model;
    const solto = outro.levels.find((l) => l.name === 'Solto')!.id;
    expect(idsPrevistosDeEstrutura(outro, 2, solto)).toEqual(['str_0001', 'str_0002']);
  });

  it('pilares: a prova passa e os pilares do TIPO são os previstos; cada cópia ganha os seus', () => {
    const { m, tipo } = tipoComCopias();
    const plano = planejarPilares(m, tipo);
    expect(plano.pilares.length).toBeGreaterThan(1);
    expect(conferirPlanoDePilares(m, plano)).toEqual({ ok: true });
    const r = applyBatch(m, plano.comandos);
    expect(doTipo(r.model, tipo, r.diff.created)).toEqual(plano.pilares.map((p) => p.idPrevisto));
    for (const copia of r.model.levels.filter((l) => l.tipoDeId === tipo)) {
      expect(r.model.structures.filter((s) => s.levelId === copia.id)).toHaveLength(plano.pilares.length);
    }
  });

  it('vigas e lajes: a prova passa e TODA viga do tipo nasce cedendo', () => {
    const { m: m0, tipo } = tipoComCopias();
    const m = applyBatch(m0, planejarPilares(m0, tipo).comandos).model;
    const vigas = planejarVigas(m, tipo);
    expect(vigas.vigas.length).toBeGreaterThan(1);
    expect(conferirPlanoDeVigas(m, vigas)).toEqual({ ok: true });
    const comVigas = applyBatch(m, vigas.comandos).model;
    for (const v of vigas.vigas) expect(comVigas.structures.find((s) => s.id === v.idPrevisto)).toMatchObject({ levelId: tipo, kind: 'VIGA', cedeSobreposicao: true });
    const lajes = planejarLajes(comVigas, tipo);
    expect(lajes.lajes.length).toBeGreaterThan(0);
    expect(conferirPlanoDeLajes(comVigas, lajes)).toEqual({ ok: true });
  });
});
