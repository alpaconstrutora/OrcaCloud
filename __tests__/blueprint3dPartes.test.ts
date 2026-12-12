/**
 * 3D PINTADO POR PARTE (frente 3c, entrega 2, 11/12/2026). As fatias do `.glb` ganham a cor do material da parte sem
 * tocar no material compartilhado do cache; a escada sai em duas geometrias (piso dos degraus × espelho e lados).
 * Cenas montadas à mão; dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyBatch, emptyModel, fatiasDaEscada, point, type BlueprintModel } from '../utils/blueprintKernel';
import type { Material } from '../utils/blueprintMateriais';
import { coresDaEscada, geometriasDaEscada, nomeDoPedaco, pinturaDoGltf } from '../utils/blueprint3dPartes';

const material = (codigo: string, cor: string, opacidadePct?: number): Material => ({
  id: codigo, organizationId: 'o1', codigo, nome: codigo, fonte: 'INTERNA', unidade: 'm²', custo: 0, fabricante: null, densidadeKgM3: null,
  condutividadeWmK: null, cor, funcao: null, espessuraPadraoMm: null, propriedades: opacidadePct ? { opacidadePct } : {}, active: true, createdAt: '', updatedAt: '',
});
const POR_CODIGO = new Map([['PP', material('PP', '#ff0000')], ['GR', material('GR', '#00ff00', 50)], ['MAD', material('MAD', '#0000ff')], ['OPACO', material('OPACO', '#123456', 100)], ['V30', material('V30', '#654321', 30)]]);

const mat = (nome: string, cor = '#ffffff') => Object.assign(new THREE.MeshStandardMaterial({ color: cor }), { name: nome });
const caixa = () => new THREE.BoxGeometry(1, 1, 1);
/** O vaso como o GLTFLoader monta: o `toilet` com 3 primitivas vira grupo de 3 meshes; o `cover` é filho dele. */
function cenaDoVaso(compartilhados?: Record<string, THREE.Material>) {
  const m = compartilhados ?? { carpetWhite: mat('carpetWhite'), metalLight: mat('metalLight', '#cccccc'), _defaultMat: mat('_defaultMat') };
  const raiz = new THREE.Group();
  const toilet = new THREE.Group();
  toilet.name = 'toilet(Clone)';
  const corpo = new THREE.Mesh(caixa(), m.carpetWhite);
  corpo.name = 'Mesh_toilet';
  const metal = new THREE.Mesh(caixa(), m.metalLight);
  metal.name = 'Mesh_toilet_1';
  const cover = new THREE.Mesh(caixa(), m._defaultMat);
  cover.name = 'cover';
  toilet.add(corpo, metal, cover);
  raiz.add(toilet);
  return { raiz, corpo, metal, cover, m };
}
const cor = (o: THREE.Mesh) => '#' + (o.material as THREE.MeshStandardMaterial).color.getHexString();

describe('nomeDoPedaco', () => {
  it('tira o prefixo do GLTFLoader, o sufixo de primitiva e o (Clone)', () => {
    expect(nomeDoPedaco('Mesh_toilet_1')).toBe('toilet');
    expect(nomeDoPedaco('Mesh toilet')).toBe('toilet');
    expect(nomeDoPedaco('cover')).toBe('cover');
    expect(nomeDoPedaco('toilet(Clone)')).toBe('toilet');
    expect(nomeDoPedaco('Mesh_doorLeft_2')).toBe('doorLeft');
  });
});

