/**
 * PROTEÇÕES DA ESCADA (F4a do plano `docs/planos/2026-12-16-gerador-de-escadas.md`, 16/12/2026): uma função só para a
 * tela "Gerar escada", a casa automática e o prédio — os corrimãos dos dois lados de cada LANCE (o segmento que é só
 * patamar, a virada da U, fica sem: o corrimão dele atravessaria os lances) e o GUARDA-CORPO DO FURO no pavimento de
 * cima, nos lados abertos: fora da parede de cima, fora da chegada (o último degrau) e fora da saída de outra escada.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { protecoesDaEscada, protecoesDasEscadas, sugerirGuardaCorpos } from '../utils/blueprintGuardaCorpo';

function doisPavimentos(): { m: BlueprintModel; t: string; s: string } {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  m = applyCommand(m, { type: 'AddLevel', name: 'Superior', elevationMm: 2920, defaultHeightMm: 2800 }).model;
  return { m, t: m.levels[0].id, s: m.levels[1].id };
}

// U simétrica, largura 1,20: lance 1 em y = 0 (faixa −600…600), virada em x = 2840, lance 2 em y = 1300 (700…1900),
// 10 cm entre os lances. Contorno: 0…3440 × −600…1900. Parte em (0, 0) e chega em (0, 1300).
const U: Command = { type: 'AddEscada', levelId: '', pontos: [point(0, 0), point(2840, 0), point(2840, 1300), point(0, 1300)], larguraMm: 1200, comPatamares: true, rotulo: 'Escada' };
const comU = (m: BlueprintModel, levelId: string, extra: Partial<Extract<Command, { type: 'AddEscada' }>> = {}) =>
  applyCommand(m, { ...(U as Extract<Command, { type: 'AddEscada' }>), levelId, ...extra }).model;

/** As paredes do núcleo no pavimento de cima: fundo, lateral e frente — a face em −600, 3440 e 1900. */
function nucleoEmCima(m: BlueprintModel, s: string): BlueprintModel {
  const w = (a: [number, number], b: [number, number]): Command => ({ type: 'AddWall', levelId: s, a: point(...a), b: point(...b), thicknessMm: 150, heightMm: 2800 });
  return applyBatch(m, [w([-1000, -675], [3515, -675]), w([3515, -675], [3515, 1975]), w([3515, 1975], [-1000, 1975])]).model;
}

const guardas = (cs: Command[]) => cs.filter((c): c is Extract<Command, { type: 'AddGuardaCorpo' }> => c.type === 'AddGuardaCorpo' && c.tipo === 'GUARDA_CORPO');
const comprimento = (g: Extract<Command, { type: 'AddGuardaCorpo' }>) => g.pontos.slice(1).reduce((acc, p, i) => acc + Math.hypot(p.x - g.pontos[i].x, p.y - g.pontos[i].y), 0);
const corrimaos = (cs: Command[]) => cs.filter((c): c is Extract<Command, { type: 'AddGuardaCorpo' }> => c.type === 'AddGuardaCorpo' && c.tipo === 'CORRIMAO');

describe('proteções da escada · corrimãos', () => {
  it('U com patamar: dois lados de cada LANCE, nada no segmento da virada', () => {
    const { m: m0, t } = doisPavimentos();
    const m = comU(m0, t);
    const c = corrimaos(protecoesDaEscada(m, m.stairs[0].id));
    expect(c).toHaveLength(4);
    // Nenhum corrimão ao longo de x = 2840 ± 600 (a virada corre em y).
    expect(c.every((x) => x.pontos[0].x !== x.pontos[1].x)).toBe(true);
    expect(c.every((x) => x.levelId === t)).toBe(true);
  });

  it('a sugestão de guarda-corpos do pavimento segue a mesma regra (U com patamar: 4); a U antiga, sem patamar, fica como era (6)', () => {
    const { m: m0, t } = doisPavimentos();
    const comPatamar = comU(m0, t);
    expect(sugerirGuardaCorpos(comPatamar, t).sugestoes.filter((x) => x.origem === 'ESCADA')).toHaveLength(4);
    const antiga = comU(m0, t, { comPatamares: undefined });
    expect(sugerirGuardaCorpos(antiga, t).sugestoes.filter((x) => x.origem === 'ESCADA')).toHaveLength(6);
  });
});

