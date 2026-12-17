/**
 * IMPORTAR DO SKETCHUP (COLLADA → paredes) (21/09/2026, backlog P2): o leitor
 * XML leve; o COLLADA exportado pela própria Planta volta como as mesmas
 * paredes (ida e volta, terceira fonte = o modelo de origem); polylist com
 * vários inputs, Y_UP, transformações por nó e componentes (library_nodes);
 * o que é recusado (viga baixa, pilar, painel sem par) é contado.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../utils/blueprintKernel';
import { gerarCollada } from '../utils/blueprintCollada';
import { OPCOES_PADRAO, paredesDosPlanos, pavimentosDasParedes, planosVerticais, prepararCollada, trianguloesDoCollada, type TrianguloNoMundo } from '../utils/colladaParaKernel';
import { encostarNasFaces } from '../utils/ifcEncostarParedes';
import { lerXml } from '../utils/xmlLeve';

function casa() {
  const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const t = nivel.model.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number, e = 150): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: e, heightMm: 2800 });
  let m = applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0), w(3000, 0, 3000, 4000, 100)]).model;
  const frente = m.walls.find((x) => x.a.y === 0 && x.b.y === 0 && x.thicknessMm === 150)!;
  m = applyCommand(m, { type: 'AddOpening', wallId: frente.id, kind: 'door', offsetMm: 1000, widthMm: 900, heightMm: 2100, sillMm: 0 } as Command).model;
  m = applyCommand(m, { type: 'AddOpening', wallId: frente.id, kind: 'window', offsetMm: 4000, widthMm: 1200, heightMm: 1200, sillMm: 1000 } as Command).model;
  m = applyCommand(m, { type: 'AddStructural', levelId: t, kind: 'PILAR', pontos: [point(1500, 2000)], larguraMm: 300, profundidadeMm: 300, alturaMm: 2800, baseMm: 0 } as Command).model;
  m = applyCommand(m, { type: 'AddStructural', levelId: t, kind: 'VIGA', pontos: [point(0, 2000), point(6000, 2000)], larguraMm: 150, profundidadeMm: 0, alturaMm: 400, baseMm: 2400 } as Command).model;
  m = applyCommand(m, { type: 'AddStructural', levelId: t, kind: 'LAJE', pontos: [point(0, 0), point(6000, 0), point(6000, 4000), point(0, 4000)], larguraMm: 0, profundidadeMm: 0, alturaMm: 120, baseMm: 2800 } as Command).model;
  return { m, t };
}

describe('xmlLeve', () => {
  it('lê árvore, atributos, entidades, CDATA, comentários e recusa desbalanceado', () => {
    const el = lerXml('<?xml version="1.0"?><!-- c --><a x="1" y=\'&amp;\'><b>t&lt;1</b><c/><![CDATA[<raw>]]></a>');
    expect(el.nome).toBe('a');
    expect(el.atributos).toEqual({ x: '1', y: '&' });
    expect(el.filhos.map((f) => f.nome)).toEqual(['b', 'c']);
    expect(el.filhos[0].texto).toBe('t<1');
    expect(el.texto).toBe('<raw>');
    expect(() => lerXml('<a><b></a>')).toThrow(/fechamento de <a>/);
  });
});

describe('COLLADA → paredes', () => {
  it('ida e volta: o .dae da própria Planta volta como as 5 paredes, com espessura, altura e comprimento; pilar, viga, laje e esquadrias ficam de fora', () => {
    const { m } = casa();
    const dae = gerarCollada(m, { titulo: 'Casa', revisao: 1, hash: 'h' });
    const r = prepararCollada(dae);
    expect(r.resumo.upAxis).toBe('Z_UP');
    expect(r.resumo.unidadeM).toBe(1);
    expect(r.resumo.instancias).toBe(5 + 2 + 3); // paredes, esquadrias, estrutura
    expect(r.paredes).toHaveLength(5);
    const porEspessura = (e: number) => r.paredes.filter((p) => p.espessuraMm === e);
    expect(porEspessura(150)).toHaveLength(4);
    expect(porEspessura(100)).toHaveLength(1);
    for (const p of r.paredes) {
      expect(p.alturaMm).toBe(2800);
      expect(p.baseMm).toBe(0);
    }
    // A parede da frente (com porta e janela) volta INTEIRA: as fatias emendam.
    const frente = r.paredes.find((p) => p.a.y === 0 && p.b.y === 0 && p.espessuraMm === 150)!;
    expect(frente.comprimentoMm).toBeGreaterThanOrEqual(6000);
    expect(frente.comprimentoMm).toBeLessThanOrEqual(6150);
    // ABERTURAS (P2.29): a porta 900×2100 (offset 1000) e a janela 1200×1200 peitoril 1000 (offset 4000) voltam — a ±50 mm (colunas de 50).
    expect(frente.aberturas).toHaveLength(2);
    const porta = frente.aberturas.find((ab) => ab.kind === 'door')!;
    const janela = frente.aberturas.find((ab) => ab.kind === 'window')!;
    // A parede pode ter voltado com a ponta `a` em 6000 (sentido invertido): o offset é medido desde `a`.
    const desdeA = (offset: number, largura: number) => (frente.a.x > frente.b.x ? frente.comprimentoMm - offset - largura : offset);
    expect(Math.abs(desdeA(porta.offsetMm, porta.widthMm) - 1000)).toBeLessThanOrEqual(75);
    expect(Math.abs(porta.widthMm - 900)).toBeLessThanOrEqual(50);
    expect(Math.abs(porta.heightMm - 2100)).toBeLessThanOrEqual(50);
    expect(porta.sillMm).toBe(0);
    expect(Math.abs(desdeA(janela.offsetMm, janela.widthMm) - 4000)).toBeLessThanOrEqual(75);
    expect(Math.abs(janela.widthMm - 1200)).toBeLessThanOrEqual(50);
    expect(Math.abs(janela.heightMm - 1200)).toBeLessThanOrEqual(50);
    expect(Math.abs(janela.sillMm - 1000)).toBeLessThanOrEqual(50);
    expect(r.paredes.filter((p) => p !== frente).every((p) => p.aberturas.length === 0)).toBe(true);
    expect(r.resumo.aberturas).toEqual({ portas: 1, janelas: 1, vaos: 0 });
    // A interna (100 mm) vai de face a face das externas (3925 mm); encostar leva ao eixo.
    const interna = porEspessura(100)[0];
    expect(interna.comprimentoMm).toBeGreaterThanOrEqual(3800);
    // O exportador não apara as paredes no encontro, então as faces já vão de eixo a eixo: encostar não tem o que fazer aqui (no SketchUp real, tem).
    const enc = encostarNasFaces(r.paredes.map((p) => ({ ...p })));
    expect(enc.paredes).toHaveLength(5);
    // Recusados, contados: a viga (400 mm de altura) é baixa; o pilar (300×300) é curto; as esquadrias e a laje não pareiam.
    expect(r.resumo.paresRecusados.baixos).toBeGreaterThanOrEqual(1);
    expect(r.resumo.paresRecusados.curtos).toBeGreaterThanOrEqual(1);
    expect(r.resumo.planosSemPar).toBeGreaterThan(0);
    expect(pavimentosDasParedes(r.paredes)).toEqual([expect.objectContaining({ elevationMm: 0, alturaMm: 2800 })]);
    expect(r.avisos).toEqual([]);
  });

  it('ABERTURAS (P2.29): vão de piso a teto vira passage; vão menor que o mínimo é ignorado; grupos com nome de móvel/instalação ficam fora', () => {
    const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
    const t = nivel.model.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    let m = applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
    const frente = m.walls.find((x) => x.a.y === 0 && x.b.y === 0)!;
    m = applyCommand(m, { type: 'AddOpening', wallId: frente.id, kind: 'passage', offsetMm: 1000, widthMm: 1200, heightMm: 2800, sillMm: 0 } as Command).model;
    m = applyCommand(m, { type: 'AddOpening', wallId: frente.id, kind: 'window', offsetMm: 4000, widthMm: 200, heightMm: 200, sillMm: 1500 } as Command).model;
    // Um armário alto (2 m, 600 de fundo, 2 m de largura) e uma tomada: sem o filtro por nome, o armário viraria "parede" de 600 mm.
    m = applyCommand(m, { type: 'AddComponente', levelId: t, tipoId: 'ARMARIO', familia: 'ARMARIO', at: point(3000, 2000), larguraMm: 2000, profundidadeMm: 600, alturaMm: 2000, rotacaoGraus: 0 } as Command).model;
    const dae = gerarCollada(m, { titulo: 'Casa', revisao: 1, hash: 'h' }).replace('name="Parede ', 'name="Parede ');
    // Simula o nome que a P2.31 dará ao mobiliário: um nó "Mobiliário …" com uma caixa 2000×600×2000.
    const caixa = `<geometry id="mov" name="Mobiliário armário"><mesh><source id="mov-pos"><float_array id="mov-pos-a" count="24">2 -1.7 0 4 -1.7 0 4 -2.3 0 2 -2.3 0 2 -1.7 2 4 -1.7 2 4 -2.3 2 2 -2.3 2</float_array><technique_common><accessor source="#mov-pos-a" count="8" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source><vertices id="mov-vtx"><input semantic="POSITION" source="#mov-pos"/></vertices><triangles count="12"><input semantic="VERTEX" source="#mov-vtx" offset="0"/><p>0 1 5 0 5 4 1 2 6 1 6 5 2 3 7 2 7 6 3 0 4 3 4 7 4 5 6 4 6 7 0 3 2 0 2 1</p></triangles></mesh></geometry>`;
    const comMovel = dae.replace('</library_geometries>', caixa + '</library_geometries>').replace('<node id="pav-', '<node id="no-mov" name="Mobiliário armário"><instance_geometry url="#mov"/></node><node id="pav-');
    const semFiltro = prepararCollada(comMovel, { ...OPCOES_PADRAO, ignorarNos: null });
    const comFiltro = prepararCollada(comMovel);
    // Com o filtro, os dois armários saem (o nó colado à mão + o que a P2.31 exporta do componente: 12 + 12 triângulos) e sobram as 4 paredes; sem ele, o armário vira uma parede a mais.
    expect(comFiltro.resumo.triangulosIgnoradosPorNome).toBe(24);
    expect(comFiltro.paredes).toHaveLength(4);
    expect(semFiltro.paredes.length).toBeGreaterThan(4);
    // O vão de 1200 de piso a teto é passage; a janelinha de 200 (< 300) é ignorada.
    const f = comFiltro.paredes.find((p) => p.a.y === 0 && p.b.y === 0)!;
    expect(f.aberturas).toHaveLength(1);
    expect(f.aberturas[0].kind).toBe('passage');
    expect(Math.abs(f.aberturas[0].widthMm - 1200)).toBeLessThanOrEqual(50);
    expect(comFiltro.resumo.aberturas).toEqual({ portas: 0, janelas: 0, vaos: 1 });
  });

  it('polylist com NORMAL de offset 1, Y_UP, unidade em cm, translate/rotate no nó e componente via library_nodes', () => {
    // Uma parede 400 cm × 10 cm × 280 cm (Y para cima), como caixa de 6 faces em polylist (quads).
    const L = 400, E = 10, H = 280;
    const v = [0, 0, 0, L, 0, 0, L, H, 0, 0, H, 0, 0, 0, -E, L, 0, -E, L, H, -E, 0, H, -E];
    const quads = [0, 1, 2, 3, 4, 7, 6, 5, 0, 4, 5, 1, 3, 2, 6, 7, 1, 5, 6, 2, 0, 3, 7, 4];
    const p = quads.map((i) => `${i} 0`).join(' ');
    const dae = `<?xml version="1.0"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset><unit name="centimeter" meter="0.01"/><up_axis>Y_UP</up_axis></asset>
  <library_geometries><geometry id="g1"><mesh>
    <source id="g1-pos"><float_array id="g1-pos-a" count="24">${v.join(' ')}</float_array></source>
    <source id="g1-nrm"><float_array id="g1-nrm-a" count="3">0 0 1</float_array></source>
    <vertices id="g1-vtx"><input semantic="POSITION" source="#g1-pos"/></vertices>
    <polylist count="6" material="m"><input semantic="VERTEX" source="#g1-vtx" offset="0"/><input semantic="NORMAL" source="#g1-nrm" offset="1"/><vcount>4 4 4 4 4 4</vcount><p>${p}</p></polylist>
  </mesh></geometry></library_geometries>
  <library_nodes><node id="comp" name="Parede tipo"><instance_geometry url="#g1"/></node></library_nodes>
  <library_visual_scenes><visual_scene id="cena">
    <node name="A"><translate>100 0 -200</translate><instance_node url="#comp"/></node>
    <node name="B"><translate>100 0 -200</translate><rotate>0 1 0 90</rotate><instance_node url="#comp"/></node>
  </visual_scene></library_visual_scenes>
  <scene><instance_visual_scene url="#cena"/></scene>
</COLLADA>`;
    const t = trianguloesDoCollada(dae);
    expect(t.resumo).toMatchObject({ unidadeM: 0.01, upAxis: 'Y_UP', geometrias: 1, instancias: 2, triangulos: 24 });
    const r = prepararCollada(dae);
    expect(r.paredes).toHaveLength(2);
    const a = r.paredes.find((p) => p.origem === 'A')!;
    const b = r.paredes.find((p) => p.origem === 'B')!;
    // A: em Y_UP, translate (100, 0, -200) cm → kernel x = 1000 mm, y = -2000 mm; eixo ao longo de x, 4000 mm, 100 mm de espessura, 2800 de altura.
    expect(a).toMatchObject({ espessuraMm: 100, alturaMm: 2800, baseMm: 0, comprimentoMm: 4000 });
    expect(Math.min(a.a.x, a.b.x)).toBe(1000);
    expect(Math.max(a.a.x, a.b.x)).toBe(5000);
    expect(a.a.y).toBe(-2000 - 50);
    // B: girada 90° em torno de Y → eixo ao longo do kernel y.
    expect(b).toMatchObject({ espessuraMm: 100, alturaMm: 2800, comprimentoMm: 4000 });
    expect(b.a.x).toBe(b.b.x);
    expect(r.avisos).toEqual(['Eixo vertical Y (padrão do COLLADA): convertido para Z para cima.']);
  });

  it('recusa o que não é COLLADA e avisa cena vazia', () => {
    expect(() => prepararCollada('<html></html>')).toThrow(/não é <COLLADA>/);
    const r = prepararCollada('<COLLADA><asset><up_axis>Z_UP</up_axis></asset><library_geometries/></COLLADA>');
    expect(r.paredes).toEqual([]);
    expect(r.avisos.some((a) => /Sem <visual_scene>/.test(a))).toBe(true);
  });
});

describe('COLLADA grande', () => {
  it('um <triangles> com 300 mil triângulos num <p> só não estoura a pilha', () => {
    // O SketchUp exporta a malha inteira de um material num <p> só: o TERRAÇO r8 (153 MB) tem milhões de
    // índices num elemento. `push(...lista)` passa cada índice como argumento e estoura a pilha
    // ("Maximum call stack size exceeded") — a importação morria antes de ler a primeira parede.
    const n = 300_000;
    const p = '0 1 2 '.repeat(n).trim();
    const dae = `<?xml version="1.0"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset><unit name="meter" meter="1"/><up_axis>Z_UP</up_axis></asset>
  <library_geometries><geometry id="g1"><mesh>
    <source id="g1-pos"><float_array id="g1-pos-a" count="9">0 0 0 1 0 0 0 0 1</float_array></source>
    <vertices id="g1-vtx"><input semantic="POSITION" source="#g1-pos"/></vertices>
    <triangles count="${n}" material="m"><input semantic="VERTEX" source="#g1-vtx" offset="0"/><p>${p}</p></triangles>
  </mesh></geometry></library_geometries>
  <library_visual_scenes><visual_scene id="cena"><node name="M"><instance_geometry url="#g1"/></node></visual_scene></library_visual_scenes>
  <scene><instance_visual_scene url="#cena"/></scene>
</COLLADA>`;
    expect(trianguloesDoCollada(dae).resumo.triangulos).toBe(n);
  });
});

/**
 * MUITOS PLANOS (17/12/2026, pendência do F3 em docs/planos/2026-12-16-skp-direto-no-importar.md): achar as paredes
 * comparava cada plano com TODOS os outros, duas vezes — 35 mil planos no TERRAÇO real (.skp) = ~16 s a cada
 * hipótese mudada. Os candidatos a par agora vêm de um índice por direção e afastamento; o resultado não muda.
 */