describe('pinturaDoGltf', () => {
  it('vaso com assento: só o cover muda; corpo e metal ficam', () => {
    const { raiz, corpo, metal, cover, m } = cenaDoVaso();
    pinturaDoGltf(raiz, 'VASO', { ASSENTO: 'PP' }, POR_CODIGO);
    expect(cor(cover)).toBe('#ff0000');
    expect(corpo.material).toBe(m.carpetWhite);
    expect(metal.material).toBe(m.metalLight);
  });

  it('o material do cache não muda: pintar uma cena não pinta a outra (Review Focus 2)', () => {
    const compartilhados = { carpetWhite: mat('carpetWhite'), metalLight: mat('metalLight'), _defaultMat: mat('_defaultMat') };
    const a = cenaDoVaso(compartilhados);
    const b = cenaDoVaso(compartilhados);
    pinturaDoGltf(a.raiz, 'VASO', { CORPO: 'GR' }, POR_CODIGO);
    expect(cor(a.corpo)).toBe('#00ff00');
    expect((a.corpo.material as THREE.Material).opacity).toBe(0.5);
    expect((a.corpo.material as THREE.Material).transparent).toBe(true);
    expect(b.corpo.material).toBe(compartilhados.carpetWhite);
    expect(cor(b.corpo)).toBe('#ffffff');
  });

  it('devolve os clones que criou — e só eles —, para o 3D os liberar ao repintar (pequenos da 3c, 12/12/2026)', () => {
    const v = cenaDoVaso();
    const clones = pinturaDoGltf(v.raiz, 'VASO', { CORPO: 'GR', ASSENTO: 'PP' }, POR_CODIGO);
    expect(clones).toHaveLength(2);
    expect(clones).toContain(v.corpo.material);
    expect(clones).toContain(v.cover.material);
    expect(clones).not.toContain(v.m.carpetWhite);
    expect(pinturaDoGltf(cenaDoVaso().raiz, 'VASO', undefined, POR_CODIGO)).toEqual([]);
  });

  it('vidro é SEMPRE vidro (pedido de 12/12/2026): a cor tinge, e opacidade alguma o deixa mais opaco que o do arquivo', () => {
    const porta = (opacidade = 0.5) => {
      const vidro = Object.assign(new THREE.MeshStandardMaterial({ color: '#b2d3c4', transparent: true, opacity: opacidade }), { name: 'glass' });
      const raiz = new THREE.Group();
      const m = Object.assign(new THREE.Mesh(caixa(), vidro), { name: 'doorLeft' });
      raiz.add(m);
      return m;
    };
    const pintada = (codigo: string, opacidade?: number) => {
      const m = porta(opacidade);
      pinturaDoGltf(m.parent!, 'BOX', { FRENTE: codigo }, POR_CODIGO);
      return m.material as THREE.Material;
    };
    // Sem opacidade declarada: tinge e fica com a do vidro.
    const tingida = porta();
    pinturaDoGltf(tingida.parent!, 'BOX', { FRENTE: 'PP' }, POR_CODIGO);
    expect(cor(tingida)).toBe('#ff0000');
    expect(pintada('PP')).toMatchObject({ opacity: 0.5, transparent: true });
    // 100% declarado NÃO empareda o vidro.
    expect(pintada('OPACO')).toMatchObject({ opacity: 0.5, transparent: true });
    // Mais transparente que o do arquivo vale (30% < 50%).
    expect(pintada('V30')).toMatchObject({ opacity: 0.3, transparent: true });
    // Transparência que vem da TEXTURA (glTF BLEND com opacity 1): segue transparente, alpha da textura preservado.
    expect(pintada('OPACO', 1)).toMatchObject({ opacity: 1, transparent: true });
    expect(pintada('PP', 1)).toMatchObject({ opacity: 1, transparent: true });
  });

  it('peça que não é vidro (fatia opaca no arquivo): a opacidade declarada vale; sem declarar, fica opaca', () => {
    const v = cenaDoVaso();
    pinturaDoGltf(v.raiz, 'VASO', { CORPO: 'GR', ASSENTO: 'PP' }, POR_CODIGO);
    expect(v.corpo.material).toMatchObject({ opacity: 0.5, transparent: true });
    expect(v.cover.material).toMatchObject({ opacity: 1, transparent: false });
  });

  it('sem materiais ou sem biblioteca: nenhum material trocado', () => {
    const v = cenaDoVaso();
    pinturaDoGltf(v.raiz, 'VASO', undefined, POR_CODIGO);
    pinturaDoGltf(v.raiz, 'VASO', { CORPO: 'GR' }, undefined);
    expect(v.corpo.material).toBe(v.m.carpetWhite);
    expect(v.cover.material).toBe(v.m._defaultMat);
  });

  it('bancada: o metal se divide pela geometria — tampo (nível de cima e bordas) × cuba (abaixo, dentro do fundo); torneira e puxador não pintam', () => {
    // Metal sintético no molde do kitchenSink: tampo a 0,42 (0..1 × 0..1), borda frontal do tampo (vertical, fora da
    // cuba), fundo da cuba a 0,32 (0,3..0,7) e uma parede da cuba (vertical, na beira do fundo).
    const v = (x: number, y: number, z: number) => [x, y, z];
    const tri = (a: number[], b: number[], c: number[]) => [...a, ...b, ...c];
    const pos = [
      ...tri(v(0, 0.42, 0), v(0, 0.42, 1), v(1, 0.42, 1)), ...tri(v(0, 0.42, 0), v(1, 0.42, 1), v(1, 0.42, 0)), // tampo (para cima)
      ...tri(v(0, 0.40, 1), v(1, 0.40, 1), v(1, 0.42, 1)), // borda do tampo
      ...tri(v(0.3, 0.32, 0.3), v(0.3, 0.32, 0.7), v(0.7, 0.32, 0.7)), // fundo da cuba (para cima)
      ...tri(v(0.3, 0.32, 0.3), v(0.3, 0.42, 0.3), v(0.3, 0.42, 0.7)), // parede da cuba
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const metal = mat('metal');
    const raiz = new THREE.Group();
    const corpoDoTampo = Object.assign(new THREE.Mesh(geo, metal), { name: 'Mesh_kitchenSink_1' });
    const torneira = Object.assign(new THREE.Mesh(caixa(), mat('metalLight')), { name: 'Mesh_kitchenSink_3' });
    const puxador = Object.assign(new THREE.Mesh(caixa(), mat('metal')), { name: 'Mesh_door_2' });
    const corpo = Object.assign(new THREE.Mesh(caixa(), mat('wood')), { name: 'Mesh_kitchenSink' });
    raiz.add(corpo, corpoDoTampo, torneira, puxador);
    pinturaDoGltf(raiz, 'BANCADA', { CORPO: 'MAD', TAMPO: 'GR', CUBA: 'PP' }, POR_CODIGO);
    expect(cor(corpo)).toBe('#0000ff');
    expect(cor(torneira)).toBe('#ffffff');
    expect(cor(puxador)).toBe('#ffffff');
    const mats = corpoDoTampo.material as THREE.MeshStandardMaterial[];
    expect(mats.map((m) => '#' + m.color.getHexString())).toEqual(['#00ff00', '#ff0000']);
    const g = corpoDoTampo.geometry;
    expect(g).not.toBe(geo); // a geometria do cache fica intacta
    expect(geo.groups).toHaveLength(0);
    expect(g.groups.map((x) => [x.count / 3, x.materialIndex])).toEqual([[3, 0], [2, 1]]);
  });

  it('bancada só com tampo: a cuba fica com o metal de hoje', () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.42, 0, 0, 0.42, 1, 1, 0.42, 1, 0.3, 0.32, 0.3, 0.3, 0.32, 0.7, 0.7, 0.32, 0.7], 3));
    const metal = mat('metal');
    const m = Object.assign(new THREE.Mesh(geo, metal), { name: 'Mesh_kitchenSink_1' });
    const raiz = new THREE.Group();
    raiz.add(m);
    pinturaDoGltf(raiz, 'BANCADA', { TAMPO: 'GR' }, POR_CODIGO);
    const mats = m.material as THREE.Material[];
    expect('#' + (mats[0] as THREE.MeshStandardMaterial).color.getHexString()).toBe('#00ff00');
    expect(mats[1]).toBe(metal);
  });
});

