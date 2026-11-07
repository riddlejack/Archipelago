// Where the scrub stands. The cover photograph is of a LONE tree: an open snow field with a few dead twigs in
// it, and scrub and dark pines only at its far edge. So nothing taller than a twig stands within sixteen metres
// of the pine; the birch gathers at the far edge of the field (the slab's back and right edges, or in the fells
// cut the edge of the true-scale ground) in a few clumps joined by a thin broken line; the pines stand together
// at the back right, each traced off the photograph (STAND), from seventeen metres back to the rim; a very few
// saplings stand between. Seeded: the same field every time. Pure: no three, no DOM.
import { mulberry, splay, type Tube } from './tree-grow';
import { pineAt, project, ray, unproject, type V3 } from './tree-trace';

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

export interface Plant { x: number; z: number; H: number; seed: number; turn: number; /** wind-shorn scrub (tree-scots.ts) */ scrub?: boolean }
export interface Stand {
  pines: Plant[];
  birches: Plant[];
  /** dead twigs through the snow; `kind` 0 to 2, tallest first */
  sprigs: { x: number; z: number; kind: number; turn: number; size: number }[];
}

/** Nothing taller than a twig stands nearer the pine than this, metres (but the stand: STAND_NEAR). */
const CLEAR = 16;
/**
 * The stand of Scots pines at the back right, traced off the cover's pixels (3200 px rendition): a trunk's foot
 * [px, py] where it meets the snow, and the py of its crown's top. His ground runs flat back to the stand; ours
 * rises to the slab's back rim, so his feet (about y 1600) would meet our snow only 11 m behind the lone pine. Each
 * tree is held at least STAND_NEAR from the lone pine instead and pushed back by how high his frame has its foot
 * (STAND_DEPTH metres from his lowest feet to the back rim): the front row's feet show a few pixels high, the
 * back row's go behind the rise, and every top is where his is. The last seven are not in his frame: three carry
 * the stand on past its right edge, four fill its back.
 */
const STAND: [number, number, number][] = [
  // the front, right of the lone pine's crown
  [2530, 1600, 1400], [2570, 1600, 1385], [2594, 1600, 1388], [2610, 1575, 1420], [2662, 1610, 1392], [2691, 1605, 1402],
  [2733, 1605, 1332], [2750, 1585, 1360], [2827, 1610, 1350], [2836, 1585, 1368], [2870, 1605, 1346], [2930, 1595, 1385],
  [2955, 1565, 1400], [3053, 1605, 1299], [3100, 1575, 1372], [3146, 1575, 1380], [3197, 1595, 1373],
  // behind the lone pine (his crown and dead limb cover most of them), smaller toward the left
  [2164, 1605, 1445], [2225, 1605, 1430], [2262, 1602, 1400], [2320, 1605, 1425], [2370, 1600, 1395], [2410, 1604, 1415],
  [2459, 1600, 1420], [2509, 1600, 1402], [2005, 1608, 1440], [2060, 1606, 1460], [2113, 1608, 1450],
  // past his right edge, and the back
  [3300, 1600, 1360], [3420, 1590, 1380], [3550, 1600, 1350],
  [2650, 1565, 1405], [2800, 1565, 1385], [2990, 1565, 1335], [3250, 1565, 1390],
];
const STAND_NEAR = 17;
const STAND_DEPTH = 9;
/**
 * The band of low forest along his left horizon: in his frame a black belt from about y 1545 (its ragged top) down
 * to the snow at about y 1615, from the left edge to behind the lone pine (x 1880), under the fell. On the slab it
 * is low scrub pine and birch in a belt BAND_DEEP metres deep before the back left rim: a plant every BAND_STEP px or
 * so of his columns, as tall as puts its top in BAND_TOP. The pines give it its dark (a belt of bare birch is
 * see-through at 30 m), the birch its broken top.
 */
