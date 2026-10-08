// The grove: every tree of a list (the lidar's crowns: where each stands, how tall, how wide, of what kind) stood
// on the ground as the trees module's own (index.ts), from the grove's library (narrowleaf cottonwood, spruce,
// willow: grow.ts groveSpecs), with levels of detail by each tree's size on screen and the choosing of them off the
// per-frame path.
//
//   const grove = mountGrove({ trees, heightAt, wind: { speed: 3.0, fromDeg: 315 }, sun: [e, n, u] });
//   world.add(grove.object);                       // x east, y up, z SOUTH, metres (turn it as the sage is turned)
//   each frame: grove.frame(dt, t, camera);        // t: the island's clock, seconds
//   grove.setLight(r, g, b);                       // the sun's light (colour x intensity), for the light through leaves
//
// A tree of the list: { east, north, height, radius, class, up? } with class 'conifer' | 'deciduous' | 'willow' |
// 'shrub' (pipeline/wyoming_creek.py `trees`: TREE_CLASSES). A deciduous tree is a narrowleaf cottonwood; a willow
// or a shrub (under 4.5 m) a willow clump; a conifer a spruce. Each takes the library tree nearest its height and
// crown, scaled to its height and its crown stretched to its radius; its neighbours within its own reach make it
// `crowded` (its lower crown shaded, its ground shade weakened, so a stand's shades do not stack to black).
//
// CHOOSING. Which trees, how many blades each, the budget (index.ts update) cost about a millisecond for a few
// hundred trees; it is run when the camera has settled (160 ms still) or has moved far (5% of its distance, or 4
// degrees of turn, at most every 400 ms), never every frame, for a lens 1.25 times wider than the camera's so a
// turn does not show the edges before the next choice. The clock (wind, flutter) runs every frame on the GPU.
import * as THREE from 'three/webgpu';
import { createTrees, type Kind, type Placement, type Trees, type TreesStats } from './index';

export interface GroveTree {
  east: number;
  north: number;
  /** metres from the ground to the crown's top */
  height: number;
  /** the crown's radius, metres */
  radius: number;
  class: 'conifer' | 'deciduous' | 'willow' | 'shrub' | string;
  /** the ground under it, metres up (absent: heightAt) */
  up?: number;
}

export interface GroveOptions {
  trees: GroveTree[];
  heightAt: (east: number, north: number) => number;
  wind?: { speed: number; fromDeg: number };
  sun?: [number, number, number];
  /** the most triangles a frame submits (default 1,000,000) */
  triangles?: number;
  groundShade?: boolean;
  seed?: number;
  /** shorter than this (metres) a tree of the list is left out (default 1.5) */
  minHeight?: number;
}

export interface GroveStats extends TreesStats {
  listed: number;
  placed: number;
  kinds: Record<string, number>;
  selections: number;
  lastMs: number;
  worstMs: number;
}

export interface Grove {
  object: THREE.Group;
  ready: Promise<void>;
  trees: Trees;
  frame(dt: number, t: number, camera: THREE.PerspectiveCamera | THREE.OrthographicCamera): void;
  setSun(east: number, north: number, up: number): void;
  /** the sun's light, linear colour times intensity: what a lit leaf lets through, looking into the light */
  setLight(r: number, g: number, b: number): void;
  stats(): GroveStats;
  dispose(): void;
}

const kindOf = (t: GroveTree): Kind => (t.class === 'conifer' ? 'conifer' : t.class === 'deciduous' && t.height >= 4.5 ? 'cottonwood' : 'willow');

/** How closed in each tree stands: the share of its ring (its radius plus 3 m) that taller-than-half neighbours take. */
function crowding(list: GroveTree[]): number[] {
  const cell = 12, grid = new Map<number, number[]>();
  const key = (i: number, j: number) => i * 92821 + j;
  list.forEach((t, k) => { const g = key(Math.floor(t.east / cell), Math.floor(t.north / cell)); (grid.get(g) ?? grid.set(g, []).get(g)!).push(k); });
  return list.map((t) => {
    const reach = t.radius + 3;
    let cover = 0;
    const i0 = Math.floor((t.east - reach - 8) / cell), i1 = Math.floor((t.east + reach + 8) / cell), j0 = Math.floor((t.north - reach - 8) / cell), j1 = Math.floor((t.north + reach + 8) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of grid.get(key(i, j)) ?? []) {
      const o = list[k];
      if (o === t || o.height < t.height * 0.5) continue;
      const d = Math.hypot(o.east - t.east, o.north - t.north);
      if (d < reach + o.radius) cover += Math.min(1, (reach + o.radius - d) / (2 * o.radius + 1e-3)) * Math.min(1, o.radius / reach);
    }
    return Math.min(1, Math.max(0, (cover - 0.4) / 1.6));
  });
}

