// The ground's drawn fields, made once on the CPU when the island mounts (no three here, so the checks can run
// them in node): the snow's fine relief as a tile, the island-wide wind forms, the lake's crack network as a
// distance field, and the ground's own forms read from its heights. Every relief field carries its own gradient, so one tap gives a normal.
//
// A relief field is RGBA8: R the height (0 to 1), G and B its gradient along the field's two axes (0.5 is flat;
// multiply the decoded -1..1 by `grad` for height units per axis unit), A a second, unrelated field.

export interface Relief {
  n: number;
  data: Uint8Array;
  /** decoded gradient * grad = d(height 0..1) / d(axis unit); the axis unit is the whole field's width */
  grad: number;
}

export interface Cracks {
  n: number;
  /** RG the vector to the nearest crack (decoded -1..1 times `near` metres, its length capped at `near`), B the
   * distance to it (0..1 times `far` metres), A that crack's weight (1 a main crack, toward 0 a hairline) */
  data: Uint8Array;
  near: number;
  far: number;
}

/**
 * The fields below that a mount asks for are baked offline for their exact arguments (bake.ts), and the cut's bake
 * hands them in here when it is loaded: a producer called with those arguments returns the baked field (the same
 * bytes) instead of making it. Without a bake (or with ?bake=off) every producer makes its field as before.
 */
const baked = new Map<string, unknown>();
export function useBaked(fields: Iterable<[string, unknown]>): void {
  baked.clear();
  for (const [k, v] of fields) baked.set(k, v);
}
/** a producer's arguments as the bake's key */
export const fieldKey = (name: string, args: unknown[]): string => `${name}(${args.map((a) => JSON.stringify(a)).join(',')})`;
/** the field handed in for these arguments, else made (tree-grow.ts's growHero takes the same way) */
export const bakedOr = <T>(key: string, make: () => T): T => (baked.get(key) as T | undefined) ?? make();

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 2D gradient noise on an integer lattice, hashed; `px`, `py` > 0 wrap the lattice (a tile), 0 leaves it open.
const GRAD = (() => {
  const g = new Float32Array(512);
  for (let i = 0; i < 256; i++) {
    const a = (i / 256) * Math.PI * 2 + 0.11;
    g[i * 2] = Math.cos(a);
    g[i * 2 + 1] = Math.sin(a);
  }
  return g;
})();

function lat(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) & 255;
}

export function noise(x: number, y: number, seed: number, px = 0, py = 0): number {
  const xf = Math.floor(x);
  const yf = Math.floor(y);
  const fx = x - xf;
  const fy = y - yf;
  let x0 = xf;
  let y0 = yf;
  let x1 = xf + 1;
  let y1 = yf + 1;
  if (px > 0) { x0 = ((x0 % px) + px) % px; x1 = ((x1 % px) + px) % px; }
  if (py > 0) { y0 = ((y0 % py) + py) % py; y1 = ((y1 % py) + py) % py; }
  const a = lat(x0, y0, seed) * 2;
  const b = lat(x1, y0, seed) * 2;
  const c = lat(x0, y1, seed) * 2;
  const d = lat(x1, y1, seed) * 2;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const na = GRAD[a] * fx + GRAD[a + 1] * fy;
  const nb = GRAD[b] * (fx - 1) + GRAD[b + 1] * fy;
  const nc = GRAD[c] * fx + GRAD[c + 1] * (fy - 1);
  const nd = GRAD[d] * (fx - 1) + GRAD[d + 1] * (fy - 1);
  return (na + (nb - na) * u + (nc + (nd - nc) * u - (na + (nb - na) * u)) * v) * 1.5;
}

/** Heights (any range) and a second field (0..1) into a relief: normalised, with central-difference gradients. */
function pack(n: number, h: Float32Array, extra: Float32Array, wrap: boolean): Relief {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < h.length; i++) { if (h[i] < lo) lo = h[i]; if (h[i] > hi) hi = h[i]; }
  const k = 1 / (hi - lo || 1);
  const gx = new Float32Array(n * n);
  const gy = new Float32Array(n * n);
  let gmax = 0;
  for (let j = 0; j < n; j++) {
    const jm = wrap ? (j + n - 1) % n : Math.max(0, j - 1);
    const jp = wrap ? (j + 1) % n : Math.min(n - 1, j + 1);
    for (let i = 0; i < n; i++) {
      const im = wrap ? (i + n - 1) % n : Math.max(0, i - 1);
      const ip = wrap ? (i + 1) % n : Math.min(n - 1, i + 1);
      const o = j * n + i;
      // per axis unit (the field's width): a texel is 1 / n of it
      gx[o] = ((h[j * n + ip] - h[j * n + im]) * k * n) / (ip - im === 2 || wrap ? 2 : 1);
      gy[o] = ((h[jp * n + i] - h[jm * n + i]) * k * n) / (jp - jm === 2 || wrap ? 2 : 1);
      const m = Math.max(Math.abs(gx[o]), Math.abs(gy[o]));
      if (m > gmax) gmax = m;
    }
  }
  // the rare steepest texels are clipped so the rest keep their precision
  const sorted = Float32Array.from({ length: 4096 }, (_, q) => {
    const o = Math.floor(((q + 0.5) / 4096) * n * n);
    return Math.max(Math.abs(gx[o]), Math.abs(gy[o]));
  }).sort();
  const grad = Math.min(gmax, sorted[Math.floor(4096 * 0.995)] * 1.6) || 1;
  const data = new Uint8Array(n * n * 4);
  for (let o = 0; o < n * n; o++) {
    data[o * 4] = Math.round((h[o] - lo) * k * 255);
    data[o * 4 + 1] = Math.round(Math.min(1, Math.max(0, 0.5 + (0.5 * gx[o]) / grad)) * 255);
    data[o * 4 + 2] = Math.round(Math.min(1, Math.max(0, 0.5 + (0.5 * gy[o]) / grad)) * 255);
    data[o * 4 + 3] = Math.round(Math.min(1, Math.max(0, extra[o])) * 255);
  }
  return { n, data, grad };
}

/**
 * The snow's fine relief, a tile (it wraps). Axis u runs down the wind.
 * 'a' wind-packed: ridges and grooves drawn out along the wind, small scarps across it.
 * 'b' powder: an even, soft grain with no direction.
 * A: an even speckle with no direction (the thresholds' grain, the ice's bubbles).
 */
