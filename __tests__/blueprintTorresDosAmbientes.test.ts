/**
 * De qual torre é cada ambiente e cada parede (14/12/2026, F0.4) — `utils/blueprintTorresDosAmbientes.ts`. O caso que
 * motivou: duas torres COLADAS desenhadas num pavimento só; a torre sai das unidades ligadas ao Comercial, da escolha do
 * usuário e das vizinhas. Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../utils/blueprintKernel';
import { construirGrafoEspacial } from '../utils/blueprintGrafoEspacial';
import {
  encostosDoGrafo,
  textoDaTorreDoAmbiente,
  torresDoPavimento,
  torresDoPavimentoDoModelo,
  torresNoPavimentoDeUmaTorre,
  andaresPelasUnidades,
  type AmbienteParaTorre,
  type Encosto,
  type EntradaDasTorres,
} from '../utils/blueprintTorresDosAmbientes';

const amb = (spaceId: string, unidade: string | null = null, etiquetaUid: string | null = `et-${spaceId}`): AmbienteParaTorre => ({ spaceId, etiquetaUid, unidade });
const parede = (de: string, para: string | null, wallId: string, comprimentoMm = 3000): Encosto => ({ de, para, tipo: 'PAREDE', wallId, comprimentoMm });
const porta = (de: string, para: string | null, wallId: string): Encosto => ({ de, para, tipo: 'PORTA', wallId, comprimentoMm: 800 });

/**
 * A1 e A2: unidade 101 (Torre A). B1: unidade 201 (Torre B). C: corredor que encosta em A1 e em B1. H: hall que só
 * encosta em A2; X: depósito que só encosta em H. U1 e U2: unidade 999, não ligada, ao lado de B1. Z: ilhado.
 */
const AMBIENTES = [amb('A1', '101'), amb('A2', '101'), amb('B1', '201'), amb('C'), amb('H'), amb('X'), amb('U1', '999'), amb('U2', '999'), amb('Z')];
const ENCOSTOS: Encosto[] = [
  parede('A1', 'A2', 'w-interna'),
  parede('A1', 'B1', 'w-divisa', 4000),
  porta('C', 'A1', 'w-c-a'),
  porta('C', 'B1', 'w-c-b'),
  porta('H', 'A2', 'w-h'),
  parede('X', 'H', 'w-x'),
  parede('U1', 'B1', 'w-u'),
  parede('U2', 'U1', 'w-u2'),
  // A fachada corre pelas duas torres: 6 m pela A1, 2 m pela B1.
  parede('A1', null, 'w-fachada', 6000),
  parede('B1', null, 'w-fachada', 2000),
  parede('Z', null, 'w-z'),
];
const UNIDADES: Record<string, string> = { '101': 'A', '201': 'B' };

const entrada = (escolhas: Record<string, string> = {}): EntradaDasTorres => ({
  ambientes: AMBIENTES,
  encostos: ENCOSTOS,
  torreDaUnidade: (chave) => UNIDADES[chave] ?? null,
  torreEscolhida: (etiqueta) => escolhas[etiqueta] ?? null,
});

describe('torresDoPavimento — ambientes', () => {
  const r = torresDoPavimento(entrada());

  it('ambiente de unidade ligada ao Comercial: a torre da unidade', () => {
    expect(r.ambientes.get('A1')).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'UNIDADE' });
    expect(r.ambientes.get('B1')).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'UNIDADE' });
  });

  it('área comum que encosta só numa torre: dela, pelas vizinhas — e passa adiante (o depósito do hall)', () => {
    expect(r.ambientes.get('H')).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'VIZINHAS' });
    expect(r.ambientes.get('X')).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'VIZINHAS' });
  });

  it('corredor que encosta nas duas torres: dividido em partes iguais', () => {
    expect(r.ambientes.get('C')).toEqual({
      partes: [
        { torreId: 'A', fracao: 0.5 },
        { torreId: 'B', fracao: 0.5 },
      ],
      motivo: 'DIVIDIDO',
    });
  });

  it('unidade não ligada: um nó só — todos os ambientes dela na mesma torre, a das vizinhas', () => {
    expect(r.ambientes.get('U1')).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'VIZINHAS' });
    expect(r.ambientes.get('U2')).toEqual(r.ambientes.get('U1'));
  });

  it('ambiente ilhado: sem torre', () => {
    expect(r.ambientes.get('Z')).toEqual({ partes: [], motivo: 'SEM_TORRE' });
  });

  it('a escolha do usuário vale sobre as vizinhas (e passa adiante)', () => {
    const e = torresDoPavimento(entrada({ 'et-C': 'B', 'et-H': 'B' }));
    expect(e.ambientes.get('C')).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'ESCOLHA' });
    expect(e.ambientes.get('H')).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'ESCOLHA' });
    expect(e.ambientes.get('X')).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'VIZINHAS' });
  });

  it('a escolha não troca a torre de ambiente de unidade ligada: vale o Comercial', () => {
    const e = torresDoPavimento(entrada({ 'et-A1': 'B' }));
    expect(e.ambientes.get('A1')?.motivo).toBe('UNIDADE');
    expect(e.ambientes.get('A1')?.partes).toEqual([{ torreId: 'A', fracao: 1 }]);
  });
});

