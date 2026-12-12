/**
 * O 3D DO MODELO PROCEDURAL (12/12/2026 — `docs/planos/2026-12-12-tipos-novos-de-componente.md`): monta a cena three.js
 * da tabela de `blueprintModelosProcedurais` com o MESMO contrato do `.glb` — cada primitiva é um mesh com o nome do
 * PEDAÇO e o material com o nome da FATIA. Assim a pintura por parte (`pinturaDoGltf`) e a regra do vidro valem igual
 * para os dois caminhos. A parte pura do `Blueprint3DViewer` (que é `@ts-nocheck`).
 *
 * Diferente do `.glb` (cena do cache, compartilhada), a cena procedural é DA PEÇA: geometrias e materiais nascem a cada
 * montagem e `liberar()` os devolve à GPU — quem monta chama ao remontar ou desmontar.
 */
import * as THREE from 'three';
import type { ParteDoComponente, TipoDeComponente } from './blueprintKernel';
import type { Material } from './blueprintMateriais';
import { pinturaDoGltf } from './blueprint3dPartes';
import { encaixeDoModelo } from './blueprintModelos3d';
import { MODELOS_PROCEDURAIS, parteDaFatiaDoModelo, type ModeloProcedural, type PrimitivaProcedural } from './blueprintModelosProcedurais';

/** mm → m (a cena é em metros). */
const S = 0.001;
/** Lados do cilindro e da bacia — múltiplo de 4, para os extremos do x e do y caírem num vértice (encaixe exato). */
const LADOS = 32;

function geometriaDa(p: PrimitivaProcedural, L: number, P: number, H: number): THREE.BufferGeometry {
  // Local (x, y da planta, z para cima) → cena (X = x, Y = z, Z = y), centrada na caixa da peça.
  const X = (x: number) => (x - L / 2) * S;
  const Y = (z: number) => (z - H / 2) * S;
  const Z = (y: number) => (y - P / 2) * S;
  switch (p.forma) {
    case 'caixa': {
      const g = new THREE.BoxGeometry((p.x1 - p.x0) * S, (p.z1 - p.z0) * S, (p.y1 - p.y0) * S);
      g.translate(X((p.x0 + p.x1) / 2), Y((p.z0 + p.z1) / 2), Z((p.y0 + p.y1) / 2));
      return g;
    }
    case 'cilindro': {
      const g = new THREE.CylinderGeometry(p.escalaTopo ?? 1, 1, (p.z1 - p.z0) * S, LADOS);
      g.scale(p.rx * S, 1, p.ry * S);
      g.translate(X(p.cx), Y((p.z0 + p.z1) / 2), Z(p.cy));
      return g;
    }
    case 'bacia': {
      // O perfil (raio relativo, cota em m) girado em torno do eixo vertical; depois o raio vira rx × ry.
      const e = Math.min(0.45, p.espessura / Math.max(1, Math.min(p.rx, p.ry)));
      const z0 = p.z0 * S;
      const z1 = p.z1 * S;
      const fundo = Math.min(z1 - 0.002, z0 + p.espessura * S);
      const perfil = [
        new THREE.Vector2(0, z0),
        new THREE.Vector2(p.pe, z0),
        new THREE.Vector2(1, z1),
        new THREE.Vector2(1 - e, z1),
        new THREE.Vector2(Math.max(0.05, p.pe - e), fundo),
        new THREE.Vector2(0, fundo),
      ];
      const g = new THREE.LatheGeometry(perfil, LADOS);
      g.scale(p.rx * S, 1, p.ry * S);
      g.translate(X(p.cx), Y(0), Z(p.cy));
      g.computeVertexNormals();
      return g;
    }
    case 'tronco': {
      const g = new THREE.BoxGeometry(1, 1, 1);
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const emCima = pos.getY(i) > 0;
        const r = emCima ? p.topo : p.base;
        pos.setXYZ(i, X(pos.getX(i) < 0 ? r.x0 : r.x1), Y(emCima ? p.z1 : p.z0), Z(pos.getZ(i) < 0 ? r.y0 : r.y1));
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return g;
    }
  }
}

/**
 * A cena do modelo (ou do tipo), nas medidas da peça em mm, centrada na origem e em metros. `null` = o tipo não tem
 * modelo procedural. Um material por fatia (com o nome dela), compartilhado pelos pedaços desta cena.
 */
