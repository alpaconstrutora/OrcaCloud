import { describe, expect, it } from 'vitest';
import { camposDoModeloDeCorrer, pecas3dDasFolhas, simboloDasFolhas } from '../utils/blueprintFolhas';
import { applyCommand, emptyModel, folhasIguais, type BlueprintModel, type Command, type ConfiguracaoDaEsquadria, type Point } from '../utils/blueprintKernel';

/**
 * PORTA DE CORRER DE 3 E 4 FOLHAS (05/12/2026). Pedido: "Crie portas de correr de 3 e 4 folhas"; decisão
 * do usuário: todas as folhas de correr, cada uma NO SEU TRILHO (3 trilhos / 4 trilhos). Antes as folhas
 * de correr alternavam em dois trilhos — a 1ª e a 3ª caíam no mesmo e não passavam uma pela outra.
 */
function comParede(espessuraMm = 150): BlueprintModel {
  let m = emptyModel();
  m.levels.push({ id: 'n1', name: 'Térreo', elevationMm: 0 });
  m = applyCommand(m, { type: 'AddWall', levelId: 'n1', a: { x: 0, y: 0 } as Point, b: { x: 6000, y: 0 } as Point, thicknessMm: espessuraMm, heightMm: 2800 }).model;
  return m;
}
const comPorta = (cfg: ConfiguracaoDaEsquadria, kind: 'sliding' | 'window' = 'sliding', espessuraMm = 150) => {
  const m = comParede(espessuraMm);
  return applyCommand(m, { type: 'AddOpening', wallId: m.walls[0].id, kind, offsetMm: 1000, widthMm: 3200, heightMm: kind === 'window' ? 1200 : 2100, sillMm: kind === 'window' ? 900 : 0, configuracao: cfg } as Command).model;
};
const correr = (n: number): ConfiguracaoDaEsquadria => ({ folhas: folhasIguais(n, 'CORRER') });
/** Os trilhos da planta: o y (a parede corre em x) de cada traço horizontal de folha. */
const trilhosDaPlanta = (m: BlueprintModel) =>
  simboloDasFolhas(m.openings[0], m.walls[0])
    .filter((s) => Math.abs(s.a.y - s.b.y) < 1e-6 && Math.abs(s.a.x - s.b.x) > 1)
    .map((s) => Math.round(s.a.y * 100) / 100);

describe('porta de correr de 3 e 4 folhas · nasce', () => {
  it('o modelo "de correr" nasce com as folhas pedidas, todas de correr; sem número, 2 como sempre', () => {
    expect(camposDoModeloDeCorrer('correr')).toEqual({ embutida: false, configuracao: { folhas: folhasIguais(2, 'CORRER') } });
    expect(camposDoModeloDeCorrer('correr', 3)).toEqual({ embutida: false, configuracao: { folhas: folhasIguais(3, 'CORRER') } });
    expect(camposDoModeloDeCorrer('correr', 4)).toEqual({ embutida: false, configuracao: { folhas: folhasIguais(4, 'CORRER') } });
    // Deslizar e embutida não têm folhas no vão: o número não muda nada.
    expect(camposDoModeloDeCorrer('deslizar', 3)).toEqual({ embutida: false });
    expect(camposDoModeloDeCorrer('embutida', 4)).toEqual({ embutida: true });
  });
});

describe('porta de correr de 3 e 4 folhas · planta', () => {
  it('3 folhas: 3 trilhos distintos, dentro da parede', () => {
    const ys = trilhosDaPlanta(comPorta(correr(3)));
    expect(ys).toHaveLength(3);
    expect(new Set(ys).size).toBe(3);
    for (const y of ys) expect(Math.abs(y)).toBeLessThan(75);
  });

  it('4 folhas: 4 trilhos distintos, em ordem a partir da dobradiça', () => {
    const ys = trilhosDaPlanta(comPorta(correr(4)));
    expect(new Set(ys).size).toBe(4);
    // Telescópica: cada folha um trilho adiante da anterior — monotônico.
    const passos = ys.slice(1).map((y, i) => Math.sign(y - ys[i]));
    expect(new Set(passos).size).toBe(1);
    for (const y of ys) expect(Math.abs(y)).toBeLessThan(75);
  });

  it('2 folhas e janela de 3 folhas: os dois trilhos alternados de sempre', () => {
    expect(trilhosDaPlanta(comPorta(correr(2)))).toEqual([22.5, -22.5]);
    expect(new Set(trilhosDaPlanta(comPorta(correr(3), 'window'))).size).toBe(2);
  });
});

describe('porta de correr de 3 e 4 folhas · 3D', () => {
  /** As folhas do 3D: onde cada uma está atravessando a parede (y) e quão grossa é. Correr sem pano declarado é
   *  VIDRO (frente 3a, 09/12/2026: "Esquadrias de correr sem parte fixa e todos de vidro"). */
  const folhas3d = (m: BlueprintModel) =>
    pecas3dDasFolhas(m.openings[0], m.walls[0])
      .filter((p) => p.material === 'VIDRO')
      .map((p) => ({ y: p.centro.y, e: p.espessuraMm }));

  it('4 folhas numa parede de 15: quatro folhas, uma ao lado da outra, sem se atravessar, dentro da parede', () => {
    const f = folhas3d(comPorta(correr(4))).sort((a, b) => a.y - b.y);
    expect(f).toHaveLength(4);
    for (let i = 1; i < f.length; i++) expect(f[i].y - f[i - 1].y).toBeGreaterThanOrEqual((f[i].e + f[i - 1].e) / 2 - 1e-6);
    for (const x of f) expect(Math.abs(x.y) + x.e / 2).toBeLessThanOrEqual(75 + 1e-6);
  });

  it('3 folhas numa parede fina (9 cm): ainda cabem, mais finas', () => {
    const f = folhas3d(comPorta(correr(3), 'sliding', 90)).sort((a, b) => a.y - b.y);
    expect(f).toHaveLength(3);
    for (let i = 1; i < f.length; i++) expect(f[i].y - f[i - 1].y).toBeGreaterThanOrEqual((f[i].e + f[i - 1].e) / 2 - 1e-6);
    for (const x of f) expect(Math.abs(x.y) + x.e / 2).toBeLessThanOrEqual(45 + 1e-6);
  });

  it('2 folhas: os trilhos de sempre (±17,5 mm), pano de vidro de 8', () => {
    const f = folhas3d(comPorta(correr(2)));
    expect(f.map((x) => Math.round(x.y * 10) / 10).sort((a, b) => a - b)).toEqual([-17.5, 17.5]);
    expect(f.map((x) => x.e)).toEqual([8, 8]);
  });
});