describe('torresDoPavimento — paredes', () => {
  const r = torresDoPavimento(entrada());

  it('parede entre ambientes da mesma torre: dela', () => {
    expect(r.paredes.get('w-interna')).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'AMBIENTES' });
  });

  it('parede entre as torres coladas: a divisa, meio a meio', () => {
    expect(r.paredes.get('w-divisa')).toEqual({
      partes: [
        { torreId: 'A', fracao: 0.5 },
        { torreId: 'B', fracao: 0.5 },
      ],
      motivo: 'DIVISA',
    });
  });

  it('fachada que corre pelas duas torres: na proporção do comprimento de cada uma', () => {
    expect(r.paredes.get('w-fachada')).toEqual({
      partes: [
        { torreId: 'A', fracao: 0.75 },
        { torreId: 'B', fracao: 0.25 },
      ],
      motivo: 'DIVISA',
    });
  });

  it('parede só de ambiente sem torre: sem torre; porta não conta como parede', () => {
    expect(r.paredes.get('w-z')).toEqual({ partes: [], motivo: 'SEM_TORRE' });
    expect(r.paredes.has('w-c-a')).toBe(false);
  });

  it('as partes somam 1', () => {
    for (const p of r.paredes.values()) if (p.partes.length) expect(p.partes.reduce((s, x) => s + x.fracao, 0)).toBeCloseTo(1, 10);
  });
});

describe('torresDoPavimento — sobre o grafo espacial de verdade', () => {
  it('dois cômodos colados (um por torre): a parede do meio é divisa; a de baixo, metade de cada; as das pontas, de uma', () => {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    m = applyBatch(m, [w(0, 0, 8000, 0), w(8000, 0, 8000, 4000), w(8000, 4000, 0, 4000), w(0, 4000, 0, 0), w(4000, 0, 4000, 4000)]).model;
    const esq = m.spaces.find((s) => s.ring.every((p) => p.x <= 4000))!;
    const dir = m.spaces.find((s) => s.ring.every((p) => p.x >= 4000))!;
    const r = torresDoPavimento({
      ambientes: [
        { spaceId: esq.id, etiquetaUid: null, unidade: 'ua' },
        { spaceId: dir.id, etiquetaUid: null, unidade: 'ub' },
      ],
      encostos: encostosDoGrafo(construirGrafoEspacial(m, t)),
      torreDaUnidade: (c) => (c === 'ua' ? 'A' : 'B'),
      torreEscolhida: () => null,
    });
    const id = (pred: (x: { a: { x: number; y: number }; b: { x: number; y: number } }) => boolean) => m.walls.find(pred)!.id;
    const meio = id((x) => x.a.x === 4000 && x.b.x === 4000);
    const baixo = id((x) => x.a.y === 0 && x.b.y === 0);
    const esquerda = id((x) => x.a.x === 0 && x.b.x === 0);
    expect(r.paredes.get(meio)?.motivo).toBe('DIVISA');
    expect(r.paredes.get(meio)?.partes.map((p) => p.torreId)).toEqual(['A', 'B']);
    expect(r.paredes.get(meio)?.partes[0].fracao).toBeCloseTo(0.5, 6);
    expect(r.paredes.get(baixo)?.partes[0].fracao).toBeCloseTo(0.5, 2);
    expect(r.paredes.get(esquerda)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'AMBIENTES' });
  });
});

describe('textoDaTorreDoAmbiente', () => {
  const nome = (id: string) => `Torre ${id}`;
  it('cada motivo no texto da tela', () => {
    expect(textoDaTorreDoAmbiente({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'UNIDADE' }, nome)).toBe('Torre A');
    expect(textoDaTorreDoAmbiente({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'VIZINHAS' }, nome)).toBe('Torre A (pelas vizinhas)');
    expect(textoDaTorreDoAmbiente({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'ESCOLHA' }, nome)).toBe('Torre B (escolhida)');
    expect(
      textoDaTorreDoAmbiente(
        {
          partes: [
            { torreId: 'A', fracao: 0.5 },
            { torreId: 'B', fracao: 0.5 },
          ],
          motivo: 'DIVIDIDO',
        },
        nome,
      ),
    ).toBe('Dividido: Torre A e Torre B');
    expect(textoDaTorreDoAmbiente({ partes: [], motivo: 'SEM_TORRE' }, nome)).toBe('Sem torre');
  });
});