export function cenaProcedural(tipoOuModelo: TipoDeComponente, L: number, P: number, H: number): THREE.Group | null;
export function cenaProcedural(tipoOuModelo: ModeloProcedural, L: number, P: number, H: number): THREE.Group;
export function cenaProcedural(tipoOuModelo: TipoDeComponente | ModeloProcedural, L: number, P: number, H: number): THREE.Group | null {
  const modelo = typeof tipoOuModelo === 'string' ? MODELOS_PROCEDURAIS[tipoOuModelo] : tipoOuModelo;
  if (!modelo) return null;
  const materiais = new Map<string, THREE.MeshStandardMaterial>();
  const materialDa = (fatia: string): THREE.MeshStandardMaterial => {
    let m = materiais.get(fatia);
    if (!m) {
      const d = modelo.fatias[fatia] ?? { cor: '#cbd5e1' };
      m = new THREE.MeshStandardMaterial({
        color: d.cor,
        roughness: d.rugosidade ?? 0.7,
        metalness: d.metalico ?? 0,
        // A bacia é uma superfície de revolução aberta (sem espessura de malha): as duas faces aparecem.
        side: THREE.DoubleSide,
        ...(d.vidro ? { transparent: true, opacity: d.vidro.opacidade, depthWrite: false } : {}),
      });
      m.name = fatia;
      materiais.set(fatia, m);
    }
    return m;
  };
  const cena = new THREE.Group();
  cena.name = 'modeloProcedural';
  for (const p of modelo.primitivas(L, P, H)) {
    const mesh = new THREE.Mesh(geometriaDa(p, L, P, H), materialDa(p.fatia));
    mesh.name = p.pedaco;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    cena.add(mesh);
  }
  return cena;
}

/** Os materiais e geometrias distintos de uma cena. */
function recursosDa(cena: THREE.Object3D): { geometrias: Set<THREE.BufferGeometry>; materiais: Set<THREE.Material> } {
  const geometrias = new Set<THREE.BufferGeometry>();
  const materiais = new Set<THREE.Material>();
  cena.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    geometrias.add(mesh.geometry);
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materiais.add(m);
  });
  return { geometrias, materiais };
}

/**
 * A peça pronta para o 3D: a cena do tipo nas medidas dela, PINTADA pelos materiais das partes e ENCAIXADA na caixa da
 * peça (`encaixeDoModelo`, a mesma conta do `.glb` — aqui dá escala 1, porque as primitivas já ocupam a caixa exata).
 * `liberar()` devolve geometrias, os materiais da tabela e os clones da pintura. `modelo` substitui o da tabela (teste).
 */
export function montarModeloProcedural(
  tipoId: TipoDeComponente,
  medidas: { larguraMm: number; profundidadeMm: number; alturaMm: number },
  materiais: Partial<Record<ParteDoComponente, string>> | undefined,
  porCodigo: ReadonlyMap<string, Material> | undefined,
  modelo: ModeloProcedural | undefined = MODELOS_PROCEDURAIS[tipoId],
): { objeto: THREE.Group; liberar: () => void } | null {
  if (!modelo) return null;
  const { larguraMm: L, profundidadeMm: P, alturaMm: H } = medidas;
  const cena = cenaProcedural(modelo, L, P, H);
  const daTabela = recursosDa(cena);
  const clones = pinturaDoGltf(cena, tipoId, materiais, porCodigo, (_pedaco, fatia) => parteDaFatiaDoModelo(modelo, tipoId, fatia));
  cena.updateMatrixWorld(true);
  const caixa = new THREE.Box3().setFromObject(cena);
  const encaixe = encaixeDoModelo({ min: caixa.min.toArray(), max: caixa.max.toArray() }, { larguraM: L * S, alturaM: H * S, profundidadeM: P * S });
  const objeto = new THREE.Group();
  objeto.scale.set(...encaixe.escala);
  objeto.position.set(...encaixe.deslocamento);
  objeto.add(cena);
  let liberado = false;
  return {
    objeto,
    liberar: () => {
      if (liberado) return;
      liberado = true;
      daTabela.geometrias.forEach((g) => g.dispose());
      daTabela.materiais.forEach((m) => m.dispose());
      clones.forEach((m) => m.dispose());
    },
  };
}
