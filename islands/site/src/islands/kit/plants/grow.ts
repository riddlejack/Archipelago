// One plant grown from a seed and its species (species.ts). No three.js here. (wyoming/sage grow.ts, with the
// sage's constants moved into the species record: Wyoming's three grow here to the bit as there.)
//
// Big sagebrush as Jack's frames show it (wyoming-20250811-023 from the saddle, wyoming-20250808-004 at standing
// height): an uneven mound of several lobes of different heights, not a dome; the foliage a shaggy layer of fine
// narrow leaves in dense upright sprays on top of a fan of several thin dark stems that fork from the foot; bare
// patches and dead grey limbs showing through; and in August pale flowering stalks standing above the crown.
//
// The order of work: the crown's lobes, spray points on their outer surface (roughened, with bare patches) and
// thinly inside it; wood grown back from the sprays to the foot by clustering (sprays to twig ends, twig ends to
// limbs, limbs to stems, each stem with its own foot); how much sky each spray sees, by marching through the
// crown's own leaf density; then every leaf of every spray as its own blade, so no rosette is ever repeated. Under
// the outer sprays the crown has a body (BODY): leaves at every depth the eye reaches, so nothing shows through it.
import { gauss, hash2, mulberry32, range, type Rng } from './rng';
import { BLADE, BLADE_FLOATS, DRY, FLOWER, FOOT, INNER, LEAF, NEEDLE, SEED, STALK, STEM, WOOD_FLOATS, type Habit, type Plant, type PlantParams, type ShrubSpec } from './types';
import type { LibrarySpec } from './species';

const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
export const MAX_BLADES = 98304;
export const MAX_WOOD = 2048;
// The sage's numbers that were here (SPACING, SPRAY, UNDER_SHARE, BODY) are the species' own now (types.ts ShrubSpec;
// Wyoming's in species.ts SAGEBRUSH): the spray spacing (the sage's 0.041 m, about 600 to the square metre, so the
// sprays themselves carry the crown), a spray's length (0.095 m before its own half either way, so the top is
// ragged), the share with a fine spray under them, and the crown's BODY: layers of open sprays in the dark of the
// crown, each set deeper into its lobe (a fraction of the lobe's least radius, within `least` and `most` metres),
// so the eye that looks between the outer sprays meets dark leaves, not the ground. The body's leaves are the outer
// leaves' size, in fascicles: one triangle is a fan of leaves from one foot, which the leaf material cuts apart
// (materials.ts), so nothing drawn is larger than a leaf. len: a leaf's length; wide: half the FAN's width over its length.
const PIPE = 2.3;
/** the body's leaf area as the light meets it, over what its blades measure (the outer sprays' own figure is near three) */
const BODY_SHADE = 2;

type V3 = [number, number, number];
const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** Two unit vectors square to the unit vector n and to each other (Duff et al. 2017); materials.ts builds the same pair. */
export function basis(n: V3): [V3, V3] {
  const s = n[2] >= 0 ? 1 : -1, a = -1 / (s + n[2]), b = n[0] * n[1] * a;
  return [[1 + s * n[0] * n[0] * a, s * b, -s * n[0]], [b, s + n[1] * n[1] * a, -n[1]]];
}

/** A unit vector as two numbers in -1..1 (octahedral, folded about y); materials.ts unfolds it. */
function oct(n: V3): [number, number] {
  const l = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]) || 1;
  let x = n[0] / l, z = n[2] / l;
  if (n[1] < 0) { const ox = x; x = (1 - Math.abs(z)) * (ox >= 0 ? 1 : -1); z = (1 - Math.abs(ox)) * (z >= 0 ? 1 : -1); }
  return [x, z];
}

/** smooth value noise in [0, 1] on a unit lattice in three dimensions */
function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const h = (i: number, j: number, k: number) => hash2(xi + i + (zi + k) * 57, yi + j + (zi + k) * 113, seed);
  const a = h(0, 0, 0) + (h(1, 0, 0) - h(0, 0, 0)) * u, b = h(0, 1, 0) + (h(1, 1, 0) - h(0, 1, 0)) * u;
  const c = h(0, 0, 1) + (h(1, 0, 1) - h(0, 0, 1)) * u, d = h(0, 1, 1) + (h(1, 1, 1) - h(0, 1, 1)) * u;
  const e = a + (b - a) * v, f = c + (d - c) * v;
  return e + (f - e) * w;
}

/** k-means over xyz triples; a few passes are enough for branch ends. Returns centroids and each point's cluster. */
function cluster(pts: ArrayLike<number>, n: number, k: number, r: Rng, passes = 5): { c: Float32Array; a: Int32Array } {
  const c = new Float32Array(k * 3);
  const a = new Int32Array(n);
  for (let j = 0; j < k; j++) {
    const i = Math.min(n - 1, Math.floor(((j + r()) / k) * n));
    c[j * 3] = pts[i * 3]; c[j * 3 + 1] = pts[i * 3 + 1]; c[j * 3 + 2] = pts[i * 3 + 2];
  }
  const sum = new Float64Array(k * 4);
  for (let p = 0; p < passes; p++) {
    sum.fill(0);
    for (let i = 0; i < n; i++) {
      const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
      let best = 0, bd = Infinity;
      for (let j = 0; j < k; j++) {
        const dx = x - c[j * 3], dy = y - c[j * 3 + 1], dz = z - c[j * 3 + 2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = j; }
      }
      a[i] = best;
      sum[best * 4] += x; sum[best * 4 + 1] += y; sum[best * 4 + 2] += z; sum[best * 4 + 3] += 1;
    }
    for (let j = 0; j < k; j++) {
      const m = sum[j * 4 + 3];
      if (m > 0) { c[j * 3] = sum[j * 4] / m; c[j * 3 + 1] = sum[j * 4 + 1] / m; c[j * 3 + 2] = sum[j * 4 + 2] / m; }
    }
  }
  return { c, a };
}

/**
 * A crooked limb from a to b: a curve that leaves along ta and arrives along tb, each joint knocked a little out of
 * line (sage wood forks and turns in angles, it does not wind).
 */
function limb(r: Rng, a: V3, b: V3, ta: V3, tb: V3, n: number, kink: number): number[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const c1: V3 = [a[0] + ta[0] * len * 0.38, a[1] + ta[1] * len * 0.38, a[2] + ta[2] * len * 0.38];
  const c2: V3 = [b[0] - tb[0] * len * 0.3, b[1] - tb[1] * len * 0.3, b[2] - tb[2] * len * 0.3];
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    const k = i === 0 || i === n ? 0 : kink * len;
    out.push(w0 * a[0] + w1 * c1[0] + w2 * c2[0] + w3 * b[0] + gauss(r) * k, w0 * a[1] + w1 * c1[1] + w2 * c2[1] + w3 * b[1] + gauss(r) * k * 0.6, w0 * a[2] + w1 * c1[2] + w2 * c2[2] + w3 * b[2] + gauss(r) * k);
  }
  return out;
}

/** The crown's leaf density on a coarse grid, to ask how much sky a point sees. */
class Density {
  readonly nx: number; readonly ny: number; readonly nz: number;
  readonly d: Float32Array;
  constructor(readonly half: number, readonly top: number, readonly cell: number) {
    this.nx = this.nz = Math.ceil((2 * half) / cell) + 2;
    this.ny = Math.ceil(top / cell) + 2;
    this.d = new Float32Array(this.nx * this.ny * this.nz);
  }
  private at(x: number, y: number, z: number): number {
    const i = Math.floor((x + this.half) / this.cell) + 1, j = Math.floor(y / this.cell) + 1, k = Math.floor((z + this.half) / this.cell) + 1;
    return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz ? -1 : (k * this.ny + j) * this.nx + i;
  }
  /** leaf area (square metres) at a point */
  add(x: number, y: number, z: number, area: number) { const q = this.at(x, y, z); if (q >= 0) this.d[q] += area / (this.cell * this.cell * this.cell); }
  /** optical depth from p along the unit direction w until the crown is left behind */
  tau(p: V3, w: V3): number {
    const step = this.cell * 0.8;
    let t = 0;
    for (let s = 1; s < 48; s++) {
      const q = this.at(p[0] + w[0] * step * s, p[1] + w[1] * step * s, p[2] + w[2] * step * s);
      if (q < 0) break;
      t += this.d[q] * step * 0.5; // leaves at all angles stop half their area
    }
    return t;
  }
  /** the share of the sky's light that reaches p: straight up counts double, four slanted rays once each */
  sky(p: V3): number {
    const k = 0.766, s = 0.643 * Math.SQRT1_2;
    return (2 * Math.exp(-this.tau(p, [0, 1, 0])) + Math.exp(-this.tau(p, [s, k, s])) + Math.exp(-this.tau(p, [-s, k, s])) + Math.exp(-this.tau(p, [s, k, -s])) + Math.exp(-this.tau(p, [-s, k, -s]))) / 6;
  }
}

