/**
 * O PONTO DO RÓTULO (18/12/2026). Print do Garden: o nome "Corredor" saiu em cima da parede. O corredor é um L (o
 * centroide cai fora) e o plano B do `interiorPoint` ficava com o meio da faixa horizontal MAIS LARGA — sem olhar a
 * altura: a faixa de 25 mm entre dois vértices do anel (dentro da parede) empatava com a do corredor e ganhava por vir
 * primeiro. Com `porFolga` (o nome do ambiente) o ponto é o de maior FOLGA até a borda; o padrão continua pela
 * largura (luminária, terminal — o marco do prédio automático depende dele).
 */
import { describe, expect, it } from 'vitest';
import { interiorPoint, point, pointInPolygon, type Point } from '../utils/blueprintKernel';

const folga = (anel: Point[], p: Point) =>
  Math.min(
    ...anel.map((a, i) => {
      const b = anel[(i + 1) % anel.length];
      const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / L2)) : 0;
      return Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)));
    }),
  );

describe('interiorPoint — porFolga (o nome do ambiente)', () => {
  it('L com um vértice a 25 mm da base: o ponto fica no meio do braço, e não colado na borda', () => {
    // Braço de baixo 10 × 1 m e braço da esquerda 1 × 10 m; o vértice (10000, 25) cria a faixa fina.
    const anel = [point(0, 0), point(10000, 0), point(10000, 25), point(10000, 1000), point(1000, 1000), point(1000, 10000), point(0, 10000)];
    const p = interiorPoint(anel, [], true);
    expect(pointInPolygon(anel, p)).toBe(true);
    expect(folga(anel, p)).toBeGreaterThanOrEqual(400);
    // O padrão não muda: o meio da faixa mais larga (a primeira, empatada).
    expect(interiorPoint(anel)).toEqual(point(5000, 13));
  });

  it('retângulo: continua o centroide', () => {
    expect(interiorPoint([point(0, 0), point(4000, 0), point(4000, 3000), point(0, 3000)])).toEqual(point(2000, 1500));
  });
});
