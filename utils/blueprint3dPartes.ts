/**
 * 3D PINTADO POR PARTE — móveis, louças e escadas (frente 3c, entrega 2, 11/12/2026,
 * `docs/planos/2026-12-11-componentes-material-por-parte.md`). A parte pura do `Blueprint3DViewer` (que é `@ts-nocheck`).
 *
 * - `pinturaDoGltf`: cada fatia do `.glb` que é uma parte com material ganha a cor e a opacidade dele. A cena do
 *   `useGLTF` é COMPARTILHADA entre as peças do mesmo arquivo (o clone da cena reaproveita os materiais): pintar é
 *   TROCAR o material da fatia por um clone, nunca mexer no original — senão a 1ª peça pintaria todas.
 * - `geometriasDaEscada`: a escada em duas geometrias — o piso dos degraus (topo de cada fatia) e o resto (espelho,
 *   lados e base) —, cada uma com a cor do seu material (`coresDaEscada`). A rampa não tem espelho e ignora o guardado.
 */
import * as THREE from 'three';
import { fatiasDaEscada, type BlueprintModel, type Escada, type ParteDoComponente, type TipoDeComponente } from './blueprintKernel';
import type { Material } from './blueprintMateriais';
import { aparenciaDoMaterial, parteDaFatia } from './blueprintPartesDoComponente';

/** mm → m (a cena é em metros). */
const S = 0.001;
/** A cor da escada sem material — a de sempre (cinza de pedra). */
export const COR_DA_ESCADA_3D = '#94a3b8';

/** O nome do pedaço como o `.glb` o declara: sem o "Mesh " do GLTFLoader, sem o sufixo da primitiva e sem "(Clone)". */
export function nomeDoPedaco(nome: string): string {
  return nome.replace(/^Mesh[_ ]/, '').replace(/\(Clone\)$/, '').replace(/_\d+$/, '');
}

export function pinturaDoGltf(
  cena: THREE.Object3D,
  tipoId: TipoDeComponente,
  materiais: Partial<Record<ParteDoComponente, string>> | undefined,
  porCodigo: ReadonlyMap<string, Material> | undefined,
): void {
  if (!materiais || !porCodigo) return;
  const clones = new Map<string, THREE.Material>();
  const pintar = (original: THREE.Material, pedaco: string): THREE.Material => {
    const parte = parteDaFatia(tipoId, pedaco, original.name);
    const ap = parte ? aparenciaDoMaterial(materiais[parte], porCodigo) : null;
    if (!ap?.cor) return original;
    const chave = `${original.uuid}:${parte}`;
    let novo = clones.get(chave);
    if (!novo) {
      novo = original.clone();
      const comCor = novo as THREE.Material & { color?: THREE.Color };
      comCor.color?.set(ap.cor);
      novo.opacity = ap.opacidade;
      novo.transparent = ap.opacidade < 1;
      clones.set(chave, novo);
    }
    return novo;
  };
  cena.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pedaco = nomeDoPedaco(mesh.name);
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => pintar(m, pedaco)) : pintar(mesh.material, pedaco);
  });
}

/**
 * A escada em prismas, um por fatia (degrau ou trecho de rampa), em coordenadas de mundo. Cada fatia tem quatro cantos
 * com cota própria (plana no degrau, inclinada na rampa): o topo vai para `pisos`; base e laterais para `laterais`.
 */
export function geometriasDaEscada(
  model: BlueprintModel,
  escada: Escada,
  elevacaoDoNivelMm: number,
): { pisos: THREE.BufferGeometry; laterais: THREE.BufferGeometry } | null {
  const fatias = fatiasDaEscada(model, escada);
  if (fatias.length === 0) return null;

  const pisos: number[] = [];
  const laterais: number[] = [];
  const push = (alvo: number[], v: THREE.Vector3) => alvo.push(v.x, v.y, v.z);
  const baseY = elevacaoDoNivelMm * S;

  for (const f of fatias) {
    const topo = f.cantos.map((c, k) => new THREE.Vector3(c.x * S, (elevacaoDoNivelMm + f.cotasMm[k]) * S, c.y * S));
    const base = f.cantos.map((c) => new THREE.Vector3(c.x * S, baseY, c.y * S));
    const n = topo.length;
    // Topo e base como triângulos em leque (os cantos vêm em ordem de anel).
    for (let i = 1; i + 1 < n; i++) {
      push(pisos, topo[0]); push(pisos, topo[i]); push(pisos, topo[i + 1]);
      push(laterais, base[i + 1]); push(laterais, base[i]); push(laterais, base[0]);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      push(laterais, topo[i]); push(laterais, topo[j]); push(laterais, base[j]);
      push(laterais, topo[i]); push(laterais, base[j]); push(laterais, base[i]);
    }
  }

  const geometria = (pos: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  return { pisos: geometria(pisos), laterais: geometria(laterais) };
}

export interface CorNo3d {
  cor: string;
  opacidade: number;
}

/** A cor do piso (DEGRAU) e das laterais (ESPELHO; a rampa ignora o espelho guardado). Sem material = a de hoje. */
export function coresDaEscada(escada: Escada, porCodigo: ReadonlyMap<string, Material> | undefined): { pisos: CorNo3d; laterais: CorNo3d } {
  const cor = (codigo: string | undefined): CorNo3d => {
    const ap = aparenciaDoMaterial(codigo, porCodigo);
    return ap?.cor ? { cor: ap.cor, opacidade: ap.opacidade } : { cor: COR_DA_ESCADA_3D, opacidade: 1 };
  };
  return {
    pisos: cor(escada.materiais?.DEGRAU),
    laterais: cor(escada.tipo === 'RAMPA' ? undefined : escada.materiais?.ESPELHO),
  };
}
