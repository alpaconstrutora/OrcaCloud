/**
 * ESQUADREJAR NA IMPORTAÇÃO (09/12/2026). Pergunta do usuário: "o app importa as linhas exatamente como está no
 * arquivo … algumas delas não estar totalmente em 90 graus?" — sim, nada corrigia. Decisão: a tela de importação
 * pergunta, e quem escolhe "Esquadrejar" tem as paredes quase no esquadro (até o limite, 3° por padrão) alinhadas à
 * direção principal da planta. Parede mais torta que o limite fica como no arquivo.
 */
import { describe, expect, it } from 'vitest';
import { esquadrejarParedes, LIMITE_DO_ESQUADRO_GRAUS } from '../utils/blueprintEsquadrejar';

type P = { x: number; y: number };
const parede = (a: P, b: P) => ({ a, b, espessuraMm: 150, comprimentoMm: Math.hypot(b.x - a.x, b.y - a.y) });
const grausDe = (p: { a: P; b: P }) => (Math.atan2(p.b.y - p.a.y, p.b.x - p.a.x) * 180) / Math.PI;
/** Quanto a parede está fora de um múltiplo de 90° a partir de `base` (em graus, 0…45). */
const foraDoEsquadro = (p: { a: P; b: P }, base = 0) => {
  const d = (((grausDe(p) - base) % 90) + 90) % 90;
  return Math.min(d, 90 - d);
};
const tan = (g: number) => Math.tan((g * Math.PI) / 180);

/** Sala 4 × 3 m com a parede da direita 2° torta (a ponta de cima 105 mm para a direita), cantos fechados. */
function salaTorta() {
  const dx = Math.round(3000 * tan(2));
  return [
    parede({ x: 0, y: 0 }, { x: 4000, y: 0 }),
    parede({ x: 4000, y: 0 }, { x: 4000 + dx, y: 3000 }),
    parede({ x: 4000 + dx, y: 3000 }, { x: 0, y: 3000 }),
    parede({ x: 0, y: 3000 }, { x: 0, y: 0 }),
  ];
}