/** Blades before they are put in order: the records, and for each the group it belongs to (a spray, a stalk) and its turn within the group. */
class Blades {
  rec = new Float32Array(4096 * BLADE_FLOATS);
  group = new Int32Array(4096);
  key = new Float32Array(4096);
  n = 0;
  reach = 0;
  top = 0;
  /**
   * apex: the triangle's point. axis: from the point to the middle of the wide end. side: unit, along the wide end.
   * sky, depth 0..1; val 0..1; key: low keys are kept longest as the plant thins.
   */
  add(apex: V3, axis: V3, hw: number, side: V3, nrm: V3, sky: number, depth: number, kind: number, val: number, group: number, key: number, dry = 0) {
    if (this.n * BLADE_FLOATS >= this.rec.length) {
      const rec = new Float32Array(this.rec.length * 2); rec.set(this.rec); this.rec = rec;
      const g = new Int32Array(this.group.length * 2); g.set(this.group); this.group = g;
      const k = new Float32Array(this.key.length * 2); k.set(this.key); this.key = k;
    }
    const o = this.n * BLADE_FLOATS, d = this.rec;
    const [b1, b2] = basis(norm(axis));
    const [ox, oz] = oct(nrm);
    d[o] = apex[0]; d[o + 1] = apex[1]; d[o + 2] = apex[2];
    d[o + 3] = Math.round(clamp(sky, 0, 1) * 31) * 32 + Math.round(clamp(depth, 0, 1) * 31);
    d[o + 4] = axis[0]; d[o + 5] = axis[1]; d[o + 6] = axis[2]; d[o + 7] = hw;
    d[o + 8] = ox; d[o + 9] = oz;
    d[o + 10] = kind + 8 * Math.round(clamp(val, 0, 1) * 127) + 1024 * dry;
    d[o + 11] = Math.atan2(dot(side, b2), dot(side, b1));
    this.group[this.n] = group; this.key[this.n] = key;
    this.n++;
    const ex = apex[0] + axis[0], ez = apex[2] + axis[2];
    this.reach = Math.max(this.reach, Math.hypot(apex[0], apex[2]), Math.hypot(ex, ez));
    this.top = Math.max(this.top, apex[1], apex[1] + axis[1]);
  }
}

/** j -> the j-th index of 0..n-1 in an order whose every prefix is spread evenly (bit reversal over the next power of two) */
function spread(n: number): Int32Array {
  let bits = 0;
  while (1 << bits < n) bits++;
  const out = new Int32Array(n);
  let w = 0;
  for (let i = 0; i < 1 << bits; i++) {
    let v = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) v |= 1 << (bits - 1 - b);
    if (v < n) out[w++] = v;
  }
  return out;
}

/**
 * The blades in their final order. Groups (sprays, stalks) are walked along a space-filling curve and then taken in
 * bit-reversed order, so any run of groups is spread over the whole crown; the list is built in rounds, one blade
 * from each group per round (its lowest key first), and a group may sit out the first `wait` rounds (sprays deep in
 * the crown, which a far view hardly sees) and then give a blade only every `every` rounds (the body's sprays have
 * few leaves: they are spent over as many rounds as an outer spray's many). A prefix of the list is therefore the
 * whole plant, thinned evenly, outside and in.
 */
function ordered(b: Blades, groupPos: number[], wait: number[], every?: number[]): { blades: Float32Array; count: number } {
  const groups = wait.length;
  const lists: number[][] = Array.from({ length: groups }, () => []);
  for (let i = 0; i < b.n; i++) lists[b.group[i]].push(i);
  for (const l of lists) l.sort((p, q) => b.key[p] - b.key[q]);
  // Morton order of the groups
  let lo = Infinity, hi = -Infinity;
  for (const v of groupPos) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const q = (v: number) => Math.min(1023, Math.floor(((v - lo) / Math.max(1e-6, hi - lo)) * 1024));
  const part = (v: number) => { v = (v | (v << 16)) & 0x030000ff; v = (v | (v << 8)) & 0x0300f00f; v = (v | (v << 4)) & 0x030c30c3; v = (v | (v << 2)) & 0x09249249; return v; };
  const code = new Float64Array(groups);
  for (let g = 0; g < groups; g++) code[g] = part(q(groupPos[g * 3])) + part(q(groupPos[g * 3 + 1])) * 2 + part(q(groupPos[g * 3 + 2])) * 4;
  const along = Array.from({ length: groups }, (_, g) => g).sort((p, s) => code[p] - code[s]);
  const turn = spread(groups);
  let rounds = 0;
  for (let g = 0; g < groups; g++) rounds = Math.max(rounds, lists[g].length * (every?.[g] ?? 1) + wait[g]);
  const count = Math.min(MAX_BLADES, b.n);
  const out = new Float32Array(count * BLADE_FLOATS);
  let w = 0;
  for (let round = 0; round < rounds && w < count; round++) {
    for (let k = 0; k < groups && w < count; k++) {
      const g = along[turn[k]], e = every?.[g] ?? 1, since = round - wait[g];
      if (since < 0 || since % e) continue;
      const j = since / e;
      if (j >= lists[g].length) continue;
      const o = lists[g][j] * BLADE_FLOATS;
      out.set(b.rec.subarray(o, o + BLADE_FLOATS), w * BLADE_FLOATS);
      w++;
    }
  }
  return { blades: out, count };
}

interface Spray { b: V3; d: V3; len: number; n: V3; inner: number; sky: number; depth: number; lump: number }