const BAND_X: [number, number] = [-80, 1880];
const BAND_STEP = 20;
const BAND_NEAR = 16.5;
/** how deep the belt is in front of the rim, metres */
const BAND_DEEP = 6;
const BAND_TOP: [number, number] = [1522, 1562];
/** The birch clumps: bearing, half-spread in degrees, how deep in from the edge, how many, the tallest. */
const CLUMPS: [number, number, number, number, number][] = [
  [-45, 6, 5, 8, 2.9],
  [-23, 6, 3.5, 6, 2.0],
  [8, 7, 4.5, 7, 3.0],
  [45, 14, 7.5, 9, 2.2],
  [88, 8, 4.5, 7, 2.9],
];
/** The thin line between the clumps runs from this bearing to this. */
const LINE: [number, number] = [-66, 110];
/** Saplings out in the field: bearing, metres from the pine. */
const STRAGGLERS: [number, number][] = [[-76, 19], [-24, 18.5], [22, 17.4], [70, 17], [106, 18.5]];
/** Twigs the photograph shows standing in the foreground snow, and its sapling: pixels of the 3200 px rendition. */
const PHOTO_SPRIGS: [number, number][] = [[430, 1790], [492, 1772], [588, 1748], [58, 1792], [1490, 1742], [1700, 1905], [1808, 1930], [1560, 1962], [2140, 1950], [2420, 1990]];
const PHOTO_SAPLING: { foot: [number, number]; top: [number, number] } = { foot: [959, 1748], top: [957, 1632] };

