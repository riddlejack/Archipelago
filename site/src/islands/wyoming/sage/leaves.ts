// Construction "leaves": the woody skeleton carrying sprigs made of geometry (tufts of leaf blades at the branch
// ends, flowering stalks above them), drawn in code with no photograph in it.
import * as THREE from 'three/webgpu';
import { LODS } from './lod';
import { leafMaterial, woodMaterial } from './materials';
import { sprigInstances, stalkGeometry, tuftGeometry, type Take } from './sprigs';
import type { Placed } from './types';
import { woodGeometry } from './wood';

/** the share of a bush's tufts and stalks drawn at each level, and how much larger each is drawn to keep the cover */
const TUFTS: Take[] = [{ frac: 1, scale: 1 }, { frac: 1, scale: 1.1 }, { frac: 0.5, scale: 1.4 }, { frac: 0.2, scale: 2.2 }, { frac: 0.08, scale: 3.1 }];
const STALKS: Take[] = [{ frac: 1, scale: 1 }, { frac: 1, scale: 1 }, { frac: 0.5, scale: 1.1 }, { frac: 0.2, scale: 1.3 }, { frac: 0, scale: 1 }];

export interface Built { meshes: THREE.Mesh[]; triangles: number }
export type Builder = (placed: Placed[], lods: Int8Array) => Built;

export function leavesBuilder(): Builder {
  const leaf = leafMaterial(), wood = woodMaterial();
  const tufts = Array.from({ length: LODS }, (_, l) => tuftGeometry(l));
  const stalks = Array.from({ length: LODS }, (_, l) => stalkGeometry(l));
  const tris = (g: THREE.BufferGeometry) => g.index!.count / 3;
  return (placed, lods) => {
    const meshes: THREE.Mesh[] = [];
    let triangles = 0;
    for (let l = 0; l < LODS; l++) {
      if (!lods.includes(l)) continue;
      const t = sprigInstances(tufts[l], placed, 'tufts', (i) => (lods[i] === l ? TUFTS[l] : null));
      const s = sprigInstances(stalks[l], placed, 'stalks', (i) => (lods[i] === l ? STALKS[l] : null));
      const w = woodGeometry(placed, (i) => (lods[i] === l ? l : -1));
      if (t.instanceCount) meshes.push(new THREE.Mesh(t, leaf));
      if (s.instanceCount) meshes.push(new THREE.Mesh(s, leaf));
      if (w.triangles) meshes.push(new THREE.Mesh(w.geometry, wood));
      triangles += t.instanceCount * tris(tufts[l]) + s.instanceCount * tris(stalks[l]) + w.triangles;
    }
    return { meshes, triangles };
  };
}
