/**
 * A parte da parede que é da OUTRA torre (17/12/2026) — `utils/blueprintParteDaOutraTorre.ts` — e a torre das aberturas
 * pela posição. Pedido do usuário: "a parede que atravessa de uma torre para a outra … a parte que está em uma torre
 * que não está selecionada aparece ativa. Inclusive portas e janelas"; depois: "como a parede já se divide pelo eixo, o
 * corte na divisa não deveria ser necessário" — o app mostra sozinho o trecho (e a meia espessura) da outra torre em
 * cinza, sem cortar. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import type { TorreDosVinculos } from '../utils/blueprintAndaresNaPlanta';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command } from '../utils/blueprintKernel';
import { trechosDaOutraTorre } from '../utils/blueprintParteDaOutraTorre';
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

describe('trechosDaOutraTorre', () => {
  const ctxDe = (m: BlueprintModel, u0: string, chave: (n: string) => string, torreDa201 = 'B') =>
    contextoDasTorres(m, [vinc('A', []), vinc('B', [[1, u0]])], new Map([[chave('101'), 'A'], [chave('201'), torreDa201]]));

  it('a fachada que atravessa: cinza só no trecho da Sala A, até o eixo da divisa; a parede da divisa: só a meia espessura do lado A', () => {
    const { m, t0, u0, chave } = terreo();
    const r = trechosDaOutraTorre(m, t0, ctxDe(m, u0, chave));
    const de = (a: [number, number], b: [number, number]) => r.filter((x) => x.wallId === parede(m, a, b)!.id).map(({ t0: i, t1: f, lado }) => ({ t0: i, t1: f, lado }));
    expect(de([0, 0], [9000, 0])).toEqual([{ t0: 0, t1: 3000, lado: 'AMBOS' }]);
    expect(de([9000, 4000], [0, 4000])).toEqual([{ t0: 6000, t1: 9000, lado: 'AMBOS' }]);
    // a → b sobe (+y): a esquerda é x < 3000, a Sala A.
    expect(de([3000, 0], [3000, 4000])).toEqual([{ t0: 0, t1: 4000, lado: 'ESQ' }]);
    // A parede só da Sala A já fica cinza inteira (idsDaOutraTorre); as da Torre B não têm trecho.
    expect(new Set(r.map((x) => x.wallId)).size).toBe(3);
  });

  it('torre A | B | A pela mesma parede: dois trechos; a parede entre o Corredor (B) e a Sala B (A) fica cinza do lado direito', () => {
    const { m, t0, u0, chave } = terreo();
    const r = trechosDaOutraTorre(m, t0, ctxDe(m, u0, chave, 'A'));
    const de = (a: [number, number], b: [number, number]) => r.filter((x) => x.wallId === parede(m, a, b)!.id).map(({ t0: i, t1: f, lado }) => ({ t0: i, t1: f, lado }));
    expect(de([0, 0], [9000, 0])).toEqual([
      { t0: 0, t1: 3000, lado: 'AMBOS' },
      { t0: 6000, t1: 9000, lado: 'AMBOS' },
    ]);
    expect(de([6000, 0], [6000, 4000])).toEqual([{ t0: 0, t1: 4000, lado: 'DIR' }]);
  });

  it('pavimento sem torre (ou compartilhado): nada fica cinza', () => {
    const { m, t0, u0, chave } = terreo();
    const unidades = new Map([[chave('101'), 'A'], [chave('201'), 'B']]);
    expect(trechosDaOutraTorre(m, t0, contextoDasTorres(m, [], unidades))).toEqual([]);
    expect(trechosDaOutraTorre(m, t0, contextoDasTorres(m, [vinc('A', [[1, u0]]), vinc('B', [[1, u0]])], unidades))).toEqual([]);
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
