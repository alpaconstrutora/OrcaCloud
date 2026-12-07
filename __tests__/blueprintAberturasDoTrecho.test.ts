/**
 * Quais aberturas saem com um trecho de parede (revisão de 07/12/2026): UMA regra — a do `DeleteWallStretch` (fica a
 * que cabe inteira numa sobra, com folga de 0,5 mm). Os planos de Unir e Excluir avisavam por uma regra mais solta.
 */
import { describe, expect, it } from 'vitest';
import { aberturasQueSaemDoTrecho } from '../utils/blueprintKernel';

describe('aberturasQueSaemDoTrecho', () => {
  const parede = { a: { x: 0, y: 0 }, b: { x: 3000, y: 0 } };
  const ab = (id: string, offsetMm: number, widthMm = 800) => ({ id, wallId: 'w1', offsetMm, widthMm });

  it('a que encosta no trecho sai; a que cabe na sobra (folga de 0,5 mm) fica', () => {
    const aberturas = [ab('dentro', 500), ab('borda', 1000), ab('fora', 2000)];
    expect(aberturasQueSaemDoTrecho('w1', parede, aberturas, [{ deMm: 400, ateMm: 1000.3 }])).toEqual(['dentro']);
  });

  it('abertura de outra parede não conta', () => {
    expect(aberturasQueSaemDoTrecho('w1', parede, [{ ...ab('x', 500), wallId: 'w2' }], [{ deMm: 0, ateMm: 3000 }])).toEqual([]);
  });
});
