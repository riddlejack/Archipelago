// Wyoming island: the sage (sage/) stood on this ground. Where it grows, the trail kept clear through it, and the
// module mounted in the island's world. The module's own frame is x east, y up, z south.
import type { Camera, Object3D } from 'three/webgpu';
import record from './data/record.json';
import type { Cut, Rect } from './remap';
import { createSage, type Look, type Sage, type Trail } from './sage';
import type { Terrain } from './sheets';

const smooth01 = (t: number): number => {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

/**
 * How much of the full stand grows at (east, north), 0..1: all of it on the flat and the hill's open ground
 * (WorldCover 30, 20, 40), a fifth on bare ground (60), none on water, in forest, on built ground, above about
 * 2,800 m, or where the ground is steeper than about 31 degrees (thinning from 24); thinner toward a forest's edge
 * (by the share of trees within 30 m). Kept on a 4 m grid: the field asks many times in each of its cells.
 */
export function sageDensity(terrain: Terrain, crest?: { a: [number, number]; b: [number, number]; r: number }): (east: number, north: number) => number {
  const G = 4;
  const cache = new Map<number, number>();
  const ring: [number, number][] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    ring.push([Math.sin(a) * 12, Math.cos(a) * 12], [Math.sin(a + 0.39) * 28, Math.cos(a + 0.39) * 28]);
  }
  // the open crest (ground.ts, GroundUniforms.crestA): drawn from his cover photograph, where the map says forest
  const cleared = (e: number, n: number): number => {
    if (!crest || crest.r <= 0) return 0;
    const bx = crest.b[0] - crest.a[0];
    const by = crest.b[1] - crest.a[1];
    const h = Math.min(1, Math.max(0, ((e - crest.a[0]) * bx + (n - crest.a[1]) * by) / Math.max(1, bx * bx + by * by)));
    return 1 - smooth01((Math.hypot(e - crest.a[0] - bx * h, n - crest.a[1] - by * h) - crest.r * 0.6) / (crest.r * 0.6));
  };
  const at = (e: number, n: number): number => {
    const c = terrain.coverAt(e, n);
    const clear = cleared(e, n);
    const base = Math.max(clear * (c === 10 ? 1 : 0), c === 30 || c === 20 || c === 40 ? 1 : c === 60 ? 0.2 : 0);
    if (base === 0) return 0;
    const up = terrain.heightAt(e, n);
    if (up > 720) return 0;
    const d = 5;
    const tan = Math.hypot(terrain.heightAt(e + d, n) - terrain.heightAt(e - d, n), terrain.heightAt(e, n + d) - terrain.heightAt(e, n - d)) / (2 * d);
    const slope = 1 - smooth01((tan - 0.445) / 0.155);
    if (slope <= 0) return 0;
    let trees = 0;
    for (const [de, dn] of ring) if (terrain.coverAt(e + de, n + dn) === 10) trees++;
    return base * slope * (1 - smooth01((trees / ring.length - 0.06) / 0.44) * (1 - clear));
  };
  return (e, n) => {
    const i = Math.floor(e / G);
    const j = Math.floor(n / G);
    const key = (i + 32768) * 65536 + (j + 32768);
    let v = cache.get(key);
    if (v === undefined) {
      v = at((i + 0.5) * G, (j + 0.5) * G);
      cache.set(key, v);
    }
    return v;
  };
}

/**
 * A STAND-IN TRAIL. Its line is drawn, not surveyed: along the hill's crest through the two places he stood (the
 * cover frame's, then the rays frame's) and down the hill's north-west side to the gate in three easy bends. No
 * track of his ride is in the record; when one is, this goes.
 */
export function drawnTrail(rays: [number, number], cover: [number, number], gate: [number, number] = [0, 0]): Trail {
  const points: [number, number][] = [];
  const ce = cover[0] - rays[0];
  const cn = cover[1] - rays[1];
  const cl = Math.hypot(ce, cn) || 1;
  points.push([cover[0] + (ce / cl) * 160, cover[1] + (cn / cl) * 160], [cover[0], cover[1]], [rays[0], rays[1]]);
  const de = gate[0] - rays[0];
  const dn = gate[1] - rays[1];
  const len = Math.hypot(de, dn) || 1;
  const steps = Math.max(2, Math.ceil(len / 30));
  for (let k = 1; k <= steps; k++) {
    const s = k / steps;
    const off = Math.sin(s * Math.PI * 3) * 26 * Math.sin(s * Math.PI);
    points.push([rays[0] + de * s + (-dn / len) * off, rays[1] + dn * s + (de / len) * off]);
  }
  return { points, width: 0.9 };
}

export interface SageMount {
  sage: Sage;
  look: Look;
  trail: Trail;
  update: (dt: number, t: number, camera: Camera) => void;
  dispose: () => void;
}

/**
 * The sage on the island: `parent` is the island's world (x north, y up, z east, the slab's centre at the origin).
 * Wind: the record's blend at 15:45. Sun: toward the sun in real space (east, north, up).
 */
export function mountSage(parent: Object3D, terrain: Terrain, cut: Cut, o: { look: Look; sun: [number, number, number]; rays: [number, number]; cover: [number, number]; crest?: { a: [number, number]; b: [number, number]; r: number } }): SageMount {
  const r: Rect = cut.rect;
  const trail = drawnTrail(o.rays, o.cover);
  const wind = record.wind.at_1545;
  const sage = createSage({
    heightAt: (e, n) => terrain.heightAt(e, n),
    density: sageDensity(terrain, o.crest),
    trail,
    look: o.look,
    wind: { speed: wind.speed_ms, fromDeg: wind.from_deg },
    sun: o.sun,
    bounds: [r.west + 20, r.south + 20, r.east - 20, r.north - 20],
  });
  // the module's x east, y up, z south onto the world's x north, y up, z east: a quarter turn about y, and the
  // gate (its origin) put where the world has it
  sage.object.rotation.y = -Math.PI / 2;
  sage.object.position.set(-cut.n0, 0, -cut.e0);
  sage.object.updateMatrixWorld(true);
  sage.object.name = 'wyoming sage';
  parent.add(sage.object);
  return {
    sage,
    look: o.look,
    trail,
    update: (dt, t, camera) => sage.update(dt, t, camera),
    dispose: () => {
      parent.remove(sage.object);
      sage.dispose();
    },
  };
}
