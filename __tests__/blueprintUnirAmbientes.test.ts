/**
 * UNIR AMBIENTES (07/12/2026, ferramentas da tela Ambientes): o plano tira o que separa os cômodos marcados — o
 * separador e, se houver, só o TRECHO comum da parede — e fica com o nome, o uso e a unidade do MAIOR. Um lote só.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, point, type BlueprintModel } from '../utils/blueprintKernel';
import { planoDeUniao } from '../utils/blueprintUnirAmbientes';
import { andarComDoisAptos } from './fixtures/andarComDoisAptos';

const doPavimento = (m: BlueprintModel, levelId: string) => m.spaces.filter((s) => s.levelId === levelId);
const contendo = (m: BlueprintModel, x: number, y: number) =>
  m.spaces.find((s) => {
    const xs = s.ring.map((p) => p.x);
    const ys = s.ring.map((p) => p.y);
    return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys);
  })!;

function plano(m: BlueprintModel, ids: string[]) {
  const p = planoDeUniao(m, ids);
  if ('motivo' in p) throw new Error(p.motivo);
  return p;
}

describe('planoDeUniao', () => {
  it('separador simples: apaga o separador, sem parede, e o cômodo volta a ser um', () => {
    const { m: m0, levelId } = andarComDoisAptos();
    const m1 = applyCommand(m0, { type: 'AddBoundary', levelId, a: point(2000, 0), b: point(2000, 3000), kind: 'DIVISA' }).model;
    const p = plano(m1, [contendo(m1, 1000, 1500).id, contendo(m1, 4000, 1500).id]);
    expect(p.paredes).toEqual([]);
    expect(p.separadores).toBe(1);
    const m = applyBatch(m1, p.comandos).model;
    expect(doPavimento(m, levelId)).toHaveLength(doPavimento(m0, levelId).length);
    expect(contendo(m, 1000, 1500).name).toBe('Sala A');
  });

  it('parede com porta entre os dois: tira só esse trecho, com a porta, e diz o comprimento', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const p = plano(m0, [id('Sala A'), id('Dorm A')]);
    expect(p.paredes).toEqual([{ wallId: expect.any(String), comprimentoMm: 3000 }]);
    expect(p.aberturas).toHaveLength(1);
    const m = applyBatch(m0, p.comandos).model;
    expect(doPavimento(m, levelId)).toHaveLength(doPavimento(m0, levelId).length - 1);
    expect(Math.round(contendo(m, 3000, 1500).areaMm2 / 1e6)).toBeGreaterThanOrEqual(34);
    expect(m.openings).toHaveLength(m0.openings.length - 1);
  });

  it('parede longa (a do corredor): sai só o lado comum; o resto da parede fica', () => {
    const { m: m0, id } = andarComDoisAptos();
    const p = plano(m0, [id('Sala A'), id('Corredor')]);
    expect(p.paredes.map((x) => x.comprimentoMm)).toEqual([6000]);
    const m = applyBatch(m0, p.comandos).model;
    expect(m.walls.some((w) => w.a.y === 3000 && w.b.y === 3000 && Math.min(w.a.x, w.b.x) === 6000 && Math.max(w.a.x, w.b.x) === 12000)).toBe(true);
    // O Dorm A fica inteiro (6 × 3 m) e com o nome.
    expect(Math.round(m.spaces.find((x) => x.name === 'Dorm A')!.areaMm2 / 1e6)).toBe(Math.round(m0.spaces.find((x) => x.name === 'Dorm A')!.areaMm2 / 1e6));
  });

  it('três ambientes: Sala A + Corredor + Sala B viram um', () => {
    const { m: m0, levelId, id } = andarComDoisAptos();
    const p = plano(m0, [id('Sala A'), id('Corredor'), id('Sala B')]);
    const m = applyBatch(m0, p.comandos).model;
    expect(doPavimento(m, levelId)).toHaveLength(doPavimento(m0, levelId).length - 2);
    expect(m.labels.filter((l) => l.levelId === levelId)).toHaveLength(3);
  });

  it('fica a etiqueta do MAIOR, com a unidade dele; a do menor sai', () => {
    const { m: m0, levelId } = andarComDoisAptos();
    let m1 = applyCommand(m0, { type: 'AddBoundary', levelId, a: point(2000, 0), b: point(2000, 3000), kind: 'DIVISA' }).model;
    m1 = applyCommand(m1, { type: 'NameSpace', spaceId: contendo(m1, 1000, 1500).id, name: 'Closet' }).model;
    m1 = applyCommand(m1, { type: 'AddUnidade', numero: '101' }).model;
    const u = m1.unidades[0].id;
    m1 = applyCommand(m1, { type: 'SetUnidadeDoAmbiente', spaceId: contendo(m1, 4000, 1500).id, unidadeId: u }).model;
    const p = plano(m1, [contendo(m1, 1000, 1500).id, contendo(m1, 4000, 1500).id]);
    expect(p.nomeMantido).toBe('Sala A');
    const m = applyBatch(m1, p.comandos).model;
    const unido = contendo(m, 1000, 1500);
    expect(unido.name).toBe('Sala A');
    expect(m.labels.some((l) => l.name === 'Closet')).toBe(false);
    expect(m.unidades[0].etiquetaUids).toContain(unido.labelUid);
  });

  it('recusa com o motivo: um só, ou não vizinhos', () => {
    const { m, id } = andarComDoisAptos();
    expect(planoDeUniao(m, [id('Sala A')])).toEqual({ motivo: expect.stringMatching(/dois ou mais/) });
    expect(planoDeUniao(m, [id('Sala A'), id('Dorm B')])).toEqual({ motivo: expect.stringMatching(/vizinhos/) });
  });
});
