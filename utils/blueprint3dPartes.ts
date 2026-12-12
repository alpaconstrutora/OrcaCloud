/**
 * 3D PINTADO POR PARTE — móveis, louças e escadas (frente 3c, entrega 2, 11/12/2026,
 * `docs/planos/2026-12-11-componentes-material-por-parte.md`). A parte pura do `Blueprint3DViewer` (que é `@ts-nocheck`).
 *
 * - `pinturaDoGltf`: cada fatia do `.glb` que é uma parte com material ganha a cor e a opacidade dele. A cena do
 *   `useGLTF` é COMPARTILHADA entre as peças do mesmo arquivo (o clone da cena reaproveita os materiais): pintar é
 *   TROCAR o material da fatia por um clone, nunca mexer no original — senão a 1ª peça pintaria todas. Devolve os
 *   clones, que o 3D libera ao repintar. Vidro (fatia transparente no arquivo) é sempre vidro: tinge, nunca empareda.
 * - `geometriasDaEscada`: a escada em duas geometrias — o piso dos degraus (topo de cada fatia) e o resto (espelho,
 *   lados e base) —, cada uma com a cor do seu material (`coresDaEscada`). A rampa não tem espelho e ignora o guardado.
 */
import * as THREE from 'three';
import { fatiasDaEscada, type BlueprintModel, type Escada, type ParteDoComponente, type TipoDeComponente } from './blueprintKernel';
import { opacidadeDoMaterial, type Material } from './blueprintMateriais';
import { aparenciaDoMaterial, fatiaComCuba, parteDaFatia } from './blueprintPartesDoComponente';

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
  /** Qual parte é cada fatia. Padrão: a regra dos `.glb` (`parteDaFatia`); o modelo procedural passa a dele. */
  parteDe: (pedaco: string, fatia: string) => ParteDoComponente | null = (pedaco, fatia) => parteDaFatia(tipoId, pedaco, fatia),
): THREE.Material[] {
  if (!materiais || !porCodigo) return [];
  const clones = new Map<string, THREE.Material>();
  const pintar = (original: THREE.Material, pedaco: string, comoParte?: ParteDoComponente): THREE.Material => {
    const parte = comoParte ?? parteDe(pedaco, original.name);
    const daBiblioteca = parte ? porCodigo.get(materiais[parte] ?? '') : undefined;
    const ap = parte ? aparenciaDoMaterial(materiais[parte], porCodigo) : null;
    if (!daBiblioteca || !ap?.cor) return original;
    const chave = `${original.uuid}:${parte}`;
    let novo = clones.get(chave);
    if (!novo) {
      novo = original.clone();
      const comCor = novo as THREE.Material & { color?: THREE.Color };
      comCor.color?.set(ap.cor);
      // VIDRO É SEMPRE VIDRO (pedido do usuário, 12/12/2026): a fatia transparente no arquivo (o vidro da porta do box)
      // é TINGIDA e nunca fica mais opaca que a do arquivo — nem com 100% declarado. A transparência pode vir da
      // textura (glTF BLEND com opacity 1): `transparent` segue o do original, ou o alfa da textura some. Opacidade
      // declarada só vale se deixa o vidro mais transparente. Fora do vidro, a declarada vale; sem ela, opaco.
      const declarada = opacidadeDoMaterial(daBiblioteca);
      if (original.transparent) {
        novo.opacity = declarada !== null && declarada < original.opacity ? declarada : original.opacity;
        novo.transparent = true;
      } else {
        novo.opacity = declarada ?? 1;
        novo.transparent = novo.opacity < 1;
      }
      clones.set(chave, novo);
    }
    return novo;
  };
  cena.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pedaco = nomeDoPedaco(mesh.name);
    if (!Array.isArray(mesh.material) && fatiaComCuba(tipoId, pedaco, mesh.material.name)) {
      const original = mesh.material;
      const tampo = pintar(original, pedaco);
      const cuba = pintar(original, pedaco, 'CUBA');
      if (tampo === original && cuba === original) return;
      mesh.geometry = dividirTampoECuba(mesh.geometry);
      mesh.material = [tampo, cuba];
      return;
    }
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => pintar(m, pedaco)) : pintar(mesh.material, pedaco);
  });
  // Os clones são desta cena: quem a monta os libera (`dispose`) ao repintar ou desmontar. A geometria dividida da
  // bancada NÃO entra — é do cache, dividida entre as bancadas do desenho.
  return [...clones.values()];
}

