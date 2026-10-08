// Where the scrub stands. The cover photograph is of a LONE tree: an open snow field with a few dead twigs in
// it, and scrub and dark pines only at its far edge. So nothing taller than a twig stands within sixteen metres
// of the pine; the birch gathers at the far edge of the field (the slab's back and right edges, or in the fells
// cut the edge of the true-scale ground) in a few clumps joined by a thin broken line; the pines stand together
// at the back right, where the photograph has them; a very few saplings stand between. Seeded: the same field
// every time. Pure: no three, no DOM.
import { mulberry } from './tree-grow';
import { ray } from './tree-trace';

/** What the layout reads of the ground (terrain.ts gives all of it). */
export interface Land {
  size: number;
  n: number;
  /** RGBA8 per cell; G is the squeeze scale (above 230 the ground is at true scale) */
  meta: Uint8Array;
  doc: { cut: string; vantage: { x: number; z: number } };
  heightAt(x: number, z: number): number;
  shoreAt(x: number, z: number): number;
}

export interface Plant { x: number; z: number; H: number; seed: number; turn: number }
export interface Stand {
  pines: Plant[];
  birches: Plant[];
  /** dead twigs through the snow; `kind` 0 to 2, tallest first */
  sprigs: { x: number; z: number; kind: number; turn: number; size: number }[];
  fallen: { x: number; z: number } | null;
}

/** Nothing taller than a twig stands nearer the pine than this, metres. */
const CLEAR = 16;
/** The pines: bearing from the lone pine (degrees; 0 straight back, 90 to the right), metres in from the field's edge, height. */
const PINES: [number, number, number][] = [[30, 3.4, 5.2], [41, 4.8, 6.9], [50, 2.8, 5.9], [63, 4.4, 6.4], [78, 3.0, 4.8]];
/** The birch clumps: bearing, half-spread in degrees, how deep in from the edge, how many, the tallest. */
const CLUMPS: [number, number, number, number, number][] = [
  [-45, 9, 5.5, 9, 3.4],
  [-23, 6, 3.5, 6, 2.5],
  [8, 7, 4.5, 7, 3.0],
  [45, 14, 7.5, 9, 2.2],
  [88, 8, 4.5, 7, 2.9],
];
/** The thin line between the clumps runs from this bearing to this. */
const LINE: [number, number] = [-66, 110];
/** Saplings out in the field: bearing, metres from the pine. */
const STRAGGLERS: [number, number][] = [[-76, 19], [-24, 18.5], [22, 17.4], [70, 17], [106, 18.5]];
/** Twigs the photograph shows standing in the foreground snow, its sapling, and its fallen branch: pixels of the 3200 px rendition. */
const PHOTO_SPRIGS: [number, number][] = [[430, 1790], [492, 1772], [588, 1748], [58, 1792], [1490, 1742], [1700, 1905], [1808, 1930], [1560, 1962], [2140, 1950], [2420, 1990]];
const PHOTO_SAPLING: { foot: [number, number]; top: [number, number] } = { foot: [959, 1748], top: [957, 1632] };
const PHOTO_FALLEN: [number, number] = [2790, 2010];

