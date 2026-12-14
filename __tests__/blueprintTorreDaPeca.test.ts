/**
 * De qual torre é a peça (14/12/2026) — `utils/blueprintTorreDaPeca.ts`. O caso que motivou: duas torres COLADAS
 * (0 m entre elas) desenhadas num pavimento só. Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md
 * (F0.5). Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { point, type Point } from '../utils/blueprintKernel';
import { situacoesDosPavimentos, situacaoDoPavimento, type TorreDosVinculos } from '../utils/blueprintAndaresNaPlanta';
import { torreDaPeca, torresDoContorno, type ContextoDasTorres } from '../utils/blueprintTorreDaPeca';

const retangulo = (x0: number, y0: number, x1: number, y1: number): Point[] => [point(x0, y0), point(x1, y0), point(x1, y1), point(x0, y1)];

// Torre A de x 0 a 10 m, Torre B de x 10 a 20 m: coladas na reta x = 10 m.
const CONTORNOS = new Map<string, Point[]>([
  ['A', retangulo(0, 0, 10000, 8000)],
  ['B', retangulo(10000, 0, 20000, 8000)],
]);

const torre = (torreId: string, vinculos: [number, string][]): TorreDosVinculos => ({
  torreId,
  nome: `Torre ${torreId}`,
  andaresDoCadastro: [{ numero: 1, nome: 'Pavimento 1' }],
  vinculos: new Map(vinculos),
});

// "junto" é compartilhado (andar 1 das duas); "so-A" é só da Torre A; "solto" não está ligado.
const SITUACOES = situacoesDosPavimentos([torre('A', [[1, 'junto'], [2, 'so-A']]), torre('B', [[1, 'junto']])]);
const UNIDADES: Record<string, string> = { '101': 'A', '201': 'B' };

const ctx = (contornos: ReadonlyMap<string, readonly Point[]> = CONTORNOS): ContextoDasTorres => ({
  situacaoDoPavimento: (uid) => situacaoDoPavimento(SITUACOES, uid),
  torreDaUnidade: (chave) => UNIDADES[chave] ?? null,
  contornos,
});

describe('torreDaPeca', () => {
  it('1. pavimento de uma torre só: a peça é dela, esteja onde estiver', () => {
    const r = torreDaPeca({ levelUid: 'so-A', ponto: point(15000, 4000) }, ctx());
    expect(r).toEqual({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'PAVIMENTO' });
  });

  it('2. pavimento compartilhado, peça numa unidade ligada ao Comercial: a torre da unidade', () => {
    expect(torreDaPeca({ levelUid: 'junto', unidade: '201', ponto: point(15000, 4000) }, ctx())).toEqual({
      partes: [{ torreId: 'B', fracao: 1 }],
      motivo: 'UNIDADE',
    });
  });

  it('3. área comum no pavimento compartilhado: o contorno decide', () => {
    expect(torreDaPeca({ levelUid: 'junto', ponto: point(3000, 4000) }, ctx())).toMatchObject({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'CONTORNO' });
    expect(torreDaPeca({ levelUid: 'junto', ponto: point(17000, 4000) }, ctx())).toMatchObject({ partes: [{ torreId: 'B', fracao: 1 }], motivo: 'CONTORNO' });
  });

  it('4. parede na divisa das torres coladas: meio a meio (a soma continua sendo a parede inteira)', () => {
    const r = torreDaPeca({ levelUid: 'junto', ponto: point(10000, 4000), toleranciaMm: 100 }, ctx());
    expect(r.motivo).toBe('DIVISA');
    expect(r.partes).toEqual([
      { torreId: 'A', fracao: 0.5 },
      { torreId: 'B', fracao: 0.5 },
    ]);
    expect(r.partes.reduce((s, p) => s + p.fracao, 0)).toBe(1);
  });

  it('4b. o eixo da parede da divisa a meia espessura da borda ainda é divisa (tolerância), e sem tolerância é da torre de dentro', () => {
    // Eixo 100 mm para dentro da Torre A.
    expect(torreDaPeca({ levelUid: 'junto', ponto: point(9900, 4000), toleranciaMm: 100 }, ctx()).motivo).toBe('DIVISA');
    expect(torreDaPeca({ levelUid: 'junto', ponto: point(9900, 4000) }, ctx())).toMatchObject({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'CONTORNO' });
  });

  it('5. fora de todo contorno e sem unidade: sem torre', () => {
    expect(torreDaPeca({ levelUid: 'junto', ponto: point(30000, 4000) }, ctx())).toEqual({ partes: [], motivo: 'SEM_TORRE' });
    // Pavimento compartilhado sem contorno nenhum: a área comum fica sem torre (a tela pede o contorno).
    expect(torreDaPeca({ levelUid: 'junto', ponto: point(3000, 4000) }, ctx(new Map())).motivo).toBe('SEM_TORRE');
  });

  it('unidade e contorno discordam: vale a unidade, e o conflito vai para a pendência', () => {
    const r = torreDaPeca({ levelUid: 'junto', unidade: '101', ponto: point(17000, 4000) }, ctx());
    expect(r.partes).toEqual([{ torreId: 'A', fracao: 1 }]);
    expect(r.motivo).toBe('UNIDADE');
    expect(r.conflito).toEqual({ torreDaUnidade: 'A', torresDoContorno: ['B'] });
  });

  it('unidade de uma torre que NÃO está no pavimento compartilhado é ignorada (cai no contorno)', () => {
    const tres = situacoesDosPavimentos([torre('A', [[1, 'junto']]), torre('B', [[1, 'junto']])]);
    const r = torreDaPeca(
      { levelUid: 'junto', unidade: 'x', ponto: point(3000, 4000) },
      { situacaoDoPavimento: (u) => situacaoDoPavimento(tres, u), torreDaUnidade: () => 'C', contornos: CONTORNOS },
    );
    expect(r).toMatchObject({ partes: [{ torreId: 'A', fracao: 1 }], motivo: 'CONTORNO' });
  });

  it('pavimento solto (não ligado): a unidade ainda diz a torre; sem unidade, vale qualquer contorno', () => {
    expect(torreDaPeca({ levelUid: 'solto', unidade: '201', ponto: point(3000, 4000) }, ctx()).partes).toEqual([{ torreId: 'B', fracao: 1 }]);
    expect(torreDaPeca({ levelUid: 'solto', ponto: point(17000, 4000) }, ctx()).partes).toEqual([{ torreId: 'B', fracao: 1 }]);
  });
});

describe('torresDoContorno', () => {
  it('restringe às candidatas e ignora contorno degenerado', () => {
    const contornos = new Map<string, Point[]>([...CONTORNOS, ['Z', [point(0, 0), point(1, 1)]]]);
    expect(torresDoContorno(contornos, point(10000, 4000), 0, null)).toEqual(['A', 'B']);
    expect(torresDoContorno(contornos, point(10000, 4000), 0, ['B'])).toEqual(['B']);
    expect(torresDoContorno(contornos, point(0, 0), 0, null)).toEqual(['A']);
  });
});