export function snowTile(look: 'a' | 'b', n = 768, seed = 7): Relief {
  return bakedOr(fieldKey('snowTile', [look, n, seed]), () => snowTileLive(look, n, seed));
}
function snowTileLive(look: 'a' | 'b', n: number, seed: number): Relief {
  const h = new Float32Array(n * n);
  const e = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const v = j / n;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const o = j * n + i;
      if (look === 'a') {
        const w1 = noise(u * 3, v * 5, seed + 1, 3, 5);
        const w2 = noise(u * 7, v * 9, seed + 2, 7, 9);
        const vv = v + 0.012 * w1 + 0.004 * w2;
        // a packed surface is smooth and combed: fine grooves drawn straight down the wind over a low swell.
        // Nothing in it may stand out from the rest (a patch of ripples, a lone ridge): it would be seen again
        // at every repeat.
        const comb = 0.6 * noise(u * 2, vv * 53, seed + 3, 2, 53) + 0.3 * noise(u * 5, vv * 127, seed + 4, 5, 127) + 0.16 * noise(u * 11, vv * 263, seed + 5, 11, 263);
        const rip = noise(u * 43, v * 11, seed + 12, 43, 11);
        // small crust edges: a staircase cut from a field long down the wind, each tread flat, each riser sharp
        const f = 2.2 * noise(u * 2, vv * 8, seed + 6, 2, 8) + 0.9 * noise(u * 5, vv * 21, seed + 7, 5, 21) + u * 2;
        const fs = f - Math.floor(f);
        const stair = Math.floor(f) - 2 * u + (fs > 0.9 ? (fs - 0.9) / 0.1 : 0);
        const swell = noise(u * 5, v * 11, seed + 8, 5, 11) + 0.6 * noise(u * 11, v * 23, seed + 9, 11, 23);
        const grain = noise(u * 190, v * 190, seed + 10, 190, 190);
        h[o] = 0.32 * comb + 0.05 * rip + 0.13 * stair + 0.09 * swell + 0.035 * grain;
      } else {
        const p1 = noise(u * 9, v * 9, seed + 3, 9, 9);
        const p2 = noise(u * 23, v * 23, seed + 4, 23, 23);
        const p3 = noise(u * 57, v * 57, seed + 5, 57, 57);
        const p4 = noise(u * 131, v * 131, seed + 6, 131, 131);
        // pillows: rounded tops, soft creases between
        const b1 = Math.sqrt(p1 * p1 + 0.01);
        const b2 = Math.sqrt(p2 * p2 + 0.02);
        h[o] = 0.5 * b1 + 0.24 * b2 + 0.14 * (p3 * 0.5 + 0.5) + 0.07 * (p4 * 0.5 + 0.5);
      }
      const q = 0.5 * noise(u * 43, v * 43, seed + 11, 43, 43) + 0.33 * noise(u * 101, v * 101, seed + 12, 101, 101) + 0.22 * noise(u * 233, v * 233, seed + 13, 233, 233);
      e[o] = 0.5 + 0.62 * q;
    }
  }
  return pack(n, h, e, true);
}

/**
 * The near snow's relief, a tile (it wraps): what a standing eye sees within a few paces and no orbit resolves.
 * Lumps with no grain to them: bent so no two lie alike, a third longer down the wind (u) than across and no
 * more. Plates and scoured hollows are cut from it where it is drawn, at whatever size it is seen.
 * 'a' a wind crust: lumps at every size from a forearm to a finger, and a tooth.
 * 'b' powder: round pillows, no crease and nothing fine.
 * A: a second, slower lump field, unrelated: which lumps are crusted, where the sparkle gathers.
 */
export function crustTile(look: 'a' | 'b', n = 768, seed = 53): Relief {
  const h = new Float32Array(n * n);
  const e = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const v = j / n;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const o = j * n + i;
      const wx = noise(u * 3, v * 3, seed + 1, 3, 3) + 0.5 * noise(u * 7, v * 7, seed + 2, 7, 7);
      const wy = noise(u * 3, v * 3, seed + 3, 3, 3) + 0.5 * noise(u * 7, v * 7, seed + 4, 7, 7);
      const uu = u + 0.045 * wx;
      const vv = v + 0.045 * wy;
      if (look === 'a') {
        const l1 = noise(uu * 5, vv * 7, seed + 5, 5, 7);
        const l2 = noise(uu * 11, vv * 15, seed + 6, 11, 15);
        const l3 = noise(uu * 25, vv * 31, seed + 7, 25, 31);
        const l4 = noise(u * 61, v * 67, seed + 8, 61, 67);
        const g = noise(u * 149, v * 157, seed + 9, 149, 157);
        h[o] = 0.55 * l1 + 0.32 * l2 + 0.13 * l3 + 0.035 * l4 + 0.012 * g;
      } else {
        const l1 = noise(uu * 6, vv * 6, seed + 5, 6, 6);
        const l2 = noise(uu * 13, vv * 13, seed + 6, 13, 13);
        const l3 = noise(uu * 29, vv * 29, seed + 7, 29, 29);
        h[o] = 0.6 * l1 + 0.3 * l2 + 0.08 * l3;
      }
      e[o] = 0.5 + 0.6 * (0.6 * noise(uu * 4 + 0.5, vv * 5 + 0.5, seed + 10, 4, 5) + 0.4 * noise(uu * 9, vv * 11, seed + 11, 9, 11));
    }
  }
  return pack(n, h, e, true);
}

/**
 * The island-wide wind forms, one field over the whole slab (it does not repeat). Axes are the slab's x and z, less
 * `origin` (laid in the 60 m cut's frame: terrain.ts CutDoc.origin).
 * 'a': the field the sastrugi's scarps are cut from, long down the wind (windDeg, the angle of +x toward +z).
 * 'b': pillows.
 * A: a slow field with no direction, for breaking up anything that repeats.
 */
export function windField(look: 'a' | 'b', size: number, windDeg: number, n = 768, seed = 31, origin: [number, number] = [0, 0]): Relief {
  return bakedOr(fieldKey('windField', [look, size, windDeg, n, seed, origin]), () => windFieldLive(look, size, windDeg, n, seed, origin));
}
function windFieldLive(look: 'a' | 'b', size: number, windDeg: number, n: number, seed: number, origin: [number, number]): Relief {
  const h = new Float32Array(n * n);
  const e = new Float32Array(n * n);
  const cw = Math.cos((windDeg * Math.PI) / 180);
  const sw = Math.sin((windDeg * Math.PI) / 180);
  for (let j = 0; j < n; j++) {
    const z = (j / (n - 1) - 0.5) * size - origin[1];
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1) - 0.5) * size - origin[0];
      const o = j * n + i;
      const wx = noise(x / 11 + 40, z / 11 + 7, seed + 1);
      const wz = noise(x / 11 - 9, z / 11 + 60, seed + 2);
      const a = x * cw + z * sw + 1.6 * wx;
      const c = -x * sw + z * cw + 1.6 * wz;
      if (look === 'a') {
        h[o] = 0.55 * noise(a / 3.4, c / 0.62, seed + 3) + 0.3 * noise(a / 1.5, c / 0.3, seed + 4) + 0.45 * noise(a / 8.5, c / 1.9, seed + 5);
      } else {
        const p1 = noise(x / 2.3 + 0.3 * wx, z / 2.3 + 0.3 * wz, seed + 3);
        const p2 = noise(x / 0.95, z / 0.95, seed + 4);
        const p3 = noise(a / 6.5, c / 2.6, seed + 5);
        h[o] = 0.62 * Math.sqrt(p1 * p1 + 0.012) + 0.2 * Math.sqrt(p2 * p2 + 0.03) + 0.2 * p3;
      }
      e[o] = 0.5 + 0.5 * noise(x / 6.3 + 3, z / 6.3 + 11, seed + 9) + 0.25 * noise(x / 2.1, z / 2.1, seed + 10);
    }
  }
  return pack(n, h, e, false);
}


