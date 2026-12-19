/** Seção do pilar por andar no pavimento tipo (kernel 0.138.0, F3 do pré-dimensionamento). */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, contornoEmPlanta, emptyModel, canonicalPayload, modelFromCanonicalPayload, parseCanonicalPayload, snapshotHash, type BlueprintModel, type Command, type SecaoNoAndar } from '../utils/blueprintKernel';

const H = 3000;
/** Tipo com três cópias; P1 19 × 60 ao longo de x, P2 a 5 m, V1 de face a face. */
function predio(): BlueprintModel {
  let m = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: H }]).model;
  const tipo = m.levels[0].id;
  const pilar = (x: number, rotulo: string): Command => ({ type: 'AddStructural', levelId: tipo, kind: 'PILAR', pontos: [{ x, y: 0 }], larguraMm: 600, profundidadeMm: 190, alturaMm: H, baseMm: 0, rotulo });
  m = applyBatch(m, [
    pilar(0, 'P1'), pilar(5000, 'P2'),
    { type: 'AddStructural', levelId: tipo, kind: 'VIGA', pontos: [{ x: 300, y: 0 }, { x: 4700, y: 0 }], larguraMm: 150, alturaMm: 400, baseMm: H - 400, rotulo: 'V1' },
    ...[2, 3, 4].map((n): Command => ({ type: 'AddLevel', name: `${n}º`, elevationMm: (n - 1) * H, defaultHeightMm: H, tipoDeId: tipo })),
  ]).model;
  return m;
}
const nivel = (m: BlueprintModel, i: number) => m.levels[i].id;
const peca = (m: BlueprintModel, rotulo: string, i: number) => m.structures.find((s) => s.rotulo === rotulo && s.levelId === nivel(m, i))!;
/** 19 × 40 no andar `i`, com a face esquerda parada (o centro recua 10 cm). */
const menor = (m: BlueprintModel, i: number): SecaoNoAndar => ({ levelId: nivel(m, i), larguraMm: 400, profundidadeMm: 190, dx: -100, dy: 0 });
const comTrecho = (m: BlueprintModel) =>
  applyCommand(m, { type: 'SetStructuralSections', pecas: [{ structuralId: peca(m, 'P1', 0).id, porAndar: [menor(m, 2), menor(m, 3)] }] }).model;