describe('pela prumada (a torre é vertical) — caso Garden: o andar de cima repete o Térreo e não tem unidade', () => {
  it('pura: a prumada vale antes das vizinhas e depois da unidade e da escolha; a unidade não ligada vai pela maioria', () => {
    const r = torresDoPavimento({
      ...entrada({ 'et-H': 'B' }),
      torrePelaPrumada: (id) => ({ C: 'B', H: 'A', X: 'B', U1: 'A', U2: 'A', A1: 'B' })[id] ?? null,
    });
    expect(r.ambientes.get('C')).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'PRUMADA' });
    expect(r.ambientes.get('H')?.motivo).toBe('ESCOLHA');
    expect(r.ambientes.get('A1')?.motivo).toBe('UNIDADE');
    expect(r.ambientes.get('U1')).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'PRUMADA' });
    expect(r.ambientes.get('U2')).toEqual(r.ambientes.get('U1'));
  });

  it('sobre o modelo: dois andares iguais; as unidades só no de baixo; o de cima ganha a torre de cada lado', () => {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    m = applyCommand(m, { type: 'AddLevel', name: 'Pavimento 1', elevationMm: 2800, defaultHeightMm: 2800 }).model;
    const [t0, t1] = m.levels.map((l) => l.id);
    const caixa = (lv: string): Command[] =>
      [
        [0, 0, 8000, 0],
        [8000, 0, 8000, 4000],
        [8000, 4000, 0, 4000],
        [0, 4000, 0, 0],
        [4000, 0, 4000, 4000],
      ].map(([ax, ay, bx, by]) => ({ type: 'AddWall', levelId: lv, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 }));
    m = applyBatch(m, [...caixa(t0), ...caixa(t1)]).model;
    const lado = (lv: string, esq: boolean) => m.spaces.find((s) => s.levelId === lv && s.ring.every((p) => (esq ? p.x <= 4000 : p.x >= 4000)))!;
    m = applyBatch(m, [
      { type: 'NameSpace', spaceId: lado(t0, true).id, name: 'Sala A' },
      { type: 'NameSpace', spaceId: lado(t0, false).id, name: 'Sala B' },
    ]).model;
    const lbl = (nome: string) => m.labels.find((l) => l.uid === m.spaces.find((s) => s.name === nome)!.labelUid)!.id;
    m = applyBatch(m, [
      { type: 'AddUnidade', numero: '101', labelIds: [lbl('Sala A')] },
      { type: 'AddUnidade', numero: '201', labelIds: [lbl('Sala B')] },
    ]).model;
    const torreDe: Record<string, string> = { [m.unidades!.find((u) => u.numero === '101')!.uid]: 'A', [m.unidades!.find((u) => u.numero === '201')!.uid]: 'B' };
    const r = torresDoPavimentoDoModelo(m, t1, (c) => torreDe[c] ?? null, () => null);
    expect(r.ambientes.get(lado(t1, true).id)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'PRUMADA' });
    expect(r.ambientes.get(lado(t1, false).id)).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'PRUMADA' });
    const meio = m.walls.find((w) => w.levelId === t1 && w.a.x === 4000 && w.b.x === 4000)!.id;
    expect(r.paredes.get(meio)?.motivo).toBe('DIVISA');
    // Pavimento de uma torre só (pelo vínculo) também serve de prumada; o de baixo, então, vira todo da A.
    const r2 = torresDoPavimentoDoModelo(m, t1, () => null, () => null, (lid) => (lid === t0 ? 'A' : null));
    expect([...r2.ambientes.values()].map((t) => t.partes[0]?.torreId)).toEqual(['A', 'A']);
    // 16/12/2026 (Garden: o pavimento ligado só à Torre B tem a 101–104 da Torre A): a UNIDADE ligada ao
    // Empreendimento vale antes da torre do pavimento — na prumada e no próprio pavimento.
    const r3 = torresDoPavimentoDoModelo(m, t1, (c) => torreDe[c] ?? null, () => null, (lid) => (lid === t0 ? 'A' : null));
    expect([...r3.ambientes.values()].map((t) => t.partes[0]?.torreId)).toEqual(['A', 'B']);
    const deUmaTorre = torresNoPavimentoDeUmaTorre(m, t0, 'A', (c) => torreDe[c] ?? null);
    expect(deUmaTorre.get(lado(t0, true).id)).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'UNIDADE' });
    expect(deUmaTorre.get(lado(t0, false).id)).toEqual({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'UNIDADE' });
    expect(torresNoPavimentoDeUmaTorre(m, t1, 'A', () => null).get(lado(t1, false).id)?.partes).toEqual([{ torreId: 'A', fracao: 1 }]);
    // A sugestão de "Ligar aos andares": o pavimento das unidades ligadas → o andar delas no Comercial.
    const u = (n: string) => m.unidades!.find((x) => x.numero === n)!.uid;
    const cadastro = [
      { id: 'A', units: [{ name: '101', floor: 1, blueprint_unidade_chave: u('101') }, { name: '102', floor: 1, blueprint_unidade_chave: null }] },
      { id: 'B', units: [{ name: '201', floor: 1, blueprint_unidade_chave: u('201') }, { name: '999', floor: 2, blueprint_unidade_chave: 'de-outro-estudo' }] },
    ];
    expect(andaresPelasUnidades(m, t0, cadastro)).toEqual([
      { torreId: 'A', andar: 1, unidades: ['101'] },
      { torreId: 'B', andar: 1, unidades: ['201'] },
    ]);
    expect(andaresPelasUnidades(m, t1, cadastro)).toEqual([]);
  });

  it('texto', () => {
    expect(textoDaTorreDoAmbiente({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'PRUMADA' }, (id) => `Torre ${id}`)).toBe('Torre A (pela prumada)');
  });
});
