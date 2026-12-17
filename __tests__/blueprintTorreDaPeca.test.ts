/**
 * De qual torre é a peça (14/12/2026) — `utils/blueprintTorreDaPeca.ts`. O caso que motivou: duas torres COLADAS
 * (0 m entre elas) desenhadas num pavimento só. Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md
 * (F0.4/F0.5). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { situacoesDosPavimentos, situacaoDoPavimento, type TorreDosVinculos } from '../utils/blueprintAndaresNaPlanta';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../utils/blueprintKernel';
import { contextoDasTorres, idsDaOutraTorre, torreDaPeca, torreDeCadaAmbiente, type ContextoDasTorres } from '../utils/blueprintTorreDaPeca';
import type { TorresDoPavimento } from '../utils/blueprintTorresDosAmbientes';

const torre = (torreId: string, vinculos: [number, string][]): TorreDosVinculos => ({
  torreId,
  nome: `Torre ${torreId}`,
  andaresDoCadastro: [{ numero: 1, nome: 'Pavimento 1' }],
  vinculos: new Map(vinculos),
  ambientes: new Set(),
});

// "junto" é compartilhado (andar 1 das duas); "so-A" é só da Torre A; "solto" não está ligado.
const SITUACOES = situacoesDosPavimentos([torre('A', [[1, 'junto'], [2, 'so-A']]), torre('B', [[1, 'junto']])]);
const UNIDADES: Record<string, string> = { '101': 'A', '201': 'B' };

const JUNTO: TorresDoPavimento = {
  ambientes: new Map([
    ['hall-a', { partes: [{ torreId: 'A', fracao: 1 }], motivo: 'ESCOLHA' }],
    ['escolhido', { partes: [{ torreId: 'B', fracao: 1 }], motivo: 'ESCOLHA' }],
    ['ilhado', { partes: [], motivo: 'SEM_TORRE' }],
  ]),
  paredes: new Map([
    ['divisa', { partes: [{ torreId: 'A', fracao: 0.5 }, { torreId: 'B', fracao: 0.5 }], motivo: 'DIVISA' }],
    ['da-b', { partes: [{ torreId: 'B', fracao: 1 }], motivo: 'AMBIENTES' }],
  ]),
};

const ctx: ContextoDasTorres = {
  situacaoDoPavimento: (uid) => situacaoDoPavimento(SITUACOES, uid),
  torreDaUnidade: (chave) => UNIDADES[chave] ?? null,
  torresDoPavimento: (uid) => (uid === 'junto' ? JUNTO : null),
};

describe('torreDaPeca', () => {
  it('1. peça numa unidade ligada ao Empreendimento: a torre DA UNIDADE, mesmo em pavimento ligado a outra torre', () => {
    // 16/12/2026, Garden: "Torre B · Pavimento 1" ligado só ao andar 1 da Torre B tem a 101–104, que no
    // Empreendimento são da Torre A — o menu mostrava todas na Torre B. Pedido: "A fonte deve ser empreendimento".
    expect(torreDaPeca({ levelUid: 'so-A', unidade: '201', spaceId: 'escolhido' }, ctx)).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'UNIDADE' });
  });

  it('2. pavimento de uma torre só: a peça fora de unidade ligada é dela', () => {
    expect(torreDaPeca({ levelUid: 'so-A', spaceId: 'escolhido' }, ctx)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'PAVIMENTO' });
    expect(torreDaPeca({ levelUid: 'so-A', unidade: '999' }, ctx)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'PAVIMENTO' });
  });

  it('3. peça numa unidade ligada ao Empreendimento: a torre da unidade (também em pavimento não ligado)', () => {
    expect(torreDaPeca({ levelUid: 'junto', unidade: '201', spaceId: 'hall-a' }, ctx)).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'UNIDADE' });
    expect(torreDaPeca({ levelUid: 'solto', unidade: '101' }, ctx)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'UNIDADE' });
  });

  it('4. peça num ambiente: a torre escolhida para ele (sem palpite, 17/12/2026)', () => {
    expect(torreDaPeca({ levelUid: 'junto', spaceId: 'hall-a' }, ctx)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'ESCOLHA' });
    expect(torreDaPeca({ levelUid: 'junto', spaceId: 'escolhido' }, ctx).motivo).toBe('ESCOLHA');
  });

  it('5. parede: a dos ambientes dos lados; entre torres, a divisa meio a meio', () => {
    expect(torreDaPeca({ levelUid: 'junto', wallId: 'divisa' }, ctx)).toEqual({
      partes: [
        { torreId: 'A', fracao: 0.5 },
        { torreId: 'B', fracao: 0.5 },
      ],
      motivo: 'DIVISA',
    });
    expect(torreDaPeca({ levelUid: 'junto', wallId: 'da-b' }, ctx).motivo).toBe('AMBIENTES');
  });

  it('o ambiente sem torre cede à parede; nada disso = sem torre', () => {
    expect(torreDaPeca({ levelUid: 'junto', spaceId: 'ilhado', wallId: 'da-b' }, ctx).motivo).toBe('AMBIENTES');
    expect(torreDaPeca({ levelUid: 'junto', spaceId: 'ilhado' }, ctx)).toEqual({ partes: [], motivo: 'SEM_TORRE' });
    expect(torreDaPeca({ levelUid: 'solto', unidade: '999' }, ctx)).toEqual({ partes: [], motivo: 'SEM_TORRE' });
  });
});

describe('torreDeCadaAmbiente (17/12/2026, F2 — Vista › Colorir ambientes por › Torre)', () => {
  /** Térreo compartilhado (101 da A, 201 da B, corredor sem unidade); Pavimento 1 ligado só à Torre A. */
  function modelo() {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 2800, defaultHeightMm: 2800 }).model;
    const [t0, t1] = m.levels.map((l) => l.id);
    const caixa = (lv: string): Command[] =>
      [
        [0, 0, 9000, 0],
        [9000, 0, 9000, 4000],
        [9000, 4000, 0, 4000],
        [0, 4000, 0, 0],
        [3000, 0, 3000, 4000],
        [6000, 0, 6000, 4000],
      ].map(([ax, ay, bx, by]) => ({ type: 'AddWall', levelId: lv, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 }));
    m = applyBatch(m, [...caixa(t0), ...caixa(t1)]).model;
    // O ambiente cujo centro (média do contorno) está em x.
    const sp = (lv: string, x: number) => m.spaces.find((s) => s.levelId === lv && Math.abs(s.ring.reduce((t, p) => t + p.x, 0) / s.ring.length - x) < 100)!;
    m = applyBatch(m, [
      { type: 'NameSpace', spaceId: sp(t0, 1500).id, name: 'Sala A' },
      { type: 'NameSpace', spaceId: sp(t0, 4500).id, name: 'Corredor' },
      { type: 'NameSpace', spaceId: sp(t0, 7500).id, name: 'Sala B' },
    ]).model;
    const lbl = (nome: string) => m.labels.find((l) => l.uid === m.spaces.find((s) => s.name === nome)!.labelUid)!.id;
    m = applyBatch(m, [
      { type: 'AddUnidade', numero: '101', labelIds: [lbl('Sala A')] },
      { type: 'AddUnidade', numero: '201', labelIds: [lbl('Sala B')] },
    ]).model;
    const chave = (n: string) => m.unidades!.find((u) => u.numero === n)!.uid;
    const [u0, u1] = m.levels.map((l) => l.uid);
    const corredor = m.spaces.find((s) => s.name === 'Corredor')!;
    return { m, t0, t1, u0, u1, chave, corredor, sala: (n: string) => m.spaces.find((s) => s.name === n)!.id, sp };
  }
  const vinc = (torreId: string, andares: [number, string][], ambientes: string[] = []): TorreDosVinculos => ({
    ...torre(torreId, andares),
    ambientes: new Set(ambientes),
  });

  it('cada ambiente de cada pavimento: pela unidade, pelo pavimento de uma torre só ou pela escolha — senão sem torre', () => {
    const { m, t1, u0, u1, chave, corredor, sala, sp } = modelo();
    const unidades = new Map([[chave('101'), 'A'], [chave('201'), 'B']]);
    const torres = [vinc('A', [[1, u0], [2, u1]]), vinc('B', [[1, u0]])];
    const r = torreDeCadaAmbiente(m, contextoDasTorres(m, torres, unidades));
    expect(r.get(sala('Sala A'))?.partes).toEqual([{ torreId: 'A', fracao: 1 }]);
    expect(r.get(sala('Sala B'))?.partes).toEqual([{ torreId: 'B', fracao: 1 }]);
    // O corredor do pavimento compartilhado, sem escolha: sem torre (nada de palpite).
    expect(r.get(corredor.id)).toEqual({ partes: [], motivo: 'SEM_TORRE' });
    // O Pavimento 1 é só da Torre A: todos os ambientes dele.
    for (const x of [1500, 4500, 7500]) expect(r.get(sp(t1, x).id)?.partes).toEqual([{ torreId: 'A', fracao: 1 }]);
    // Escolhido para a B na tela de Ambientes:
    const comEscolha = [vinc('A', [[1, u0], [2, u1]]), vinc('B', [[1, u0]], [corredor.labelUid!])];
    expect(torreDeCadaAmbiente(m, contextoDasTorres(m, comEscolha, unidades)).get(corredor.id)).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'ESCOLHA' });
  });

  it('sem vínculos de andar: só a unidade ligada dá a torre', () => {
    const { m, chave, corredor, sala } = modelo();
    const r = torreDeCadaAmbiente(m, contextoDasTorres(m, [], new Map([[chave('101'), 'A']])));
    expect(r.get(sala('Sala A'))?.partes).toEqual([{ torreId: 'A', fracao: 1 }]);
    expect(r.get(sala('Sala B'))?.motivo).toBe('SEM_TORRE');
    expect(r.get(corredor.id)?.motivo).toBe('SEM_TORRE');
  });
});

