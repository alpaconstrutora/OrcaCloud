/**
 * Escada nas cópias vivas do pavimento tipo (0.129.0, F4c-1 do gerador de escadas, 16/12/2026).
 *
 * Pedido do usuário: no prédio, "uma por andar" — e genérico para qualquer projeto, não só o Garden. A escada desenhada
 * no TIPO vai a cada cópia, como a parede: cada andar ganha a sua, do piso dele ao piso de cima. A que declara outro
 * destino (`ateLevelId`) ou parte da calçada (`desdeCotaMm`) é única e não se copia. A escada PRÓPRIA de uma cópia fica.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  canonicalPayload,
  emptyModel,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  point,
  snapshotHash,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';

/** Tipo a 0 com uma sala; duas cópias (2800, 5600) e a cobertura (8400), que não é cópia. */
function predio(comEscada = true): { m: BlueprintModel; t: string; c1: string; c2: string; cob: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  m = applyBatch(m, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
  if (comEscada) m = applyCommand(m, escadaNo(t)).model;
  m = applyBatch(m, [
    { type: 'AddLevel', name: '2º', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: t },
    { type: 'AddLevel', name: '3º', elevationMm: 5600, defaultHeightMm: 2800, tipoDeId: t },
    { type: 'AddLevel', name: 'Cobertura', elevationMm: 8400, defaultHeightMm: 2800 },
  ]).model;
  const id = (n: string) => m.levels.find((l) => l.name === n)!.id;
  return { m, t, c1: id('2º'), c2: id('3º'), cob: id('Cobertura') };
}

function escadaNo(levelId: string, x = 1000): Command {
  return {
    type: 'AddEscada',
    levelId,
    pontos: [point(x, 600), point(x, 3400)],
    larguraMm: 1000,
    alvoEspelhoMm: 175,
    rotulo: 'E1',
    comPatamares: true,
    protecao: 'EP',
  } as Command;
}

const escadasDe = (m: BlueprintModel, levelId: string) => (m.stairs ?? []).filter((e) => e.levelId === levelId);

describe('escada do tipo nas cópias vivas', () => {
  it('cada cópia ganha a escada do tipo, com os mesmos campos e uid próprio', () => {
    const { m, t, c1, c2, cob } = predio();
    const [doTipo] = escadasDe(m, t);
    for (const c of [c1, c2]) {
      const copia = escadasDe(m, c);
      expect(copia).toHaveLength(1);
      expect(copia[0].uid).not.toBe(doTipo.uid);
      const { id: _a, uid: _b, levelId: _c, ...campos } = copia[0];
      const { id: _d, uid: _e, levelId: _f, ...camposDoTipo } = doTipo;
      expect(campos).toEqual(camposDoTipo);
    }
    expect(escadasDe(m, cob)).toHaveLength(0);
  });

  it('a escada criada no tipo depois das cópias propaga; editar e mover o vértice no tipo propaga com os mesmos ids', () => {
    const { m: m0, t, c1, c2 } = predio(false);
    expect(m0.stairs ?? []).toHaveLength(0);
    const m1 = applyCommand(m0, escadaNo(t)).model;
    expect(escadasDe(m1, c1)).toHaveLength(1);
    expect(escadasDe(m1, c2)).toHaveLength(1);
    const ids = [escadasDe(m1, c1)[0].id, escadasDe(m1, c2)[0].id];
    const doTipo = escadasDe(m1, t)[0].id;
    const m2 = applyBatch(m1, [
      { type: 'SetEscadaProps', escadaId: doTipo, larguraMm: 1200 },
      { type: 'MoveEscadaVertex', escadaId: doTipo, index: 1, to: point(1000, 3600) },
    ]).model;
    for (const [i, c] of [c1, c2].entries()) {
      const e = escadasDe(m2, c)[0];
      expect(e.id).toBe(ids[i]);
      expect(e.larguraMm).toBe(1200);
      expect(e.pontos[1]).toEqual(point(1000, 3600));
    }
  });

  it('escada com outro destino (ateLevelId) não se copia; ao ganhar o destino, as cópias somem; ao perder, voltam', () => {
    const { m, t, c1, c2, cob } = predio();
    const doTipo = escadasDe(m, t)[0].id;
    const comDestino = applyCommand(m, { type: 'SetEscadaProps', escadaId: doTipo, ateLevelId: cob }).model;
    expect(escadasDe(comDestino, c1)).toHaveLength(0);
    expect(escadasDe(comDestino, c2)).toHaveLength(0);
    const deVolta = applyCommand(comDestino, { type: 'SetEscadaProps', escadaId: doTipo, ateLevelId: null }).model;
    expect(escadasDe(deVolta, c1)).toHaveLength(1);
    expect(escadasDe(deVolta, c2)).toHaveLength(1);
  });

  it('escada de acesso (desdeCotaMm) no tipo não se copia', () => {
    const { m, t, c1 } = predio(false);
    const r = applyCommand(m, { ...(escadaNo(t) as Record<string, unknown>), desdeCotaMm: -600, protecao: null } as Command).model;
    expect(escadasDe(r, t)).toHaveLength(1);
    expect(escadasDe(r, c1)).toHaveLength(0);
  });

  it('a escada PRÓPRIA de uma cópia fica, e continua editável; editar o tipo não a apaga', () => {
    const { m, t, c1 } = predio();
    const comPropria = applyCommand(m, escadaNo(c1, 4500)).model;
    const propria = escadasDe(comPropria, c1).find((e) => e.pontos[0].x === 4500)!;
    expect(propria).toBeDefined();
    const editada = applyBatch(comPropria, [
      { type: 'SetEscadaProps', escadaId: escadasDe(comPropria, t)[0].id, larguraMm: 1100 },
      { type: 'SetEscadaProps', escadaId: propria.id, rotulo: 'E2' },
    ]).model;
    const doC1 = escadasDe(editada, c1);
    expect(doC1).toHaveLength(2);
    expect(doC1.find((e) => e.id === propria.id)?.rotulo).toBe('E2');
    expect(doC1.find((e) => e.id === propria.id)?.larguraMm).toBe(1000);
  });

  it('apagar a escada do tipo leva junto as cópias dela (e só elas)', () => {
    const { m, t, c1, c2 } = predio();
    const comPropria = applyCommand(m, escadaNo(c1, 4500)).model;
    const r = applyCommand(comPropria, { type: 'DeleteEscada', escadaId: escadasDe(comPropria, t)[0].id });
    expect(escadasDe(r.model, t)).toHaveLength(0);
    expect(escadasDe(r.model, c2)).toHaveLength(0);
    expect(escadasDe(r.model, c1).map((e) => e.pontos[0].x)).toEqual([4500]);
    expect(r.diff.deleted).toHaveLength(3);
  });

  it('a escada copiada não se edita na cópia: edite a do tipo', () => {
    const { m, c1 } = predio();
    const copiada = escadasDe(m, c1)[0].id;
    const tentativas: Command[] = [
      { type: 'SetEscadaProps', escadaId: copiada, larguraMm: 1300 },
      { type: 'MoveEscadaVertex', escadaId: copiada, index: 0, to: point(1000, 700) },
      { type: 'DeleteEscada', escadaId: copiada },
      { type: 'SetParametros', familia: 'stair', id: copiada, valores: { x: 'y' } } as Command,
    ];
    for (const c of tentativas) expect(() => applyCommand(m, c), c.type).toThrow(/cópia do pavimento tipo/);
  });

  it('idempotente e estável no canônico', () => {
    const { m, c1 } = predio();
    const neutro = applyCommand(m, { type: 'SetLevelProps', levelId: c1, name: '2º' }).model;
    expect(snapshotHash(neutro)).toBe(snapshotHash(m));
    const ida = modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(m)));
    expect(snapshotHash(ida)).toBe(snapshotHash(m));
  });
});