export function mountGrove(o: GroveOptions): Grove {
  const minH = o.minHeight ?? 1.5;
  const list = o.trees.filter((t) => Number.isFinite(t.east) && Number.isFinite(t.north) && t.height >= minH);
  const crowd = crowding(list);
  const kinds: Record<string, number> = {};
  const place: Placement[] = list.map((t, k) => {
    const kind = kindOf(t);
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    return { east: t.east, north: t.north, kind, height: t.height, radius: Math.max(0.4, t.radius), up: t.up, crowd: crowd[k] };
  });
  const trees = createTrees({
    heightAt: o.heightAt,
    density: () => 0,
    // (no field of its own: only the list)
    bounds: [0, 0, 0, 0],
    place,
    set: 'grove',
    wind: o.wind ?? { speed: 3.0, fromDeg: 315 },
    sun: o.sun,
    seed: o.seed,
    triangles: o.triangles ?? 1_000_000,
    groundShade: o.groundShade,
  });

  // ---- the choosing, off the per-frame path (as flat.ts drives the sage)
  const WIDE = 1.25;
  const lens = new THREE.PerspectiveCamera();
  const seen = new THREE.Matrix4().set(NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const chosenAt = new THREE.Vector3(NaN, NaN, NaN), chosenFwd = new THREE.Vector3(), at = new THREE.Vector3(), fwd = new THREE.Vector3();
  let chosenProj = '', movedAt = 0, chosen = -1e9, stale = true, selections = 0, lastMs = 0, worstMs = 0;
  const frame = (dt: number, t: number, camera: THREE.PerspectiveCamera | THREE.OrthographicCamera) => {
    trees.uniforms.time.value = t;
    const now = performance.now();
    if (!camera.matrixWorld.equals(seen)) { seen.copy(camera.matrixWorld); movedAt = now; stale = true; }
    const proj = camera.projectionMatrix.elements.join(',');
    if (proj !== chosenProj) stale = true;
    const st = trees.stats();
    if (!st.ready) return;
    const filling = st.pending > 0 || selections === 0;
    let due = filling;
    if (!due && stale) {
      at.setFromMatrixPosition(camera.matrixWorld);
      const e = camera.matrixWorld.elements;
      fwd.set(-e[8], -e[9], -e[10]);
      const far = at.distanceTo(chosenAt) > 0.05 * Math.max(20, at.length()) || fwd.dot(chosenFwd) < Math.cos((4 * Math.PI) / 180) || proj !== chosenProj;
      due = now - movedAt > 160 || (far && now - chosen > 400);
    }
    if (!due) return;
    const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera === true;
    lens.projectionMatrix.copy(camera.projectionMatrix);
    if (!ortho) { lens.projectionMatrix.elements[0] /= WIDE; lens.projectionMatrix.elements[5] /= WIDE; }
    lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
    lens.matrixAutoUpdate = false;
    lens.matrix.copy(camera.matrixWorld);
    lens.matrixWorld.copy(camera.matrixWorld);
    trees.debug.detail = ortho ? 1 : WIDE;
    const t0 = performance.now();
    trees.update(dt, t, lens);
    lastMs = performance.now() - t0;
    if (!filling && lastMs > worstMs) worstMs = lastMs;
    selections++;
    chosen = now;
    chosenAt.setFromMatrixPosition(camera.matrixWorld);
    const e = camera.matrixWorld.elements;
    chosenFwd.set(-e[8], -e[9], -e[10]);
    chosenProj = proj;
    stale = false;
  };

  return {
    object: trees.object,
    ready: trees.ready,
    trees,
    frame,
    setSun: (e, n, u) => trees.setSun(e, n, u),
    setLight: (r, g, b) => { trees.uniforms.transmit.value.set(r, g, b); },
    stats: () => ({ ...trees.stats(), listed: o.trees.length, placed: place.length, kinds, selections, lastMs, worstMs }),
    dispose: () => trees.dispose(),
  };
}