describe('paredes com muitos planos', () => {
  /** Uma face vertical retangular (dois triângulos) de (x0,y0) a (x1,y1), do chão a `h`. */
  const face = (x0: number, y0: number, x1: number, y1: number, h = 2800): TrianguloNoMundo[] => [
    { p: [[x0, y0, 0], [x1, y1, 0], [x1, y1, h]], origem: null },
    { p: [[x0, y0, 0], [x1, y1, h], [x0, y0, h]], origem: null },
  ];

  it('12 mil paredes paralelas: todas reconhecidas, sem comparar todos com todos', () => {
    // Só o pareamento das faces (o que o índice mudou): sem a emenda de vãos livres (0 = nunca), que compara cada
    // parede com as outras e só pesa com milhares delas (no TERRAÇO real, ~30 ms).
    const SO_O_PAREAMENTO = { ...OPCOES_PADRAO, vaoLivreMaxMm: 0 };
    const medir = (n: number) => {
      const tris: TrianguloNoMundo[] = [];
      for (let i = 0; i < n; i++) tris.push(...face(0, i * 1000, 3000, i * 1000), ...face(0, i * 1000 + 150, 3000, i * 1000 + 150));
      const { planos } = planosVerticais(tris);
      const inicio = performance.now();
      const r = paredesDosPlanos(planos, SO_O_PAREAMENTO);
      return { r, ms: performance.now() - inicio };
    };
    medir(1500); // aquecimento do JIT
    const pouco = medir(1500);
    const muito = medir(12_000);
    expect(muito.r.paredes).toHaveLength(12_000);
    expect(muito.r.paredes.every((p) => p.espessuraMm === 150 && p.comprimentoMm === 3000)).toBe(true);
    // Pela RAZÃO, não pelo relógio (o runner do CI chegou a ser 3× mais lento que esta máquina): com 8× mais paredes,
    // comparar todos com todos custou 73× (mutação conferida, 16 s); pelo índice, ~6× (170 ms nesta máquina).
    const razao = muito.ms / pouco.ms;
    expect(razao, `12 mil paredes = ${muito.ms.toFixed(0)} ms = ${razao.toFixed(1)}× as 1.500 (${pouco.ms.toFixed(0)} ms)`).toBeLessThan(25);
  });

  it('placas quase norte-sul de lados opostos do índice de direções: o índice dá a volta (painel fino, como antes)', () => {
    // Direções a +89,8° e −89,9° (normal canônica com nx ≥ 0): paralelas pela regra (|cos| > 0,99996) e nas pontas
    // OPOSTAS da faixa de ângulos. A 30 mm uma da outra, são painel fino e ficam de fora — só se o índice as vir juntas.
    const ang = (g: number) => (g * Math.PI) / 180;
    const ponta = (g: number, d: number, t: number): [number, number] => {
      const nx = Math.cos(ang(g)), ny = Math.sin(ang(g));
      return [nx * d - ny * t, ny * d + nx * t];
    };
    const [a0, a1] = [ponta(89.8, 0, -2000), ponta(89.8, 0, 2000)];
    const [b0, b1] = [ponta(-89.9, -30, -2000), ponta(-89.9, -30, 2000)];
    const { planos } = planosVerticais([...face(a0[0], a0[1], a1[0], a1[1]), ...face(b0[0], b0[1], b1[0], b1[1])]);
    expect(planos).toHaveLength(2);
    const r = paredesDosPlanos(planos, OPCOES_PADRAO);
    expect(r.paredes).toHaveLength(0);
    expect(r.semPar).toBe(0);
  });
});

