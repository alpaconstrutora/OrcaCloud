/**
 * Paredes que atravessam a divisa entre torres (17/12/2026) — `utils/blueprintCorteNaDivisa.ts` e a torre das aberturas
 * pela posição. Pedido do usuário: "a parede que atravessa de uma torre para a outra … a parte que está em uma torre
 * que não está selecionada aparece ativa. Inclusive portas e janelas" — opção A: cortar a parede na divisa (botão, com
 * aviso e marca na parede) e a porta/janela com a torre do lado onde está. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import type { TorreDosVinculos } from '../utils/blueprintAndaresNaPlanta';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { comandosDoCorteNaDivisa, cortesNaDivisa } from '../utils/blueprintCorteNaDivisa';
import { contextoDasTorres, idsDaOutraTorre } from '../utils/blueprintTorreDaPeca';

const vinc = (torreId: string, andares: [number, string][]): TorreDosVinculos => ({
  torreId,
  nome: `Torre ${torreId}`,
  andaresDoCadastro: [{ numero: 1, nome: 'Pavimento 1' }],
  vinculos: new Map(andares),
  ambientes: new Set(),
});

/**
 * Térreo 9 × 4 m em três: Sala A (0–3 m, unidade 101), Corredor (3–6 m) e Sala B (6–9 m, unidade 201). As paredes de
 * baixo e de cima correm pelos três. Ligado à Torre B: o Corredor é da B pelo pavimento.
 */
function terreo(aberturas: (m: BlueprintModel) => Command[] = () => []) {
  let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t0 = m.levels[0].id;
  m = applyBatch(
    m,
    [
      [0, 0, 9000, 0],
      [9000, 0, 9000, 4000],
      [9000, 4000, 0, 4000],
      [0, 4000, 0, 0],
      [3000, 0, 3000, 4000],
      [6000, 0, 6000, 4000],
    ].map(([ax, ay, bx, by]) => ({ type: 'AddWall', levelId: t0, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 }) as Command),
  ).model;
  const sp = (x: number) => m.spaces.find((s) => Math.abs(s.ring.reduce((t, p) => t + p.x, 0) / s.ring.length - x) < 100)!;
  m = applyBatch(m, [
    { type: 'NameSpace', spaceId: sp(1500).id, name: 'Sala A' },
    { type: 'NameSpace', spaceId: sp(4500).id, name: 'Corredor' },
    { type: 'NameSpace', spaceId: sp(7500).id, name: 'Sala B' },
  ]).model;
  const lbl = (nome: string) => m.labels.find((l) => l.uid === m.spaces.find((s) => s.name === nome)!.labelUid)!.id;
  m = applyBatch(m, [
    { type: 'AddUnidade', numero: '101', labelIds: [lbl('Sala A')] },
    { type: 'AddUnidade', numero: '201', labelIds: [lbl('Sala B')] },
  ]).model;
  const extra = aberturas(m);
  if (extra.length) m = applyBatch(m, extra).model;
  const chave = (n: string) => m.unidades!.find((u) => u.numero === n)!.uid;
  return { m, t0, u0: m.levels[0].uid, chave };
}

const parede = (m: BlueprintModel, a: [number, number], b: [number, number]) =>
  m.walls.find((w) => w.a.x === a[0] && w.a.y === a[1] && w.b.x === b[0] && w.b.y === b[1]);