describe('esquadrejarParedes', () => {
  it('o limite padrão é 3°', () => {
    expect(LIMITE_DO_ESQUADRO_GRAUS).toBe(3);
  });

  it('a parede 2° torta vai para o esquadro e os quatro cantos continuam fechados', () => {
    const r = esquadrejarParedes(salaTorta());
    expect(r.esquadrejadas).toBe(1);
    expect(r.foraDoLimite).toBe(0);
    for (const p of r.paredes) expect(foraDoEsquadro(p)).toBeLessThan(0.05);
    // Cada ponta encontra a ponta da vizinha: o ambiente fecha.
    for (let i = 0; i < 4; i++) {
      const fim = r.paredes[i].b;
      const inicioDaProxima = r.paredes[(i + 1) % 4].a;
      expect(Math.hypot(fim.x - inicioDaProxima.x, fim.y - inicioDaProxima.y)).toBeLessThanOrEqual(1);
    }
    // O comprimento acompanha as pontas.
    for (const p of r.paredes) expect(Math.abs(p.comprimentoMm - Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y))).toBeLessThan(1);
  });

  it('parede mais torta que o limite fica exatamente como no arquivo e é contada', () => {
    const entrada = [parede({ x: 0, y: 0 }, { x: 6000, y: 0 }), parede({ x: 0, y: 0 }, { x: Math.round(3000 * tan(8)), y: 3000 })];
    const r = esquadrejarParedes(entrada);
    expect(r.esquadrejadas).toBe(0);
    expect(r.foraDoLimite).toBe(1);
    expect(r.paredes[1]).toEqual(entrada[1]);
  });

  it('o limite é de quem chama: a mesma parede de 8° entra com limite 10°', () => {
    const entrada = [parede({ x: 0, y: 0 }, { x: 6000, y: 0 }), parede({ x: 6000, y: 0 }, { x: 6000 + Math.round(3000 * tan(8)), y: 3000 })];
    const r = esquadrejarParedes(entrada, 10);
    expect(r.esquadrejadas).toBe(1);
    expect(foraDoEsquadro(r.paredes[1])).toBeLessThan(0.05);
  });

  it('planta inteira girada 17°: o esquadro é o da planta, não o da tela', () => {
    const giro = (p: P): P => {
      const c = Math.cos((17 * Math.PI) / 180);
      const s = Math.sin((17 * Math.PI) / 180);
      return { x: Math.round(p.x * c - p.y * s), y: Math.round(p.x * s + p.y * c) };
    };
    const r = esquadrejarParedes(salaTorta().map((p) => parede(giro(p.a), giro(p.b))));
    expect(r.esquadrejadas).toBe(1);
    for (const p of r.paredes) expect(foraDoEsquadro(p, 17)).toBeLessThan(0.05);
  });

  it('os dois pedaços da mesma parede (vão de porta no meio) giram juntos e continuam na mesma linha', () => {
    const dx = (y: number) => Math.round(y * tan(2));
    const r = esquadrejarParedes([
      parede({ x: 0, y: 0 }, { x: 8000, y: 0 }),
      parede({ x: 0, y: 0 }, { x: dx(1500), y: 1500 }),
      parede({ x: dx(2400), y: 2400 }, { x: dx(5000), y: 5000 }),
    ]);
    expect(r.esquadrejadas).toBe(2);
    const [, baixo, cima] = r.paredes;
    // Os quatro pontos dos dois pedaços com o mesmo x: a mesma linha, no esquadro.
    const xs = [baixo.a.x, baixo.b.x, cima.a.x, cima.b.x];
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(1);
    // O vão da porta continua do mesmo tamanho (900 mm ao longo da parede, ± arredondamento).
    expect(Math.abs(cima.a.y - baixo.b.y - Math.hypot(dx(2400) - dx(1500), 900))).toBeLessThanOrEqual(3);
  });

  it('informa quanto a ponta `a` andou ao longo do eixo (as aberturas medem dela)', () => {
    const r = esquadrejarParedes(salaTorta());
    expect(r.deslocamentoDeA).toHaveLength(4);
    // A parede de baixo não girou, mas a ponta `b` dela foi religada: a `a` não andou.
    expect(r.deslocamentoDeA[0]).toBe(0);
    for (const d of r.deslocamentoDeA) expect(Math.abs(d)).toBeLessThan(300);
  });

  it('planta já no esquadro sai idêntica, sem nada contado', () => {
    const entrada = [parede({ x: 0, y: 0 }, { x: 4000, y: 0 }), parede({ x: 4000, y: 0 }, { x: 4000, y: 3000 })];
    const r = esquadrejarParedes(entrada);
    expect(r.paredes).toEqual(entrada);
    expect(r.esquadrejadas).toBe(0);
    expect(r.foraDoLimite).toBe(0);
  });

  it('a corrigida fica EXATAMENTE no prumo (mesmo x nas duas pontas), sem resíduo de arredondamento', () => {
    const r = esquadrejarParedes(salaTorta());
    expect(r.paredes[1].a.x).toBe(r.paredes[1].b.x);
  });

  it('parede já no esquadro nunca se move, mesmo na mesma linha de um pedaço torto (que vai para a linha dela)', () => {
    const certa = parede({ x: 0, y: 0 }, { x: 5000, y: 0 });
    const r = esquadrejarParedes([certa, parede({ x: 6000, y: -3 }, { x: 8000, y: 3 }), parede({ x: 0, y: 0 }, { x: 0, y: 4000 })]);
    expect(r.paredes[0]).toEqual(certa);
    expect(r.paredes[1].a.y).toBe(0);
    expect(r.paredes[1].b.y).toBe(0);
  });

  it('parede certa a 1 cm da linha de outras tortas não é puxada para elas (caso real: o vão livre de 75 cm sumia)', () => {
    const certa = parede({ x: 0, y: 0 }, { x: 1450, y: 0 });
    const r = esquadrejarParedes([certa, parede({ x: 2000, y: 5 }, { x: 6000, y: 17 }), parede({ x: 0, y: 0 }, { x: 0, y: 4000 })]);
    expect(r.paredes[0]).toEqual(certa);
  });

  it('sem paredes não quebra', () => {
    expect(esquadrejarParedes([]).paredes).toEqual([]);
  });
});