const DIVIDIDAS = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/**
 * O metal da bancada em dois grupos (frente 3c, entrega 2 — a spec: "faces voltadas para cima no nível do tampo =
 * TAMPO; faces de metal abaixo desse nível = CUBA"): o nível do tampo é a cota de face para cima com mais área; a cuba
 * é o que fica abaixo dele E dentro da projeção do fundo (as faces para cima mais baixas) — assim a borda do tampo, que
 * também fica abaixo, segue tampo. Grupo 0 = tampo, 1 = cuba. Uma geometria NOVA que reusa os atributos (a do cache do
 * `useGLTF` não muda), guardada por geometria de origem: as bancadas do desenho dividem a mesma.
 */
export function dividirTampoECuba(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pronta = DIVIDIDAS.get(geo);
  if (pronta) return pronta;
  const pos = geo.getAttribute('position');
  const indices = geo.index ? Array.from(geo.index.array as ArrayLike<number>) : Array.from({ length: pos.count }, (_, i) => i);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3();
  const tris: { y: number; x: number; z: number; ny: number; area: number }[] = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    a.fromBufferAttribute(pos, indices[i]);
    b.fromBufferAttribute(pos, indices[i + 1]);
    c.fromBufferAttribute(pos, indices[i + 2]);
    n.subVectors(b, a).cross(t.subVectors(c, a));
    const area = n.length() / 2;
    tris.push({ y: (a.y + b.y + c.y) / 3, x: (a.x + b.x + c.x) / 3, z: (a.z + b.z + c.z) / 3, ny: area > 0 ? n.y / (2 * area) : 0, area });
  }
  const paraCima = tris.filter((x) => x.ny > 0.9);
  const areaPorCota = new Map<number, number>();
  for (const x of paraCima) { const k = Math.round(x.y * 1000); areaPorCota.set(k, (areaPorCota.get(k) ?? 0) + x.area); }
  const yTampo = [...areaPorCota.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] ?? Infinity;
  const fundo = paraCima.filter((x) => Math.round(x.y * 1000) < yTampo - 5);
  const tampo: number[] = [];
  const cuba: number[] = [];
  const folga = 0.005;
  // A caixa do fundo pelos VÉRTICES das faces de fundo (o centróide encolheria a caixa).
  const caixaDoFundo = new THREE.Box3();
  tris.forEach((x, k) => {
    if (x.ny > 0.9 && Math.round(x.y * 1000) < yTampo - 5) for (let j = 0; j < 3; j++) caixaDoFundo.expandByPoint(a.fromBufferAttribute(pos, indices[k * 3 + j]));
  });
  tris.forEach((x, k) => {
    const naCuba =
      fundo.length > 0 &&
      Math.round(x.y * 1000) < yTampo - 2 &&
      x.x >= caixaDoFundo.min.x - folga && x.x <= caixaDoFundo.max.x + folga &&
      x.z >= caixaDoFundo.min.z - folga && x.z <= caixaDoFundo.max.z + folga;
    (naCuba ? cuba : tampo).push(indices[k * 3], indices[k * 3 + 1], indices[k * 3 + 2]);
  });
  const dividida = new THREE.BufferGeometry();
  for (const [nome, atributo] of Object.entries(geo.attributes)) dividida.setAttribute(nome, atributo);
  dividida.setIndex([...tampo, ...cuba]);
  dividida.addGroup(0, tampo.length, 0);
  dividida.addGroup(tampo.length, cuba.length, 1);
  DIVIDIDAS.set(geo, dividida);
  return dividida;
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