function escadaReta(tipo: 'ESCADA' | 'RAMPA', materiais?: Record<string, string>): BlueprintModel {
  const m0 = applyBatch(emptyModel(), [
    { type: 'AddLevel', name: 'T', elevationMm: 0, defaultHeightMm: 2800 },
    { type: 'AddLevel', name: 'S', elevationMm: 2800, defaultHeightMm: 2800 },
  ]).model;
  return applyBatch(m0, [{ type: 'AddEscada', levelId: m0.levels[0].id, pontos: [point(0, 0), point(tipo === 'RAMPA' ? 30000 : 4500, 0)], larguraMm: 1200, alvoEspelhoMm: 175, tipo, ...(materiais ? { materiais } : {}) }]).model;
}
const normaisY = (g: THREE.BufferGeometry) => {
  const n = g.getAttribute('normal');
  const ys: number[] = [];
  for (let i = 0; i < n.count; i += 3) ys.push(n.getY(i));
  return ys;
};

describe('escada em duas geometrias', () => {
  it('16 espelhos: pisos com os 15 topos (o 16º é a laje de cima) virados para cima; nenhuma face de cima nas laterais', () => {
    const m = escadaReta('ESCADA');
    const g = geometriasDaEscada(m, m.stairs[0], 0)!;
    const ys = normaisY(g.pisos);
    expect(ys.every((y) => y > 0.99)).toBe(true);
    // Cada topo é um quadrilátero = 2 triângulos.
    expect(fatiasDaEscada(m, m.stairs[0])).toHaveLength(15);
    expect(ys.length / 2).toBe(15);
    expect(normaisY(g.laterais).some((y) => y > 0.99)).toBe(false);
  });

  it('cores: degrau e espelho do material; rampa ignora o espelho guardado (Review Focus 3); sem material = a de hoje', () => {
    expect(coresDaEscada(escadaReta('ESCADA', { DEGRAU: 'PP', ESPELHO: 'MAD' }).stairs[0], POR_CODIGO)).toEqual({ pisos: { cor: '#ff0000', opacidade: 1 }, laterais: { cor: '#0000ff', opacidade: 1 } });
    expect(coresDaEscada(escadaReta('RAMPA', { ESPELHO: 'MAD' }).stairs[0], POR_CODIGO)).toEqual({ pisos: { cor: '#94a3b8', opacidade: 1 }, laterais: { cor: '#94a3b8', opacidade: 1 } });
    expect(coresDaEscada(escadaReta('ESCADA').stairs[0], POR_CODIGO).pisos.cor).toBe('#94a3b8');
  });
});