/**
 * The lake's cracks as planes through the ice, for ice.ts to draw in depth: the segments, an index of them by
 * cell, and a distance field of their traces for the far view (where a pixel is wider than a crack's detail).
 * Each crack is a plane with its own lean (its dip, 56 to 86 degrees) and its own depth: the main ones mostly
 * go through the ice, the lesser ones stop partway, and every crack shallows toward a free end.
 */
export interface CrackNet {
  /** SEG floats a segment: ax, az, bx, bz (metres); k, how far its plane leans sideways for each metre down,
   *  toward the segment's left normal (-dz, dx) / length (negative: to its right); da, db, its depth at a and b
   *  (metres; ICE_M is through the ice); w, its weight at a and at b packed as round(wa * 1023) + round(wb * 1023) * 1024
   *  (1 a main crack, toward 0 a hairline) */
  seg: Float32Array;
  count: number;
  /** G x G cells of `cell` metres from (-size / 2, -size / 2), row-major along x, K segment ids a cell (-1 none):
   *  every segment whose plane, from the surface to its depth, passes within `margin` of the cell */
  ids: Float32Array;
  G: number;
  cell: number;
  K: number;
  margin: number;
  /** cells that held more than K (their shallowest left out) */
  overflow: number;
  field: Cracks;
  /** where main cracks meet and the stars' points, where the ice is crushed: 4 floats each (x, z, radius m, size
   *  0..1); listed in the index after the segments, as ids count + j, ahead of any segment in their cells */
  centres: Float32Array;
  nCentres: number;
}
/** floats a segment, and the ice's thickness (metres) */
export const SEG = 8;
export const ICE_M = 0.8;
/**
 * A segment's depth at an end and its mitre there, in one float: whole millimetres of depth, and in the fraction
 * the mitre's share along the segment (how far the sheet's end moves along it for a metre sideways at depth),
 * -1.9..1.9 as 0.025..0.975; FREE (a free end, where the sheet stops square and is let fade) as 0.99.
 */
export const FREE = 1.96;
export const packDepth = (d: number, m: number): number => Math.round(d * 1000) + Math.min(0.99, m * 0.25 + 0.5);
export const depthOf = (v: number): number => Math.floor(v) / 1000;

/** A run of the network (one grow() call): its class (0 long, 1 between them, 2 lesser, 3 a star's ray, 4
 *  hairline), the run it left (-1 none), the family it shares its plane with (a long crack grows both ways from one
 *  point), which way along the family's line it runs, its segments [first, end), and, if it stopped only because
 *  it left the slab, how it stood then (net-grow.ts grows it on past the edge). */
export interface NetRun { cls: number; parent: number; fam: number; dir: number; first: number; end: number; tip?: NetTip }
export interface NetTip { x: number; z: number; ang: number; bend: number; len: number; maxLen: number; w: number; wander: number }
export interface NetSeg { ax: number; az: number; bx: number; bz: number; wa: number; wb: number; c: number }
export interface Grower {
  segs: NetSeg[];
  runs: NetRun[];
  /** [x, z, the run that ended or left, the run it met] */
  junctions: number[][];
  /** the draws (net-grow.ts hands a continuation its own) */
  rand: () => number;
  /** grow one way from a point, laying segments, until it meets a crack laid before `own`, the slab's edge (or
   *  `stop`), or its length; from a tip, on from where a run stood (no first free step, its bend kept) */
  grow(x: number, z: number, ang: number, maxLen: number, w: number, wander: number, own: number, cls: number, parent: number, fam?: number, dir?: number, tip?: NetTip): void;
  /** lay another grower's segments, runs and junctions as they are, moved by dx, dz (net-grow.ts: the inset's) */
  adopt(o: Pick<Grower, 'segs' | 'runs' | 'junctions'>, dx: number, dz: number): void;
}
/**
 * The network's grower: crackNetLive's growth, with hit() over a grid of 1 m cells (each lists the segments whose
 * box meets it) instead of every segment laid. The answer is the brute force's to the bit: a crossing lies in a cell
 * both boxes meet, and among equal fractions the earliest segment wins, as the brute force's ascending scan has it.
 * half: the slab's half-width the runs stop past; stop: where else they stop (net-grow.ts: the land).
 */
