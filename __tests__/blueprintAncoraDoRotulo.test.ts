/**
 * ONDE O NOME DO AMBIENTE APARECE (18/12/2026). No Garden, o rótulo do Corredor foi gravado a 13 mm do eixo da parede
 * de baixo — dentro da parede (o anel do ambiente corre no eixo). A posição gravada continua (é ela que liga a etiqueta
 * ao ambiente); o NOME aparece onde se lê: na posição gravada quando ela cai no vão do ambiente (face a face), senão
 * no ponto de maior folga do vão. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import { point, pointInPolygon, type Space } from '../utils/blueprintKernel';
import { ancoraDoRotulo } from '../utils/blueprintAncoraDoRotulo';

/** Sala 4 × 3 m no eixo (paredes de 150): o vão vai de 75 a 3925 × 75 a 2925. */
const sala = {
  id: 's1',
  levelId: 'n1',
  ring: [point(0, 0), point(4000, 0), point(4000, 3000), point(0, 3000)],
  holes: [],
  areaMm2: 12e6,
  perimeterMm: 14000,
  vazio: { ring: [point(75, 75), point(3925, 75), point(3925, 2925), point(75, 2925)], holes: [], origens: [] },
} as unknown as Space;

describe('ancoraDoRotulo', () => {
  it('posição gravada dentro do vão: fica onde está (o texto do DXF, por exemplo)', () => {
    expect(ancoraDoRotulo(sala, { at: point(1000, 800) })).toEqual(point(1000, 800));
  });

  it('posição gravada dentro da parede: o nome vai para o meio do vão', () => {
    const p = ancoraDoRotulo(sala, { at: point(2000, 13) });
    expect(pointInPolygon(sala.vazio!.ring, p)).toBe(true);
    expect(p).toEqual(point(2000, 1500));
  });

  it('sem vão (ambiente antigo) ou sem etiqueta: como antes', () => {
    const semVao = { ...sala, vazio: undefined } as Space;
    expect(ancoraDoRotulo(semVao, { at: point(2000, 13) })).toEqual(point(2000, 13));
    expect(ancoraDoRotulo(sala, undefined)).toEqual(point(2000, 1500));
  });
});