function footprint(sprays: { x: number; y: number; z: number; rad: number; a: number }[], half: number, top: number): Uint8Array {
  const f = new Float32Array(FOOT * FOOT * 3);
  const k = FOOT / (2 * half);
  for (const s of sprays) {
    const layer = s.y < top * 0.4 ? 0 : s.y < top * 0.7 ? 1 : 2;
    const cx = (s.x + half) * k, cz = (s.z + half) * k, rr = s.rad * k;
    for (let j = Math.max(0, Math.floor(cz - rr)); j <= Math.min(FOOT - 1, Math.ceil(cz + rr)); j++) {
      for (let i = Math.max(0, Math.floor(cx - rr)); i <= Math.min(FOOT - 1, Math.ceil(cx + rr)); i++) {
        const d2 = ((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2) / (rr * rr);
        if (d2 >= 1) continue;
        const q = (j * FOOT + i) * 3 + layer;
        f[q] = 1 - (1 - f[q]) * (1 - s.a * (1 - d2));
      }
    }
  }
  const out = new Uint8Array(FOOT * FOOT * 4);
  for (let i = 0; i < FOOT * FOOT; i++) {
    const r = f[i * 3], g = f[i * 3 + 1], b = f[i * 3 + 2];
    out[i * 4] = r * 255; out[i * 4 + 1] = g * 255; out[i * 4 + 2] = b * 255; out[i * 4 + 3] = (1 - (1 - r) * (1 - g) * (1 - b)) * 255;
  }
  return out;
}

interface Lobe { cx: number; cy: number; cz: number; rx: number; ry: number; rz: number }

function growShrub(params: PlantParams): Plant {
  const r = mulberry32((Math.imul(params.seed, 0x9e3779b1) ^ 0x51ed270b) >>> 0);
  const ns = (params.seed * 31 + 7) | 0;
  const { height: H, width: W, habit } = params;
  const S = params.species.shrub as ShrubSpec;
  const BODY = S.body;

  // 1. the crown: lobes of different heights, one near the middle and the others round it, the crown reaching less on one side
  const K = clamp(Math.round(S.lobes.base[habit === 'cushion' ? 0 : 1] + W * S.lobes.perWidth + gauss(r) * S.lobes.jitter), S.lobes.least, S.lobes.most);
  const lobes: Lobe[] = [];
  const a0 = r() * TAU, shy = r() * TAU, shyWide = range(r, 0.5, 1.3);
  // how far the crown is one mound (1) or several lobes standing apart round a small middle (0.6): bush to bush
  const parts = range(r, S.parts[0], S.parts[1]);
  let lowest = Infinity;
  for (let k = 0; k < K; k++) {
    const centre = k === 0;
    const ang = a0 + (k / Math.max(1, K - 1)) * TAU + range(r, -0.45, 0.45);
    let off = centre ? W * range(r, 0, 0.08) : W * range(r, 0.2, 0.38 - 0.04 * parts);
    const away = Math.abs(((ang - shy + Math.PI * 3) % TAU) - Math.PI);
    if (!centre && away < shyWide) off *= range(r, 0.55, 0.8);
    const hr = Math.max(0.11, (W / 2 - off) * range(r, 0.82, 1.12) * (centre ? parts : 1));
    const top = H * (centre ? 1 : range(r, S.lobeTop[0], S.lobeTop[1]));
    const under = top * range(r, S.lift[habit][0], S.lift[habit][1]);
    const ry = Math.max(0.07, (top - under) / 2);
    lowest = Math.min(lowest, under);
    lobes.push({ cx: Math.cos(ang) * off, cy: top - ry, cz: Math.sin(ang) * off, rx: hr * range(r, 0.85, 1.15), ry, rz: hr * range(r, 0.85, 1.15) });
  }

  // 2. spray points on the lobes' outer surface, roughened and with bare patches, and thinly inside
  const pw = 1.6075;
  const areaOf = (L: Lobe) => 4 * Math.PI * (((L.rx * L.ry) ** pw + (L.rx * L.rz) ** pw + (L.ry * L.rz) ** pw) / 3) ** (1 / pw);
  const spacing = S.spacing;
  const underCut = S.underCut[habit];
  const bare = range(r, S.bare[0], S.bare[1]) + params.dead * S.deadBare; // bush to bush, closed or open
  const P: number[] = [], N: number[] = [], I: number[] = [];
  lobes.forEach((L, li) => {
    const n = Math.ceil(areaOf(L) / (spacing * spacing));
    const phase = r() * TAU;
    for (let i = 0; i < n; i++) {
      const v = 1 - (2 * (i + 0.5)) / n, s = Math.sqrt(1 - v * v), th = i * GOLDEN + phase;
      const ux = s * Math.cos(th), uz = s * Math.sin(th);
      const nn = norm([ux / L.rx, v / L.ry, uz / L.rz]);
      if (nn[1] < underCut) continue;
      if (nn[1] < underCut + 0.35 && r() < 0.55) continue;
      let px = L.cx + ux * L.rx, py = L.cy + v * L.ry, pz = L.cz + uz * L.rz;
      // lumps a hand across and a forearm across: the crown's surface is never smooth
      const rough = (noise3(px * 3.3, py * 3.3, pz * 3.3, ns) - 0.5) * 0.15 * Math.min(1, W) + (noise3(px * 8.5, py * 8.5, pz * 8.5, ns + 3) - 0.5) * 0.055;
      px += nn[0] * rough + gauss(r) * spacing * 0.2; py += nn[1] * rough + gauss(r) * spacing * 0.2; pz += nn[2] * rough + gauss(r) * spacing * 0.2;
      if (py < 0.035) continue;
      if (noise3(px * 2.7 + 9, py * 2.7, pz * 2.7 + 4, ns + 11) < bare) continue; // a bare patch: the wood shows through
      let buried = false;
      for (let m = 0; m < lobes.length && !buried; m++) {
        if (m === li) continue;
        const M = lobes[m];
        buried = ((px - M.cx) / M.rx) ** 2 + ((py - M.cy) / M.ry) ** 2 + ((pz - M.cz) / M.rz) ** 2 < 0.84;
      }
      if (buried) continue;
      P.push(px, py, pz); N.push(nn[0], nn[1], nn[2]); I.push(0);
      if (r() < S.underShare) {
        const f = range(r, 0.045, 0.12);
        const qy = py - nn[1] * f - f * 0.3;
        if (qy > 0.035) { P.push(px - nn[0] * f, qy, pz - nn[2] * f); N.push(nn[0], nn[1], nn[2]); I.push(f / 0.12); }
      }
    }
  });
  // a crown too large for its sprays to stand 5 cm apart keeps an even share of them, and its leaves are drawn larger by ls
  const shellMost = S.shellMost;
  let shell = 0;
  for (let i = 0; i < I.length; i++) if (I[i] === 0) shell++;
  const ls = clamp(Math.sqrt(shell / shellMost), 1, 1.5);
  if (shell > shellMost) {
    const keep = shellMost / shell;
    let w = 0, acc = 0, kept = false;
    for (let i = 0; i < I.length; i++) {
      if (I[i] === 0) { acc += keep; kept = acc >= 1; if (kept) acc -= 1; }
      if (!kept) continue;
      for (let d = 0; d < 3; d++) { P[w * 3 + d] = P[i * 3 + d]; N[w * 3 + d] = N[i * 3 + d]; }
      I[w++] = I[i];
    }
    P.length = w * 3; N.length = w * 3; I.length = w;
  }
  let n = I.length;

  // 2b. the crown's body: points on shells inside each lobe that follow the outer surface's lumps, whatever is bare
  // or dead above them (its own random numbers, so the outer crown is the same plant with or without it)
  interface Inner { p: V3; n: V3; layer: number; sky: number; depth: number }
  const body: Inner[] = [];
  const ri = mulberry32((Math.imul(params.seed, 0x85ebca6b) ^ 0x2f6b1d53) >>> 0);
  const bk = Math.sqrt(ls); // a large crown's body is of larger leaves, farther apart, as its outer sprays are
  if (BODY.length) lobes.forEach((L, li) => {
    const least = Math.min(L.rx, L.ry, L.rz);
    BODY.forEach((Y, layer) => {
      const d = Math.min(clamp(Y.frac * least, Y.least, Y.most), least * 0.62);
      const sp = Y.spacing * bk;
      const m = Math.ceil(areaOf({ ...L, rx: L.rx - d, ry: L.ry - d, rz: L.rz - d }) / (sp * sp));
      const phase = ri() * TAU;
      for (let i = 0; i < m; i++) {
        const v = 1 - (2 * (i + 0.5)) / m, s = Math.sqrt(1 - v * v), th = i * GOLDEN + phase;
        const ux = s * Math.cos(th), uz = s * Math.sin(th);
        const nn = norm([ux / L.rx, v / L.ry, uz / L.rz]);
        if (nn[1] < underCut - 0.12) continue;
        const sx = L.cx + ux * L.rx, sy = L.cy + v * L.ry, sz = L.cz + uz * L.rz;
        const rough = (noise3(sx * 3.3, sy * 3.3, sz * 3.3, ns) - 0.5) * 0.15 * Math.min(1, W) + (noise3(sx * 8.5, sy * 8.5, sz * 8.5, ns + 3) - 0.5) * 0.055;
        const px = L.cx + ux * (L.rx - d) + nn[0] * rough + gauss(ri) * sp * 0.25, py = L.cy + v * (L.ry - d) + nn[1] * rough + gauss(ri) * sp * 0.25, pz = L.cz + uz * (L.rz - d) + nn[2] * rough + gauss(ri) * sp * 0.25;
        if (py < 0.04) continue;
        let buried = false;
        for (let k = 0; k < lobes.length && !buried; k++) {
          if (k === li) continue;
          const M = lobes[k];
          buried = ((px - M.cx) / M.rx) ** 2 + ((py - M.cy) / M.ry) ** 2 + ((pz - M.cz) / M.rz) ** 2 < 0.3;
        }
        if (!buried) body.push({ p: [px, py, pz], n: nn, layer, sky: 1, depth: 0 });
      }
    });
  });

  // 3. fit the crown to the asked width and height; the foot stays a little off the crown's middle
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity, maxy = 0;
  for (let i = 0; i < n; i++) {
    minx = Math.min(minx, P[i * 3]); maxx = Math.max(maxx, P[i * 3]); minz = Math.min(minz, P[i * 3 + 2]); maxz = Math.max(maxz, P[i * 3 + 2]);
    maxy = Math.max(maxy, P[i * 3 + 1]);
  }
  const sxz = W / Math.max(maxx - minx, maxz - minz, 0.2), sy = H / Math.max(maxy, 0.1);
  const ox = ((minx + maxx) / 2) * 0.7, oz = ((minz + maxz) / 2) * 0.7;
  for (let i = 0; i < n; i++) { P[i * 3] = (P[i * 3] - ox) * sxz; P[i * 3 + 1] *= sy; P[i * 3 + 2] = (P[i * 3 + 2] - oz) * sxz; }
  for (const q of body) q.p = [(q.p[0] - ox) * sxz, Math.max(0.03, q.p[1] * sy), (q.p[2] - oz) * sxz];
  // 3a. planed by the wind (S.plane; none for the sage): what stands above (1 - plane) of the height is pressed down to
  // a third of its rise and the crown stretched back to its height, so the top is a lumpy flat, the sides steeper, not a
  // dome; a planed spray faces more nearly up. (The coast's heath is "dense, flat-topped by the wind": the species file.)
  const plane = S.plane ?? 0;
  if (plane > 0) {
    const y0 = H * (1 - plane), press = (y: number) => (y > y0 ? y0 + (y - y0) * 0.34 : y), up = H / Math.max(press(H), 0.1);
    for (let i = 0; i < n; i++) {
      const y = P[i * 3 + 1];
      if (y > y0) { const m = norm([N[i * 3] * 0.55, N[i * 3 + 1] + 0.25, N[i * 3 + 2] * 0.55]); N[i * 3] = m[0]; N[i * 3 + 1] = m[1]; N[i * 3 + 2] = m[2]; }
      P[i * 3 + 1] = press(y) * up;
    }
    for (const q of body) q.p[1] = Math.max(0.03, press(q.p[1]) * up);
  }
  const crownBase = Math.max(0.03, lowest * sy);
  // 3b. shorn by the wind (S.shear; none for the sage, which is then untouched): the windward side, -x, lowered by
  // that share of its height, rising to the full height at the leeward side, +x. A placement turns +x downwind.
  if (S.shear > 0) {
    const half = W / 2;
    const shorn = (x: number) => 1 - S.shear * clamp(0.5 - 0.5 * x / half, 0, 1);
    for (let i = 0; i < n; i++) P[i * 3 + 1] = Math.max(0.035, P[i * 3 + 1] * shorn(P[i * 3]));
    for (const q of body) q.p[1] = Math.max(0.03, q.p[1] * shorn(q.p[0]));
  }

  // 4. wood grown back from the sprays: twig ends, limbs, stems
  const k2 = Math.max(3, Math.round(n / 7));
  const c2 = cluster(P, n, k2, r);
  const node2 = new Float32Array(k2 * 3), cnt2 = new Float32Array(k2), nrm2 = new Float32Array(k2 * 3);
  for (let i = 0; i < n; i++) { const j = c2.a[i]; cnt2[j]++; for (let d = 0; d < 3; d++) nrm2[j * 3 + d] += N[i * 3 + d]; }
  for (let j = 0; j < k2; j++) {
    const m = norm([nrm2[j * 3], nrm2[j * 3 + 1], nrm2[j * 3 + 2]]);
    node2[j * 3] = c2.c[j * 3] - m[0] * 0.07;
    node2[j * 3 + 1] = Math.max(0.03, c2.c[j * 3 + 1] - m[1] * 0.07 - 0.05);
    node2[j * 3 + 2] = c2.c[j * 3 + 2] - m[2] * 0.07;
  }
  const k1 = Math.max(2, Math.min(k2, Math.round(k2 / 3.2)));
  const c1 = cluster(node2, k2, k1, r);
  const node1 = new Float32Array(k1 * 3);
  for (let j = 0; j < k1; j++) {
    const cx = c1.c[j * 3], cy = c1.c[j * 3 + 1], cz = c1.c[j * 3 + 2];
    const ty = Math.max(0.05, crownBase * 0.8 + (cy - crownBase) * 0.2);
    node1[j * 3] = cx * 0.68; node1[j * 3 + 1] = cy + (ty - cy) * 0.5; node1[j * 3 + 2] = cz * 0.68;
  }
  // (the stems from the foot: the sage's cushion 6 to 9, any other 4 to 8 and two more over 1.2 m across)
  const SW = S.wood, st = SW.stems[habit];
  const want0 = st[0] + Math.floor(r() * st[1]) + (habit !== 'cushion' && W > 1.2 ? SW.wideMore : 0);
  const k0 = Math.max(1, Math.min(k1, want0));
  const c0 = cluster(node1, k1, k0, r);
  const node0 = new Float32Array(k0 * 3);
  for (let j = 0; j < k0; j++) {
    node0[j * 3] = c0.c[j * 3] * 0.6; node0[j * 3 + 2] = c0.c[j * 3 + 2] * 0.6;
    node0[j * 3 + 1] = Math.max(0.05, Math.min(c0.c[j * 3 + 1] * 0.55, crownBase * 0.75 + 0.05));
  }

  // 5. which limbs are dead; radii by the pipe model
  const dead1 = new Uint8Array(k1);
  for (let j = 0; j < k1; j++) dead1[j] = r() < params.dead ? 1 : 0;
  const R3 = SW.twig;
  const r2 = new Float32Array(k2), r1 = new Float32Array(k1), r0 = new Float32Array(k0);
  for (let j = 0; j < k2; j++) { r2[j] = R3 * 1.25 * Math.max(1, cnt2[j]) ** (1 / PIPE); r1[c1.a[j]] += r2[j] ** PIPE; }
  for (let j = 0; j < k1; j++) { r1[j] = Math.max(R3 * 1.5, r1[j] ** (1 / PIPE)); r0[c0.a[j]] += r1[j] ** PIPE; }
  for (let j = 0; j < k0; j++) r0[j] = Math.max(R3 * 2, r0[j] ** (1 / PIPE));
  // the pipe model gives the proportions; the thickest stem is then held to what a crown this wide stands on
  // (several stems each a finger to a thumb thick, never one trunk)
  const most = clamp(W * SW.girth * range(r, SW.girthJitter[0], SW.girthJitter[1]), SW.girthLeast, SW.girthMost);
  const girth = Math.min(1, most / Math.max(...r0));
  for (let j = 0; j < k0; j++) r0[j] *= girth;
  for (let j = 0; j < k1; j++) r1[j] = Math.max(R3 * 1.3, r1[j] * girth);
  for (let j = 0; j < k2; j++) r2[j] = Math.max(R3 * 1.1, r2[j] * girth);

  interface Branch { pts: number[]; ra: number; rb: number; dead: boolean }
  const branches: Branch[] = [];
  const at = (a: Float32Array, j: number): V3 => [a[j * 3], a[j * 3 + 1], a[j * 3 + 2]];
  const dead0 = new Uint8Array(k0).fill(1);
  for (let j = 0; j < k1; j++) if (!dead1[j]) dead0[c0.a[j]] = 0;
  const footRing = 0.015 + W * range(r, 0.02, 0.045);
  for (let j = 0; j < k0; j++) { // each stem from its own foot on a small ring, leaning out before it climbs
    const b = at(node0, j);
    const az = Math.atan2(b[2], b[0]) + gauss(r) * 0.25, fr = footRing * range(r, 0.5, 1.2);
    const a: V3 = [Math.cos(az) * fr, -0.04, Math.sin(az) * fr];
    const out = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const ta = norm([(b[0] - a[0]) * 1.3, out * 0.45 + 0.04, (b[2] - a[2]) * 1.3]);
    branches.push({ pts: limb(r, a, b, ta, norm([b[0] * 0.3, 1, b[2] * 0.3]), 5, 0.085 * SW.kink), ra: r0[j] * 1.15, rb: r0[j] * 0.9, dead: dead0[j] === 1 });
  }
  for (let j = 0; j < k1; j++) {
    const a = at(node0, c0.a[j]), b = at(node1, j);
    const ta = norm([b[0] - a[0], (b[1] - a[1]) * 0.5, b[2] - a[2]]);
    branches.push({ pts: limb(r, a, b, ta, norm([(b[0] - a[0]) * 0.4, 1, (b[2] - a[2]) * 0.4]), 3, 0.1 * SW.kink), ra: r1[j], rb: r1[j] * 0.75, dead: dead1[j] === 1 });
  }
  for (let j = 0; j < k2; j++) {
    const a = at(node1, c1.a[j]), b = at(node2, j);
    const ta = norm([b[0] - a[0], (b[1] - a[1]) * 0.6, b[2] - a[2]]);
    const tb = norm([b[0] - a[0], Math.abs(b[1] - a[1]) + 0.1, b[2] - a[2]]);
    branches.push({ pts: limb(r, a, b, ta, tb, 2, 0.08 * SW.kink), ra: r2[j], rb: r2[j] * 0.65, dead: dead1[c1.a[j]] === 1 });
  }

  // 6. the sprays: each stands mostly upright on its twig end, leaning out with the crown's surface
  const sprays: Spray[] = [];
  for (let i = 0; i < n; i++) {
    const j = c2.a[i];
    if (dead1[c1.a[j]] && r() < 0.94) continue;
    const p: V3 = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], nn: V3 = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
    const lean = S.lean * (1 - 0.45 * Math.max(0, nn[1]));
    const d = norm([nn[0] * lean + gauss(r) * 0.2 + (S.shear > 0 ? S.shear * 0.6 : 0), 1 + Math.min(0, nn[1]) * 0.5 + gauss(r) * 0.08, nn[2] * lean + gauss(r) * 0.2]);
    // a sage spray is half as long again as the mean or half as short, from a foot at the one depth: the short ones end
    // inside the crown and the long ones stand out of it, so the outline is ragged, never a dome
    const len = S.spray * range(r, S.sprayRange[0], S.sprayRange[1]) * (0.85 + 0.15 * ls);
    const sink = S.spray * 0.72 * (0.85 + 0.15 * ls);
    const b: V3 = [p[0] - d[0] * sink, Math.max(0.02, p[1] - d[1] * sink), p[2] - d[2] * sink];
    sprays.push({ b, d, len, n: nn, inner: I[i], sky: 1, depth: 0, lump: j });
    branches.push({ pts: [...at(node2, j), ...b], ra: R3 * 1.1, rb: R3 * 0.8, dead: false });
  }
  // dead limbs keep their bare grey twig ends, and here and there last year's dead twigs stand out of a live crown
  for (let j = 0; j < k2; j++) {
    const isDead = dead1[c1.a[j]] === 1;
    if (!isDead && r() > 0.16) continue;
    const node = at(node2, j), from = at(node1, c1.a[j]);
    const out = norm([node[0] - from[0], node[1] - from[1], node[2] - from[2]]);
    const ends = isDead ? 2 + Math.floor(r() * 3) : 1 + Math.floor(r() * 2);
    for (let e = 0; e < ends; e++) {
      const d = norm([out[0] + gauss(r) * 0.45, out[1] + gauss(r) * 0.4 + 0.35, out[2] + gauss(r) * 0.45]);
      const len = isDead ? range(r, 0.07, 0.2) : range(r, 0.1, 0.22);
      const mid: V3 = [node[0] + d[0] * len * 0.5 + gauss(r) * 0.012, node[1] + d[1] * len * 0.5 + gauss(r) * 0.012, node[2] + d[2] * len * 0.5 + gauss(r) * 0.012];
      branches.push({ pts: [...node, ...mid, node[0] + d[0] * len, Math.max(0.02, node[1] + d[1] * len), node[2] + d[2] * len], ra: Math.max(R3, r2[j] * 0.6), rb: R3 * 0.6, dead: true });
    }
  }

  // 7. how much sky each spray sees, and how deep it sits along the crown's own normal
  const grid = new Density(W * 0.5 + 0.25, H + 0.35, 0.065);
  for (const s of sprays) {
    const leafArea = s.len * 0.043 * ls;
    grid.add(s.b[0] + s.d[0] * s.len * 0.6, s.b[1] + s.d[1] * s.len * 0.6, s.b[2] + s.d[2] * s.len * 0.6, leafArea);
  }
  for (const s of sprays) {
    const tip: V3 = [s.b[0] + s.d[0] * s.len, s.b[1] + s.d[1] * s.len, s.b[2] + s.d[2] * s.len];
    s.sky = grid.sky(tip);
    s.depth = 1 - Math.exp(-grid.tau(tip, s.n) * 1.6);
  }
  // the body is lit through the outer sprays and through itself (the outer sprays and the wood keep the light they
  // had: `grid` holds the outer leaves alone): pale where the crown above it is bare, dark under a closed top
  const full = new Density(W * 0.5 + 0.25, H + 0.35, 0.065);
  full.d.set(grid.d);
  for (const q of body) { const Y = BODY[q.layer]; full.add(q.p[0], q.p[1], q.p[2], Y.blades * Y.len * Y.len * Y.wide * bk * bk * BODY_SHADE); }
  for (const q of body) {
    q.sky = full.sky(q.p);
    q.depth = 1 - Math.exp(-full.tau(q.p, q.n) * 1.6);
  }

  // 8. every leaf of every spray, and the flowering stalks
  const B = new Blades();
  const groupPos: number[] = [], wait: number[] = [], every: number[] = [];
  const foot: { x: number; y: number; z: number; rad: number; a: number }[] = [];
  const deepG: number[] = [];
  const tone = gauss(r) * 0.1; // the plant's own lightness
  // flowering stalks: on the parts of the crown that flower this year (patches a forearm across), all leaning a
  // little one way with the plant, each its own height and lean besides
  const flowers = params.stalks > 0.02;
  const leanAz = r() * TAU, leanBy = range(r, 0.04, 0.2);
  const plantLean: V3 = [Math.cos(leanAz) * leanBy, 0, Math.sin(leanAz) * leanBy];
  for (const s of sprays) {
    const g = wait.length;
    groupPos.push(s.b[0], s.b[1], s.b[2]);
    wait.push(s.depth > 0.6 ? 2 : s.depth > 0.3 ? 1 : 0); every.push(1);
    if (s.depth > 0.6) deepG.push(g);
    const [u, v] = basis(s.d);
    const bx = gauss(r) * 0.1 * s.len, bz = gauss(r) * 0.1 * s.len;
    const at2 = (t: number): V3 => [s.b[0] + s.d[0] * s.len * t + (u[0] * bx + v[0] * bz) * t * t, s.b[1] + s.d[1] * s.len * t + (u[1] * bx + v[1] * bz) * t * t, s.b[2] + s.d[2] * s.len * t + (u[2] * bx + v[2] * bz) * t * t];
    const sprayTone = tone + gauss(r) * 0.1; // spray to spray the silver varies: some catch the light, some are older and greyer
    const tipP = at2(1);
    foot.push({ x: tipP[0], y: tipP[1], z: tipP[2], rad: 0.05 + s.len * 0.35, a: 0.5 });
    const phase = r() * TAU;
    // the leaves: narrow wedges two to three centimetres long and four to six millimetres across the tip, crowded
    // up the shoot (a leaf every four or five millimetres), the lower ones standing out and the upper ones upright
    const lk = Math.sqrt(ls);
    const SL0 = S.leaf;
    const nl = clamp(Math.round(s.len / (SL0.step * lk)), SL0.count[0], SL0.count[1]);
    for (let i = 0; i < nl; i++) {
      const t = 0.08 + 0.92 * ((i + 0.5) / nl), phi = phase + i * 2.39996 + gauss(r) * 0.35;
      const tilt = Math.max(0.25, (1.15 - 0.55 * t) * (1 + gauss(r) * 0.3));
      const e: V3 = [u[0] * Math.cos(phi) + v[0] * Math.sin(phi), u[1] * Math.cos(phi) + v[1] * Math.sin(phi), u[2] * Math.cos(phi) + v[2] * Math.sin(phi)];
      const ld = norm([s.d[0] * Math.cos(tilt) + e[0] * Math.sin(tilt), s.d[1] * Math.cos(tilt) + e[1] * Math.sin(tilt), s.d[2] * Math.cos(tilt) + e[2] * Math.sin(tilt)]);
      const L = lk * (SL0.length - SL0.lengthTip * t) * range(r, SL0.lengthJitter[0], SL0.lengthJitter[1]);
      let side = norm(cross(ld, s.d));
      const roll = gauss(r) * 0.8, c = cross(ld, side);
      side = [side[0] * Math.cos(roll) + c[0] * Math.sin(roll), side[1] * Math.cos(roll) + c[1] * Math.sin(roll), side[2] * Math.cos(roll) + c[2] * Math.sin(roll)];
      const dry = s.depth > 0.35 && r() < SL0.dryShare;
      B.add(at2(t), [ld[0] * L, ld[1] * L, ld[2] * L], L * range(r, SL0.width[0], SL0.width[1]), side, s.n, s.sky * (0.72 + 0.28 * t), Math.min(1, s.depth + (1 - t) * 0.12), dry ? DRY : LEAF, 0.48 + 0.16 * t + sprayTone + gauss(r) * 0.04, g, 1 - t + r() * 0.7);
    }
    // a flowering stalk from the spray's tip: a thin pale stem standing out of the crown, small heads close against
    // its upper half. Thin as a grass stem, no two the same height, leaning with the plant and each its own way.
    const patch = noise3(tipP[0] * 2.6 + 3, tipP[1] * 2.6, tipP[2] * 2.6 + 8, ns + 23);
    const here = clamp((patch - 0.22) / 0.2, 0, 1);
    if (flowers && s.inner === 0 && s.n[1] > 0.05 && r() < params.stalks * 1.1 * (0.35 + 0.65 * s.n[1]) * here) {
      const sg = wait.length;
      const sd = norm([s.n[0] * 0.3 + plantLean[0] + gauss(r) * 0.24, 1, s.n[2] * 0.3 + plantLean[2] + gauss(r) * 0.24]);
      const SL = (S.stalk.length[0] + S.stalk.length[1] * r() ** 1.4) * (0.8 + 0.35 * params.stalks);
      const from = at2(0.8), tip: V3 = [from[0] + sd[0] * SL, from[1] + sd[1] * SL, from[2] + sd[2] * SL];
      // a stalk comes into a thinned plant in its own turn, as a spray's leaves do: a far bush keeps its share of them, not all
      groupPos.push(from[0], from[1], from[2]); wait.push(Math.floor(r() * 14)); every.push(1);
      const own = r(), old = r() < 0.2; // last year's stalk: grey and bare
      const [su, sv] = basis(sd);
      const up: V3 = [s.n[0] * 0.35, 0.94, s.n[2] * 0.35];
      B.add(tip, [-sd[0] * SL, -sd[1] * SL, -sd[2] * SL], range(r, 0.0011, 0.0017), su, up, 1, own, STALK, (old ? 0.22 : 0.5) + gauss(r) * 0.1, sg, -1);
      const heads = old ? 0 : Math.round(SL * range(r, S.stalk.heads[0], S.stalk.heads[1]));
      const ph = r() * TAU;
      for (let i = 0; i < heads; i++) {
        const t = 0.35 + 0.63 * ((i + r()) / heads), phi = ph + i * 2.39996, tilt = range(r, 0.3, 0.95);
        const e: V3 = [su[0] * Math.cos(phi) + sv[0] * Math.sin(phi), su[1] * Math.cos(phi) + sv[1] * Math.sin(phi), su[2] * Math.cos(phi) + sv[2] * Math.sin(phi)];
        const ld = norm([sd[0] * Math.cos(tilt) + e[0] * Math.sin(tilt), sd[1] * Math.cos(tilt) + e[1] * Math.sin(tilt), sd[2] * Math.cos(tilt) + e[2] * Math.sin(tilt)]);
        const L = range(r, 0.004, 0.009);
        B.add([from[0] + sd[0] * SL * t, from[1] + sd[1] * SL * t, from[2] + sd[2] * SL * t], [ld[0] * L, ld[1] * L, ld[2] * L], L * 0.26, norm(cross(ld, sd)), up, 1, own, STALK, 0.6 + gauss(r) * 0.1, sg, i * 0.5 + r() * 0.5);
      }
    }
  }
  // the body's sprays: open, a few leaves spread wide about an axis that leans out with the crown, the lower leaves
  // lying nearly across it and the upper ones standing, so a layer closes the view along the crown's normal
  const bodyG0 = wait.length;
  for (const q of body) {
    const Y = BODY[q.layer], g = wait.length;
    groupPos.push(q.p[0], q.p[1], q.p[2]); wait.push(Math.floor(ri() * 3)); every.push(3);
    const a = norm([q.n[0] + gauss(ri) * 0.18, 0.35 + q.n[1] + gauss(ri) * 0.12, q.n[2] + gauss(ri) * 0.18]);
    const [u, v] = basis(a);
    const phase = ri() * TAU, stem = Y.len * bk * range(ri, 0.3, 0.7), sprayTone = tone + gauss(ri) * 0.08;
    if (q.layer === 0) foot.push({ x: q.p[0], y: q.p[1], z: q.p[2], rad: 0.06 * bk, a: 0.45 });
    for (let i = 0; i < Y.blades; i++) {
      const t = (i + 0.5) / Y.blades, phi = phase + i * 2.39996 + gauss(ri) * 0.3;
      const tilt = clamp(1.35 - 0.35 * t + gauss(ri) * 0.12, 0.6, 1.5);
      const e: V3 = [u[0] * Math.cos(phi) + v[0] * Math.sin(phi), u[1] * Math.cos(phi) + v[1] * Math.sin(phi), u[2] * Math.cos(phi) + v[2] * Math.sin(phi)];
      const ld = norm([a[0] * Math.cos(tilt) + e[0] * Math.sin(tilt), a[1] * Math.cos(tilt) + e[1] * Math.sin(tilt), a[2] * Math.cos(tilt) + e[2] * Math.sin(tilt)]);
      const L = Y.len * bk * range(ri, 0.75, 1.25);
      let side = norm(cross(ld, a));
      const roll = gauss(ri) * 0.3, c = cross(ld, side);
      side = [side[0] * Math.cos(roll) + c[0] * Math.sin(roll), side[1] * Math.cos(roll) + c[1] * Math.sin(roll), side[2] * Math.cos(roll) + c[2] * Math.sin(roll)];
      B.add([q.p[0] + a[0] * stem * t, q.p[1] + a[1] * stem * t, q.p[2] + a[2] * stem * t], [ld[0] * L, ld[1] * L, ld[2] * L], L * Y.wide * range(ri, 0.85, 1.15), side, q.n, q.sky * (0.8 + 0.2 * t), q.depth, INNER, 0.55 + 0.25 * t + sprayTone + gauss(ri) * 0.07, g, 1 - t + ri() * 0.7);
    }
  }
  // the shell first (ShrubSpec.shell): the body after every outer spray's last leaf, the deepest sprays half way
  if (S.shell) {
    const per = new Int32Array(wait.length);
    for (let i = 0; i < B.n; i++) per[B.group[i]]++;
    let outer = 0;
    for (let g = 0; g < bodyG0; g++) outer = Math.max(outer, wait[g] + per[g]);
    for (const g of deepG) wait[g] += Math.round(outer * 0.5);
    // (which groups are held back: a hash of the group, not the plant's random stream, so the growth is unchanged)
    const held = S.shell === true ? 1 : S.shell;
    for (let g = bodyG0; g < wait.length; g++) if (held >= 1 || ((Math.imul(g + 1, 2654435761) >>> 0) / 4294967296) < held) wait[g] += outer;
  }
  const { blades, count } = ordered(B, groupPos, wait, every);

  // 9. the wood as segments, thickest first
  const seg: number[] = [];
  const order: { o: number; rad: number }[] = [];
  for (const br of branches) {
    const m = br.pts.length / 3;
    const rnd = r();
    let along = 0;
    for (let i = 0; i + 1 < m; i++) {
      const a: V3 = [br.pts[i * 3], br.pts[i * 3 + 1], br.pts[i * 3 + 2]], b: V3 = [br.pts[i * 3 + 3], br.pts[i * 3 + 4], br.pts[i * 3 + 5]];
      const f0 = i / (m - 1), f1 = (i + 1) / (m - 1);
      const ra = br.ra + (br.rb - br.ra) * f0, rb = br.ra + (br.rb - br.ra) * f1;
      const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      const sky = Math.min(1, grid.sky(mid) + (br.dead ? 0.12 : 0));
      order.push({ o: seg.length, rad: Math.max(ra, rb) });
      seg.push(a[0], a[1], a[2], ra, b[0], b[1], b[2], rb, sky, br.dead ? 1 : 0, along, rnd);
      along += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
  }
  order.sort((p, q) => q.rad - p.rad);
  const woodCount = Math.min(MAX_WOOD, order.length);
  const wood = new Float32Array(woodCount * WOOD_FLOATS), woodRadii = new Float32Array(woodCount);
  for (let i = 0; i < woodCount; i++) {
    for (let k = 0; k < WOOD_FLOATS; k++) wood[i * WOOD_FLOATS + k] = seg[order[i].o + k];
    woodRadii[i] = order[i].rad;
  }

  const radius = Math.max(B.reach, W * 0.3);
  const footHalf = radius * 1.1;
  return { params, radius, top: B.top, blades, bladeCount: count, wood, woodCount, woodRadii, footprint: footprint(foot, footHalf, H), footHalf };
}

/** A tuft of bunchgrass: stiff pale blades fanning from a tight base, a few seed stalks standing over them. */
function growGrass(params: PlantParams): Plant {
  const r = mulberry32((Math.imul(params.seed, 0x9e3779b1) ^ 0x6a55c0de) >>> 0);
  const { height: H, width: W } = params;
  const T = params.species.tuft!;
  const B = new Blades();
  const groupPos: number[] = [], wait: number[] = [];
  const baseR = W * 0.16;
  const blades = Math.round(clamp(W * T.blades.perWidth, T.blades.least, T.blades.most));
  // (dead straw blades, TuftSpec.dry: drawn from their own stream, so a tuft without them grows as before)
  const rd = mulberry32((Math.imul(params.seed, 0x85ebca6b) ^ 0x2f1d) >>> 0), dryShare = T.dry ? clamp(params.dead, 0, 1) : 0;
  // (TuftSpec.far: the shade laid from the blades, each blade's middle and the middle of its outer half a small disc
  // in the layer of its height, so a fountain's shadow is a fountain's, dense at the foot and thinning out to its tips)
  const shadeAt: { x: number; y: number; z: number; rad: number; a: number }[] = [{ x: 0, y: 0, z: 0, rad: baseR * 1.6, a: 0.45 }];
  for (let i = 0; i < blades; i++) {
    const rr = Math.sqrt(r()) * baseR, az = r() * TAU;
    const out = rr / baseR;
    const lean = clamp(0.1 + out * range(r, 0.3, 0.95) + gauss(r) * 0.14, 0.02, 1.25), la = az + gauss(r) * 0.5;
    const d = norm([Math.cos(la) * Math.sin(lean), Math.cos(lean), Math.sin(la) * Math.sin(lean)]);
    const L = H * range(r, 0.5, 1.05) * (1 - 0.25 * out);
    const foot: V3 = [Math.cos(az) * rr, 0, Math.sin(az) * rr];
    // a blade arches: straight from the foot to past its middle, then bending out and down by its own weight
    const k = range(r, 0.5, 0.65), mid: V3 = [foot[0] + d[0] * L * k, foot[1] + d[1] * L * k, foot[2] + d[2] * L * k];
    const bend = range(r, 0.15, 0.7) * (0.4 + out);
    const d2 = norm([d[0] + Math.cos(la) * bend, d[1] - bend * 0.8, d[2] + Math.sin(la) * bend]);
    const tip: V3 = [mid[0] + d2[0] * L * (1 - k), mid[1] + d2[1] * L * (1 - k), mid[2] + d2[2] * L * (1 - k)];
    groupPos.push(foot[0], foot[1], foot[2]); wait.push(0);
    const hw = range(r, T.blades.width[0], T.blades.width[1]), sd = norm(cross(d, [Math.cos(la + 1.3), 0.2, Math.sin(la + 1.3)])), up = norm([Math.cos(la) * 0.5, 1, Math.sin(la) * 0.5]), tone = 0.5 + gauss(r) * 0.16;
    // (the outer blades, the older, are the dead more often)
    const dry = rd() < dryShare * (0.55 + 0.9 * out) ? 1 : 0;
    B.add([mid[0] + d[0] * 0.01, mid[1] + d[1] * 0.01, mid[2] + d[2] * 0.01], [foot[0] - mid[0], foot[1] - mid[1], foot[2] - mid[2]], hw, sd, up, 1, 0, BLADE, tone - 0.06, i, r(), dry);
    B.add(tip, [mid[0] - tip[0], mid[1] - tip[1], mid[2] - tip[2]], hw * 0.75, sd, up, 1, 0, BLADE, tone + 0.06, i, r(), dry);
    // (heath-look-3: the discs half as wide again, so a fountain's shadow reads about a metre across from 30 m, as old's tussocks' do)
    if (T.far) shadeAt.push({ x: mid[0], y: mid[1], z: mid[2], rad: 0.04 + L * 0.075, a: 0.22 }, { x: (mid[0] + tip[0]) / 2, y: (mid[1] + tip[1]) / 2, z: (mid[2] + tip[2]) / 2, rad: 0.03 + L * 0.06, a: 0.14 });
  }
  const stalks = Math.round(params.stalks * range(r, T.stalks.count[0], T.stalks.count[1]));
  for (let i = 0; i < stalks; i++) {
    const g = wait.length;
    const az = r() * TAU, rr = r() * baseR * 0.7, lean = range(r, 0.02, 0.3);
    const d = norm([Math.cos(az) * Math.sin(lean), Math.cos(lean), Math.sin(az) * Math.sin(lean)]);
    const L = H * range(r, T.stalks.length[0], T.stalks.length[1]);
    const foot: V3 = [Math.cos(az) * rr, 0, Math.sin(az) * rr];
    const tip: V3 = [foot[0] + d[0] * L, foot[1] + d[1] * L, foot[2] + d[2] * L];
    groupPos.push(foot[0], foot[1], foot[2]); wait.push(0);
    const [u, v] = basis(d);
    // (a STALK, not a BLADE: a thinned tuft widens its blades to hold its cover (materials.ts), and a seed stalk widened
    // so is a picket; a stalk thins out as the sage's flowering stalks do. Its colour is the species' `stalk`, else its blade's.)
    B.add(tip, [-d[0] * L, -d[1] * L, -d[2] * L], 0.0015, u, [0, 1, 0], 1, 0, STALK, 0.62 + gauss(r) * 0.08, g, -1);
    const heads = 3 + Math.floor(r() * 3);
    for (let h = 0; h < heads; h++) { // the seed head: a narrow spike of a few spikelets
      const t = 0.74 + 0.25 * (h / heads), phi = h * 2.39996 + r(), tilt = range(r, 0.12, 0.4);
      const e: V3 = [u[0] * Math.cos(phi) + v[0] * Math.sin(phi), u[1] * Math.cos(phi) + v[1] * Math.sin(phi), u[2] * Math.cos(phi) + v[2] * Math.sin(phi)];
      const ld = norm([d[0] * Math.cos(tilt) + e[0] * Math.sin(tilt), d[1] * Math.cos(tilt) + e[1] * Math.sin(tilt), d[2] * Math.cos(tilt) + e[2] * Math.sin(tilt)]);
      const Lh = range(r, 0.018, 0.034);
      B.add([foot[0] + d[0] * L * t, foot[1] + d[1] * L * t, foot[2] + d[2] * L * t], [ld[0] * Lh, ld[1] * Lh, ld[2] * Lh], Lh * 0.13, norm(cross(ld, d)), [0, 1, 0], 1, 0, SEED, 0.55 + gauss(r) * 0.1, g, h + r());
    }
  }
  const { blades: rec, count } = ordered(B, groupPos, wait);
  const radius = Math.max(B.reach, 0.05), footHalf = radius * 1.1;
  return { params, radius, top: B.top, blades: rec, bladeCount: count, wood: new Float32Array(0), woodCount: 0, woodRadii: new Float32Array(0), footprint: footprint(shadeAt, footHalf, H), footHalf };
}


/**
 * Rubber rabbitbrush (Ericameria nauseosa) in flower, as "Yellow brush, dust and Mount Moran" (wyoming-20250811-011)
 * and -025 have it: an upright rounded bush of many thin felted green-grey stems rising from a woody base and
 * fanning a little (a vase); thread-like leaves up their upper part; and on the tip of every stem a dense
 * flat-topped cluster of small yellow heads, the clusters crowding into a lumpy yellow cap over the whole crown
 * (the stems' tips are spread over the crown's area, the middle as much as the edge: no dark heart from above).
 * A head is a short narrow cylinder of florets; the leaf material draws it with a rounded top (materials.ts).
 */
function growVase(params: PlantParams): Plant {
  const r = mulberry32((Math.imul(params.seed, 0x9e3779b1) ^ 0x7ab1b17) >>> 0);
  const { height: H, width: W } = params;
  const V = params.species.vase!;
  const B = new Blades();
  const groupPos: number[] = [], wait: number[] = [], every: number[] = [];
  const seg: number[] = [];
  const foot: { x: number; y: number; z: number; rad: number; a: number }[] = [];
  const R = W / 2;
  const stems = Math.round(clamp(W * V.stems.perWidth, V.stems.least, V.stems.most));
  const phase = r() * TAU, tone = gauss(r) * 0.08;
  // the crown's top: flat across the middle, falling at the edge, one side a little higher
  const tilt = range(r, -0.08, 0.08), tiltAz = r() * TAU;
  const topAt = (x: number, z: number) => H * (1 - 0.32 * ((x * x + z * z) / (R * R)) ** 1.4 + tilt * (x * Math.cos(tiltAz) + z * Math.sin(tiltAz)) / R);
  for (let i = 0; i < stems; i++) {
    const az = phase + i * GOLDEN + gauss(r) * 0.15;
    const rho = R * Math.sqrt((i + 0.5) / stems) * range(r, 0.8, 1.02);
    const tx = Math.cos(az) * rho, tz = Math.sin(az) * rho;
    const tip: V3 = [tx, topAt(tx, tz) * range(r, 0.84, 1.04), tz];
    const fr = rho * range(r, 0.08, 0.18) + 0.01;
    const a: V3 = [Math.cos(az + gauss(r) * 0.3) * fr, -0.02, Math.sin(az + gauss(r) * 0.3) * fr];
    const d0 = norm([(tip[0] - a[0]) * 0.6, 1, (tip[2] - a[2]) * 0.6]);
    const pts = limb(r, a, tip, d0, norm([(tip[0] - a[0]) * 0.15, 1, (tip[2] - a[2]) * 0.15]), 4, 0.035);
    const ra = range(r, V.stems.radius[0], V.stems.radius[1]), rb = ra * 0.5, rnd = r();
    let along = 0;
    for (let k = 0; k + 1 < pts.length / 3; k++) {
      const f0 = k / (pts.length / 3 - 1), f1 = (k + 1) / (pts.length / 3 - 1);
      const p0: V3 = [pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]], p1: V3 = [pts[k * 3 + 3], pts[k * 3 + 4], pts[k * 3 + 5]];
      seg.push(...p0, ra + (rb - ra) * f0, ...p1, ra + (rb - ra) * f1, 0.45 + 0.5 * (p1[1] / H), STEM, along, rnd);
      along += Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    }
    const at = (t: number): V3 => {
      const m = pts.length / 3 - 1, x = t * m, k = Math.min(m - 1, Math.floor(x)), f = x - k;
      return [pts[k * 3] + (pts[k * 3 + 3] - pts[k * 3]) * f, pts[k * 3 + 1] + (pts[k * 3 + 4] - pts[k * 3 + 1]) * f, pts[k * 3 + 2] + (pts[k * 3 + 5] - pts[k * 3 + 2]) * f];
    };
    const sd = norm([tip[0] - at(0.8)[0], tip[1] - at(0.8)[1], tip[2] - at(0.8)[2]]);
    const [u, v] = basis(sd);
    const out = rho / R;
    // thread-like leaves, ascending, up the stem's upper two thirds
    const g = wait.length;
    groupPos.push(tip[0], tip[1] * 0.7, tip[2]); wait.push(1); every.push(1);
    const nl = Math.round(range(r, V.needles.count[0], V.needles.count[1]));
    for (let k = 0; k < nl; k++) {
      const t = 0.12 + 0.82 * ((k + r()) / nl), phi = r() * TAU, lean = range(r, 0.18, 0.6);
      const e: V3 = [u[0] * Math.cos(phi) + v[0] * Math.sin(phi), u[1] * Math.cos(phi) + v[1] * Math.sin(phi), u[2] * Math.cos(phi) + v[2] * Math.sin(phi)];
      const ld = norm([sd[0] * Math.cos(lean) + e[0] * Math.sin(lean), sd[1] * Math.cos(lean) + e[1] * Math.sin(lean), sd[2] * Math.cos(lean) + e[2] * Math.sin(lean)]);
      const L = range(r, V.needles.length[0], V.needles.length[1]), p = at(t);
      B.add([p[0] + ld[0] * L, p[1] + ld[1] * L, p[2] + ld[2] * L], [-ld[0] * L, -ld[1] * L, -ld[2] * L], range(r, V.needles.width[0], V.needles.width[1]), norm(cross(ld, sd)), norm([tip[0], 0.6, tip[2]]), 0.5 + 0.45 * t, clamp(1 - out, 0, 1) * (1 - t) * 0.8, NEEDLE, 0.45 + 0.2 * t + tone + gauss(r) * 0.05, g, 1 - t + r() * 0.5);
    }
    // the cluster: a flat-topped corymb of small heads on the stem's tip
    if (r() < V.cluster.share) {
      const cg = wait.length;
      groupPos.push(tip[0], tip[1], tip[2]); wait.push(0); every.push(1);
      const cr = range(r, V.cluster.radius[0], V.cluster.radius[1]) * (0.8 + 0.4 * Math.min(1, W)), nh = Math.round((cr * cr * Math.PI) / 3.2e-5 * range(r, 0.8, 1.1));
      const lean: V3 = [tip[0] / Math.max(R, 0.1) * 0.25, 1, tip[2] / Math.max(R, 0.1) * 0.25];
      const hph = r() * TAU;
      for (let k = 0; k < nh; k++) {
        const q = Math.sqrt((k + 0.5) / nh), phi = hph + k * GOLDEN, dr = cr * q;
        const hx = tip[0] + Math.cos(phi) * dr, hz = tip[2] + Math.sin(phi) * dr;
        const hy = tip[1] + 0.01 - 0.35 * dr * dr / cr + gauss(r) * 0.004;
        const hd = norm([lean[0] + Math.cos(phi) * q * 0.45 + gauss(r) * 0.12, 1, lean[2] + Math.sin(phi) * q * 0.45 + gauss(r) * 0.12]);
        const L = range(r, 0.006, 0.0095);
        B.add([hx - hd[0] * L * 0.6, hy - hd[1] * L * 0.6, hz - hd[2] * L * 0.6], [hd[0] * L, hd[1] * L, hd[2] * L], L * range(r, 0.3, 0.42), norm(cross(hd, [Math.cos(phi + 1), 0, Math.sin(phi + 1)])), norm([hd[0] * 0.5, 1, hd[2] * 0.5]), 0.85 + 0.15 * (1 - q), 0.1 * q, FLOWER, 0.5 + 0.25 * (1 - q) + tone + gauss(r) * 0.1, cg, q * 0.5 + r() * 0.5);
        // the florets' top as the eye from above meets it: a small level fan on the head's top (a head is a cylinder, not a sliver)
        const fa = phi + range(r, -1, 1), fl = L * range(r, 0.55, 0.8), top: V3 = [hx + hd[0] * L * 0.4, hy + hd[1] * L * 0.4, hz + hd[2] * L * 0.4];
        B.add([top[0] - Math.cos(fa) * fl * 0.5, top[1] + gauss(r) * 0.0015, top[2] - Math.sin(fa) * fl * 0.5], [Math.cos(fa) * fl, range(r, -0.15, 0.25) * fl, Math.sin(fa) * fl], fl * range(r, 0.45, 0.6), [-Math.sin(fa), 0, Math.cos(fa)], [0, 1, 0], 0.95, 0.05 * q, FLOWER, 0.62 + 0.2 * (1 - q) + tone + gauss(r) * 0.08, cg, q * 0.5 + r() * 0.5);
      }
      foot.push({ x: tip[0], y: tip[1], z: tip[2], rad: cr * 1.15, a: 0.75 });
    } else foot.push({ x: tip[0], y: tip[1], z: tip[2], rad: 0.03, a: 0.4 });
  }
  const { blades, count } = ordered(B, groupPos, wait, every);
  const order: { o: number; rad: number }[] = [];
  for (let o = 0; o < seg.length; o += WOOD_FLOATS) order.push({ o, rad: Math.max(seg[o + 3], seg[o + 7]) });
  order.sort((p, q) => q.rad - p.rad);
  const woodCount = Math.min(MAX_WOOD, order.length);
  const wood = new Float32Array(woodCount * WOOD_FLOATS), woodRadii = new Float32Array(woodCount);
  for (let i = 0; i < woodCount; i++) { for (let k = 0; k < WOOD_FLOATS; k++) wood[i * WOOD_FLOATS + k] = seg[order[i].o + k]; woodRadii[i] = order[i].rad; }
  const radius = Math.max(B.reach, W * 0.4), footHalf = radius * 1.1;
  return { params, radius, top: B.top, blades, bladeCount: count, wood, woodCount, woodRadii, footprint: footprint(foot, footHalf, H), footHalf };
}