describe('idsDaOutraTorre (17/12/2026, F4 — "a outra seria mostrada em cinza claro … como se fosse bloqueado")', () => {
  const vinc = (torreId: string, andares: [number, string][]): TorreDosVinculos => torre(torreId, andares);
  function terreoDaB() {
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
      { type: 'AddStructural', levelId: t0, kind: 'PILAR', pontos: [point(1500, 2000)], larguraMm: 200, profundidadeMm: 200, alturaMm: 2800, baseMm: 0 } as Command,
    ]).model;
    const chave = (n: string) => m.unidades!.find((u) => u.numero === n)!.uid;
    const unidades = new Map([[chave('101'), 'A'], [chave('201'), 'B']]);
    return { m, t0, unidades, nome: (n: string) => m.spaces.find((s) => s.name === n)!.id };
  }

  it('no pavimento da Torre B: a Sala A (101), a fachada só dela e o pilar dentro dela são da outra torre; a divisa e o resto, não', () => {
    const { m, t0, unidades, nome } = terreoDaB();
    const u0 = m.levels[0].uid;
    const ids = idsDaOutraTorre(m, t0, contextoDasTorres(m, [vinc('A', []), vinc('B', [[1, u0]])], unidades));
    const parede = (x: number) => m.walls.find((w) => w.a.x === x && w.b.x === x)!.id;
    expect(ids.has(nome('Sala A'))).toBe(true);
    expect(ids.has(parede(0))).toBe(true);
    expect(ids.has(m.structures.find((e) => e.kind === 'PILAR')!.id)).toBe(true);
    expect(ids.has(parede(3000))).toBe(false); // divisa: metade de cada
    expect(ids.has(nome('Corredor'))).toBe(false);
    expect(ids.has(nome('Sala B'))).toBe(false);
    expect(ids.has(parede(9000))).toBe(false);
  });

  it('pavimento sem torre (ou de duas): nada fica bloqueado', () => {
    const { m, t0, unidades } = terreoDaB();
    expect(idsDaOutraTorre(m, t0, contextoDasTorres(m, [], unidades)).size).toBe(0);
  });
});
