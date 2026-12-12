/**
 * MODELO 3D PROCEDURAL MONTADO (12/12/2026, `docs/planos/2026-12-12-tipos-novos-de-componente.md`): a tabela pura vira
 * uma cena three.js com o mesmo contrato do `.glb` — pedaço = mesh, fatia = material com nome —, então a pintura por
 * parte (`pinturaDoGltf`) e a regra do vidro valem sem caminho próprio. Dados sintéticos.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { TipoDeComponente } from '../utils/blueprintKernel';
import type { Material } from '../utils/blueprintMateriais';
import { cenaProcedural, montarModeloProcedural } from '../utils/blueprint3dProcedural';
import type { ModeloProcedural } from '../utils/blueprintModelosProcedurais';

const material = (codigo: string, cor: string, opacidadePct?: number): Material => ({
  id: codigo, organizationId: 'o1', codigo, nome: codigo, fonte: 'INTERNA', unidade: 'm²', custo: 0, fabricante: null, densidadeKgM3: null,
  condutividadeWmK: null, cor, funcao: null, espessuraPadraoMm: null, propriedades: opacidadePct ? { opacidadePct } : {}, active: true, createdAt: '', updatedAt: '',
});
const POR_CODIGO = new Map([['VERMELHO', material('VERMELHO', '#ff0000')], ['VERDE', material('VERDE', '#00ff00')], ['OPACO', material('OPACO', '#0000ff', 100)]]);

const meshes = (o: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  o.traverse((x) => (x as THREE.Mesh).isMesh && out.push(x as THREE.Mesh));
  return out;
};
const corDe = (m: THREE.Mesh) => '#' + ((m.material as THREE.MeshStandardMaterial).color?.getHexString() ?? '');

describe('montarModeloProcedural — encaixe na caixa da peça', () => {
  const casos: [TipoDeComponente, number, number, number][] = [
    ['BANHEIRA', 1700, 750, 550],
    ['BANHEIRA', 1500, 800, 600],
    ['BIDE', 360, 560, 400],
    ['CUBA_APOIO', 450, 350, 150],
    ['CUBA_APOIO', 600, 400, 180],
    ['CHURRASQUEIRA', 900, 600, 2000],
    ['CHURRASQUEIRA', 1200, 700, 2400],
  ];
  it.each(casos)('%s %i × %i × %i: a caixa da cena é a caixa da peça, centrada na origem (m)', (tipo, L, P, H) => {
    const r = montarModeloProcedural(tipo, { larguraMm: L, profundidadeMm: P, alturaMm: H }, undefined, undefined)!;
    r.objeto.updateMatrixWorld(true);
    const caixa = new THREE.Box3().setFromObject(r.objeto);
    expect(caixa.min.x).toBeCloseTo(-L / 2000, 4);
    expect(caixa.max.x).toBeCloseTo(L / 2000, 4);
    expect(caixa.min.y).toBeCloseTo(-H / 2000, 4);
    expect(caixa.max.y).toBeCloseTo(H / 2000, 4);
    expect(caixa.min.z).toBeCloseTo(-P / 2000, 4);
    expect(caixa.max.z).toBeCloseTo(P / 2000, 4);
    r.liberar();
  });

  it('tipo sem procedural: null (segue o glTF ou a caixa)', () => {
    expect(montarModeloProcedural('VASO', { larguraMm: 400, profundidadeMm: 650, alturaMm: 400 }, undefined, undefined)).toBeNull();
  });

  it('a frente da churrasqueira fica no −z local (o y = 0 da planta, como os glTF girados)', () => {
    const cena = cenaProcedural('CHURRASQUEIRA', 900, 600, 2000)!;
    cena.updateMatrixWorld(true);
    const frente = meshes(cena).filter((m) => (m.material as THREE.Material).name === 'frente');
    expect(frente.length).toBeGreaterThan(0);
    for (const m of frente) expect(new THREE.Box3().setFromObject(m).min.z).toBeCloseTo(-0.3, 4);
  });
});

describe('montarModeloProcedural — pintura por parte e vidro', () => {
  it('sem material: as cores da tabela; com material no CORPO, só a louça muda — o metal fica', () => {
    const sem = montarModeloProcedural('BANHEIRA', { larguraMm: 1700, profundidadeMm: 750, alturaMm: 550 }, undefined, POR_CODIGO)!;
    const louca = meshes(sem.objeto).find((m) => (m.material as THREE.Material).name === 'louca')!;
    const metal = meshes(sem.objeto).find((m) => (m.material as THREE.Material).name === 'metal')!;
    expect(corDe(louca)).not.toBe('#ff0000');
    const corDoMetal = corDe(metal);
    const com = montarModeloProcedural('BANHEIRA', { larguraMm: 1700, profundidadeMm: 750, alturaMm: 550 }, { CORPO: 'VERMELHO' }, POR_CODIGO)!;
    const ms = meshes(com.objeto);
    expect(ms.filter((m) => (m.material as THREE.Material).name === 'louca').every((m) => corDe(m) === '#ff0000')).toBe(true);
    expect(ms.filter((m) => (m.material as THREE.Material).name === 'metal').every((m) => corDe(m) === corDoMetal)).toBe(true);
    sem.liberar();
    com.liberar();
  });

  it('churrasqueira: CORPO e FRENTE pintam fatias diferentes; o refratário e a grelha não pintam', () => {
    const r = montarModeloProcedural('CHURRASQUEIRA', { larguraMm: 900, profundidadeMm: 600, alturaMm: 2000 }, { CORPO: 'VERMELHO', FRENTE: 'VERDE' }, POR_CODIGO)!;
    const porFatia = (f: string) => meshes(r.objeto).filter((m) => (m.material as THREE.Material).name === f).map(corDe);
    expect(new Set(porFatia('corpo'))).toEqual(new Set(['#ff0000']));
    expect(new Set(porFatia('frente'))).toEqual(new Set(['#00ff00']));
    expect(porFatia('refratario').some((c) => c === '#ff0000' || c === '#00ff00')).toBe(false);
    expect(porFatia('metal').some((c) => c === '#ff0000' || c === '#00ff00')).toBe(false);
    r.liberar();
  });

  it('vidro declarado na tabela sai transparente e, pintado, segue vidro (nem com 100% declarado fica opaco)', () => {
    const comVidro: ModeloProcedural = {
      fatias: { corpo: { cor: '#ffffff', parte: 'CORPO' }, vidro: { cor: '#bae6fd', parte: 'CORPO', vidro: { opacidade: 0.35 } } },
      primitivas: (L, P, H) => [
        { pedaco: 'base', fatia: 'corpo', forma: 'caixa', x0: 0, y0: 0, z0: 0, x1: L, y1: P, z1: H / 2 },
        { pedaco: 'tampa', fatia: 'vidro', forma: 'caixa', x0: 0, y0: 0, z0: H / 2, x1: L, y1: P, z1: H },
      ],
    };
    const cena = cenaProcedural(comVidro, 500, 500, 500);
    const vidro = meshes(cena).find((m) => (m.material as THREE.Material).name === 'vidro')!;
    expect((vidro.material as THREE.Material).transparent).toBe(true);
    expect((vidro.material as THREE.Material).opacity).toBeCloseTo(0.35, 6);
    const r = montarModeloProcedural('BANHEIRA', { larguraMm: 1700, profundidadeMm: 750, alturaMm: 550 }, { CORPO: 'OPACO' }, POR_CODIGO, comVidro)!;
    const pintado = meshes(r.objeto).find((m) => (m.material as THREE.Material).name === 'vidro')!;
    expect(corDe(pintado)).toBe('#0000ff');
    expect((pintado.material as THREE.Material).transparent).toBe(true);
    expect((pintado.material as THREE.Material).opacity).toBeCloseTo(0.35, 6);
    r.liberar();
  });

  it('liberar devolve a memória: geometrias e materiais (os da tabela e os clones da pintura) recebem dispose', () => {
    const r = montarModeloProcedural('CUBA_APOIO', { larguraMm: 450, profundidadeMm: 350, alturaMm: 150 }, { CORPO: 'VERMELHO' }, POR_CODIGO)!;
    let geos = 0;
    let mats = 0;
    for (const m of meshes(r.objeto)) {
      m.geometry.addEventListener('dispose', () => geos++);
      (m.material as THREE.Material).addEventListener('dispose', () => mats++);
    }
    r.liberar();
    expect(geos).toBe(meshes(r.objeto).length);
    expect(mats).toBeGreaterThan(0);
  });
});