export function grow(params: PlantParams): Plant {
  const f = params.species.form;
  return f === 'tuft' ? growGrass(params) : f === 'vase' ? growVase(params) : growShrub(params);
}

/**
 * The library's plants: for each entry of the spec, `count` plants of its species sized by its Sizes (types.ts),
 * one random stream through them all in order. Wyoming's (species.ts wyomingLibrary) is the sage's specs to the
 * bit: 44 sagebrush from knee-high cushions to old chest-high mounds, 6 rabbitbrush, 8 tufts of bunchgrass.
 */
export function specs(spec: LibrarySpec): PlantParams[] {
  const seed = spec.seed;
  const r = mulberry32(seed ^ 0x5a6e11);
  const out: PlantParams[] = [];
  spec.entries.forEach((E, group) => {
    const Z = E.sizes ?? E.species.sizes, N = E.count;
    const [sa, sb, sc] = E.seeds ?? [7919 + 1009 * group, 104729, 13 + group];
    for (let i = 0; i < N; i++) {
      const f = i / Math.max(1, N - 1), w = Z.width;
      const width = w.law === 'geometric' ? w.from * w.ratio ** f * range(r, w.jitter[0], w.jitter[1])
        : w.law === 'step' ? w.from + i * w.step + range(r, w.jitter[0], w.jitter[1])
          : w.from + f * w.span + range(r, w.jitter[0], w.jitter[1]);
      let habit: Habit;
      if (typeof Z.habit === 'string') habit = Z.habit;
      else { const h = r() + (f - 0.5) * Z.habit.tilt; habit = h < Z.habit.cushion ? 'cushion' : h < Z.habit.round ? 'round' : 'leggy'; }
      const A = Z.aspect;
      const aspect = typeof A === 'number' ? A : Array.isArray(A) ? range(r, A[0], A[1]) : range(r, (A as Record<Habit, readonly [number, number]>)[habit][0], (A as Record<Habit, readonly [number, number]>)[habit][1]);
      const base = Z.base === undefined ? undefined : typeof Z.base === 'number' ? Z.base : range(r, Z.base[0], Z.base[1]);
      const tall = Z.tallFrom !== undefined && width > Z.tallFrom ? Z.tallK ?? 1 : 1;
      const raw = width * aspect * tall;
      const height = Math.max(Z.least ?? -Infinity, Math.min(Z.most ?? Infinity, base === undefined ? raw : raw + base));
      let dead = 0;
      if (typeof Z.dead === 'number') dead = Z.dead;
      else { const d = r(), band = Z.dead.find((q) => d < q[0]) ?? Z.dead[Z.dead.length - 1]; dead = range(r, band[1], band[2]); }
      let stalks: number;
      if (typeof Z.stalks === 'number') stalks = Z.stalks;
      else {
        const T = Z.stalks;
        const none = T.none !== undefined && r() < T.none;
        stalks = none ? 0 : T.pow !== undefined ? range(r, T.range[0], T.range[1]) ** T.pow : range(r, T.range[0], T.range[1]);
      }
      out.push({ seed: seed * sa + i * sb + sc, species: E.species, group, habit, height, width, dead, stalks });
    }
  });
  return out;
}
