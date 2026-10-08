// Wyoming island: the sage (sage/) and the trees (trees/) stood on this ground. Where each grows, the trail kept
// clear through them, and the modules mounted in the island's world. A module's own frame is x east, y up, z south.
import type { Camera, Material, Mesh, Object3D } from 'three/webgpu';
import record from './data/record.json';
import type { Cut, Rect } from './remap';
import { createSage, type Look, type Sage, type Trail } from './sage';
import type { Terrain } from './sheets';
import { createTrees, type Trees } from './trees';

const smooth01 = (t: number): number => {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

/**
 * Grass country, 0..1 at (east, north): the hills east of the river, which is ground well above the valley flat or
 * sloping off it (the flat lies within about 50 m of the gate's height; the hill he stood on is 217 m above it).
 * There the sage is scattered on dry gold grass. ground.ts draws by the same rule (`hill`).
 */
export function hillOpen(terrain: Terrain): (east: number, north: number) => number {
  return (e, n) => {
    const d = 10;
    const tan = Math.hypot(terrain.heightAt(e + d, n) - terrain.heightAt(e - d, n), terrain.heightAt(e, n + d) - terrain.heightAt(e, n - d)) / (2 * d);
    return smooth01((terrain.heightAt(e, n) + tan * 200 - 55) / 55) * smooth01((e + 4500) / 1500);
  };
}

/** Metres from (east, north) to a trail's line. */
function trailDistance(trail: Trail): (e: number, n: number) => number {
  const P = trail.points;
  return (e, n) => {
    let best = Infinity;
    for (let k = 1; k < P.length; k++) {
      const ax = P[k - 1][0], ay = P[k - 1][1], bx = P[k][0] - ax, by = P[k][1] - ay;
      const h = Math.min(1, Math.max(0, ((e - ax) * bx + (n - ay) * by) / Math.max(1e-6, bx * bx + by * by)));
      best = Math.min(best, Math.hypot(e - ax - bx * h, n - ay - by * h));
    }
    return best;
  };
}

/**
 * How much of the full stand grows at (east, north), 0..1: all of it on the flat's open ground (WorldCover 30, 20,
 * 40), about a third of that on the hills' grass country (hillOpen), a fifth on bare ground (60), none on water, in forest, on built ground, above about
 * 2,800 m, or where the ground is steeper than about 31 degrees (thinning from 24); thinner toward a forest's edge
 * (by the share of trees within 30 m). Kept on a 4 m grid: the field asks many times in each of its cells.
 */
export function sageDensity(terrain: Terrain, crest?: { a: [number, number]; b: [number, number]; r: number }): (east: number, north: number) => number {
  const G = 4;
  const hill = hillOpen(terrain);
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
    return base * slope * (1 - smooth01((trees / ring.length - 0.06) / 0.44) * (1 - clear)) * (1 - 0.7 * hill(e, n));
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
 * A STAND-IN TRAIL. Its line is drawn, not surveyed: along the hill's crest through the place the cover frame was
 * taken, PAST the rays frame's place on the side away from its view (12 m behind that camera, which looks along
 * `bearingDeg`, then round it at 40 m on the gate's side: nothing of it is in that frame), and down the hill's
 * north-west side to the gate in three easy bends. No track of his ride is in the record; when one is, this goes.
 */
export function drawnTrail(rays: [number, number], cover: [number, number], gate: [number, number] = [0, 0], bearingDeg = 261): Trail {
  const points: [number, number][] = [];
  const ce = cover[0] - rays[0];
  const cn = cover[1] - rays[1];
  const cl = Math.hypot(ce, cn) || 1;
  const a = (bearingDeg * Math.PI) / 180;
  const fwd = [Math.sin(a), Math.cos(a)];
  const side = (gate[0] - rays[0]) * fwd[1] - (gate[1] - rays[1]) * fwd[0] >= 0 ? 1 : -1;
  const by = (back: number, out: number): [number, number] => [rays[0] - fwd[0] * back + fwd[1] * out * side, rays[1] - fwd[1] * back - fwd[0] * out * side];
  points.push([cover[0] + (ce / cl) * 160, cover[1] + (cn / cl) * 160], [cover[0], cover[1]], by(40, -34), by(17, -9), by(13, 10), by(6, 38));
  const from = points[points.length - 1];
  const de = gate[0] - from[0];
  const dn = gate[1] - from[1];
  const len = Math.hypot(de, dn) || 1;
  const steps = Math.max(2, Math.ceil(len / 30));
  for (let k = 1; k <= steps; k++) {
    const s = k / steps;
    const off = Math.sin(s * Math.PI * 3) * 26 * Math.sin(s * Math.PI);
    points.push([from[0] + de * s + (-dn / len) * off, from[1] + dn * s + (de / len) * off]);
  }
  return { points, width: 0.9 };
}

/** Where plants stand as geometry: within `r` metres of `at` (the hill cut's true circle), thinning out over its last 12 m. */
export interface Zone {
  at: [number, number];
  r: number;
}
const inZone = (z: Zone | undefined): ((e: number, n: number) => number) => (z ? (e, n) => 1 - smooth01((Math.hypot(e - z.at[0], n - z.at[1]) - (z.r - 14)) / 12) : () => 1);
const zoneBounds = (z: Zone | undefined, b: [number, number, number, number]): [number, number, number, number] =>
  z ? [Math.max(b[0], z.at[0] - z.r), Math.max(b[1], z.at[1] - z.r), Math.min(b[2], z.at[0] + z.r), Math.min(b[3], z.at[1] + z.r)] : b;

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
export function mountSage(parent: Object3D, terrain: Terrain, cut: Cut, o: { look: Look; sun: [number, number, number]; rays: [number, number]; cover: [number, number]; crest?: { a: [number, number]; b: [number, number]; r: number }; zone?: Zone; minPx?: number; triangles?: number }): SageMount {
  const r: Rect = cut.rect;
  const trail = drawnTrail(o.rays, o.cover);
  const wind = record.wind.at_1545;
  const sage = createSage({
    heightAt: (e, n) => terrain.heightAt(e, n),
    density: ((d, z) => (e: number, n: number) => d(e, n) * z(e, n))(sageDensity(terrain, o.crest), inZone(o.zone)),
    trail,
    look: o.look,
    wind: { speed: wind.speed_ms, fromDeg: wind.from_deg },
    sun: o.sun,
    bounds: zoneBounds(o.zone, [r.west + 20, r.south + 20, r.east - 20, r.north - 20]),
    minPx: o.minPx,
    triangles: o.triangles,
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

/**
 * How much of a closed stand of trees grows at (east, north), 0..1, within `reach` metres of `at`: closed where the
 * land cover says tree (WorldCover 10) and its neighbours do, thinning to cores and gaps at a stand's edge; on the
 * grass and brush beside a stand, outliers; on the hills' open ground within 160 m of any stand, the odd single
 * tree; none on water, bare or built ground, on ground steeper than about 37 degrees, on the trail, or in the open
 * crest (a few at its edges). Kept on a 6 m grid.
 */
export function treeDensity(terrain: Terrain, o: { at: [number, number]; reach: number; crest?: { a: [number, number]; b: [number, number]; r: number }; trail?: Trail; zone?: Zone }): (east: number, north: number) => number {
  const G = 6;
  const cache = new Map<number, number>();
  const hill = hillOpen(terrain);
  const toTrail = o.trail ? trailDistance(o.trail) : null;
  const near: [number, number][] = [];
  const wide: [number, number][] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    near.push([Math.sin(a) * 14, Math.cos(a) * 14], [Math.sin(a + 0.39) * 32, Math.cos(a + 0.39) * 32]);
    wide.push([Math.sin(a) * 80, Math.cos(a) * 80], [Math.sin(a + 0.39) * 160, Math.cos(a + 0.39) * 160]);
  }
  const share = (ring: [number, number][], e: number, n: number): number => {
    let t = 0;
    for (const [de, dn] of ring) if (terrain.coverAt(e + de, n + dn) === 10) t++;
    return t / ring.length;
  };
  const at = (e: number, n: number): number => {
    const far = Math.hypot(e - o.at[0], n - o.at[1]);
    if (far >= o.reach) return 0;
    const c = terrain.coverAt(e, n);
    if (c !== 10 && c !== 20 && c !== 30) return 0;
    const d = 6;
    const tan = Math.hypot(terrain.heightAt(e + d, n) - terrain.heightAt(e - d, n), terrain.heightAt(e, n + d) - terrain.heightAt(e, n - d)) / (2 * d);
    const slope = 1 - smooth01((tan - 0.55) / 0.2);
    if (slope <= 0) return 0;
    const s = share(near, e, n);
    let v = c === 10 ? 0.34 + 0.66 * smooth01((s - 0.2) / 0.55) : s > 0 ? 0.05 + 0.32 * s : 0.022 * smooth01(share(wide, e, n) / 0.15) * hill(e, n);
    if (v <= 0) return 0;
    const cr = o.crest;
    if (cr && cr.r > 0) {
      const bx = cr.b[0] - cr.a[0];
      const by = cr.b[1] - cr.a[1];
      const h = Math.min(1, Math.max(0, ((e - cr.a[0]) * bx + (n - cr.a[1]) * by) / Math.max(1, bx * bx + by * by)));
      v *= smooth01((Math.hypot(e - cr.a[0] - bx * h, n - cr.a[1] - by * h) - cr.r * 0.8) / (cr.r * 0.9));
    }
    if (toTrail) v *= smooth01((toTrail(e, n) - 4) / 5);
    // closed within 120 m of the hill, a tenth of that past 640 m (cores and single trees over the ground's painted
    // crowns): a tree is never fewer than 24 blades, and a closed stand to the reach is more trees than a frame affords
    // (inside the hill cut's true circle the stand is closed throughout: it is all the trees there are)
    const thin = o.zone ? 1 : 1 - 0.9 * smooth01((far - 120) / 520);
    return v * slope * thin * (1 - smooth01((far - o.reach * 0.9) / (o.reach * 0.1)));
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
 * The chance a tree at (east, north) is an aspen: in the hollows and along the drainage lines (ground lower than
 * the mean of the ground 45 m round it), a few anywhere; conifers elsewhere. Kept on a 12 m grid.
 */
export function aspenShare(terrain: Terrain): (east: number, north: number) => number {
  const G = 12;
  const cache = new Map<number, number>();
  return (e, n) => {
    const i = Math.floor(e / G);
    const j = Math.floor(n / G);
    const key = (i + 32768) * 65536 + (j + 32768);
    let v = cache.get(key);
    if (v === undefined) {
      const ce = (i + 0.5) * G;
      const cn = (j + 0.5) * G;
      let mean = 0;
      for (let k = 0; k < 8; k++) mean += terrain.heightAt(ce + Math.sin((k * Math.PI) / 4) * 45, cn + Math.cos((k * Math.PI) / 4) * 45) / 8;
      v = 0.03 + 0.85 * smooth01((mean - terrain.heightAt(ce, cn) - 1.2) / 3.5);
      cache.set(key, v);
    }
    return v;
  };
}

export interface TreeMount {
  trees: Trees;
  update: (dt: number, t: number, camera: Camera, bufferHeightPx?: number) => void;
  dispose: () => void;
}

/**
 * The trees on the island, within `reach` metres of `at` (the hill where he stood). `sunShare`: per channel, the
 * share of the light on open ground that is the sun's own. It is CAPPED at a half here and the foot's own darkening
 * eased: a tree's shade multiplies the ground under it, the shades of a closed stand lie four and five deep, and at
 * the true share its floor goes black. `dress`: given each lit material once (the island's air and cast shadow).
 */
export function mountTrees(parent: Object3D, terrain: Terrain, cut: Cut, o: { at: [number, number]; reach: number; sun: [number, number, number]; sunShare: [number, number, number]; crest?: { a: [number, number]; b: [number, number]; r: number }; trail?: Trail; triangles?: number; dress?: (m: Material) => void; zone?: Zone }): TreeMount {
  const r: Rect = cut.rect;
  const wind = record.wind.at_1545;
  const trees = createTrees({
    heightAt: (e, n) => terrain.heightAt(e, n),
    density: ((d, z) => (e: number, n: number) => d(e, n) * z(e, n))(treeDensity(terrain, o), inZone(o.zone)),
    kind: aspenShare(terrain),
    wind: { speed: wind.speed_ms, fromDeg: wind.from_deg },
    sun: o.sun,
    bounds: zoneBounds(o.zone, [Math.max(r.west + 20, o.at[0] - o.reach), Math.max(r.south + 20, o.at[1] - o.reach), Math.min(r.east - 20, o.at[0] + o.reach), Math.min(r.north - 20, o.at[1] + o.reach)]),
    triangles: o.triangles,
  });
  trees.uniforms.sunShare.value.set(Math.min(0.5, o.sunShare[0]), Math.min(0.5, o.sunShare[1]), Math.min(0.5, o.sunShare[2]));
  trees.uniforms.underCrown.value = 0.78;
  trees.object.rotation.y = -Math.PI / 2;
  trees.object.position.set(-cut.n0, 0, -cut.e0);
  trees.object.updateMatrixWorld(true);
  trees.object.name = 'wyoming trees';
  parent.add(trees.object);
  let disposed = false;
  void trees.ready.then(() => {
    if (disposed || !o.dress) return;
    const seen = new Set<Material>();
    for (const child of trees.object.children) {
      const m = (child as Mesh).material as Material;
      if (!m || m.transparent || seen.has(m)) continue;
      seen.add(m);
      o.dress(m);
    }
  });
  return {
    trees,
    update: (dt, t, camera, bufferHeightPx) => trees.update(dt, t, camera, bufferHeightPx),
    dispose: () => {
      disposed = true;
      parent.remove(trees.object);
      trees.dispose();
    },
  };
}