/** `thin` 1 is everything; 0.5 leaves out half the twigs scattered in the snow (every plant keeps its place). */
export function layOut(land: Land, thin = 1): Stand {
  const half = land.size / 2;
  const cell = land.size / (land.n - 1);
  const fells = land.doc.cut === 'fells';
  const { x: vx, z: vz } = land.doc.vantage;
  const vy = land.heightAt(vx, vz);
  const r = mulberry(68354);

  /** the ground is at true scale here (the fells cut squeezes its rim; the shore cut is true throughout) */
  const trueAt = (x: number, z: number) => {
    if (!fells) return true;
    const c = Math.min(land.n - 1, Math.max(0, Math.round((x + half) / cell)));
    const rw = Math.min(land.n - 1, Math.max(0, Math.round((z + half) / cell)));
    return land.meta[(rw * land.n + c) * 4 + 1] > 230;
  };
  /** part of the field: inside the slab by a metre, on true-scale ground */
  const field = (x: number, z: number) => Math.abs(x) < half - 1 && Math.abs(z) < half - 1 && trueAt(x, z);

  // ---- how far each point is in from the field's edge (the shore is not an edge: the field runs down to the ice) ----
  const STEP = 0.5;
  const N = Math.round(land.size / STEP) + 1;
  const far = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) far[j * N + i] = field(-half + i * STEP, -half + j * STEP) ? 1e3 : 0;
  const relax = (i: number, j: number, di: number, dj: number, w: number) => {
    const a = i + di, b = j + dj;
    if (a < 0 || b < 0 || a >= N || b >= N) return;
    const v = far[b * N + a] + w;
    if (v < far[j * N + i]) far[j * N + i] = v;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { relax(i, j, -1, 0, 1); relax(i, j, 0, -1, 1); relax(i, j, -1, -1, 1.414); relax(i, j, 1, -1, 1.414); }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { relax(i, j, 1, 0, 1); relax(i, j, 0, 1, 1); relax(i, j, 1, 1, 1.414); relax(i, j, -1, 1, 1.414); }
  const inFrom = (x: number, z: number) => {
    const i = Math.min(N - 1, Math.max(0, Math.round((x + half) / STEP))), j = Math.min(N - 1, Math.max(0, Math.round((z + half) / STEP)));
    return far[j * N + i] * STEP;
  };
  /** a plant can stand here: on land back from the shore, in the field, its reach inside the edge */
  const stands = (x: number, z: number, reach: number) => field(x, z) && land.shoreAt(x, z) > 2.5 && inFrom(x, z) >= (fells ? 0.3 : Math.max(0.3, reach - 0.3));
  const fromPine = (x: number, z: number) => Math.hypot(x - vx, z - vz);

  /** The point on a bearing from the pine that lies `deep` metres in from the field's edge (never nearer the pine than the open ground). */
  const onEdge = (bearing: number, deepShore: number): [number, number] | null => {
    // in the fells cut the field is small: everything stands at its very edge
    const deep = fells ? 0.4 + deepShore * 0.3 : deepShore;
    const b = (bearing * Math.PI) / 180;
    const dx = Math.sin(b), dz = -Math.cos(b);
    let s = CLEAR;
    if (!field(vx + dx * s, vz + dz * s)) return null;
    while (field(vx + dx * (s + 0.25), vz + dz * (s + 0.25))) s += 0.25;
    while (s > CLEAR && inFrom(vx + dx * s, vz + dz * s) < deep) s -= 0.25;
    return [vx + dx * s, vz + dz * s];
  };

  // ---- the pines ----
  const pines: Plant[] = [];
  PINES.forEach(([bearing, deep, H], i) => {
    const at = onEdge(bearing, deep);
    if (!at || !stands(at[0], at[1], 0.6) || fromPine(at[0], at[1]) < CLEAR - 0.1) return;
    if (pines.some((p) => Math.hypot(p.x - at[0], p.z - at[1]) < 2.8)) return;
    pines.push({ x: at[0], z: at[1], H, seed: 1101 + i * 37, turn: 0 });
  });

  // ---- the birch ----
  const birches: Plant[] = [];
  const birch = (x: number, z: number, H: number): boolean => {
    if (!stands(x, z, H * 0.42) || fromPine(x, z) < CLEAR) return false;
    if (birches.some((p) => Math.hypot(p.x - x, p.z - z) < (p.H + H) * 0.27)) return false;
    if (pines.some((p) => Math.hypot(p.x - x, p.z - z) < 1.3)) return false;
    birches.push({ x, z, H, seed: 300 + birches.length * 17, turn: r() * 6.283 });
    return true;
  };
  for (const [bearing, spread, deep, count, tall] of CLUMPS) {
    let placed = 0;
    for (let tries = 0; tries < count * 12 && placed < count; tries++) {
      // gathered toward the clump's middle and toward the edge; tallest in its heart
      const off = r() + r() - 1;
      const d = 0.6 + deep * Math.pow(r(), 1.3);
      const H = Math.max(0.75, tall * (1 - 0.5 * Math.abs(off)) * (1 - 0.3 * (d / deep)) * (0.72 + 0.4 * r()));
      const at = onEdge(bearing + off * spread, d);
      if (at && birch(at[0], at[1], H)) placed++;
    }
  }
  for (let b = LINE[0]; b < LINE[1]; b += 3 + r() * 5) {
    const pick = r(), tall = r(), deep = r();
    if (CLUMPS.some(([c, spread]) => Math.abs(b - c) < spread * 0.8)) continue;
    if (pick > 0.6) continue;
    const at = onEdge(b, 0.7 + deep * 2.4);
    if (at) birch(at[0], at[1], 0.75 + tall * 0.95);
  }
  for (const [bearing, dist] of STRAGGLERS) {
    const b = ((bearing + (r() - 0.5) * 6) * Math.PI) / 180;
    const d = dist + (r() - 0.5) * 1.5;
    birch(vx + Math.sin(b) * d, vz - Math.cos(b) * d, 0.55 + r() * 0.45);
  }

  // ---- what the photograph shows in the foreground: its twigs, its one sapling, its fallen branch ----
  /** where a pixel of the photograph meets the ground, in the slab's frame, and how far off that is */
  const groundAt = (px: number, py: number): [number, number, number] | null => {
    const { from, dir } = ray(px, py);
    for (let t = 2; t < 45; t += 0.05) {
      const x = vx + from[0] + dir[0] * t, y = vy + from[1] + dir[1] * t, z = vz + from[2] + dir[2] * t;
      if (Math.abs(x) > half || Math.abs(z) > half) return null;
      if (y < land.heightAt(x, z)) return [x, z, t];
    }
    return null;
  };
  const cam: [number, number] = [vx - 3.4, vz + 9.2];
  const sprigs: Stand['sprigs'] = [];
  const sprig = (x: number, z: number, kind: number, size: number) => {
    if (!stands(x, z, 0.3) || fromPine(x, z) < 1.3 || Math.hypot(x - cam[0], z - cam[1]) < 3.5) return;
    sprigs.push({ x, z, kind, turn: r() * 6.283, size });
  };
  for (const [px, py] of PHOTO_SPRIGS) {
    const g = groundAt(px, py);
    if (!g) continue;
    sprig(g[0], g[1], Math.floor(r() * 3), 0.8 + r() * 0.6);
    sprig(g[0] + (r() - 0.5) * 0.5, g[1] + (r() - 0.5) * 0.5, Math.floor(r() * 3), 0.8 + r() * 0.6);
  }
  {
    // the sapling stands where the photograph has it, as tall as the photograph has it (it is the one plant in the open)
    const g = groundAt(PHOTO_SAPLING.foot[0], PHOTO_SAPLING.foot[1]);
    if (g && stands(g[0], g[1], 0.4)) {
      const slope = (d: number[]) => d[1] / Math.hypot(d[0], d[2]);
      const flat = Math.hypot(g[0] - cam[0], g[1] - cam[1]);
      const H = (slope(ray(PHOTO_SAPLING.top[0], PHOTO_SAPLING.top[1]).dir) - slope(ray(PHOTO_SAPLING.foot[0], PHOTO_SAPLING.foot[1]).dir)) * flat;
      birches.push({ x: g[0], z: g[1], H: Math.min(1.5, Math.max(0.5, H)), seed: 911, turn: 1.1 });
    }
  }
  // a few more, a hand's breadth high: most in the open ground round the pine, as the photograph has them
  for (let i = 0; i < Math.round(16 * thin); i++) {
    const near = r() < 0.6;
    const a = r() * 6.283, d = 1.8 + r() * r() * 13;
    const size = 0.55 + r() * 0.5;
    sprig(near ? vx + Math.cos(a) * d : (r() * 2 - 1) * half, near ? vz + Math.sin(a) * d : (r() * 2 - 1) * half, 2, size);
  }
  const f = groundAt(PHOTO_FALLEN[0], PHOTO_FALLEN[1]);
  const fallen = f && stands(f[0], f[1], 1.2) ? { x: f[0], z: f[1] } : null;

  return { pines, birches, sprigs, fallen };
}