export function grower(rand: () => number, half: number, stop?: (x: number, z: number) => boolean): Grower {
  const segs: NetSeg[] = [];
  const runs: NetRun[] = [];
  const junctions: number[][] = [];
  const STEP = 0.4;
  const C = 1;
  const lo = -half - 2;
  const GN = Math.ceil((2 * half + 4) / C) + 1;
  const cells: (number[] | undefined)[] = new Array(GN * GN);
  const ci = (v: number): number => Math.min(GN - 1, Math.max(0, Math.floor((v - lo) / C)));
  const add = (k: number): void => {
    const s = segs[k];
    const i0 = ci(Math.min(s.ax, s.bx)), i1 = ci(Math.max(s.ax, s.bx)), j0 = ci(Math.min(s.az, s.bz)), j1 = ci(Math.max(s.az, s.bz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) (cells[j * GN + i] ??= []).push(k);
  };
  let hitRun = -1;
  const hit = (ax: number, az: number, bx: number, bz: number, skipFrom: number): number => {
    // the nearest crossing of a to b with a crack laid before skipFrom, as a fraction of a to b; 2 if none
    let best = 2;
    let bestK = -1;
    hitRun = -1;
    const rx = bx - ax;
    const rz = bz - az;
    const i0 = ci(Math.min(ax, bx)), i1 = ci(Math.max(ax, bx)), j0 = ci(Math.min(az, bz)), j1 = ci(Math.max(az, bz));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const l = cells[j * GN + i];
        if (!l) continue;
        for (let q = 0; q < l.length; q++) {
          const k = l[q];
          if (k >= skipFrom) break;
          const s = segs[k];
          const sx = s.bx - s.ax;
          const sz = s.bz - s.az;
          const den = rx * sz - rz * sx;
          if (Math.abs(den) < 1e-9) continue;
          const qx = s.ax - ax;
          const qz = s.az - az;
          const t = (qx * sz - qz * sx) / den;
          const u = (qx * rz - qz * rx) / den;
          if (t > 1e-4 && t <= 1 && u >= 0 && u <= 1 && (t < best || (t === best && k < bestK))) {
            best = t;
            bestK = k;
            hitRun = s.c;
          }
        }
      }
    }
    return best;
  };
  const push = (s: NetSeg): void => {
    segs.push(s);
    add(segs.length - 1);
  };
  const g: Grower = {
    segs, runs, junctions, rand,
    grow(x, z, ang, maxLen, w, wander, own, cls, parent, fam = -1, dir = 1, tip?: NetTip): void {
      const rand = g.rand;
      const c = runs.length;
      runs.push({ cls, parent, fam: fam < 0 ? c : fam, dir, first: segs.length, end: segs.length });
      let len = tip ? tip.len : 0;
      let first = !tip;
      // every crack bends one way a little along its whole length, and wavers
      let bend = tip ? tip.bend : (rand() - 0.5) * 0.03;
      while (len < maxLen) {
        ang += bend + (rand() - 0.5) * wander;
        if (rand() < 0.02) bend = (rand() - 0.5) * 0.03;
        if (rand() < 0.05) ang += (rand() - 0.5) * 0.8; // a kink
        const nx = x + Math.cos(ang) * STEP;
        const nz = z + Math.sin(ang) * STEP;
        const t = first ? 2 : hit(x, z, nx, nz, own);
        // toward a free end the crack thins to a hair
        const fa = Math.min(1, (maxLen - len) / 1.6);
        const fb = Math.min(1, (maxLen - len - STEP) / 1.6);
        if (t <= 1) {
          push({ ax: x, az: z, bx: x + (nx - x) * t, bz: z + (nz - z) * t, wa: w * Math.max(0.15, fa), wb: w * Math.max(0.15, fa), c });
          junctions.push([x + (nx - x) * t, z + (nz - z) * t, c, hitRun]);
          break;
        }
        push({ ax: x, az: z, bx: nx, bz: nz, wa: w * Math.max(0.12, fa), wb: w * Math.max(0.12, fb), c });
        x = nx;
        z = nz;
        len += STEP;
        first = false;
        if (Math.abs(x) > half || Math.abs(z) > half) {
          if (len < maxLen) runs[c].tip = { x, z, ang, bend, len, maxLen, w, wander };
          break;
        }
        if (stop && stop(x, z)) break;
      }
      runs[c].end = segs.length;
    },
    adopt(o, dx, dz): void {
      const s0 = segs.length;
      const r0 = runs.length;
      for (const s of o.segs) push({ ...s, ax: s.ax + dx, az: s.az + dz, bx: s.bx + dx, bz: s.bz + dz, c: s.c + r0 });
      for (const r of o.runs) {
        runs.push({
          ...r, parent: r.parent < 0 ? r.parent : r.parent + r0, fam: r.fam + r0, first: r.first + s0, end: r.end + s0,
          tip: r.tip && { ...r.tip, x: r.tip.x + dx, z: r.tip.z + dz },
        });
      }
      for (const [x, z, c, m] of o.junctions) junctions.push([x + dx, z + dz, c < 0 ? c : c + r0, m < 0 ? m : m + r0]);
    },
  };
  return g;
}

/** The network's layout over a slab `size` across (crackNetLive's draws, in its order): the long cracks, the cracks
 *  between them, the lesser ones, the stars, the hairlines. */
export function layNet(g: Grower, size: number): void {
  const { segs, junctions, runs } = g;
  const rand = g.rand;
  /** how many of each kind: the counts below are the 60 m cut's, and a larger slab takes more, as dense */
  const many = (k: number): number => Math.round((k * size * size) / 3600);
  // the long cracks, any bearing, laid first so the later ones end on them
  for (let k = 0; k < many(17); k++) {
    const x = (rand() - 0.5) * size;
    const z = (rand() - 0.5) * size;
    const ang = rand() * Math.PI;
    const w = 0.72 + rand() * 0.28;
    const own = segs.length;
    const fam = runs.length;
    g.grow(x, z, ang, 200, w, 0.085, own, 0, -1);
    g.grow(x, z, ang + Math.PI, 200, w, 0.085, own, 0, -1, fam, -1);
  }
  // cracks between them: each leaves an older crack at a steep angle and ends on another, or dies out
  const branch = (count: number, w0: number, w1: number, l0: number, l1: number, wander: number, cls: number) => {
    for (let k = 0; k < count; k++) {
      const s = segs[Math.floor(rand() * segs.length)];
      const f = rand();
      const x = s.ax + (s.bx - s.ax) * f;
      const z = s.az + (s.bz - s.az) * f;
      const side = rand() < 0.5 ? 1 : -1;
      const ang = Math.atan2(s.bz - s.az, s.bx - s.ax) + side * (Math.PI / 2 + (rand() - 0.5) * 1.0);
      const own = segs.length;
      // start a hair off the parent so the first step does not cross it
      g.grow(x + Math.cos(ang) * 0.02, z + Math.sin(ang) * 0.02, ang, l0 + rand() * (l1 - l0), w0 + rand() * (w1 - w0), wander, own, cls, s.c);
      junctions.push([x, z, runs.length - 1, s.c]);
    }
  };
  branch(many(60), 0.42, 0.7, 4, 22, 0.11, 1);
  branch(many(110), 0.16, 0.4, 1.2, 9, 0.15, 2);
  // stars: where the ice was struck or sprung, cracks running out from one point
  for (let k = 0; k < many(7); k++) {
    const x = (rand() - 0.5) * size * 0.9;
    const z = (rand() - 0.5) * size * 0.9;
    const rays = 5 + Math.floor(rand() * 4);
    const a0 = rand() * Math.PI * 2;
    const own = segs.length;
    junctions.push([x, z, -1, -1]);
    for (let r = 0; r < rays; r++) {
      g.grow(x, z, a0 + ((r + (rand() - 0.5) * 0.6) / rays) * Math.PI * 2, 0.9 + rand() * 3.2, 0.55 + rand() * 0.4, 0.09, own, 3, -1);
    }
  }
  branch(many(120), 0.06, 0.2, 0.6, 4, 0.14, 4);
}

/** the lesser cracks' shares kept, by class */
const KEEP_BY = [1, 1, 0.55, 1, 0.3];
/** Which runs are kept (a crack left out takes with it every crack that grew from it), one draw a run in order;
 *  appended to `kept` from its length on (net-grow.ts keeps on past the inset's). */
export function keepRuns(runs: NetRun[], pick: () => number, kept: boolean[] = []): boolean[] {
  for (let c = kept.length; c < runs.length; c++) {
    const r = runs[c];
    const own = pick() < KEEP_BY[r.cls];
    kept[c] = own && (r.parent < 0 || kept[r.parent]) && (r.fam === c || kept[r.fam]);
  }
  return kept;
}
export interface FamPlane { k: number; d: number; w: number }
/** each family's plane, its lean k and depth d, and its first weight w: three draws a family, in run order, from
 *  run `from` on */