describe('proteções da escada · guarda-corpo do furo (no pavimento de cima)', () => {
  it('no núcleo: só a borda aberta da frente, sem a chegada — sobre o lance que sai de baixo', () => {
    const { m: m0, t, s } = doisPavimentos();
    const m = nucleoEmCima(comU(m0, t), s);
    const g = guardas(protecoesDaEscada(m, m.stairs[0].id));
    expect(g).toHaveLength(1);
    expect(g[0].levelId).toBe(s);
    expect(g[0].rotulo).toBe('Escada · guarda-corpo do furo');
    // Em x = 0, a borda do lance 1: de y = −600 a 600. O poço entre os lances (600…700, 10 cm) é furo dos dois lados:
    // o contorno real (o mesmo do furo da laje) não o tem como borda, e 10 cm fica abaixo do vão de 11 cm da NBR 14718.
    const [a, b] = g[0].pontos;
    expect(g[0].pontos).toHaveLength(2);
    expect(a.x).toBe(0);
    expect(b.x).toBe(0);
    expect([Math.min(a.y, b.y), Math.max(a.y, b.y)]).toEqual([-600, 600]);
  });

  it('escada reta solta no salão: os dois lados e a partida; a chegada fica aberta', () => {
    const { m: m0, t, s } = doisPavimentos();
    const m = applyCommand(m0, { type: 'AddEscada', levelId: t, pontos: [point(0, 0), point(4500, 0)], larguraMm: 1200 }).model;
    const g = guardas(protecoesDaEscada(m, m.stairs[0].id));
    expect(g.every((x) => x.levelId === s)).toBe(true);
    const total = g.reduce((acc, x) => acc + comprimento(x), 0);
    // 4,50 + 4,50 + 1,20 (a partida) — um guarda-corpo só, que dobra as quinas; a chegada (x = 4500) sem guarda.
    expect(total).toBeCloseTo(10200, -1);
    expect(g.some((x) => x.pontos.every((p) => p.x === 4500))).toBe(false);
  });

  it('a escada que sai do pavimento de cima pela mesma caixa (casa de 3): nada de guarda-corpo ali', () => {
    const { m: m0, t, s } = doisPavimentos();
    let m = applyCommand(m0, { type: 'AddLevel', name: '2º', elevationMm: 5840, defaultHeightMm: 2800 }).model;
    m = nucleoEmCima(comU(comU(m, t), s), s);
    const deBaixo = m.stairs.find((e) => e.levelId === t)!;
    expect(guardas(protecoesDaEscada(m, deBaixo.id))).toEqual([]);
  });

  // A U do gerador na casa (F4b): lances 9 + 8 — a chegada 298 mm antes da partida — encostada na fachada (10125) e a
  // 15 cm da parede de dentro (face em 7875); o acesso livre junto do corredor (y > 8475).
  const DESIGUAL: Command = { type: 'AddEscada', levelId: '', pontos: [point(9625, 8475), point(9625, 5591), point(8525, 5591), point(8525, 8177)], larguraMm: 1000, comPatamares: true, rotulo: 'Escada' };
  const nucleoDaCasa = (m: BlueprintModel, s: string) => {
    const w = (a: [number, number], b: [number, number]): Command => ({ type: 'AddWall', levelId: s, a: point(...a), b: point(...b), thicknessMm: 150, heightMm: 2800 });
    return applyBatch(m, [w([7800, 5000], [7800, 9550]), w([7800, 5000], [10200, 5000]), w([10200, 5000], [10200, 9550])]).model;
  };

  it('U de lances desiguais no núcleo: um guarda-corpo só, que dobra a quina da chegada; nada na diagonal nem na folga de 15 cm junto da parede', () => {
    const { m: m0, t, s } = doisPavimentos();
    const m = nucleoDaCasa(applyCommand(m0, { ...(DESIGUAL as Extract<Command, { type: 'AddEscada' }>), levelId: t }).model, s);
    const g = guardas(protecoesDaEscada(m, m.stairs[0].id));
    expect(g).toHaveLength(1);
    // Sobre o lance 1 (y = 8475, de 10125 a 9125) e, dobrando, o lado dele junto da chegada (x = 9125, até ~8177).
    const p = g[0].pontos;
    expect(p.every((q) => q.x === 9125 || q.y === 8475)).toBe(true);
    expect(p.some((q) => q.x === 10125 && q.y === 8475)).toBe(true);
    expect(p.some((q) => q.x === 9125 && q.y === 8475)).toBe(true);
    expect(Math.min(...p.map((q) => q.y))).toBeGreaterThanOrEqual(8177 - 50);
    expect(Math.min(...p.map((q) => q.y))).toBeLessThanOrEqual(8177 + 50);
  });

  it('U de lances desiguais empilhada (casa de 3): nada no pavimento do meio', () => {
    const { m: m0, t, s } = doisPavimentos();
    let m = applyCommand(m0, { type: 'AddLevel', name: '2º', elevationMm: 5840, defaultHeightMm: 2800 }).model;
    const add = (x: BlueprintModel, levelId: string) => applyCommand(x, { ...(DESIGUAL as Extract<Command, { type: 'AddEscada' }>), levelId }).model;
    m = nucleoDaCasa(add(add(m, t), s), s);
    expect(guardas(protecoesDaEscada(m, m.stairs.find((e) => e.levelId === t)!.id))).toEqual([]);
  });

  it('não repete o que já existe', () => {
    const { m: m0, t, s } = doisPavimentos();
    const m = nucleoEmCima(comU(m0, t), s);
    const primeira = protecoesDaEscada(m, m.stairs[0].id);
    const depois = applyBatch(m, primeira).model;
    expect(protecoesDaEscada(depois, depois.stairs[0].id)).toEqual([]);
  });
});