describe('cortesNaDivisa', () => {
  it('a fachada que corre pela Sala A (Torre A) e pelo resto (Torre B) corta no eixo da parede da divisa; a divisa não', () => {
    const { m, t0, u0, chave } = terreo();
    const ctx = contextoDasTorres(m, [vinc('A', []), vinc('B', [[1, u0]])], new Map([[chave('101'), 'A'], [chave('201'), 'B']]));
    const cortes = cortesNaDivisa(m, t0, ctx);
    const baixo = parede(m, [0, 0], [9000, 0])!;
    const cima = parede(m, [9000, 4000], [0, 4000])!;
    expect(cortes.map((c) => c.wallId).sort()).toEqual([baixo.id, cima.id].sort());
    expect(cortes.find((c) => c.wallId === baixo.id)).toEqual({ wallId: baixo.id, pontos: [{ x: 3000, y: 0 }], recusados: [] });
    expect(cortes.find((c) => c.wallId === cima.id)?.pontos).toEqual([{ x: 3000, y: 4000 }]);
  });

  it('pavimento sem torre (ou compartilhado): nada a cortar', () => {
    const { m, t0, u0, chave } = terreo();
    const unidades = new Map([[chave('101'), 'A'], [chave('201'), 'B']]);
    expect(cortesNaDivisa(m, t0, contextoDasTorres(m, [], unidades))).toEqual([]);
    expect(cortesNaDivisa(m, t0, contextoDasTorres(m, [vinc('A', [[1, u0]]), vinc('B', [[1, u0]])], unidades))).toEqual([]);
  });

  it('torre A | B | A pela mesma parede: dois cortes, e os comandos encadeiam os ids das partes', () => {
    const { m, t0, u0, chave } = terreo();
    const ctx = contextoDasTorres(m, [vinc('A', []), vinc('B', [[1, u0]])], new Map([[chave('101'), 'A'], [chave('201'), 'A']]));
    const cortes = cortesNaDivisa(m, t0, ctx);
    const baixo = parede(m, [0, 0], [9000, 0])!;
    expect(cortes.find((c) => c.wallId === baixo.id)?.pontos).toEqual([{ x: 3000, y: 0 }, { x: 6000, y: 0 }]);
    const depois = applyBatch(m, comandosDoCorteNaDivisa(m, cortes)).model;
    for (const [a, b] of [[[0, 0], [3000, 0]], [[3000, 0], [6000, 0]], [[6000, 0], [9000, 0]], [[9000, 4000], [6000, 4000]], [[6000, 4000], [3000, 4000]], [[3000, 4000], [0, 4000]]] as [[number, number], [number, number]][])
      expect(parede(depois, a, b), `${a} → ${b}`).toBeDefined();
    // Depois do corte, nada mais a cortar.
    expect(cortesNaDivisa(depois, t0, contextoDasTorres(depois, [vinc('A', []), vinc('B', [[1, u0]])], new Map([[chave('101'), 'A'], [chave('201'), 'A']])))).toEqual([]);
  });

  it('uma abertura no ponto da divisa: o ponto é recusado, dizendo por quê, e não entra nos comandos', () => {
    const { m, t0, u0, chave } = terreo((mm) => [
      { type: 'AddOpening', wallId: parede(mm, [0, 0], [9000, 0])!.id, kind: 'window', offsetMm: 2500, widthMm: 1000, heightMm: 1200, sillMm: 1000 } as Command,
    ]);
    const ctx = contextoDasTorres(m, [vinc('A', []), vinc('B', [[1, u0]])], new Map([[chave('101'), 'A'], [chave('201'), 'B']]));
    const baixo = cortesNaDivisa(m, t0, ctx).find((c) => c.wallId === parede(m, [0, 0], [9000, 0])!.id)!;
    expect(baixo.pontos).toEqual([]);
    expect(baixo.recusados).toEqual([{ ponto: { x: 3000, y: 0 }, motivo: 'uma janela passa pelo ponto da divisa' }]);
    expect(comandosDoCorteNaDivisa(m, [baixo])).toEqual([]);
  });

  it('depois do corte, a parte da fachada que é da Sala A fica na OUTRA torre (cinza e travada) no pavimento da B', () => {
    const { m, t0, u0, chave } = terreo();
    const vinculos = [vinc('A', []), vinc('B', [[1, u0]])];
    const unidades = new Map([[chave('101'), 'A'], [chave('201'), 'B']]);
    const antes = idsDaOutraTorre(m, t0, contextoDasTorres(m, vinculos, unidades));
    expect(antes.has(parede(m, [0, 0], [9000, 0])!.id)).toBe(false);
    const depois = applyBatch(m, comandosDoCorteNaDivisa(m, cortesNaDivisa(m, t0, contextoDasTorres(m, vinculos, unidades)))).model;
    const ids = idsDaOutraTorre(depois, t0, contextoDasTorres(depois, vinculos, unidades));
    expect(ids.has(parede(depois, [0, 0], [3000, 0])!.id)).toBe(true);
    expect(ids.has(parede(depois, [3000, 0], [9000, 0])!.id)).toBe(false);
  });
});

describe('torre da porta e da janela pela POSIÇÃO (não a da parede inteira)', () => {
  it('janela da Sala A na fachada comprida: da Torre A; porta entre a Sala A e o Corredor: metade de cada (fica ativa)', () => {
    const { m, t0, u0, chave } = terreo((mm) => [
      { type: 'AddOpening', wallId: parede(mm, [0, 0], [9000, 0])!.id, kind: 'window', offsetMm: 1000, widthMm: 1200, heightMm: 1200, sillMm: 1000 } as Command,
      { type: 'AddOpening', wallId: parede(mm, [0, 0], [9000, 0])!.id, kind: 'window', offsetMm: 7000, widthMm: 1200, heightMm: 1200, sillMm: 1000 } as Command,
      { type: 'AddOpening', wallId: parede(mm, [3000, 0], [3000, 4000])!.id, kind: 'door', offsetMm: 1500, widthMm: 800, heightMm: 2100, sillMm: 0 } as Command,
    ]);
    const ids = idsDaOutraTorre(m, t0, contextoDasTorres(m, [vinc('A', []), vinc('B', [[1, u0]])], new Map([[chave('101'), 'A'], [chave('201'), 'B']])));
    const janela = (offset: number) => m.openings.find((o) => o.kind === 'window' && o.offsetMm === offset)!.id;
    expect(ids.has(janela(1000))).toBe(true);
    expect(ids.has(janela(7000))).toBe(false);
    expect(ids.has(m.openings.find((o) => o.kind === 'door')!.id)).toBe(false);
  });
});
