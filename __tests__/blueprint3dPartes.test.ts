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
const POR_CODIGO = new Map([['PP', material('PP', '#ff0000')], ['GR', material('GR', '#00ff00', 50)], ['MAD', material('MAD', '#0000ff')]]);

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

  it('sem materiais ou sem biblioteca: nenhum material trocado', () => {
    const v = cenaDoVaso();
    pinturaDoGltf(v.raiz, 'VASO', undefined, POR_CODIGO);
    pinturaDoGltf(v.raiz, 'VASO', { CORPO: 'GR' }, undefined);
    expect(v.corpo.material).toBe(v.m.carpetWhite);
    expect(v.cover.material).toBe(v.m._defaultMat);
  });

  it('bancada: tampo na fatia metalLight, cuba na metal; o puxador da porta (metal) não pinta', () => {
    const raiz = new THREE.Group();
    const corpo = Object.assign(new THREE.Mesh(caixa(), mat('wood')), { name: 'Mesh_kitchenSink' });
    const tampo = Object.assign(new THREE.Mesh(caixa(), mat('metalLight')), { name: 'Mesh_kitchenSink_3' });
    const cuba = Object.assign(new THREE.Mesh(caixa(), mat('metal')), { name: 'Mesh_kitchenSink_1' });
    const ralo = Object.assign(new THREE.Mesh(caixa(), mat('metalDark')), { name: 'Mesh_kitchenSink_2' });
    const puxador = Object.assign(new THREE.Mesh(caixa(), mat('metal')), { name: 'Mesh_door_2' });
    raiz.add(corpo, tampo, cuba, ralo, puxador);
    pinturaDoGltf(raiz, 'BANCADA', { CORPO: 'MAD', TAMPO: 'GR', CUBA: 'PP' }, POR_CODIGO);
    expect(cor(corpo)).toBe('#0000ff');
    expect(cor(tampo)).toBe('#00ff00');
    expect(cor(cuba)).toBe('#ff0000');
    expect(cor(ralo)).toBe('#ffffff');
    expect(cor(puxador)).toBe('#ffffff');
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