export function famPlanes(runs: NetRun[], segs: NetSeg[], pp: () => number, fams = new Map<number, FamPlane>(), from = 0): Map<number, FamPlane> {
  for (let c = from; c < runs.length; c++) {
    const r = runs[c];
    if (r.fam !== c) continue;
    // (his sheets are broad from above: the main cracks lean 4 to 34 degrees off the vertical)
    const lean = Math.tan(((4 + pp() * 30) * Math.PI) / 180) * (pp() < 0.5 ? -1 : 1);
    const u = pp();
    const v = pp();
    const d = r.cls === 0 ? (u < 0.6 ? ICE_M : 0.45 + 0.3 * v)
      : r.cls === 1 ? (u < 0.3 ? ICE_M : 0.3 + 0.4 * v)
      : r.cls === 2 ? 0.12 + 0.33 * v
      : r.cls === 3 ? 0.35 + 0.45 * v
      : 0.03 + 0.12 * v;
    const s = segs[r.first];
    fams.set(c, { k: lean, d, w: s ? s.wa : 1 });
  }
  return fams;
}
/** a line's points from its runs in order (a run with dir < 0 reversed; where two runs meet, the shared point once) */
export function runPoints(runs: NetRun[], segs: NetSeg[], parts: number[]): { xs: number[]; zs: number[]; ws: number[] } {
  const xs: number[] = [];
  const zs: number[] = [];
  const ws: number[] = [];
  for (const c of parts) {
    const r = runs[c];
    const px: number[] = [segs[r.first].ax];
    const pz: number[] = [segs[r.first].az];
    const pw: number[] = [segs[r.first].wa];
    for (let k = r.first; k < r.end; k++) {
      px.push(segs[k].bx);
      pz.push(segs[k].bz);
      pw.push(segs[k].wb);
    }
    if (r.dir < 0) {
      px.reverse();
      pz.reverse();
      pw.reverse();
    }
    const skip = xs.length > 0 ? 1 : 0;
    for (let i = skip; i < px.length; i++) {
      xs.push(px[i]);
      zs.push(pz[i]);
      ws.push(pw[i]);
    }
  }
  return { xs, zs, ws };
}
/** a crack's wander kept to 6 mm, its segments up to a metre */
export const NET_TOL = 0.006;
export const NET_MAXL = 1.0;
/** The depth along a line: the family's, shallowing toward a free end as its weight thins, and wandering a little
 *  (wob: the family's own draws, two of them). s0: the arc length at the line's first point (net-grow.ts lays a
 *  continuation ahead of a line's first point with its arc length running on below zero). */
export function lineDepth(xs: number[], zs: number[], ws: number[], fam: FamPlane, wob: () => number, s0 = 0): number[] {
  const ph = wob() * 10;
  let s = s0;
  const depth: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    if (i > 0) s += Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    const taper = Math.min(1, ws[i] / Math.max(fam.w, 1e-3));
    const wander = fam.d >= ICE_M ? 1 : 0.85 + 0.15 * Math.sin(s * 1.7 + ph) * Math.sin(s * 0.63 + ph * 2.1);
    depth.push(Math.min(ICE_M, fam.d * wander * (0.15 + 0.85 * taper)));
  }
  return depth;
}

/**
 * Every cell of the index (G x G cells of `cell` metres from -half, row-major along x) that a segment's plane, from
 * the surface to its depth, passes within `margin` of: its footprint is the trace and its foot moved sideways by the
 * lean times the depth, a convex quad; a cell is visited if its centre is inside it or within reach of an edge.
 */
export function planeCells(seg: Float32Array, i: number, half: number, cell: number, G: number, margin: number, visit: (c: number) => void): void {
  const o = i * SEG;
  const ax = seg[o], az = seg[o + 1], bx = seg[o + 2], bz = seg[o + 3], k = seg[o + 4], da = depthOf(seg[o + 5]), db = depthOf(seg[o + 6]);
  const ex = bx - ax;
  const ez = bz - az;
  const el = Math.hypot(ex, ez);
  const nx = -ez / el;
  const nz = ex / el;
  // the plane's footprint: the trace, and its foot moved sideways by the lean times the depth
  const px = [ax, bx, bx + nx * k * db, ax + nx * k * da];
  const pz = [az, bz, bz + nz * k * db, az + nz * k * da];
  const reach = margin + cell * 0.7072;
  const i0 = Math.max(0, Math.floor((Math.min(...px) - margin + half) / cell));
  const i1 = Math.min(G - 1, Math.floor((Math.max(...px) + margin + half) / cell));
  const j0 = Math.max(0, Math.floor((Math.min(...pz) - margin + half) / cell));
  const j1 = Math.min(G - 1, Math.floor((Math.max(...pz) + margin + half) / cell));
  for (let j = j0; j <= j1; j++) {
    for (let ii = i0; ii <= i1; ii++) {
      const cx = -half + (ii + 0.5) * cell;
      const cz = -half + (j + 0.5) * cell;
      // the cell's centre within reach of the footprint (a convex quad: inside it, or near an edge)
      let pos = 0;
      let neg = 0;
      let dmin = 1e9;
      for (let e = 0; e < 4; e++) {
        const x0 = px[e], z0 = pz[e], x1 = px[(e + 1) % 4], z1 = pz[(e + 1) % 4];
        const qx = x1 - x0, qz = z1 - z0;
        const ql = qx * qx + qz * qz || 1e-12;
        let t = ((cx - x0) * qx + (cz - z0) * qz) / ql;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        dmin = Math.min(dmin, Math.hypot(x0 + qx * t - cx, z0 + qz * t - cz));
        const side = qx * (cz - z0) - qz * (cx - x0);
        if (side > 0) pos++;
        else if (side < 0) neg++;
      }
      if (pos === 0 || neg === 0 || dmin <= reach) visit(j * G + ii);
    }
  }
}

/**
 * The crushed centres: every star's point, and some of the places where main cracks meet (where a long crack ends
 * on another, more often; where a crack between them leaves or ends on one, less), 4 floats each (x, z, radius,
 * size). Two draws a junction, in order (cp: their own numbers, so the layout's draws are untouched); none within
 * 0.3 m of the slab's edge (|x| or |z| over edge), nor where `skip` says.
 */
export function centresOf(junctions: number[][], kept: boolean[], runs: NetRun[], cp: () => number, edge: number, skip?: (x: number, z: number) => boolean): number[] {
  const cen: number[] = [];
  for (const [x, z, c, o] of junctions) {
    if (Math.abs(x) > edge || Math.abs(z) > edge) continue;
    if (skip && skip(x, z)) continue;
    const roll = cp();
    const big = cp();
    if (c < 0) {
      // a star's point
      cen.push(x, z, 0.055 + 0.04 * big, 1);
      continue;
    }
    if (!kept[c] || o < 0 || !kept[o]) continue;
    const a = runs[c].cls;
    const b = runs[o].cls;
    if (a > 1 || b > 1) continue;
    const chance = a === 0 && b === 0 ? 0.75 : 0.3;
    if (roll > chance) continue;
    cen.push(x, z, (a === 0 && b === 0 ? 0.045 : 0.03) + 0.04 * big * big, a === 0 && b === 0 ? 0.8 : 0.55);
  }
  return cen;
}

