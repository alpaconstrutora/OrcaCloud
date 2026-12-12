/**
 * TAMPO × CUBA NO `kitchenSink.glb` DE VERDADE (frente 3c, entrega 2 — conferência no app, 11/12/2026): a fatia `metal`
 * guarda o tampo (faces para cima a 0,42) e a cuba (fundo a 0,32); a divisão pela geometria põe cada um no seu grupo.
 * Lê o `.glb` do repositório (Kenney, CC0) sem o GLTFLoader: o JSON do cabeçalho + o buffer binário.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { dividirTampoECuba } from '../utils/blueprint3dPartes';

function geometriaDaFatia(arquivo: string, fatia: string): THREE.BufferGeometry {
  const b = readFileSync(path.resolve(__dirname, '..', 'public/modelos-3d/kenney', arquivo));
  const n = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + n).toString());
  const bin = 20 + n + 8;
  const ler = (i: number, comp: number) => {
    const a = j.accessors[i];
    const v = j.bufferViews[a.bufferView];
    const off = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out: number[] = [];
    for (let k = 0; k < a.count * comp; k++) out.push(a.componentType === 5126 ? b.readFloatLE(off + k * 4) : a.componentType === 5123 ? b.readUInt16LE(off + k * 2) : b.readUInt32LE(off + k * 4));
    return out;
  };
  const no = j.nodes.find((x: { name: string; mesh?: number }) => x.mesh !== undefined && x.name.startsWith('kitchenSink'));
  const prim = j.meshes[no.mesh].primitives.find((p: { material: number }) => j.materials[p.material].name === fatia);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(ler(prim.attributes.POSITION, 3), 3));
  g.setIndex(ler(prim.indices, 1));
  return g;
}

describe('kitchenSink.glb: o metal dividido em tampo e cuba', () => {
  it('as faces para cima a 0,42 ficam no tampo; as do fundo a 0,32 na cuba', () => {
    const d = dividirTampoECuba(geometriaDaFatia('kitchenSink.glb', 'metal'));
    const pos = d.getAttribute('position');
    const idx = d.index!.array;
    const cotasParaCima = (g: { start: number; count: number }) => {
      const cotas = new Set<number>();
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3();
      for (let i = g.start; i < g.start + g.count; i += 3) {
        a.fromBufferAttribute(pos, idx[i]); b.fromBufferAttribute(pos, idx[i + 1]); c.fromBufferAttribute(pos, idx[i + 2]);
        const n = b.clone().sub(a).cross(t.subVectors(c, a)).normalize();
        if (n.y > 0.9) cotas.add(Math.round(((a.y + b.y + c.y) / 3) * 100));
      }
      return [...cotas].sort((x, y) => x - y);
    };
    const [tampo, cuba] = d.groups;
    expect(tampo.count).toBeGreaterThan(0);
    expect(cuba.count).toBeGreaterThan(0);
    expect(cotasParaCima(tampo)).toContain(42);
    expect(cotasParaCima(tampo)).not.toContain(32);
    expect(cotasParaCima(cuba)).toEqual([32]);
  });
});
