/**
 * .skp DIRETO (docs/planos/2026-12-16-skp-direto-no-importar.md): o .skp é lido pela cena instanciada do OpenSKP, com
 * o nome de cada grupo, e entra no MESMO reconhecimento do .dae. O arquivo é montado aqui pelo próprio OpenSKP — o
 * repositório é público e os .skp reais (de clientes) ficam fora dele.
 */
import { describe, expect, it } from 'vitest';
import { create } from 'openskp';
import { lerSkp } from '../utils/lerSkp';
import { IGNORAR_NOS_PADRAO, lidoDosTriangulos, OPCOES_PADRAO, reconhecerNoLido } from '../utils/colladaParaKernel';

/** As 6 faces de uma caixa, em polegadas (a unidade interna do SketchUp), a partir de medidas em mm. */
function caixa(x0: number, y0: number, x1: number, y1: number, z1: number): [number, number, number][][] {
  const i = (mm: number) => mm / 25.4;
  const [a, b, c, d] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => [i(x), i(y)] as const);
  const z = i(z1);
  const anel = (h: number) => [a, b, c, d].map(([x, y]) => [x, y, h] as [number, number, number]);
  const lados = [[a, b], [b, c], [c, d], [d, a]].map(([p, q]) => [[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], z], [p[0], p[1], z]] as [number, number, number][]);
  return [anel(0).reverse(), anel(z), ...lados];
}

const reconhecer = (bytes: Uint8Array, ignorarNos: RegExp | null = null) => {
  const lido = lerSkp(bytes).ler(ignorarNos);
  return { ...reconhecerNoLido(lidoDosTriangulos(lido), { ...OPCOES_PADRAO, ignorarNos }), ignorados: lido.resumo.triangulosIgnoradosPorNome };
};