/** The lake ice's cracks: long thermal cracks that end on one another, shorter ones between them, a few stars,
 * and fewer hairlines than grew (the main cracks carry the picture, as in his photograph). */
export function crackNet(size: number, n = 1024, seed = 311): CrackNet {
  return bakedOr(fieldKey('crackNet', [size, n, seed]), () => crackNetLive(size, n, seed));
}
function crackNetLive(size: number, n: number, seed: number): CrackNet {
  const g = grower(rng(seed), size / 2 + 1.5);
  layNet(g, size);
  const { segs, runs, junctions } = g;

  // ---- fewer of the lesser cracks (the layout above is the island's as it was; a crack left out takes with it
  // every crack that grew from it). Their own numbers, so the layout's draws are untouched. ----
  const kept = keepRuns(runs, rng(seed + 101));

  // ---- each family's plane: its lean and depth ----
  const fams = famPlanes(runs, segs, rng(seed + 202));

  // ---- the polylines, simplified (a crack's wander is kept to 6 mm, its segments up to a metre). A long crack
  // grew both ways from one point: its two runs are one line, the second's reversed before the first. ----
  const out: number[] = [];
  const lines = new Map<number, number[]>();
  for (let c = 0; c < runs.length; c++) {
    const r = runs[c];
    if (!kept[c] || r.end <= r.first) continue;
    const l = lines.get(r.fam) ?? [];
    if (r.dir < 0) l.unshift(c);
    else l.push(c);
    lines.set(r.fam, l);
  }
  for (const [famId, parts] of lines) {
    const fam = fams.get(famId)!;
    const { xs, zs, ws } = runPoints(runs, segs, parts);
    const keep = simplify(xs, zs, NET_TOL, NET_MAXL);
    laySheets(xs, zs, keep, lineDepth(xs, zs, ws, fam, rng(seed + 303 + famId)), ws, fam.k, out);
  }
  const seg = Float32Array.from(out);
  const count = seg.length / SEG;

  // ---- the index: each cell lists the planes that pass within the margin of it ----
  const cell = 0.5;
  const G = Math.ceil(size / cell);
  const K = 12;
  const margin = 0.25;
  const lists: number[][] = Array.from({ length: G * G }, () => []);
  for (let i = 0; i < count; i++) planeCells(seg, i, size / 2, cell, G, margin, (c) => lists[c].push(i));
  // ---- the crushed centres: every star's point, and some of the places where main cracks meet (where a long
  // crack ends on another, more often; where a crack between them leaves or ends on one, less). Their own
  // numbers, so the layout's draws are untouched. ----
  const cen = centresOf(junctions, kept, runs, rng(seed + 404), size / 2 - 0.3);
  const centres = Float32Array.from(cen);
  const nCentres = centres.length / 4;

  const ids = new Float32Array(G * G * K).fill(-1);
  let overflow = 0;
  for (let c = 0; c < G * G; c++) {
    const l = lists[c];
    if (l.length > K) {
      overflow++;
      l.sort((p, q) => Math.max(depthOf(seg[q * SEG + 5]), depthOf(seg[q * SEG + 6])) - Math.max(depthOf(seg[p * SEG + 5]), depthOf(seg[p * SEG + 6])));
    }
  }
  // (a centre goes ahead of the segments in every cell within its reach: its lobes and the blobs round it)
  for (let j = 0; j < nCentres; j++) {
    const x = centres[j * 4];
    const z = centres[j * 4 + 1];
    const reach = centres[j * 4 + 2] * 2.6 + margin;
    for (let jj = Math.max(0, Math.floor((z - reach + size / 2) / cell)); jj <= Math.min(G - 1, Math.floor((z + reach + size / 2) / cell)); jj++) {
      for (let ii = Math.max(0, Math.floor((x - reach + size / 2) / cell)); ii <= Math.min(G - 1, Math.floor((x + reach + size / 2) / cell)); ii++) {
        lists[jj * G + ii].unshift(count + j);
      }
    }
  }
  for (let c = 0; c < G * G; c++) {
    const l = lists[c];
    for (let k = 0; k < Math.min(K, l.length); k++) ids[c * K + k] = l[k];
  }

  return { seg, count, ids, G, cell, K, margin, overflow, field: distanceField(seg, count, size, n), centres, nCentres };
}

/**
 * The warp that makes the cracks jagged: a tile of two fractal fields (R and G, the warp's two components, 0.5
 * none), n x n, wrapping, with its mip chain (each level the box mean of the one above), for ice.ts to sample at
 * two scales. Seven octaves, each half the wavelength of the last and 0.6 of its amplitude (rough at every
 * scale, as a fracture is), from half the tile to four texels. B and A: a third and fourth, for the crushed snow's
 * lobes. Normalised so the fields' largest excursion is the full byte.
 */
export function jagTile(n = 256, seed = 613): { n: number; levels: Uint8Array[] } {
  return bakedOr(fieldKey('jagTile', [n, seed]), () => jagTileLive(n, seed));
}
function jagTileLive(n: number, seed: number): { n: number; levels: Uint8Array[] } {
  const f = new Float32Array(n * n * 4);
  for (let ch = 0; ch < 4; ch++) {
    for (let o = 1; o <= 7; o++) {
      const per = 2 ** o;
      const amp = 0.6 ** (o - 1);
      const s = seed + ch * 31 + o * 7;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) f[(j * n + i) * 4 + ch] += noise((i / n) * per, (j / n) * per, s, per, per) * amp;
      }
    }
  }
  const big = [0, 0, 0, 0];
  for (let k = 0; k < n * n * 4; k++) big[k & 3] = Math.max(big[k & 3], Math.abs(f[k]));
  const top = new Uint8Array(n * n * 4);
  for (let k = 0; k < n * n * 4; k++) top[k] = Math.round(127.5 + (127.5 * f[k]) / big[k & 3]);
  const levels = [top];
  for (let m = n; m > 1; m >>= 1) {
    const src = levels[levels.length - 1];
    const h = m >> 1;
    const dst = new Uint8Array(h * h * 4);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < h; i++) {
        for (let c = 0; c < 4; c++) {
          const a = ((2 * j) * m + 2 * i) * 4 + c;
          dst[(j * h + i) * 4 + c] = Math.round((src[a] + src[a + 4] + src[a + m * 4] + src[a + m * 4 + 4]) / 4);
        }
      }
    }
    levels.push(dst);
  }
  return { n, levels };
}

/**
 * A crack's polyline as plane segments (SEG floats each, the CrackNet layout) pushed onto out: the kept vertices
 * (keep[i] 1), each one's mitre (the way its plane's foot moves for a metre down, shared by the two segments that
 * meet there, so their sheets meet at every depth; FREE at the line's ends and at a fold), its depth and weight.
 * Returns how many segments it laid. crack.ts lays a click's cracks with it too.
 */
