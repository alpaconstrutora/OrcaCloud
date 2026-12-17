/**
 * .skp DIRETO (F1, docs/planos/2026-12-16-skp-direto-no-importar.md): o .skp vira COLLADA pelo OpenSKP e entra no
 * MESMO reconhecimento do .dae (`prepararCollada`). O arquivo é montado aqui pelo próprio OpenSKP — o repositório é
 * público e os .skp reais (de clientes) ficam fora dele.
 */
import { describe, expect, it } from 'vitest';
import { create } from 'openskp';
import { skpParaCollada } from '../utils/skpParaCollada';
import { prepararCollada } from '../utils/colladaParaKernel';

/** As 6 faces de uma caixa, em polegadas (a unidade interna do SketchUp), a partir de medidas em mm. */
function caixa(x0: number, y0: number, x1: number, y1: number, z1: number): [number, number, number][][] {
  const i = (mm: number) => mm / 25.4;
  const [a, b, c, d] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [i(x), i(y)] as const);
  const z = i(z1);
  const anel = (h: number) => [a, b, c, d].map(([x, y]) => [x, y, h] as [number, number, number]);
  const lados = [[a, b], [b, c], [c, d], [d, a]].map(([p, q]) => [[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], z], [p[0], p[1], z]] as [number, number, number][]);
  return [anel(0).reverse(), anel(z), ...lados];
}

describe('skpParaCollada', () => {
  // A tag vai no GRUPO, como se usa no SketchUp (geometria crua "sem tag"). Face solta marcada direto com tag oculta
  // NÃO é filtrada: o OpenSKP não expõe a tag por face (ver `utils/skpParaCollada.ts`).
  it('a parede do .skp é reconhecida como a do .dae, e o grupo numa tag OCULTA fica de fora (e é dito)', () => {
    const skp = create();
    const oculta = skp.addLayer('Estudo antigo', { hidden: true });
    // A do grupo oculto, 3 m adiante em y. A visível: 4 m × 150 mm × 2,8 m, solta na raiz.
    skp.addGroup((g) => { for (const f of caixa(0, 3000, 4000, 3150, 2800)) g.addFace(f); }, { layer: oculta });
    for (const f of caixa(0, 0, 4000, 150, 2800)) skp.addFace(f);

    const { xml, tagsOcultas } = skpParaCollada(skp.toBytes());
    expect(tagsOcultas).toEqual(['Estudo antigo']);

    const r = prepararCollada(xml);
    expect(r.paredes).toHaveLength(1);
    expect(r.paredes[0].espessuraMm).toBeCloseTo(150, 0);
    expect(r.paredes[0].comprimentoMm).toBeCloseTo(4000, 0);
    expect(r.paredes[0].alturaMm).toBeCloseTo(2800, 0);
  });

  it('grupo SEM tag dentro de um grupo com tag oculta também fica de fora (no SketchUp ele some junto)', () => {
    const skp = create();
    const oculta = skp.addLayer('Estudo antigo', { hidden: true });
    const parede = skp.addComponentDefinition('Parede', (d) => { for (const f of caixa(0, 3000, 4000, 3150, 2800)) d.addFace(f); });
    skp.addGroup((g) => g.addInstance(parede), { layer: oculta });
    for (const f of caixa(0, 0, 4000, 150, 2800)) skp.addFace(f);

    const r = prepararCollada(skpParaCollada(skp.toBytes()).xml);
    expect(r.paredes).toHaveLength(1);
    expect(Math.max(r.paredes[0].a.y, r.paredes[0].b.y)).toBeLessThan(1000);
  });

  it('peça com tag VISÍVEL dentro de um grupo com tag oculta também fica de fora (no SketchUp, o grupo esconde tudo o que tem dentro)', () => {
    // Caso real (TERRAÇO, 17/12/2026): árvores na tag "TREE", visível, dentro do grupo "GARDEN 1", de tag oculta — o
    // .dae que o próprio SketchUp exporta não as traz. A malha do OpenSKP só diz a tag MAIS PRÓXIMA ("TREE").
    const skp = create();
    const oculta = skp.addLayer('Estudo antigo', { hidden: true });
    const visivel = skp.addLayer('Paredes');
    const parede = skp.addComponentDefinition('Parede', (d) => { for (const f of caixa(0, 3000, 4000, 3150, 2800)) d.addFace(f); });
    skp.addGroup((g) => g.addInstance(parede, { layer: visivel }), { layer: oculta });
    for (const f of caixa(0, 0, 4000, 150, 2800)) skp.addFace(f);

    const r = prepararCollada(skpParaCollada(skp.toBytes()).xml);
    expect(r.paredes).toHaveLength(1);
    expect(Math.max(r.paredes[0].a.y, r.paredes[0].b.y)).toBeLessThan(1000);
  });

  it('o que não é .skp é recusado com o motivo', () => {
    expect(() => skpParaCollada(new TextEncoder().encode('<COLLADA/>'))).toThrow(/\.skp/);
  });
});