describe('lerSkp', () => {
  // A tag vai no GRUPO, como se usa no SketchUp (geometria crua "sem tag"). Face solta marcada direto com tag oculta
  // NÃO é filtrada: o OpenSKP não expõe a tag por face (ver `utils/lerSkp.ts`).
  it('a parede do .skp é reconhecida como a do .dae, e o grupo numa tag OCULTA fica de fora (e é dito)', () => {
    const skp = create();
    const oculta = skp.addLayer('Estudo antigo', { hidden: true });
    // A do grupo oculto, 3 m adiante em y. A visível: 4 m × 150 mm × 2,8 m, solta na raiz.
    skp.addGroup((g) => { for (const f of caixa(0, 3000, 4000, 3150, 2800)) g.addFace(f); }, { layer: oculta });
    for (const f of caixa(0, 0, 4000, 150, 2800)) skp.addFace(f);

    expect(lerSkp(skp.toBytes()).tagsOcultas).toEqual(['Estudo antigo']);
    const r = reconhecer(skp.toBytes());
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

    const r = reconhecer(skp.toBytes());
    expect(r.paredes).toHaveLength(1);
    expect(Math.max(r.paredes[0].a.y, r.paredes[0].b.y)).toBeLessThan(1000);
  });

  it('peça com tag VISÍVEL dentro de um grupo com tag oculta também fica de fora (no SketchUp, o grupo esconde tudo o que tem dentro)', () => {
    // Caso real (TERRAÇO, 17/12/2026): árvores na tag "TREE", visível, dentro do grupo "GARDEN 1", de tag oculta — o
    // .dae que o próprio SketchUp exporta não as traz.
    const skp = create();
    const oculta = skp.addLayer('Estudo antigo', { hidden: true });
    const visivel = skp.addLayer('Paredes');
    const parede = skp.addComponentDefinition('Parede', (d) => { for (const f of caixa(0, 3000, 4000, 3150, 2800)) d.addFace(f); });
    skp.addGroup((g) => g.addInstance(parede, { layer: visivel }), { layer: oculta });
    for (const f of caixa(0, 0, 4000, 150, 2800)) skp.addFace(f);

    const r = reconhecer(skp.toBytes());
    expect(r.paredes).toHaveLength(1);
    expect(Math.max(r.paredes[0].a.y, r.paredes[0].b.y)).toBeLessThan(1000);
  });

  it('grupo OCULTO ("Ocultar" no SketchUp) fica de fora', () => {
    const skp = create();
    skp.addGroup((g) => { for (const f of caixa(0, 3000, 4000, 3150, 2800)) g.addFace(f); }, { hidden: true });
    for (const f of caixa(0, 0, 4000, 150, 2800)) skp.addFace(f);

    const r = reconhecer(skp.toBytes());
    expect(r.paredes).toHaveLength(1);
    expect(Math.max(r.paredes[0].a.y, r.paredes[0].b.y)).toBeLessThan(1000);
  });

  it('o NOME do grupo chega à parede', () => {
    const skp = create();
    skp.addGroup((g) => { for (const f of caixa(0, 0, 4000, 150, 2800)) g.addFace(f); }, { name: 'Parede da sala' });

    expect(reconhecer(skp.toBytes()).paredes.map((p) => p.origem)).toEqual(['Parede da sala']);
  });

  it('"ignorar pelo nome" vale para quem está DENTRO do grupo de móvel, com nome próprio', () => {
    // "Estante" não tem nome de móvel; o grupo "Mobiliário" em volta dela, sim.
    const skp = create();
    const estante = skp.addComponentDefinition('Peça 1', (d) => { for (const f of caixa(0, 0, 4000, 150, 2800)) d.addFace(f); });
    skp.addGroup((g) => g.addInstance(estante, { name: 'Estante' }), { name: 'Mobiliário' });

    expect(reconhecer(skp.toBytes()).paredes).toHaveLength(1);
    const r = reconhecer(skp.toBytes(), IGNORAR_NOS_PADRAO);
    expect(r.paredes).toHaveLength(0);
    expect(r.ignorados).toBeGreaterThan(0);
  });

  it('componente sem nome na cópia leva o nome da DEFINIÇÃO (o "Sofá" é ignorado como móvel)', () => {
    const skp = create();
    const sofa = skp.addComponentDefinition('Sofá móvel', (d) => { for (const f of caixa(0, 0, 4000, 150, 2800)) d.addFace(f); });
    skp.addInstance(sofa);

    expect(reconhecer(skp.toBytes()).paredes.map((p) => p.origem)).toEqual(['Sofá móvel']);
    expect(reconhecer(skp.toBytes(), IGNORAR_NOS_PADRAO).paredes).toHaveLength(0);
  });

  it('o ENTORNO (prédio vizinho) é ignorado pelo nome, como móvel', () => {
    // FACHADA NOVA r107 (18/12/2026): 2.140 das 2.285 paredes eram do grupo "Vizinhanca do barulho pro entorno".
    for (const nome of ['Vizinhanca do barulho pro entorno', 'Entorno', 'Prédios vizinhos']) {
      const skp = create();
      skp.addGroup((g) => { for (const f of caixa(0, 0, 4000, 150, 2800)) g.addFace(f); }, { name: nome });
      expect(reconhecer(skp.toBytes()).paredes).toHaveLength(1);
      expect(reconhecer(skp.toBytes(), IGNORAR_NOS_PADRAO).paredes, nome).toHaveLength(0);
    }
  });

  it('cópia ESPELHADA de um componente cai no lugar certo', () => {
    // Espelhada em x e levada 10 m: a parede de 0–4000 vai para 6000–10000. (O y do SketchUp é −y no kernel, como no .dae.)
    const skp = create();
    const parede = skp.addComponentDefinition('Parede', (d) => { for (const f of caixa(0, 0, 4000, 150, 2800)) d.addFace(f); });
    skp.addInstance(parede, { translation: [10000 / 25.4, 0, 0], matrix3x3: [-1, 0, 0, 0, 1, 0, 0, 0, 1] });

    const [p] = reconhecer(skp.toBytes()).paredes;
    expect([Math.min(p.a.x, p.b.x), Math.max(p.a.x, p.b.x), p.a.y, p.b.y]).toEqual([6000, 10000, -75, -75]);
  });

  it('o que não é .skp é recusado com o motivo', () => {
    expect(() => lerSkp(new TextEncoder().encode('<COLLADA/>'))).toThrow(/\.skp/);
  });
});