describe('reconhecedor estável (17/12/2026)', () => {
  type V3 = [number, number, number];
  /** Retângulo vertical de (x0,y0) a (x1,y1), z0–z1, em tiras de `tira` mm (cada tira, dois triângulos). */
  const parede = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, tira = 250): TrianguloNoMundo[] => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / tira));
    const tris: TrianguloNoMundo[] = [];
    for (let i = 0; i < n; i++) {
      const [ax, ay] = [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n];
      const [bx, by] = [x0 + ((x1 - x0) * (i + 1)) / n, y0 + ((y1 - y0) * (i + 1)) / n];
      tris.push({ p: [[ax, ay, z0], [bx, by, z0], [bx, by, z1]], origem: null }, { p: [[ax, ay, z0], [bx, by, z1], [ax, ay, z1]], origem: null });
    }
    return tris;
  };
  /** As 4 faces verticais de uma caixa alinhada aos eixos. */
  const caixa = (x0: number, y0: number, x1: number, y1: number, z0 = 0, z1 = 2800): TrianguloNoMundo[] => [
    ...parede(x0, y0, x1, y0, z0, z1),
    ...parede(x1, y0, x1, y1, z0, z1),
    ...parede(x1, y1, x0, y1, z0, z1),
    ...parede(x0, y1, x0, y0, z0, z1),
  ];
  const paredes = (tris: readonly TrianguloNoMundo[]) =>
    paredesDosPlanos(planosVerticais(tris).planos, OPCOES_PADRAO).paredes.map((p) => {
      const [a, b] = p.a.x < p.b.x || (p.a.x === p.b.x && p.a.y < p.b.y) ? [p.a, p.b] : [p.b, p.a];
      return [a.x, a.y, b.x, b.y, p.espessuraMm, p.alturaMm, p.baseMm].join(',');
    }).sort();
  /** ±0,001 mm por coordenada, o mesmo para o mesmo vértice (as faces continuam fechadas) — a diferença entre ler o .skp por COLLADA ou pela cena instanciada. */
  const ruido = (tris: readonly TrianguloNoMundo[], semente: number): TrianguloNoMundo[] => {
    const h = (s: string) => {
      let x = 2166136261 ^ semente;
      for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
      return ((x >>> 0) / 4294967296) * 2 - 1;
    };
    return tris.map((t) => ({ ...t, p: t.p.map((v) => [v[0] + 0.001 * h('x' + v), v[1] + 0.001 * h('y' + v), v[2] + 0.001 * h('z' + v)] as V3) as TrianguloNoMundo['p'] }));
  };

  it('longe da origem, 0,001 mm de ruído nos vértices não muda nenhuma parede (inclusive as alinhadas a y)', () => {
    // A 150 m × 80 m da origem, faces em múltiplos de 5 mm. Antes: caixinhas fixas de 0,5° × 5 mm pela normal de cada
    // triângulo — a normal das faces alinhadas a y virava de sinal com o ruído (±90°), e o afastamento caía de um lado
    // ou do outro da caixinha. No BERNARDINO real, 79 paredes viravam 16–33.
    const [X, Y] = [150_000, 80_000];
    const casa = [
      ...caixa(X, Y, X + 6000, Y + 150),
      ...caixa(X, Y + 3850, X + 6000, Y + 4000),
      ...caixa(X, Y + 150, X + 150, Y + 3850),
      ...caixa(X + 5850, Y + 150, X + 6000, Y + 3850),
      ...caixa(X + 2950, Y + 150, X + 3050, Y + 3850),
    ];
    const limpo = paredes(casa);
    expect(limpo).toHaveLength(5);
    for (const semente of [1, 2, 3]) expect(paredes(ruido(casa, semente))).toEqual(limpo);
  });

  it('fio horizontal degenerado não vira face vertical (nem torna fina a parede ao lado)', () => {
    // No Apto 32 real: um fio de 27 mm a 930 mm de altura, três pontos em linha; 0,0005 mm de desnível em z (o ruído da
    // leitura) e a normal dele fica horizontal — uma "face vertical" de altura zero a 47 mm da face da parede: painel fino.
    const fio: TrianguloNoMundo = { p: [[1000, -47, 930], [1027, -47, 930.0005], [1013, -47, 930.0002]], origem: null };
    expect(paredes([...caixa(0, 0, 3000, 150), fio])).toEqual(['0,75,3000,75,150,2800,0']);
  });

  it('painel fino no mesmo alinhamento, longe da parede, não tira a parede (fino é por trecho)', () => {
    // No TERRAÇO real: a platibanda e uma jardineira 2 m adiante com a face no mesmo x; a jardineira tem a outra face a
    // 11 mm — e o plano inteiro, platibanda junto, saía como "painel fino".
    expect(paredes([...caixa(0, 0, 3000, 150), ...caixa(5000, -11, 6000, 0)])).toEqual(['0,75,3000,75,150,2800,0']);
  });

  it('vidro (uma face só) no meio da parede não vira duas paredes de meia espessura', () => {
    const vidro = parede(4000, 75, 5200, 75, 1000, 2200);
    expect(paredes([...caixa(0, 0, 6000, 150), ...vidro])).toEqual(['0,75,6000,75,150,2800,0']);
  });
});
