/**
 * ⚠️ Parede e limite vivem em MILÍMETRO INTEIRO — também quando o ponto chega fracionado (14/12/2026).
 *
 * Caso real (Garden, "Torre A · Pavimento 1", gerado pelo DXF "pela prancha"): o deslocamento da prancha de fundo é
 * fracionado (origem calibrada em pixel: −145,6614… / 22745,4092… mm). O Importar somava esse deslocamento às pontas
 * da parede e o `AddWall` gravava como veio — 52542,0914… —, enquanto o guarda-corpo (que arredonda) ficava em
 * 52542. Resultado na tela: as 3 varandas sem ambiente (a parede para a 0,09 mm do guarda-corpo e o anel não fecha) e
 * ambientes separados por parede e porta viraram UM só (o arranjo não amarra a parede que cruza). Pedido:
 * *"Investigue os motivos, para corrigir o app de forma que aprenda com os erros"*.
 *
 * Três camadas, cada uma testada aqui: o comando da parede arredonda (como os das outras peças; o limite já recusava); o invariante recusa fração (quem vazar uma no futuro é
 * pego no ato, não pelo usuário olhando a planta); ler um rascunho já gravado com fração conserta na leitura.
 */
import { describe, expect, it } from 'vitest';
import {
  applyBatch,
  applyCommand,
  assertModelInvariants,
  canonicalPayload,
  cloneModel,
  emptyModel,
  modelFromCanonicalPayload,
  parseCanonicalPayload,
  point,
  type BlueprintModel,
  type Command,
} from '../utils/blueprintKernel';

/** O deslocamento da prancha do Garden, como está no banco. */
const DX = -145.661415539764;
const DY = 22745.4092959663;
const mais = (x: number, y: number) => ({ x: x + DX, y: y + DY });
const inteiro = (p: { x: number; y: number }) => Number.isInteger(p.x) && Number.isInteger(p.y);

function nivel(): { m: BlueprintModel; levelId: string } {
  const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 }).model;
  return { m, levelId: m.levels[0].id };
}

/**
 * A varanda do caso real, em coordenadas relativas (origem local; a FRAÇÃO é a do Garden, que é o que importa): o
 * guarda-corpo vem inteiro (o `AddGuardaCorpo` arredonda) e as paredes vêm do DXF + deslocamento fracionado da prancha.
 */
function varanda(): BlueprintModel {
  const { m, levelId } = nivel();
  const f = (x: number, y: number) => ({ x: x + 0.0914257273, y: y + 0.9621410351 });
  const parede = (a: { x: number; y: number }, b: { x: number; y: number }, thicknessMm: number) => ({ levelId, a, b, thicknessMm, heightMm: 2800 });
  return applyBatch(m, [
    {
      type: 'AddWalls',
      walls: [
        parede(f(-2242, 3290), f(4953, 3290), 150),
        parede(f(703, 1703), f(703, 3290), 150),
        parede(f(728, 403), f(728, 1703), 200),
        parede(f(2203, 3290), f(2203, 6960), 150),
        parede(f(4628, 1603), f(4628, 3290), 100),
        parede(f(4628, 1603), f(13542, 1603), 201),
        parede(f(4953, 6960), f(4953, 3290), 150),
      ],
    },
    { type: 'AddGuardaCorpo', levelId, tipo: 'GUARDA_CORPO', pontos: [point(828, 1604), point(4628, 1604)], alturaMm: 1100, material: 'METALICO' },
  ] as Command[]).model;
}

/** O ambiente da varanda: o que tem o guarda-corpo na borda (a frente aberta só fecha por ele). */
const daVaranda = (m: BlueprintModel) => m.spaces.filter((s) => s.ring.some((p) => Math.abs(p.y - 1604) < 2 && p.x > 800 && p.x < 4700));

describe('o comando arredonda o ponto da parede', () => {
  it('AddWalls com deslocamento fracionado grava mm inteiro', () => {
    const m = varanda();
    for (const w of m.walls) expect(inteiro(w.a) && inteiro(w.b), `${w.id} ${JSON.stringify([w.a, w.b])}`).toBe(true);
  });

  it('⚠️ a varanda fechada pelo guarda-corpo VIRA AMBIENTE (o caso do Garden)', () => {
    expect(daVaranda(varanda())).toHaveLength(1);
  });

  it('MoveVertex arredonda o destino', () => {
    const { m, levelId } = nivel();
    let r = applyCommand(m, { type: 'AddWall', levelId, a: point(0, 0), b: point(3000, 0), thicknessMm: 150, heightMm: 2800 });
    r = applyCommand(r.model, { type: 'MoveVertex', wallId: r.model.walls[0].id, end: 'b', to: { x: 3200.4, y: 10.6 } } as Command);
    expect(r.model.walls[0].b).toEqual({ x: 3200, y: 11 });
  });
});

describe('o invariante recusa fração na parede (o limite já recusava)', () => {
  it('parede com ponta fracionada no modelo é recusada', () => {
    const { m, levelId } = nivel();
    const ok = applyCommand(m, { type: 'AddWall', levelId, a: point(0, 0), b: point(3000, 0), thicknessMm: 150, heightMm: 2800 }).model;
    const sujo = cloneModel(ok);
    sujo.walls[0].a = { x: 0.0914, y: 0 };
    expect(() => assertModelInvariants(sujo)).toThrow(/inteir/i);
  });
});

describe('ler um rascunho já gravado com fração conserta na leitura', () => {
  it('as pontas voltam inteiras e a varanda fecha', () => {
    // O payload como o Garden ficou gravado: o mesmo modelo, com as paredes deslocadas pela fração.
    const limpo = varanda();
    const payload = parseCanonicalPayload(canonicalPayload(limpo));
    for (const w of payload.walls) {
      w.a = { x: w.a.x + 0.0914, y: w.a.y - 0.0379 };
      w.b = { x: w.b.x + 0.0914, y: w.b.y - 0.0379 };
    }
    const lido = modelFromCanonicalPayload(payload);
    for (const w of lido.walls) expect(inteiro(w.a) && inteiro(w.b)).toBe(true);
    expect(() => assertModelInvariants(lido)).not.toThrow();
    expect(daVaranda(lido)).toHaveLength(1);
  });
});