export function laySheets(xs: ArrayLike<number>, zs: ArrayLike<number>, keep: ArrayLike<number>, depth: ArrayLike<number>, ws: ArrayLike<number>, lean: number, out: number[], ends?: number[]): number {
  const vi: number[] = [];
  for (let i = 0; i < xs.length; i++) if (keep[i] && (vi.length === 0 || Math.hypot(xs[i] - xs[vi[vi.length - 1]], zs[i] - zs[vi[vi.length - 1]]) > 1e-4)) vi.push(i);
  if (vi.length < 2) return 0;
  const nx: number[] = [];
  const nz: number[] = [];
  for (let q = 0; q + 1 < vi.length; q++) {
    const ex = xs[vi[q + 1]] - xs[vi[q]];
    const ez = zs[vi[q + 1]] - zs[vi[q]];
    const el = Math.hypot(ex, ez);
    nx.push(-ez / el);
    nz.push(ex / el);
  }
  const mitre = (q: number, seg: number): number => {
    // the mitre at vertex q, along segment seg's direction; FREE at either end of the line
    if (q === 0 || q === vi.length - 1) return FREE;
    const ax = nx[q - 1], az = nz[q - 1], bx = nx[q], bz = nz[q];
    const den = 1 + ax * bx + az * bz;
    if (den < 0.2) return FREE; // (a kink near a fold: let the two sheets end)
    const mx = (ax + bx) / den;
    const mz = (az + bz) / den;
    // the segment's direction is its normal turned back: (nz, -nx)
    return Math.max(-1.9, Math.min(1.9, mx * nz[seg] - mz * nx[seg]));
  };
  for (let q = 0; q + 1 < vi.length; q++) {
    const i0 = vi[q];
    const i1 = vi[q + 1];
    out.push(
      xs[i0], zs[i0], xs[i1], zs[i1], lean,
      packDepth(depth[i0], mitre(q, q)), packDepth(depth[i1], mitre(q + 1, q)),
      Math.round(Math.min(1, ws[i0]) * 1023) + Math.round(Math.min(1, ws[i1]) * 1023) * 1024,
    );
    ends?.push(i0, i1);
  }
  return vi.length - 1;
}

/** Douglas-Peucker over a polyline: marks in keep (1) the points that hold it to tol, its pieces at most maxL long. */
export function simplify(xs: ArrayLike<number>, zs: ArrayLike<number>, tol: number, maxL: number): Uint8Array {
  const keep = new Uint8Array(xs.length);
  keep[0] = keep[xs.length - 1] = 1;
  const dp = (i0: number, i1: number): void => {
    if (i1 - i0 < 2) return;
    const ex = xs[i1] - xs[i0];
    const ez = zs[i1] - zs[i0];
    const el = Math.hypot(ex, ez) || 1e-9;
    let worst = -1;
    let at = -1;
    for (let i = i0 + 1; i < i1; i++) {
      const d = Math.abs((xs[i] - xs[i0]) * ez - (zs[i] - zs[i0]) * ex) / el;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > tol || el > maxL) {
      keep[at] = 1;
      dp(i0, at);
      dp(at, i1);
    }
  };
  dp(0, xs.length - 1);
  return keep;
}

/** The traces' distance field (the far view's): RG the vector to the nearest trace, B the distance, A its weight. */
function distanceField(seg: Float32Array, count: number, size: number, n: number): Cracks {
  const near = (size / n) * 2.5;
  const far = 1.6;
  const d2 = new Float32Array(n * n).fill(1e9);
  const vx = new Float32Array(n * n);
  const vz = new Float32Array(n * n);
  const wt = new Float32Array(n * n);
  const cell = size / (n - 1);
  const band = far + cell;
  for (let s = 0; s < count; s++) {
    const o = s * SEG;
    const ax = seg[o], az = seg[o + 1], bx = seg[o + 2], bz = seg[o + 3];
    const wa = (seg[o + 7] % 1024) / 1023;
    const wb = Math.floor(seg[o + 7] / 1024) / 1023;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - band + size / 2) / cell));
    const i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + band + size / 2) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - band + size / 2) / cell));
    const j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + band + size / 2) / cell));
    const ex = bx - ax;
    const ez = bz - az;
    const el = ex * ex + ez * ez || 1e-9;
    for (let j = j0; j <= j1; j++) {
      const pz = -size / 2 + j * cell;
      for (let i = i0; i <= i1; i++) {
        const px = -size / 2 + i * cell;
        let t = ((px - ax) * ex + (pz - az) * ez) / el;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = ax + ex * t - px;
        const cz = az + ez * t - pz;
        const dd = cx * cx + cz * cz;
        const o2 = j * n + i;
        if (dd < d2[o2]) {
          d2[o2] = dd;
          vx[o2] = cx;
          vz[o2] = cz;
          wt[o2] = wa + (wb - wa) * t;
        }
      }
    }
  }
  const data = new Uint8Array(n * n * 4);
  for (let o = 0; o < n * n; o++) {
    const d = Math.sqrt(d2[o]);
    const k = d > near ? near / d : 1;
    data[o * 4] = Math.round((0.5 + (0.5 * vx[o] * k) / near) * 255);
    data[o * 4 + 1] = Math.round((0.5 + (0.5 * vz[o] * k) / near) * 255);
    data[o * 4 + 2] = Math.round(Math.min(1, d / far) * 255);
    data[o * 4 + 3] = Math.round(Math.min(1, wt[o]) * 255);
  }
  return { n, data, near, far };
}

/** three box passes each way over an n x n field: near enough a Gaussian of that radius (cells) */
function boxBlur(src: Float32Array, n: number, radius: number): Float32Array {
  let a = src;
  const r = Math.max(1, Math.round(radius));
  for (let pass = 0; pass < 3; pass++) {
    const b = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += a[j * n + Math.min(n - 1, Math.max(0, i))];
      for (let i = 0; i < n; i++) {
        b[j * n + i] = acc / (2 * r + 1);
        acc += a[j * n + Math.min(n - 1, i + r + 1)] - a[j * n + Math.max(0, i - r)];
      }
    }
    const c = new Float32Array(n * n);
    for (let i = 0; i < n; i++) {
      let acc = 0;
      for (let j = -r; j <= r; j++) acc += b[Math.min(n - 1, Math.max(0, j)) * n + i];
      for (let j = 0; j < n; j++) {
        c[j * n + i] = acc / (2 * r + 1);
        acc += b[Math.min(n - 1, j + r + 1) * n + i] - b[Math.max(0, j - r) * n + i];
      }
    }
    a = c;
  }
  return a;
}

/**
 * The snow's depth on the lake, metres, from the meta raster's A channel (n x n RGBA8), smoothed: the raster
 * holds it in steps of 4 mm, and where the snow thins to nothing each step would show as a line along the grid.
 * Land is left out (its pack is far deeper and would bleed onto the ice at the shore): there the value is the
 * shore's own lying snow, 0.1 m.
 */
