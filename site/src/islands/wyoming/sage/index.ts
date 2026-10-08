// The Wyoming sage: bushes grown from seeds (bush.ts), placed by a seeded field (field.ts), and drawn by one of the
// constructions. The level of detail is chosen per bush from its size on screen (lod.ts), which holds under the
// island's perspective orbit and under the room's straight-down orthographic camera alike.
import * as THREE from 'three/webgpu';
import type { Builder } from './leaves';
import { LODS, inView, pickLod, pixelsPerMetre } from './lod';
import type { Placed } from './types';

export * from './types';
export { growBush } from './bush';
export { bushParams, scatter, trailAcross, trailAt, trailDistance, type Trail } from './field';
export { LOD_PIXELS, inView, pickLod, pixelsPerMetre } from './lod';
export { PALETTE, SOURCES } from './palette';
export { sunTowards, swayAmount, swayTime, windTowards } from './sway';
export { leavesBuilder, type Builder } from './leaves';

export interface SageStats { bushes: number; perLod: number[]; triangles: number; draws: number }

export interface Sage {
  object: THREE.Group;
  /**
   * Choose each bush's level from its size on screen and rebuild the draws if any changed. heightPx is the drawing
   * buffer's height. Bushes outside the view by more than `margin` metres (their shadows no longer reach it) are left out.
   */
  update(camera: THREE.Camera, heightPx: number, margin?: number): boolean;
  stats(): SageStats;
  dispose(): void;
}

/**
 * Note for the full flat: a change of level rebuilds every draw here, which is right for a patch of a few hundred
 * bushes and wrong for thousands under a moving camera; there the bushes should be grouped in cells of a few metres
 * and only the cells whose level changed rebuilt.
 */
export function createSage(placed: Placed[], build: Builder): Sage {
  const object = new THREE.Group();
  const lods = new Int8Array(placed.length).fill(-1);
  let triangles = 0;
  const clear = () => {
    for (const m of object.children as THREE.Mesh[]) m.geometry.dispose();
    object.clear();
  };
  return {
    object,
    update(camera, heightPx, margin = 2.5) {
      camera.updateMatrixWorld();
      let changed = false;
      placed.forEach((p, i) => {
        const y = p.y + p.bush.params.height * 0.5;
        const l = inView(camera, p.x, y, p.z, p.bush.radius, margin) ? pickLod(pixelsPerMetre(camera, heightPx, p.x, y, p.z), lods[i]) : -1;
        if (l !== lods[i]) { lods[i] = l; changed = true; }
      });
      if (!changed) return false;
      clear();
      const built = build(placed, lods);
      triangles = built.triangles;
      for (const m of built.meshes) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; object.add(m); }
      return true;
    },
    stats() {
      const perLod = new Array(LODS).fill(0);
      lods.forEach((l) => { if (l >= 0) perLod[l]++; });
      return { bushes: placed.length, perLod, triangles, draws: object.children.length };
    },
    dispose: clear,
  };
}