describe('protecoesDasEscadas (F4c-2b): todas as escadas do desenho, sem tocar andar cópia', () => {
  /** Tipo a 0 com uma reta (as cópias a 3000 e 6000 ganham a sua pela cópia viva) e a cobertura a 9000. */
  function predio(): { m: BlueprintModel; t: string; cob: string; copias: string[] } {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Tipo', elevationMm: 0, defaultHeightMm: 2880 }).model;
    const t = m.levels[0].id;
    m = applyBatch(m, [
      { type: 'AddEscada', levelId: t, pontos: [point(0, 0), point(4500, 0)], larguraMm: 1200, rotulo: 'Escada' },
      { type: 'AddLevel', name: '2º', elevationMm: 3000, defaultHeightMm: 2880, tipoDeId: t },
      { type: 'AddLevel', name: '3º', elevationMm: 6000, defaultHeightMm: 2880, tipoDeId: t },
      { type: 'AddLevel', name: 'Cobertura', elevationMm: 9000, defaultHeightMm: 2800 },
    ]).model;
    const id = (n: string) => m.levels.find((l) => l.name === n)!.id;
    return { m, t, cob: id('Cobertura'), copias: [id('2º'), id('3º')] };
  }

  it('corrimãos no tipo (as cópias recebem pela cópia viva) e o guarda-corpo do furo só na cobertura', () => {
    const { m, t, cob, copias } = predio();
    const cs = protecoesDasEscadas(m);
    const gcs = cs.filter((c): c is Extract<Command, { type: 'AddGuardaCorpo' }> => c.type === 'AddGuardaCorpo');
    expect(gcs.some((g) => copias.includes(g.levelId))).toBe(false);
    expect(gcs.filter((g) => g.levelId === t && g.tipo === 'CORRIMAO')).toHaveLength(2);
    expect(guardas(gcs).every((g) => g.levelId === cob)).toBe(true);
    expect(guardas(gcs).length).toBeGreaterThan(0);
    // E aplicam sem recusa (nenhum mira andar cópia); de novo, nada a acrescentar.
    const r = applyBatch(m, cs).model;
    expect(copias.every((c) => (r.guardaCorpos ?? []).filter((g) => g.levelId === c && g.tipo === 'CORRIMAO').length === 2)).toBe(true);
    expect(protecoesDasEscadas(r)).toEqual([]);
  });
});