describe('seção do pilar por andar', () => {
  it('cada cópia recebe a seção do seu andar, e só o tipo guarda a lista', () => {
    const m = comTrecho(predio());
    expect([0, 1, 2, 3].map((i) => peca(m, 'P1', i).larguraMm)).toEqual([600, 600, 400, 400]);
    expect(peca(m, 'P1', 2).pontos[0]).toEqual({ x: -100, y: 0 });
    expect([1, 2, 3].every((i) => peca(m, 'P1', i).porAndar === undefined)).toBe(true);
    expect(peca(m, 'P2', 2).larguraMm).toBe(600);
  });

  it('a viga chega até a face do pilar menor naquele andar', () => {
    const m = comTrecho(predio());
    expect([0, 1, 2, 3].map((i) => peca(m, 'V1', i).pontos[0].x)).toEqual([300, 300, 100, 100]);
    expect(peca(m, 'V1', 3).pontos[1].x).toBe(4700);
    expect(Math.max(...contornoEmPlanta(peca(m, 'P1', 3)).map((p) => p.x))).toBe(100);
  });

  it('desenho sem trecho fica com o payload de antes; com trecho, ida e volta preservam', () => {
    expect(canonicalPayload(predio())).not.toContain('porAndar');
    const m = comTrecho(predio());
    const volta = modelFromCanonicalPayload(parseCanonicalPayload(canonicalPayload(m)));
    expect(snapshotHash(volta)).toBe(snapshotHash(m));
    expect(peca(volta, 'P1', 0).porAndar).toEqual([menor(volta, 2), menor(volta, 3)]);
  });

  it('outra mudança no tipo mantém os trechos; mudar a medida à mão vale em todos os andares', () => {
    const m = comTrecho(predio());
    const p1 = peca(m, 'P1', 0).id;
    const movido = applyCommand(m, { type: 'MoveStructuralVertex', structuralId: p1, index: 0, to: { x: 50, y: 0 } }).model;
    expect(peca(movido, 'P1', 3).pontos[0].x).toBe(-50);
    const renomeado = applyCommand(m, { type: 'SetStructuralProps', structuralId: p1, rotulo: 'P9' }).model;
    expect(peca(renomeado, 'P9', 3).larguraMm).toBe(400);
    const aMao = applyCommand(m, { type: 'SetStructuralProps', structuralId: p1, larguraMm: 700 }).model;
    expect([0, 1, 2, 3].map((i) => peca(aMao, 'P1', i).larguraMm)).toEqual([700, 700, 700, 700]);
    expect(peca(aMao, 'P1', 0).porAndar).toBeUndefined();
    const bloco = applyCommand(m, { type: 'SetStructuralKind', structuralId: p1, kind: 'BLOCO_COROAMENTO' }).model;
    expect(peca(bloco, 'P1', 3).larguraMm).toBe(600);
  });

  it('excluir o andar tira o trecho dele; desvincular mantém a seção que ele mostrava', () => {
    const m = comTrecho(predio());
    const sem = applyCommand(m, { type: 'RemoveLevel', levelId: nivel(m, 2) }).model;
    expect(peca(sem, 'P1', 0).porAndar).toHaveLength(1);
    const solto = applyCommand(m, { type: 'SetLevelProps', levelId: nivel(m, 3), tipoDeId: null }).model;
    expect(peca(solto, 'P1', 3).larguraMm).toBe(400);
    expect(peca(solto, 'P1', 0).porAndar).toEqual([menor(m, 2)]);
    const semTipo = applyCommand(m, { type: 'RemoveLevel', levelId: nivel(m, 0) }).model;
    expect(semTipo.structures.filter((s) => s.rotulo === 'P1').map((s) => s.larguraMm).sort()).toEqual([400, 400, 600]);
  });

  it('duplicar o pavimento tipo não leva a lista', () => {
    const m = comTrecho(predio());
    const d = applyCommand(m, { type: 'DuplicateLevel', levelId: nivel(m, 0), novoNome: 'Outro', elevationMm: 20000 }).model;
    expect(d.structures.filter((s) => s.porAndar)).toHaveLength(1);
  });

  it('espelhar e girar levam o deslocamento junto', () => {
    const m = comTrecho(predio());
    const ids = m.structures.filter((s) => s.levelId === nivel(m, 0)).map((s) => s.id);
    const espelho = applyCommand(m, { type: 'MirrorEntities', wallIds: [], boundaryIds: [], structuralIds: ids, eixo: 'VERTICAL', em: 2500 }).model;
    expect([peca(espelho, 'P1', 0).pontos[0].x, peca(espelho, 'P1', 3).pontos[0].x]).toEqual([5000, 5100]);
    const giro = applyCommand(m, { type: 'RotateEntities', wallIds: [], boundaryIds: [], structuralIds: ids, centro: { x: 0, y: 0 }, anguloGraus: 90 }).model;
    expect(Math.abs(peca(giro, 'P1', 3).pontos[0].y)).toBe(100);
    expect(peca(giro, 'P1', 3).pontos[0].x).toBe(0);
  });

  it('recusa lista que não é de cópia do tipo, e em peça que não é pilar', () => {
    const m = predio();
    const por = (rotulo: string, a: SecaoNoAndar) => () => applyCommand(m, { type: 'SetStructuralSections', pecas: [{ structuralId: peca(m, rotulo, 0).id, porAndar: [a] }] });
    expect(por('P1', menor(m, 0))).toThrow(/não é cópia/);
    expect(por('V1', menor(m, 2))).toThrow(/só o pilar/);
    expect(por('P1', { ...menor(m, 2), larguraMm: 0 })).toThrow();
  });
});
