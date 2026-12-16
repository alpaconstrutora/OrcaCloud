/**
 * Chegada da escada com duas torres no mesmo desenho (0.130.0, F4c-2a do gerador de escadas, 16/12/2026).
 *
 * "Uma escada por andar" (decisão do usuário) só funciona em qualquer projeto se a escada sem destino declarado chegar
 * ao andar de cima DA MESMA TORRE. Com duas torres com os pavimentos nas mesmas cotas, o "próximo acima" empata: vale o
 * pavimento que tem ambiente ou laje sobre o fim da escada. E os módulos de incêndio (rota de fuga, saídas, extintores,
 * iluminação de emergência) leem os pavimentos servidos da mesma fonte (`pavimentosDaEscada`), não do "próximo da lista
 * ordenada" — que, com a outra torre na mesma cota, era o pavimento da outra torre.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, nivelDeChegada, pavimentosDaEscada, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';

/** Torre A em x 0..6000, torre B em x 20000..26000; térreo e 1º andar de cada uma, nas MESMAS cotas. */
function duasTorres(): { m: BlueprintModel; a0: string; a1: string; b0: string; b1: string } {
  let m = emptyModel();
  // B primeiro: no desempate antigo (ordem do array), a chegada da escada de A caía em B.
  m = applyBatch(m, [
    { type: 'AddLevel', name: 'B térreo', elevationMm: 0, defaultHeightMm: 3000 },
    { type: 'AddLevel', name: 'B 1º', elevationMm: 3000, defaultHeightMm: 3000 },
    { type: 'AddLevel', name: 'A térreo', elevationMm: 0, defaultHeightMm: 3000 },
    { type: 'AddLevel', name: 'A 1º', elevationMm: 3000, defaultHeightMm: 3000 },
  ]).model;
  const id = (n: string) => m.levels.find((l) => l.name === n)!.id;
  const caixa = (levelId: string, x0: number): Command[] => {
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId, a: point(x0 + ax, ay), b: point(x0 + bx, by), thicknessMm: 150, heightMm: 3000 });
    return [w(0, 0, 6000, 0), w(6000, 0, 6000, 5000), w(6000, 5000, 0, 5000), w(0, 5000, 0, 0)];
  };
  m = applyBatch(m, [...caixa(id('B térreo'), 20000), ...caixa(id('B 1º'), 20000), ...caixa(id('A térreo'), 0), ...caixa(id('A 1º'), 0)]).model;
  return { m, a0: id('A térreo'), a1: id('A 1º'), b0: id('B térreo'), b1: id('B 1º') };
}

const escadaEm = (levelId: string, x: number): Command => ({ type: 'AddEscada', levelId, pontos: [point(x, 800), point(x, 4200)], larguraMm: 1000, alvoEspelhoMm: 175 });

describe('chegada da escada entre torres na mesma cota', () => {
  it('chega ao andar de cima da MESMA torre (o que tem ambiente sobre o fim da escada)', () => {
    const { m, a0, a1, b0, b1 } = duasTorres();
    const r = applyBatch(m, [escadaEm(a0, 1500), escadaEm(b0, 21500)]).model;
    const [ea, eb] = [r.stairs!.find((e) => e.levelId === a0)!, r.stairs!.find((e) => e.levelId === b0)!];
    expect(nivelDeChegada(r, ea)?.id).toBe(a1);
    expect(nivelDeChegada(r, eb)?.id).toBe(b1);
  });

  it('sem nada sobre o fim da escada em nenhum dos empatados, fica o primeiro do desenho (como antes)', () => {
    let m = applyBatch(emptyModel(), [
      { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 3000 },
      { type: 'AddLevel', name: 'X', elevationMm: 3000, defaultHeightMm: 3000 },
      { type: 'AddLevel', name: 'Y', elevationMm: 3000, defaultHeightMm: 3000 },
    ]).model;
    const t = m.levels.find((l) => l.name === 'T')!.id;
    m = applyCommand(m, escadaEm(t, 1500)).model;
    expect(nivelDeChegada(m, m.stairs![0])?.name).toBe('X');
  });

  it('a laje também cobre: o pavimento só com a laje sobre a escada é a chegada', () => {
    let m = applyBatch(emptyModel(), [
      { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 3000 },
      { type: 'AddLevel', name: 'Outro', elevationMm: 3000, defaultHeightMm: 3000 },
      { type: 'AddLevel', name: 'Cobertura', elevationMm: 3000, defaultHeightMm: 3000 },
    ]).model;
    const id = (n: string) => m.levels.find((l) => l.name === n)!.id;
    m = applyBatch(m, [
      escadaEm(id('T'), 1500),
      { type: 'AddStructural', levelId: id('Cobertura'), kind: 'LAJE', pontos: [point(0, 0), point(6000, 0), point(6000, 5000), point(0, 5000)], alturaMm: 120, baseMm: 0, rotulo: null } as Command,
    ]).model;
    expect(nivelDeChegada(m, m.stairs![0])?.name).toBe('Cobertura');
  });

  it('pavimentosDaEscada: partida e chegada da mesma torre, sem o pavimento da outra na mesma cota', () => {
    const { m, a0, a1, b0 } = duasTorres();
    const r = applyCommand(m, escadaEm(a0, 1500)).model;
    expect(pavimentosDaEscada(r, r.stairs![0])).toEqual([a0, a1]);
    // A escada de B, sem nada em cima de B (o 1º de B sem paredes): ainda assim nunca serve o térreo da outra torre.
    const s = applyCommand(r, escadaEm(b0, 21500)).model;
    expect(pavimentosDaEscada(s, s.stairs!.find((e) => e.levelId === b0)!)).not.toContain(a0);
  });

  it('pavimentosDaEscada: escada de acesso serve só o próprio pavimento; multiandares serve os do meio', () => {
    let m = applyBatch(emptyModel(), [
      { type: 'AddLevel', name: 'P0', elevationMm: 0, defaultHeightMm: 3000 },
      { type: 'AddLevel', name: 'P1', elevationMm: 3000, defaultHeightMm: 3000 },
      { type: 'AddLevel', name: 'P2', elevationMm: 6000, defaultHeightMm: 3000 },
    ]).model;
    const [p0, p1, p2] = ['P0', 'P1', 'P2'].map((n) => m.levels.find((l) => l.name === n)!.id);
    m = applyBatch(m, [escadaEm(p0, 1500), { ...(escadaEm(p1, 3500) as object), desdeCotaMm: 2500 } as Command]).model;
    const multi = m.stairs!.find((e) => e.levelId === p0)!;
    m = applyCommand(m, { type: 'SetEscadaProps', escadaId: multi.id, ateLevelId: p2 }).model;
    expect(pavimentosDaEscada(m, m.stairs!.find((e) => e.levelId === p0)!)).toEqual([p0, p1, p2]);
    expect(pavimentosDaEscada(m, m.stairs!.find((e) => e.levelId === p1)!)).toEqual([p1]);
  });
});