export function lyingSnow(meta: Uint8Array, n: number): Float32Array {
  const d = new Float32Array(n * n);
  for (let o = 0; o < n * n; o++) d[o] = meta[o * 4] > 128 ? 0.1 : meta[o * 4 + 3] / 255;
  return boxBlur(d, n, 1);
}

/**
 * The ground's own forms, read from its heights (n x n, metres), for shading that does not wait on the light:
 * R how far a point stands above (over 0.5) or below its surroundings a metre or two round, G the same over
 * several metres, B how squarely its slope faces the wind (over 0.5 windward: scoured; under: the lee, where snow
 * settles). A is not of the heights: long streaks down the wind, for the far lake's bare leads and the far
 * forest's thinning.
 */
export function formField(heights: Float32Array, n: number, size: number, windDeg: number): Uint8Array {
  const cell = size / (n - 1);
  const blur = (src: Float32Array, radius: number) => boxBlur(src, n, radius);
  const fine = blur(heights, 0.25 / cell);
  const mid = blur(heights, 1.1 / cell);
  const broad = blur(heights, 3.6 / cell);
  const cw = Math.cos((windDeg * Math.PI) / 180);
  const sw = Math.sin((windDeg * Math.PI) / 180);
  const out = new Uint8Array(n * n * 4);
  const b8 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const o = j * n + i;
      const gx = (mid[j * n + Math.min(n - 1, i + 1)] - mid[j * n + Math.max(0, i - 1)]) / (2 * cell);
      const gz = (mid[Math.min(n - 1, j + 1) * n + i] - mid[Math.max(0, j - 1) * n + i]) / (2 * cell);
      out[o * 4] = b8(0.5 + (fine[o] - mid[o]) / 0.16);
      out[o * 4 + 1] = b8(0.5 + (mid[o] - broad[o]) / 0.5);
      // rising down the wind: the slope faces the wind
      out[o * 4 + 2] = b8(0.5 + (gx * cw + gz * sw) / 0.24);
      const x = i * cell;
      const z = j * cell;
      const al = x * cw + z * sw;
      const ac = -x * sw + z * cw;
      out[o * 4 + 3] = b8(0.5 + 0.34 * noise(al / 11, ac / 1.3, 811) + 0.2 * noise(al / 4.2, ac / 0.55, 812) + 0.12 * noise(x / 3.1, z / 3.1, 813));
    }
  }
  return out;
}

/**
 * The till's grain, a tile (it wraps): what a cut face shows finer than the stones it draws one by one. RGBA8.
 * R  grit: sand and granules, a sharp even grain with a few pale and a few dark specks in it
 * G  pebbles: small stones lying unevenly, in pockets, each lit from the +u, +v side with its shadow under it;
 *    a multiplier, 0.5 the matrix between them
 * B  fibre: streaks drawn out along u (the peat)
 * A  mottle: soft patches a twelfth of the tile across and finer
 */
export function tillGrain(n = 512, seed = 97): Uint8Array {
  return bakedOr(fieldKey('tillGrain', [n, seed]), () => tillGrainLive(n, seed));
}
function tillGrainLive(n: number, seed: number): Uint8Array {
  const data = new Uint8Array(n * n * 4);
  const rand = rng(seed);
  const s = n / 512;
  // --- pebbles, splatted: an ellipse each, turned, domed, a shadow on the side away from the light ---
  const peb = new Float32Array(n * n).fill(1);
  const near = new Float32Array(n * n).fill(9);
  const LX = 0.555;
  const LY = 0.832;
  const tries = Math.round(24000 * s * s);
  for (let t = 0; t < tries; t++) {
    const cx = rand() * n;
    const cy = rand() * n;
    const size = rand();
    const tone = rand();
    const turn = (rand() - 0.5) * 2.6;
    const flat = 0.5 + rand() * 0.45;
    // pockets: stony here, clean there
    const pocket = noise((cx / n) * 5, (cy / n) * 5, seed + 3, 5, 5) + 0.5 * noise((cx / n) * 13, (cy / n) * 13, seed + 4, 13, 13);
    if (pocket < -0.25 + 0.5 * size) continue;
    const a = (0.9 + 2.3 * size * size * size) * s; // long half-axis, texels
    const b = a * flat;
    const lum = tone < 0.22 ? 0.5 + rand() * 0.2 : tone < 0.72 ? 0.9 + rand() * 0.3 : 1.3 + rand() * 0.4;
    const co = Math.cos(turn);
    const si = Math.sin(turn);
    const reach = Math.ceil(a * 1.9 + 1);
    for (let dj = -reach; dj <= reach; dj++) {
      for (let di = -reach; di <= reach; di++) {
        const i = Math.floor(cx) + di;
        const j = Math.floor(cy) + dj;
        const ox = i + 0.5 - cx;
        const oy = j + 0.5 - cy;
        const ex = (ox * co + oy * si) / a;
        const ey = (oy * co - ox * si) / b;
        const d = Math.hypot(ex, ey);
        if (d > 1.9) continue;
        const o = (((j % n) + n) % n) * n + (((i % n) + n) % n);
        const len = Math.hypot(ox, oy) || 1;
        const toLight = (ox * LX + oy * LY) / len;
        if (d < 1) {
          if (d >= near[o]) continue;
          near[o] = d;
          // a soft rim so a pebble a texel or two across still has a shape
          const body = lum * (1 + 0.42 * d * d * toLight);
          const k = Math.min(1, (1 - d) * a * 1.2);
          peb[o] = 1 + (body - 1) * k;
        } else if (near[o] > 1) {
          peb[o] = Math.min(peb[o], 1 - 0.34 * Math.exp(-(d - 1) * 4.5) * (0.5 - 0.5 * toLight));
        }
      }
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 4;
      const u = i / n;
      const v = j / n;
      let grit = 0.5 + 0.34 * noise(u * 300, v * 300, seed + 11, 300, 300) + 0.26 * noise(u * 128, v * 128, seed + 12, 128, 128);
      const speck = rand();
      if (speck < 0.014) grit = 0.93; else if (speck < 0.034) grit = 0.1;
      const fibre = 0.5 + 0.42 * noise(u * 12, v * 150, seed + 21, 12, 150) + 0.3 * noise(u * 34, v * 256, seed + 22, 34, 256);
      const mottle = 0.5 + 0.3 * noise(u * 12, v * 12, seed + 31, 12, 12) + 0.2 * noise(u * 29, v * 29, seed + 32, 29, 29)
        + 0.14 * noise(u * 67, v * 67, seed + 33, 67, 67);
      data[o] = Math.round(Math.min(1, Math.max(0, grit)) * 255);
      data[o + 1] = Math.round(Math.min(1, Math.max(0, peb[j * n + i] * 0.5)) * 255);
      data[o + 2] = Math.round(Math.min(1, Math.max(0, fibre)) * 255);
      data[o + 3] = Math.round(Math.min(1, Math.max(0, mottle)) * 255);
    }
  }
  return data;
}
