/**
 * PRÉVIA DA ESQUADRIA NO EDITOR DE MODELOS — 3b (09/12/2026). A variação vira um desenho de UMA parede com a
 * esquadria (a planta sai do mesmo `desenharPlanta` das pranchas; o 3D monta o mesmo desenho) e a elevação das folhas
 * sai do mesmo `simboloDaElevacao` da fachada.
 */
import { describe, expect, it } from 'vitest';
import { desenhoDaEsquadria, elevacaoDaEsquadria, type EsquadriaDaPrevia } from '../utils/blueprintPreviaDaEsquadria';

const PORTA: EsquadriaDaPrevia = { nome: 'P1 · 80', kind: 'door', widthMm: 800, heightMm: 2100, sillMm: 0, embutida: false, vidro: null, configuracao: { folhas: [{ mecanismo: 'ABRIR', larguraPct: 100 }] } };
const CORRER: EsquadriaDaPrevia = { nome: 'J2', kind: 'window', widthMm: 1500, heightMm: 1200, sillMm: 1000, embutida: false, vidro: null, configuracao: { folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }] } };

describe('prévia da esquadria', () => {
  it('o desenho: uma parede com folga dos dois lados e a esquadria com as medidas, o nome e as folhas da variação', () => {
    const m = desenhoDaEsquadria(PORTA);
    expect(m.walls).toHaveLength(1);
    expect(m.openings).toHaveLength(1);
    const o = m.openings[0];
    expect(o).toMatchObject({ kind: 'door', widthMm: 800, heightMm: 2100, sillMm: 0, esquadria: { nome: 'P1 · 80' }, configuracao: PORTA.configuracao });
    const w = m.walls[0];
    expect(Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)).toBeGreaterThan(800 + 2 * 500);
    // A parede é mais alta que o vão (senão o kernel recusaria a janela alta).
    expect(w.heightMm).toBeGreaterThan(CORRER.sillMm + CORRER.heightMm);
    expect(desenhoDaEsquadria(CORRER).openings[0]).toMatchObject({ kind: 'window', sillMm: 1000 });
  });

  it('a elevação: o vão e as folhas — duas de correr, cada uma com a sua seta', () => {
    const e = elevacaoDaEsquadria(CORRER);
    expect(e.vao).toEqual({ uMin: 0, uMax: 1500, vMin: 1000, vMax: 2200 });
    expect(e.segmentos.length).toBeGreaterThanOrEqual(2);
    // Sem folhas declaradas: só o retângulo.
    expect(elevacaoDaEsquadria({ ...CORRER, configuracao: null }).segmentos).toEqual([]);
  });

  it('medida inválida no meio da edição não derruba a prévia: devolve null', () => {
    expect(desenhoDaEsquadria({ ...PORTA, widthMm: 0 })).toBeNull();
  });
});