/** `thin` 1 is everything; 0.5 leaves out half the twigs scattered in the snow (every plant keeps its place). */
export function layOut(land: Land, thin = 1): Stand {
  const half = land.size / 2;
  const cell = land.size / (land.n - 1);
  const fells = land.doc.cut === 'fells';
  const { x: vx, z: vz } = pineAt(land.doc.vantage);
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

  // ---- the pines: where his frame has them (STAND) ----
  const pines: Plant[] = [];
  // (on a native cut larger than the 66 m one, cut about the same centre, the field's far edge is further back: the
  // stand keeps to that edge, its rows spread in proportion and each grows to keep its top where his is; the grown
  // cuts, 640 m and more, lay their stand on the 66 m inset as before)
  const spread = !fells && land.size <= 120 ? Math.max(1, land.size / 66) : 1;
  STAND.forEach(([fx, fy, ty], i) => {
    const { from, dir } = ray(fx, fy);
    const hl = Math.hypot(dir[0], dir[2]);
    const hx = dir[0] / hl, hz = dir[2] / hl;
    const want0 = (STAND_NEAR + Math.min(1, Math.max(0, (1608 - fy) / 40)) * STAND_DEPTH) * spread + (r() - 0.35) * 1.8;
    // out along his line of sight (level) until it is that far from the lone pine, or the field runs out; a step
    // further back where another trunk already stands
    let x = 0, z = 0, ok = false;
    for (let push = 0; push < 4 && !ok; push++) {
      const want = want0 + push * 1.4;
      let t = 4;
      x = vx + from[0] + hx * t; z = vz + from[2] + hz * t;
      while (t < 60 * spread) {
        const nx = vx + from[0] + hx * (t + 0.1), nz = vz + from[2] + hz * (t + 0.1);
        if (!field(nx, nz) || inFrom(nx, nz) < 0.9) break;
        t += 0.1; x = nx; z = nz;
        if (fromPine(x, z) >= want) break;
      }
      ok = stands(x, z, 0.6) && !pines.some((p) => Math.hypot(p.x - x, p.z - z) < 0.9);
    }
    if (!ok) return;
    // as tall as puts its top where his is (growScots: the leader's shoots stand at about 0.95 H + 0.09)
    const gy = land.heightAt(x, z) - vy;
    let lo = 1.2, hi = 12;
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      if (project([x - vx, gy + mid, z - vz])[1] > ty) lo = mid; else hi = mid;
    }
    const H = Math.max(2, ((lo + hi) / 2 - 0.09) / 0.95);
    pines.push({ x, z, H, seed: 1101 + i * 37, turn: 0 });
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

  // ---- the band of low forest at the back left (BAND) ----
  {
    /** the field's rim along his level line of sight through column px: the eye, the level direction, how far */
    const rimAt = (px: number) => {
      const { from, dir } = ray(px, 1600);
      const hl = Math.hypot(dir[0], dir[2]);
      const o: [number, number] = [vx + from[0], vz + from[2]], d: [number, number] = [dir[0] / hl, dir[2] / hl];
      let t = 6;
      while (t < 60 && field(o[0] + d[0] * (t + 0.1), o[1] + d[1] * (t + 0.1)) && inFrom(o[0] + d[0] * (t + 0.1), o[1] + d[1] * (t + 0.1)) >= 0.6) t += 0.1;
      return { o, d, t };
    };
    const tall = (x: number, z: number, ty: number, tipAt: (h: number) => number) => {
      const gy = land.heightAt(x, z) - vy;
      let lo = 0.3, hi = 6;
      for (let k = 0; k < 30; k++) {
        const mid = (lo + hi) / 2;
        if (project([x - vx, gy + tipAt(mid), z - vz])[1] > ty) lo = mid; else hi = mid;
      }
      return (lo + hi) / 2;
    };
    let n = 0;
    for (let px = BAND_X[0]; px < BAND_X[1]; px += BAND_STEP * (0.6 + 0.8 * r())) {
      const ty = BAND_TOP[0] + r() * (BAND_TOP[1] - BAND_TOP[0]);
      // in a belt the last few metres before the rim, no nearer the lone pine than BAND_NEAR (our ground rises to the
      // rim, so his band's foot, about y 1615, would fall on open snow only 10 m behind the pine)
      const rim = rimAt(px);
      let t = rim.t - BAND_DEEP * r() * r();
      let x = rim.o[0] + rim.d[0] * t, z = rim.o[1] + rim.d[1] * t;
      while (fromPine(x, z) < BAND_NEAR && t < rim.t) { t += 0.1; x = rim.o[0] + rim.d[0] * t; z = rim.o[1] + rim.d[1] * t; }
      if (r() < 0.62) {
        if (!stands(x, z, 0.4) || pines.some((p) => Math.hypot(p.x - x, p.z - z) < 0.5)) continue;
        // (growScots: its top shoots at about 0.95 H + 0.09)
        const H = Math.min(2.4, Math.max(0.9, tall(x, z, ty, (h) => 0.95 * h + 0.09)));
        pines.push({ x, z, H, seed: 5101 + n++ * 31, turn: 0, scrub: true });
      } else {
        // (a birch's top is a few twigs: its crown's mass stands about a fifth lower)
        birch(x, z, Math.min(3, Math.max(1, tall(x, z, ty, (h) => h * 0.82))));
      }
    }
  }

  // ---- what the photograph shows in the foreground: its twigs and its one sapling (its dead shrub: shrubTubes) ----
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

  return { pines, birches, sprigs };
}

/**
 * The dead shrub at the cover's lower right (a wind-bent dwarf birch, long dead, its stems leaning up and left from
 * one root, two branches lying out to the right with twigs standing up from them), traced as the hero is: each knot a
 * pixel of the 3200 px rendition [px, py], metres nearer the camera than SHRUB_DEPTH (its root's depth, where his
 * pixel meets our snow 6.2 m from his eye), and a radius measured across the stem.
 */
const SHRUB_DEPTH = 4.43;
const SHRUB: [number, number, number, number][][] = [
  // the two stems from the root, up and left to the fan of twigs
  [[2804, 2072, 0.02, 0.012], [2802, 2050, 0, 0.011], [2780, 2000, -0.03, 0.009], [2745, 1960, -0.06, 0.008], [2715, 1920, -0.09, 0.007], [2695, 1885, -0.12, 0.006], [2680, 1850, -0.15, 0.005], [2668, 1820, -0.17, 0.004], [2652, 1800, -0.19, 0.003], [2632, 1785, -0.21, 0.0018]],
  [[2794, 2070, 0.05, 0.012], [2792, 2048, 0.04, 0.012], [2760, 1975, 0, 0.009], [2725, 1935, -0.03, 0.007], [2700, 1905, -0.06, 0.006], [2686, 1870, -0.08, 0.004], [2678, 1840, -0.1, 0.0025]],
  // the twigs off them, to the left
  [[2730, 1950, -0.04, 0.004], [2690, 1925, -0.06, 0.003], [2660, 1905, -0.08, 0.0025], [2640, 1890, -0.1, 0.0016]],
  [[2712, 1942, -0.05, 0.004], [2675, 1935, -0.08, 0.003], [2645, 1928, -0.1, 0.0022], [2636, 1912, -0.12, 0.0015]],
  [[2752, 1972, -0.02, 0.004], [2715, 1965, -0.04, 0.003], [2680, 1960, -0.06, 0.0025], [2660, 1950, -0.08, 0.0016]],
  [[2768, 1945, -0.04, 0.004], [2774, 1922, -0.06, 0.003], [2772, 1903, -0.08, 0.0018]],
  // the two branches lying out to the right, and the twigs standing up from them
  [[2800, 2035, 0.02, 0.008], [2840, 2022, 0, 0.006], [2880, 2013, -0.03, 0.005], [2915, 2008, -0.05, 0.004], [2942, 2005, -0.07, 0.0025]],
  [[2796, 2012, 0, 0.007], [2830, 1997, -0.02, 0.005], [2862, 2000, -0.04, 0.004], [2905, 1995, -0.06, 0.0025]],
  [[2837, 1998, -0.02, 0.004], [2838, 1975, -0.03, 0.003], [2836, 1955, -0.04, 0.0018]],
  [[2880, 2008, -0.04, 0.004], [2881, 1990, -0.05, 0.003], [2879, 1972, -0.06, 0.0018]],
];

/** The dead shrub's stems and twigs, in the pine's frame (tree-trace.ts: origin at its foot on the snow), as birch-kind
 *  tubes. `groundY` is the snow's height there in the same frame: the two branches that lie out to the right lie on it. */
export function shrubTubes(groundY: (x: number, z: number) => number): Tube[] {
  const r = mulberry(5153);
  const tubes: Tube[] = [];
  /** where a pixel's ray meets the snow (a lying knot) */
  const onSnow = (px: number, py: number, rad: number): number[] => {
    const { from, dir } = ray(px, py);
    for (let t = 2; t < 12; t += 0.005) {
      const q = [from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t];
      if (q[1] < groundY(q[0], q[2]) + rad) return [q[0], q[1], q[2], rad];
    }
    return [...unproject(px, py, SHRUB_DEPTH), rad];
  };
  const lines = SHRUB.map((k, i) => k.map(([px, py, d, rad]) => (i === 6 || i === 7 ? onSnow(px, py, rad * 1.3) : [...unproject(px, py, SHRUB_DEPTH + d), rad * 1.3])));
  const jitter = (k: number[][], a: number, seedish: number) => k.map((q, i) => {
    const f = Math.min(1, i / 2);
    return [q[0] + a * f * Math.sin(i * 1.7 + seedish), q[1], q[2] + a * f * Math.cos(i * 1.3 + seedish * 2), q[3] * 0.75];
  });
  for (const [i, k] of lines.entries()) {
    tubes.push({ p: k.flat(), kind: 4, sway: [0, i < 2 ? 0.3 : 0.5], radial: i < 2 ? 5 : 3 });
    // the stems grow in a bundle from the root: two more beside each of the two traced
    if (i < 2) for (const sd of [1.1, 2.7]) tubes.push({ p: jitter(k, 0.035, sd + i).flat(), kind: 4, sway: [0, 0.35], radial: 4 });
  }
  // twigs, many and short, off every standing line's upper part, mostly on up and to the left as his are, a few forking again
  const stand = lines.filter((_, i) => i !== 6 && i !== 7);
  const twigOff = (from: V3, along: V3, L: number, rad: number, depth: number) => {
    const d = splay(along, 0.45 + r() * 0.7, r);
    const end: V3 = [from[0] + d[0] * L, from[1] + d[1] * L, from[2] + d[2] * L];
    const m: V3 = [from[0] + d[0] * L * 0.5, from[1] + d[1] * L * 0.5 - 0.006, from[2] + d[2] * L * 0.5];
    tubes.push({ p: [...from, rad, ...m, rad * 0.7, ...end, rad * 0.4], kind: 4, sway: [0.4, 0.7], radial: 3 });
    if (depth > 0 && r() < 0.6) twigOff(m, d, L * 0.55, rad * 0.6, depth - 1);
    if (depth > 0 && r() < 0.5) twigOff(end, d, L * 0.5, rad * 0.5, depth - 1);
  };
  for (const k of stand) {
    for (let i = 1; i < k.length - 1; i++) {
      const a: V3 = [k[i][0], k[i][1], k[i][2]], b: V3 = [k[i + 1][0], k[i + 1][1], k[i + 1][2]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
      const along: V3 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l + 0.15, (b[2] - a[2]) / l];
      const n = Math.round(2 + 4 * (i / k.length));
      for (let j = 0; j < n; j++) {
        const t = r();
        twigOff([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], along, 0.04 + r() * 0.14, Math.max(0.0012, k[i][3] * 0.35), 1);
      }
    }
  }
  return tubes;
}
