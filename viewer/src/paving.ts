// Kerbs, pavements and the paint on the road. photocopy/paving.py gives them as lines: along each kerb a row of points with
// how broad the pavement is and how high, and for the paint a list of strips. Pavements are laid along their street, as
// they are built: the joints run with the kerb and square to it, not with the compass.
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, abs, attribute, cameraPosition, cos, dFdx, dFdy, dot, float, floor, fract, fwidth, int, length, max, min, mix, normalize, oneMinus, positionWorld, property, select, sign, sin, smoothstep, step, texture, uniformArray,
  transformNormalToView, vec2, vec3, vec4,
} from './nodes';
import { breath, inSpells } from './breath';
import { glints, sheen } from './glint';
import { lampLight, thrownLight } from './lamplight';
import { noiseTexture } from './noise';
import { sampleLayer, type Layers, type Terrain } from './terrain';
import { Bed, clear, layPaint, layRoad, type CarriageDoc } from './carriage';
import { Surfaces, type Surface } from './materials';
import type { Horizon } from './horizon';
import type { Ground } from './roads';
import type { Ring, Source, WorldDoc } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface PavingDoc { carriage?: CarriageDoc; /** squares and terraces: photocopy/squares.py */ squares?: { points: number; at: string; index: string }; skins?: { steep: number; list: Surface[] }; /** the library's material for each kind of pavement */ laid?: (string | null)[]; points: number; kerbs: string; strips: number; paint: string; /** first point, how many, surface, tint, the kerb's two colours, length of a painted band, a number of its own */ runs: number[][]; /** studs for the blind: x, z, the way in, how long, how deep, how far in, colour, bars instead */ /** along the middle of the open road: x, z, yaw, is it yellow */ studs?: { kind: 'iron' | 'plastic'; at: number[][] }; mats?: number[][] }

/** x, z, the way in, how broad, how high, metres along, a wall at its end, which way the slabs lie, how far off their first joint is, how high it is behind the kerb */
const TILE = 128;
/** what a kerb may be painted (the last is a wall faced with bricks): photocopy/paving.py KERB_PAINT */
const PAINTED = [null, [0.36, 0.030, 0.026], [0.58, 0.36, 0.035], [0.035, 0.12, 0.33], [0.045, 0.21, 0.085], [0.56, 0.55, 0.52], [0.185, 0.092, 0.068]] as const, BRICK = 6;
/** the kerb stone's width, and the channel water runs in before it */
const STONE = 0.15, CHANNEL = 0.32;
/** plain concrete among the close-up layers */
const FINE = 23;

/** how deep the slope behind a kerb let down is */
const RAMP = 1.4;
/** How high a pavement stands so far in from the road: a little more toward the wall, for the rain, and up from a kerb let down. */
const rise = (high: number, full: number, off: number, end: number): number => high + (full - high) * Math.min(1, Math.max(0, off - STONE) / Math.max(0.3, Math.min(RAMP, end) - STONE)) + Math.min(0.05, Math.max(0, off - STONE) * 0.012);

const STONES: [string, number][] = [['position', 3], ['normal', 3], ['at', 4], ['kerbA', 4], ['kerbB', 4], ['tint', 4], ['grid', 3]];

/** Triangles gathered by where they are, so that what is behind one's back is not drawn. */
class Tiles {
  private readonly m = new Map<string, { v: Record<string, number[]>; index: number[]; n: number }>();
  constructor(private readonly names: [string, number][]) {}
  at(x: number, z: number): { v: Record<string, number[]>; index: number[]; n: number } {
    const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
    let t = this.m.get(k);
    if (!t) this.m.set(k, (t = { v: Object.fromEntries(this.names.map(([n]) => [n, []])), index: [], n: 0 }));
    return t;
  }
  *meshes(mat: THREE.Material): Generator<void, THREE.Mesh[]> {
    const all: THREE.Mesh[] = [];
    for (const t of this.m.values()) {
      const g = new THREE.BufferGeometry();
      for (const [n, size] of this.names) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(t.v[n]), size));
      g.setIndex(t.index);
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      all.push(m);
      yield;
    }
    return all;
  }
}

export class Paving {
  readonly group = new THREE.Group();
  private up: Uint8Array | null = null;
  private road: Bed | null = null;
  private readonly n = 2048;
  private ring!: Ring;
  private ground!: Ground;

  static async load(src: Source, doc: WorldDoc, terrain: Terrain, layers: Layers): Promise<Paving> {
    const p = new Paving(), d = doc.paving;
    p.ring = doc.rings[0];
    p.ground = terrain;
    if (!d) return p;
    const c = doc.roads ? d.carriage : undefined;
    const [kerbs, paint, road, index, S, square, tri] = await Promise.all([src.bin(d.kerbs), src.bin(d.paint), c && src.bin(c.at), c && src.bin(c.index), d.skins && Surfaces.load(src, d.skins.list, d.skins.steep), d.squares && src.bin(d.squares.at), d.squares && src.bin(d.squares.index)]);
    p.up = new Uint8Array(p.n * p.n);
    if (c && S) {
      const r = await inSpells(layRoad(new Float32Array(road!), new Uint32Array(index!), c, terrain, doc.roads!, S, layers));
      p.group.add(...r.meshes);
      p.road = r.bed;
    }
    const stone = stoneMaterial(layers, S ?? null, d.laid ?? []);
    if (d.points) await inSpells(p.lay(new Float32Array(kerbs), d.runs, terrain, stone, d.mats ?? []));
    if (square && tri) await inSpells(p.open(new Float32Array(square), new Uint32Array(tri), terrain, stone));
    if (S) await inSpells(terrain.sink((x, z) => p.under(x, z), 0.14));
    await breath();
    if (d.strips && S) p.group.add(...layPaint(new Float32Array(paint), (x, z) => p.road?.height(x, z) ?? terrain.height(x, z) + 0.004, S));
    return p;
  }

  /** Leave out what the land and the houses hide, or with null nothing. */
  behind(land: Horizon | null): void {
    for (const m of this.group.children as THREE.Mesh[]) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox!;
      m.visible = !land?.hides(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y);
    }
  }

  /** How far the pavement stands over the ground here. */
  lift(x: number, z: number): number {
    if (!this.up) return 0;
    const { cx, cz, half } = this.ring, s = this.n / (half * 2), i = Math.floor((x - cx + half) * s), j = Math.floor((z - cz + half) * s);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? 0 : this.up[j * this.n + i] / 500;
  }

  private *lay(P: Float32Array, runs: number[][], ground: Ground, stone: THREE.Material, mats: number[][]): Generator<void, void> {
    const tiles = new Tiles(STONES);
    const up = this.up!, { cx, cz, half } = this.ring, cells = this.n / (half * 2);
    const mark = (x: number, z: number, h: number): void => {
      const i = Math.floor((x - cx + half) * cells), j = Math.floor((z - cz + half) * cells);
      if (i >= 0 && j >= 0 && i < this.n && j < this.n) up[j * this.n + i] = Math.max(up[j * this.n + i], Math.round(h * 500));
    };
    const POINT = P.length / runs.reduce((n, r) => Math.max(n, r[0] + r[1]), 0); // the last, its paint, is not in older worlds
    for (const [first, count, surface, r, g, b, kr, kg, kb, lr, lg, lb, band, seed, bare = 0] of runs) {
      // a lane paved from wall to wall, or across a square, has neither kerb nor channel
      let flat = true;
      for (let i = first; i < first + count && flat; i++) flat = P[i * POINT + 10] < 0.05 || P[i * POINT + 8] === 8; // (8: a line of flat stones set into such a lane)
      const own = flat ? -1 : seed + 2 * bare; // no kerb at all, or one the tar runs right up to
      for (let i = first; i < first + count - 1; i++) {
        if (!(i & 15)) yield;
        const o = i * POINT, q = o + POINT, t = tiles.at(P[o], P[o + 1]), base = t.n, let_ = P[o + 10] - P[o + 5] > 0.01 || P[q + 10] - P[q + 5] > 0.01 ? 1 : 0;
        const more = Math.max(1, Math.ceil(Math.max(P[o + 4], P[q + 4]) / (flat ? 0.9 : 1.8))) + let_, row = 8 + more + 1;
        // the slabs lie one way from this row to the next
        const cw = Math.cos(P[o + 8]), sw = Math.sin(P[o + 8]), v0 = P[o + 9] + STONE;
        // where the slabs turn to follow the kerb the mason cuts them along one line, and every joint ends there
        const turns = (k: number): boolean => k > first && k < first + count - 1 && (Math.abs(P[k * POINT + 8] - P[(k - 1) * POINT + 8]) > 0.004 || Math.abs(P[k * POINT + 9] - P[(k - 1) * POINT + 9]) > 0.02);
        const cutHere = turns(i), cutNext = !cutHere && turns(i + 1), long = Math.max(0.05, Math.hypot(P[q] - P[o], P[q + 1] - P[o + 1]));
        const paint = POINT > 11 ? PAINTED[P[o + 11]] : null, [cr, cg, cb] = paint ?? [kr, kg, kb];
        // (where a yard or a square goes on, it has points of its own along the line they meet in, and hair cracks would show the ground: so the last course runs in under it)
        for (const e of [o, q]) {
          const x = P[e], z = P[e + 1], nx = P[e + 2], nz = P[e + 3], wide = P[e + 4], high = P[e + 5], s = P[e + 6], wall = P[e + 7], full = P[e + 10];
          const end = Math.max(wide, STONE + 0.1), open = wall > 0.5 ? end : Math.max(STONE + 0.05, end - (flat ? 0.015 : 0.5)); // (stones that lie level with the tar beside them go down into it only at their very edge)
          // the ground's own lie here, which the pavement keeps
          const slope = (ax: number, az: number): number => (ground.height(x + nx * 0.3 + ax, z + nz * 0.3 + az) - ground.height(x + nx * 0.3 - ax, z + nz * 0.3 - az)) / 1.6;
          const ux = -slope(0.8, 0), uz = -slope(0, 0.8), l = Math.hypot(ux, 1, uz);
          // the road is laid evener than the ground, and the kerb goes with it
          const bed = (off: number): number | null => this.road?.height(x - nx * off, z - nz * off) ?? null, road = flat ? null : bed(0.06) ?? bed(0.15) ?? bed(0.3) ?? bed(0.6), by = road === null ? 0 : road + 0.03 - ground.height(x, z);
          const put = (off: number, h: number, part: number, face = false): void => {
            const px = x + nx * off, pz = z + nz * off, tar = part === 0 && road !== null ? this.road!.height(px - nx * 0.01, pz - nz * 0.01) ?? road - 0.01 : null, meets = flat && (e === first * POINT || e === (first + count - 1) * POINT) ? this.road?.height(px, pz) ?? null : null; // (its last course lies flush with the tar it ends at)
            t.v.position.push(px, meets !== null ? meets + (off > end - 0.01 ? -0.02 : 0.006) : tar !== null ? tar + (off ? 0.007 : 0.02) : ground.height(px, pz) + by * Math.max(0, 1 - Math.max(0, off) / 1.6) + h, pz);
            if (face) t.v.normal.push(-nx, 0, -nz); else t.v.normal.push(ux / l, 1 / l, uz / l);
            t.v.at.push(s, off, part, surface);
            t.v.kerbA.push(cr, cg, cb, !paint ? band : P[o + 11] === BRICK ? -2 : -1);
            if (paint) t.v.kerbB.push(kr, kg, kb, own); else t.v.kerbB.push(lr, lg, lb, own);
            t.v.tint.push(r, g, b, wall > 0.5 && wall < 1.5 ? end - off : 9); // 2: no wall, but a yard as high
            if (P[o + 8] > 7) t.v.grid.push(off, s + (off - wide / 2) * P[o + 9], 9 + wide); /* (more than 9: a street, and how broad) */ else t.v.grid.push(px * cw + pz * sw, pz * cw - px * sw - v0, e === o ? (cutHere ? 0 : cutNext ? long : 9) : cutHere ? long : cutNext ? 0 : 9);
            t.n++;
          };
          const top = (off: number): number => rise(high, full, off, end);
          const over = road === null ? 0.028 : 0; // stones run on under the channel
          put(-CHANNEL, 0.006 + over, 0); put(0, 0.022 + over, 0);
          put(0, -0.05, 1, true); put(0.015, high, 1, true);
          put(0.015, high, 2); put(STONE, high, 2);
          const foot = let_ ? Math.min(RAMP, open) : STONE;
          for (let m = 0; m <= more; m++) { const off = let_ && m === 0 ? STONE : foot + ((open - foot) * (m - let_)) / Math.max(1, more - let_); put(off, top(off) - (m ? 0 : 0.004), 3); }
          put(open, top(open), 3); put(wall > 1.5 ? end + 0.05 : end, wall > 1.5 ? top(end) - 0.006 : wall > 0.5 ? top(end) : flat ? top(end) - 0.02 : -0.05, 3);
        }
        // strips between the two rows; the last is nothing where a wall ends it
        for (const k of [...(flat ? [] : bare ? [2, 4] : [0, 2, 4]), ...Array.from({ length: more }, (_, m) => 6 + m), 7 + more]) t.index.push(base + k, base + k + row, base + k + 1, base + k + 1, base + k + row, base + k + row + 1);
        const W = P[o + 4], H = P[o + 5], len = Math.hypot(P[q] - P[o], P[q + 1] - P[o + 1]);
        for (let f = 0; f < 1; f += 0.2 / Math.max(len, 0.2)) for (let w = 0.05; w < W; w += 0.2) mark(P[o] + (P[q] - P[o]) * f + P[o + 2] * w, P[o + 1] + (P[q + 1] - P[o + 1]) * f + P[o + 3] * w, rise(H + (P[q + 5] - H) * f, P[o + 10], w, W));
      }
    }
    yield;
    const meshes = yield* tiles.meshes(stone);
    this.group.add(...meshes);
    if (!mats.length) return;
    const near = new Set<string>(), key = (x: number, z: number): string => `${Math.round(x / 4)},${Math.round(z / 4)}`;
    for (const [x, z] of mats) for (const a of [-2, 0, 2]) for (const b of [-2, 0, 2]) near.add(key(x + a, z + b));
    const beds = meshes.map((m) => { const q = m.geometry.getAttribute('position').array, part = m.geometry.getAttribute('at').array; return new Bed(q, m.geometry.index!.array, (i) => part[i * 4 + 2] > 1.5 && near.has(key(q[i * 3], q[i * 3 + 2]))); });
    this.group.add(...layMats(mats, (x, z) => { for (const b of beds) { const h = b.height(x, z); if (h !== null) return h; } return ground.height(x, z) + this.lift(x, z); }));
  }

  /** Squares and terraces, from edge to edge. A point: x, z, how high, along the courses, across them, what it is laid with, its colour. */
  private *open(P: Float32Array, index: Uint32Array, ground: Ground, stone: THREE.Material): Generator<void, void> {
    const C = 9;
    [P, index] = yield* bend(P, index, C, ground);
    const tiles = new Tiles(STONES), had = new Map<string, number>(), { cx, cz, half } = this.ring, cells = this.n / (half * 2), up = this.up!;
    for (let i = 0; i < index.length; i += 3) {
      if (!(i & 63)) yield;
      const t = tiles.at(P[index[i] * C], P[index[i] * C + 1]), [a, b, c] = [0, 1, 2].map((k) => {
        const o = index[i + k] * C, x = P[o], z = P[o + 1], key = `${index[i + k]} ${Math.floor(P[index[i] * C] / TILE)},${Math.floor(P[index[i] * C + 1] / TILE)}`;
        let n = had.get(key);
        if (n !== undefined) return n;
        const ux = (ground.height(x - 1, z) - ground.height(x + 1, z)) / 2, uz = (ground.height(x, z - 1) - ground.height(x, z + 1)) / 2, l = Math.hypot(ux, 1, uz);
        t.v.position.push(x, ground.height(x, z) + P[o + 2], z); t.v.normal.push(ux / l, 1 / l, uz / l);
        t.v.at.push(P[o + 3], 2, 3, P[o + 5]); t.v.kerbA.push(0, 0, 0, 0); t.v.kerbB.push(0, 0, 0, 0); t.v.tint.push(P[o + 6], P[o + 7], P[o + 8], 9); t.v.grid.push(P[o + 3], P[o + 4], 9);
        had.set(key, (n = t.n++));
        return n;
      });
      t.index.push(a, b, c);
      const [p, q, r] = [0, 1, 2].map((k) => index[i + k] * C), n = Math.ceil(Math.max(Math.hypot(P[q] - P[p], P[q + 1] - P[p + 1]), Math.hypot(P[r] - P[p], P[r + 1] - P[p + 1])) * cells * 1.5) + 1;
      for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
        const at = (k: number): number => P[p + k] + ((P[q + k] - P[p + k]) * u + (P[r + k] - P[p + k]) * v) / n, col = Math.floor((at(0) - cx + half) * cells), row = Math.floor((at(1) - cz + half) * cells);
        if (col >= 0 && row >= 0 && col < this.n && row < this.n) up[row * this.n + col] = Math.max(up[row * this.n + col], Math.round(at(2) * 500));
      }
    }
    this.group.add(...(yield* tiles.meshes(stone)));
  }

  /** Is the ground covered here, and all round, by a road or by paving? */
  private under(x: number, z: number): boolean {
    for (const [a, b] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) if (this.lift(x + a, z + b) <= 0 && (this.road?.height(x + a, z + b) ?? null) === null) return false;
    return true;
  }

  /** How far the road lies over the ground here, or under it: risen to its middle for the rain, and evener than the ground. */
  crown(x: number, z: number): number {
    const h = this.road?.height(x, z) ?? null;
    return h === null ? 0 : h - this.ground.height(x, z);
  }
}

/** The triangles of a sheet, halved where the ground bends under one: an edge is cut by what lies at its own two ends and its middle, so the triangles on both sides agree. */
export function* bend(P: Float32Array, index: Uint32Array, C: number, ground: { height(x: number, z: number): number }): Generator<void, [Float32Array, Uint32Array]> {
  const more: number[] = [], age: number[] = [], out: number[] = [], cut = new Map<number, number>(), n = P.length / C, at = (i: number, k: number): number => (i < n ? P[i * C + k] : more[(i - n) * C + k]);
  const high = new Map<number, number>(), h = (i: number): number => { let y = high.get(i); if (y === undefined) high.set(i, (y = ground.height(at(i, 0), at(i, 1)))); return y; };
  const old = (i: number): number => (i < n ? 0 : age[i - n]); // how many halvings made it: three are enough, and slivers would go on for ever
  const middle = (a: number, b: number): number => {
    if (a > b) [a, b] = [b, a];
    const key = a * 2 ** 26 + b, had = cut.get(key);
    if (had !== undefined) return had;
    let m = -1;
    const now = Math.max(old(a), old(b)), x = (at(a, 0) + at(b, 0)) / 2, z = (at(a, 1) + at(b, 1)) / 2;
    if (now < 3 && Math.hypot(at(a, 0) - at(b, 0), at(a, 1) - at(b, 1)) > 0.6 && Math.abs(ground.height(x, z) - (h(a) + h(b)) / 2) > 0.012) {
      m = n + more.length / C;
      age.push(now + 1);
      for (let k = 0; k < C; k++) more.push((at(a, k) + at(b, k)) / 2);
    }
    cut.set(key, m);
    return m;
  };
  const split = (a: number, b: number, c: number): void => {
    const ab = middle(a, b), bc = middle(b, c), ca = middle(c, a), some = +(ab >= 0) + +(bc >= 0) + +(ca >= 0);
    if (!some) out.push(a, b, c);
    else if (some === 3) { split(a, ab, ca); split(ab, b, bc); split(ca, bc, c); split(ab, bc, ca); }
    else if (ab < 0) { if (bc < 0) { split(a, b, ca); split(ca, b, c); } else if (ca < 0) { split(a, b, bc); split(a, bc, c); } else { split(ca, bc, c); split(a, b, bc); split(a, bc, ca); } }
    else if (bc >= 0) { split(ab, b, bc); split(a, ab, bc); split(a, bc, c); }
    else if (ca >= 0) { split(a, ab, ca); split(ab, b, c); split(ab, c, ca); }
    else { split(a, ab, c); split(ab, b, c); }
  };
  for (let i = 0; i < index.length; i += 3) {
    if (!(i & 1023)) yield;
    split(index[i], index[i + 1], index[i + 2]);
  }
  if (!more.length) return [P, index];
  const all = new Float32Array(P.length + more.length);
  all.set(P); all.set(more, P.length);
  return [all, new Uint32Array(out)];
}

/** How far one is into the joint between slabs of this size, 0 to 1, and a number for the slab one stands on. `bond` shifts every other row by half. */
const slabs = (p: N, size: N, gap: N, bond: N): { joint: N; id: N; /** metres to the nearest joint each way, and which way that is */ near: N; to: N; /** where in the slab, 0 to 1 */ in: N } => {
  const row = floor(p.y.div(size.y)), q = vec2(p.x.div(size.x).add(row.mul(bond)), p.y.div(size.y)), f = fract(q), w = fwidth(p).toVar();
  const near = min(f, oneMinus(f)).mul(size), soft = max(w, 0.002);
  // far off, where several joints fall into one pixel, it has what they cover together
  const line = (d: N, s: N, long: N) => mix(oneMinus(smoothstep(gap.sub(s.mul(0.5)).max(0), gap.add(s), d)).mul(gap.mul(2).div(max(s, gap.mul(2))).min(1)), gap.mul(2).div(long).min(1), smoothstep(0.25, 0.7, s.div(long)));
  return { joint: max(line(near.x, soft.x, size.x), line(near.y, soft.y, size.y)), id: fract(sin(dot(floor(q), vec2(127.1, 311.7))).mul(43758.5453)), near, to: sign(f.sub(0.5)), in: f };
};

/** Broken stones of about `size` that show in ground concrete: how pale each is, up to 1. `turn`: how far their rows are turned, so that no two layers' rows agree and none is seen. */
const pebbles = (at: N, size: number, turn: number): N => {
  const p = vec2(at.x.mul(Math.cos(turn)).sub(at.y.mul(Math.sin(turn))), at.x.mul(Math.sin(turn)).add(at.y.mul(Math.cos(turn)))).toVar();
  const c = floor(p.div(size)), h = fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)))).mul(43758.5453)).toVar(), d = p.div(size).sub(c).sub(h.xy.mul(0.56).add(0.22)).mul(h.z.mul(0.9).add(0.95)).toVar(), a = h.z.mul(6.28);
  const u = abs(d.x.mul(cos(a)).add(d.y.mul(sin(a)))), v = abs(d.y.mul(cos(a)).sub(d.x.mul(sin(a))));
  return smoothstep(0.34, 0.26, max(max(u, v.mul(1.4)), u.add(v).mul(0.76))).mul(step(0.3, fract(h.x.add(h.z).mul(37.7)))).mul(h.y.mul(0.75).add(0.25));
};

/** Old gum, trodden flat: how much of it lies here, and how pale it is. `busy` 0 to 1. */
const gums = (p: N, busy: N, w: N): { much: N; pale: N } => {
  let much: N = float(0), pale: N = float(0);
  for (const [size, turn] of [[0.31, 0], [0.19, 7.3]]) {
    const q = p.add(turn).div(size), c = floor(q), h = fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(419.2, 371.9)))).mul(43758.5453)).toVar();
    const d = q.sub(c).sub(h.xy.mul(0.74).add(0.13)).mul(size), r = h.z.mul(h.z).mul(h.z).mul(0.017).add(0.007), i = fract(h.x.mul(91.7).add(h.y.mul(37.3)));
    const on = step(i, busy).mul(smoothstep(r.add(w), r.sub(w.max(0.0015)), length(d.mul(vec2(1, h.y.mul(0.5).add(0.8)))))).mul(r.div(w.max(1e-4)).min(1));
    pale = mix(pale, step(0.86, fract(h.z.mul(53.1))), step(much, on)); much = max(much, on);
  }
  return { much, pale };
};


function stoneMaterial(layers: Layers, S: Surfaces | null, skins: (string | null)[]): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  mat.userData.snow = 'paved';
  mat.positionNode = clear(0);
  const pN = property('vec3', 'pvN'), pR = property('float', 'pvR'), pC = property('vec3', 'pvC'), pE = property('vec3', 'pvE');
  mat.colorNode = Fn(() => {
    const at = attribute('at', 'vec4').toVar(), tint = attribute('tint', 'vec4').toVar(), ka = attribute('kerbA', 'vec4').toVar(), kb = attribute('kerbB', 'vec4').toVar();
    const p = positionWorld, s = at.x, t = at.y, at3 = attribute('grid', 'vec3').toVar(), G = at3.xy.toVar(), part = floor(at.z.add(0.5)), kind = floor(at.w.add(0.5)).toVar(), dist = length(p.sub(cameraPosition)).toVar();
    const is = (k: number) => k === 5 ? max(step(abs(kind.sub(5)), 0.5), step(6.5, kind)) : step(abs(kind.sub(k)), 0.5); // 7: blocks as well, but laid in a herringbone
    const flat = select(abs(part.sub(1)).lessThan(0.5), vec2(s, p.y), p.xz).toVar(); // a kerb's face stands up
    const n1 = texture(noiseTexture(), flat.div(3.7)).b, n2 = texture(noiseTexture(), p.xz.div(17)).b, n3 = texture(noiseTexture(), flat.div(0.9)).r;
    const fine = sampleLayer(layers, flat.div(1.7), int(FINE)), rock = sampleLayer(layers, vec2(s, t).div(1.1), int(3));
    // size of a slab, along the street and across it: concrete bays, flagstones, small squares, setts, tar, blocks, stone
    const size = vec2(1.52, 1.52).mul(is(0)).add(vec2(0.9, 0.6).mul(is(1))).add(vec2(0.4, 0.4).mul(is(2))).add(vec2(0.105, 0.105).mul(is(3))).add(vec2(1e4, 1e4).mul(is(4))).add(vec2(0.2, 0.1).mul(is(5))).add(vec2(0.75, 0.5).mul(is(6))).toVar();
    const gap = is(0).mul(0.0055).add(is(1).mul(0.004)).add(is(2).mul(0.0035)).add(is(3).mul(0.008)).add(is(5).mul(0.003)).add(is(6).mul(0.005)).add(1e-4).toVar();
    const wob = vec2(n3, n1).sub(0.5).mul(is(3).mul(0.03));
    const J = slabs(G.add(wob), size, gap, is(1).add(is(5)).add(is(6)).mul(0.5));
    const mitre = oneMinus(smoothstep(gap.sub(fwidth(at3.z).mul(0.5)).max(0), gap.add(fwidth(at3.z).max(0.002)), at3.z)).mul(gap.mul(2).div(max(fwidth(at3.z), gap.mul(2))).min(1)).mul(oneMinus(is(3))).mul(oneMinus(is(4)));
    J.joint = max(J.joint, mitre).toVar();
    J.near = min(J.near, vec2(at3.z)).toVar();
    const vary = is(0).mul(0.26).add(is(1).mul(0.16)).add(is(2).mul(0.12)).add(is(3).mul(0.34)).add(is(5).mul(0.22)).add(is(6).mul(0.2)), shown = smoothstep(130, 25, dist);
    // here and there a slab was taken up and laid again
    const tar = is(4);
    const base = mix(tint.rgb, tint.rgb.mul(vec3(0.50, 0.51, 0.535)), tar); // tar that only feet tread turns grey
    // the library's own slabs, setts and blocks, laid along the street
    const T = { tint: vec3(1).toVar(), slope: vec2(0).toVar(), rough: float(0.86).toVar(), on: 0 };
    if (S && skins.some((q) => q && S.at(q) >= 0)) {
      const which = (uniformArray(Array.from({ length: 8 }, (_, i) => Math.max(0, S.at(skins[i] ?? ''))), 'float') as N).element(int(kind)).toVar(), m = S.fact(S.metres, which).toVar(), q = G.div(m).toVar();
      const r = S.read(which, q, dFdx(q), dFdy(q));
      // (the bricks' own colours are shares of a red one: on grey blocks they came out pink, blue and cream)
      const hue = max(max(tint.r, tint.g), tint.b).toVar(), red = smoothstep(0.2, 0.5, hue.sub(min(min(tint.r, tint.g), tint.b)).div(max(hue, 1e-3))), pale = dot(r.tint, vec3(0.2126, 0.7152, 0.0722));
      T.tint.assign(mix(r.tint, mix(vec3(pale), r.tint, mix(float(0.18), float(1), red)), is(5))); T.slope.assign(r.slope); T.rough.assign(S.fact(S.rough, which)); T.on = 1;
    }
    // the library's slabs lie in courses of 60 cm, 90 and 60 long by turns: no two are of one batch, and where they are dark, as on New
    // York's plazas, some are ground down to the pale stones in them
    const row = floor(G.y.div(0.6)), turn_ = row.sub(floor(row.div(3)).mul(3)), sixty = step(abs(turn_.sub(1)), 0.5), cut = floor(G.x.sub(sixty.mul(0.3)).sub(step(1.5, turn_).mul(0.45)).div(mix(float(0.9), float(0.6), sixty)));
    const lot = fract(sin(vec2(row.mul(12.99).add(cut.mul(78.23)), row.mul(39.35).add(cut.mul(11.13)))).mul(43758.5453)).toVar(), plaza = step(tint.g, 0.14).toVar(), ground = step(0.85, lot.y).mul(plaza).toVar();
    const chip = max(pebbles(p.xz, 0.013, 0.4), max(pebbles(p.xz, 0.0083, 1.13), max(pebbles(p.xz, 0.0105, 2.05), pebbles(p.xz, 0.019, 2.71)))), chips = mix(chip, float(0.36), smoothstep(0.004, 0.02, max(fwidth(p.x), fwidth(p.z))));
    const batch = T.on ? lot.x.sub(0.5).mul(mix(float(0.24), float(0.52), plaza)).add(step(lot.y, 0.045).mul(0.2).mul(oneMinus(plaza))).add(1).mul(mix(float(1), chips.mul(1.15).add(0.88), ground)) : float(1);
    const ruled = T.on ? is(0) : float(1); // concrete is poured, and only ruled into squares
    // poured a few squares at a time, every pour its own grey, with a gap for the heat between one and the next
    const P = slabs(G.add(vec2(0.76, 0)), vec2(6.08, 4.56), float(0.009), float(0)), of = fract(J.id.mul(71.7)).toVar(), new_ = is(0).mul(step(0.94, of)).toVar(), dug = fract(vec2(J.id.mul(57.3), J.id.mul(23.9))).mul(0.3).toVar(),
      tarred = is(0).mul(step(0.982, fract(J.id.mul(83.1)))).mul(step(dug.x.add(0.06), J.in.x)).mul(step(J.in.x, dug.y.add(0.6))).mul(step(dug.y, J.in.y)).mul(step(J.in.y, dug.x.add(0.42))).toVar(); // dug up for a pipe, never just one slab of it
    const edge = min(J.near.x, J.near.y).toVar(), tooled = is(0).mul(smoothstep(0.062, 0.05, edge)).mul(smoothstep(0.03, 0.008, max(fwidth(G.x), fwidth(G.y)))).toVar(); // smoothed along the joint with an iron
    const bow = J.in.x.sub(0.5).mul(fract(J.id.mul(33.1)).sub(0.5)).add(texture(noiseTexture(), vec2(G.x.div(41), J.id)).b.sub(0.5).mul(0.42)).add(texture(noiseTexture(), vec2(G.x.div(8.3), J.id.add(0.3))).r.sub(0.5).mul(0.05));
    const off = J.in.y.sub(0.35).sub(fract(J.id.mul(9.7)).mul(0.3)).sub(bow).mul(size.y), steep = length(vec2(dFdx(off), dFdy(off))).div(max(length(vec4(dFdx(G), dFdy(G))).mul(0.71), 1e-6)).clamp(0.7, 3); // as wide where it runs steeply
    const split = is(0).mul(step(0.84, fract(J.id.mul(5.9)))).mul(oneMinus(smoothstep(0.0018, max(float(0.0045), fwidth(G.y).mul(1.2)), abs(off).div(steep)))).mul(smoothstep(26, 8, dist)).toVar();
    const mended = step(0.93, fract(J.id.mul(17.3))).mul(is(0).add(is(1)).add(is(6)).min(1)).mul(T.on ? is(0) : 1).mul(0.22);
    const walk = base.mul(J.id.sub(0.5).mul(vary).mul(ruled).mul(mix(float(0.35), float(1), shown)).add(1).sub(mended)).mul(oneMinus(J.joint.mul(0.62).mul(ruled)))
      .mul(P.id.sub(0.5).mul(0.2).mul(is(0)).add(1)).mul(oneMinus(P.joint.mul(is(0)).mul(0.5))).mul(new_.mul(0.32).add(1)).mul(tooled.mul(0.07).add(1)).mul(is(0).mul(smoothstep(0.034, 0.004, edge)).mul(-0.2).add(1)).mul(oneMinus(split.mul(0.6)))
      .mul(mix(vec3(1), mix(vec3(1.025, 1, 0.965), vec3(0.98, 1, 1.02), fract(J.id.mul(41.3).add(P.id))), is(0)))
      .mul(T.on ? T.tint : mix(mix(vec3(1), fine.tint, 0.8), rock.tint, tar)).mul(mix(float(1), batch, is(1))).toVar();
    // trodden dark, dirt gathered along walls, and old gum
    const feet = is(0).add(is(1)).add(is(2)).add(is(6)).min(1).toVar(), n4 = texture(noiseTexture(), p.xz.div(5.3)).toVar(), 
      // people stand and wait in some places, by a door, a corner, a stop, and that is where it lies thick; most of a pavement has hardly any
      busy = smoothstep(0.5, 0.8, n4.g).mul(smoothstep(0.35, 0.7, texture(noiseTexture(), p.xz.div(1.7).add(0.37)).b)).mul(0.5).add(0.012);
    const gum = gums(p.xz, busy.mul(feet), fwidth(p.xz).length()), spilt = smoothstep(0.60, 0.74, texture(noiseTexture(), p.xz.div(2.9)).g).mul(smoothstep(0.45, 0.6, n3.mul(0.5).add(n4.r.mul(0.5)))).mul(feet).toVar();
    walk.assign(mix(walk, vec3(0.052, 0.052, 0.054).mul(rock.tint), tarred));
    walk.mulAssign(n2.sub(0.5).mul(0.22).add(n1.sub(0.5).mul(0.16)).add(n4.b.sub(0.5).mul(0.14)).add(1).mul(oneMinus(spilt.mul(0.24))));
    walk.assign(mix(walk, mix(walk.mul(0.46), base.mul(1.18), gum.pale), gum.much.mul(0.85)));
    // a street of bricks or setts is driven on: rubber and oil lie dark where the wheels go and drip between them, and its own colour lasts along the edges
    const street = step(9.5, at3.z), broad = at3.z.sub(9).max(0.1).toVar(), mid = abs(t.sub(broad.div(2))).toVar(), lane_ = select(broad.greaterThan(4.6), abs(mid.sub(broad.div(4))), mid).add(n1.sub(0.5).mul(0.35)).toVar(),
      wheeled = smoothstep(0.42, 0.05, abs(lane_.sub(0.76))), oiled = smoothstep(0.42, 0.0, lane_).mul(0.7), kept = smoothstep(1.25, 1.9, lane_).mul(smoothstep(0, 0.35, broad.div(2).sub(mid))),
      patchy = texture(noiseTexture(), vec2(s.div(23), t.div(2.7))).b.mul(0.7).add(0.6);
    const driven = max(wheeled, oiled).mul(patchy).mul(street).clamp(0, 1).toVar();
    walk.assign(mix(walk, vec3(dot(walk, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(0.74, 0.70, 0.68)), driven.mul(0.5)));
    walk.mulAssign(mix(vec3(1), vec3(1.10, 0.98, 0.93), kept.mul(street)));
    // black where no broom reaches: along the walls, and in the seam behind the kerb
    const wallward = smoothstep(0, 1, tint.w.div(n1.mul(0.5).add(n3.mul(0.35)).add(0.1))), seam = oneMinus(smoothstep(0.004, max(float(0.013), fwidth(t).mul(1.5)), abs(t.sub(STONE + 0.006)))).mul(step(0, kb.w)).toVar();
    walk.mulAssign(mix(float(0.52), float(1), wallward).mul(oneMinus(seam.mul(0.6))).mul(mix(float(0.86), float(1), smoothstep(0, 0.35, t.sub(STONE).add(n1.sub(0.5).mul(0.3)).add(step(kb.w, -0.5))))));
    // kerbs and channels are cast of the same concrete, or cut from stone as fine
    const cast = S?.at('pave-concrete') ?? -1, C = { tint: fine.tint as N, slope: vec2(0) as N };
    if (S && cast >= 0) { const m = S.metres[cast], q = vec2(s, select(abs(part.sub(1)).lessThan(0.5), p.y, t)).div(m).toVar(), r = S.read(cast, q, dFdx(q), dFdy(q)); C.tint = mix(r.tint, vec3(1), step(abs(part.sub(1)), 0.5).mul(0.55)); C.slope = r.slope; } // (the face was cast against a board and not brushed)
    // kerb stones a metre long, some painted in bands and the paint worn at the edge
    const stone = slabs(vec2(s, float(0.5)), vec2(mix(float(0.95), float(2.4), is(0)), float(1)), float(0.004), float(0));
    // or one length of it all in one colour, and then `kerbB` is the stone
    const solid = step(ka.w, -0.5), bare = mix(ka.rgb, kb.rgb, solid);
    const banded = step(0.01, ka.w), second = step(0.5, fract(s.div(max(ka.w, 0.01).mul(2)))), coat = smoothstep(mix(float(0.30), float(0.27), solid), mix(float(0.52), float(0.36), solid), mix(n3.mul(0.5).add(n1.mul(0.5)), texture(noiseTexture(), flat.div(vec2(1.9, 0.5))).b.mul(0.75).add(n3.mul(0.25)), solid)).mul(max(banded, solid));
    const paint_ = mix(mix(ka.rgb.mul(1.35), kb.rgb, second), ka.rgb, solid);
    const faced = S && S.at('pave-brick') >= 0 ? step(ka.w, -1.5) : float(0), kerb = mix(bare.mul(stone.id.sub(0.5).mul(0.24).add(1)).mul(C.tint), paint_, coat.mul(0.85)).mul(oneMinus(stone.joint.mul(0.5))).mul(n1.sub(0.5).mul(0.14).add(0.98)).toVar();
    if (S && S.at('pave-brick') >= 0) { // a low wall is faced with bricks, under a coping
      const i = S.at('pave-brick'), q = flat.div(S.metres[i] * 0.66).toVar(), r = S.read(i, q, dFdx(q), dFdy(q));
      kerb.assign(mix(kerb, mix(ka.rgb.mul(r.tint), kb.rgb.mul(C.tint), step(1.5, part)), faced));
    }
    // in New York half of them are nosed with steel, browned a little, and rubbed bright by tyres
    const nosed = step(1.5, kb.w).mul(step(0.45, fract(kb.w.mul(7.7)))).mul(oneMinus(faced)).toVar(), nose = nosed.mul(max(step(part, 1.5), smoothstep(0.052, 0.048, t))).toVar(), rise_ = select(part.lessThan(1.5), p.y, t), rubbed = smoothstep(0.42, 0.75, texture(noiseTexture(), vec2(s.div(2.3), rise_.div(0.42))).b.mul(0.65).add(texture(noiseTexture(), vec2(s.div(0.9), rise_.div(0.29).add(0.4))).g.mul(0.35))).toVar();
    kerb.assign(mix(kerb, mix(mix(vec3(0.076, 0.076, 0.077), vec3(0.088, 0.080, 0.073), n1.mul(0.6)), vec3(0.128, 0.128, 0.129), rubbed.mul(0.45)), nose));
    // the steel comes in ten-foot lengths, and rusts where two of them meet and along its foot
    const plate_ = fract(s.div(3.05)).sub(0.5).abs().mul(-3.05).add(1.525), fine_ = max(fwidth(s), 1e-4), eaten = max(smoothstep(0.09, 0.0, plate_.add(n3.sub(0.5).mul(0.12))), smoothstep(0.62, 0.78, texture(noiseTexture(), vec2(s.div(2.1), rise_.div(0.8))).r).mul(0.7));
    kerb.assign(mix(kerb, vec3(0.098, 0.056, 0.034), eaten.mul(nose).mul(0.6)));
    kerb.mulAssign(oneMinus(smoothstep(max(float(0.0035), fine_), 0, plate_).mul(nose).mul(float(0.0035).div(max(fine_, 0.0035))).mul(0.8)));
    // the face takes the splashes, and is dark at its foot; nobody treads on the rest of it, and the lit road before it shines on it. How high up it a spot is: `t` runs from five centimetres under the ground to the top, however far that is
    const climb = vec2(dFdx(p.y), dFdy(p.y)).length().div(vec2(dFdx(t), dFdy(t)).length().max(1e-7)).toVar(), above = t.mul(climb).sub(0.05);
    // tyres scuff every kerb, in long black streaks half way up
    const scuff = smoothstep(0.60, 0.74, texture(noiseTexture(), vec2(s.div(2.7).add(0.2), above.div(0.5))).g).mul(step(abs(part.sub(1)), 0.5)).mul(oneMinus(faced));
    kerb.mulAssign(oneMinus(scuff.mul(0.24)));
    kerb.mulAssign(select(part.lessThan(1.5), mix(float(0.74), float(1.12), smoothstep(0, 0.07, above.add(n3.sub(0.5).mul(0.06)))), float(1)));
    // the channel: concrete by an American kerb, else the road's own tar under a line of silt
    const silt = smoothstep(-0.22, 0, t.add(n1.sub(0.5).mul(0.2)));
    const channel = mix(vec3(0.082, 0.082, 0.084).mul(rock.tint), vec3(0.24, 0.235, 0.22).mul(C.tint).mul(oneMinus(stone.joint.mul(0.5))), is(0)).mul(oneMinus(silt.mul(0.42))).mul(n2.sub(0.5).mul(0.14).add(1));
    const col = select(part.lessThan(0.5), channel, select(part.lessThan(2.5), kerb, walk)).toVar();
    const n = normalize(attribute('normal', 'vec3')).toVar(), rel = mix(fine.relief, rock.relief, tar).xy.mul(smoothstep(60, 6, dist)).mul(0.7);
    // which way the street runs here, and which way is over the pavement
    const px = dFdx(p), py = dFdy(p), sx = dFdx(G.x), sy = dFdy(G.x), tx = dFdx(G.y), ty = dFdy(G.y), hand = sign(sx.mul(ty).sub(sy.mul(tx)));
    const A = normalize(px.mul(ty).sub(py.mul(tx)).mul(hand).add(vec3(1e-7, 0, 0))), B = normalize(py.mul(sx).sub(px.mul(sy)).mul(hand).add(vec3(0, 0, 1e-7)));
    const dip = J.to.mul(vec2(step(J.near.x, J.near.y), step(J.near.y, J.near.x))).mul(smoothstep(0.016, 0.004, edge)).mul(is(0)).mul(0.42).toVar(); // the ruled joint is a groove
    const lean = A.mul(T.slope.x.mul(oneMinus(tooled.mul(0.6))).negate()).add(B.mul(T.slope.y.mul(oneMinus(tooled.mul(0.6))))).add(A.mul(dip.x)).add(B.mul(dip.y)).mul(smoothstep(40, 4, dist).mul(0.8).add(0.1)), foot = step(2.5, part).mul(T.on);
    pN.assign(normalize(n.add(mix(vec3(rel.x, 0, rel.y).mul(oneMinus(nose.mul(0.8))), lean, foot))));
    pR.assign(select(part.lessThan(0.5), float(0.9), select(part.greaterThan(2.5), T.on ? T.rough.sub(driven.mul(0.12)).add(J.joint.mul(is(0)).mul(0.08)).sub(gum.much.mul(0.18)).sub(spilt.mul(0.07)).sub(n2.sub(0.35).max(0).mul(feet).mul(0.22)).clamp(0.3, 0.97) : float(0.86).sub(is(6).mul(0.22)).sub(is(2).mul(0.06)), mix(float(0.82), mix(float(0.7), float(0.42), rubbed), nose))));
    Discard(part.lessThan(0.5).and(kind.greaterThan(0.5)).and(float(T.on).greaterThan(0.5))); // only beside poured kerbs is the channel poured too; elsewhere the tar runs up to the stone
    pE.assign(glints(p, pN, oneMinus(pR).mul(1.4)).add(sheen(p, pN, mix(float(0.3), float(0.55), smoothstep(0.55, 0.95, pR)))));
    pC.assign(col);
    return vec4(col, 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.emissiveNode = pC.mul(lampLight(positionWorld).add(thrownLight(positionWorld, normalize(attribute('normal', 'vec3')), float(0)))).add(pE);
  mat.side = THREE.DoubleSide;
  mat.shadowSide = THREE.FrontSide;
  return mat;
}

/** Colours of the mats, linear, in the order of photocopy/paving.py: none, yellow, buff, white, grey, red. */
const MATS = [[0, 0, 0], [0.56, 0.38, 0.055], [0.40, 0.31, 0.19], [0.46, 0.45, 0.42], [0.17, 0.17, 0.17], [0.24, 0.065, 0.045]];

/** Studs, or bars to follow, let into the pavement for those who find their way with their feet. */
function layMats(mats: number[][], stand: (x: number, z: number) => number): THREE.Mesh[] {
  const pos: number[] = [], nor: number[] = [], at: number[] = [], tint: number[] = [], index: number[] = [];
  mats.forEach(([x, z, nx, nz, long, deep, off, colour, bars], i) => {
    const n = pos.length / 3, L = bars ? 1 : 5, D = 2;
    for (let a = 0; a <= L; a++) for (let b = 0; b <= D; b++) {
      const u = (a / L - 0.5) * long, v = off + (deep * b) / D, px = x + nx * v - nz * u, pz = z + nz * v + nx * u;
      pos.push(px, stand(px, pz) + 0.004, pz); nor.push(nx, 0, nz); at.push(u + long / 2, v - off, long, deep); tint.push(...MATS[colour], bars * 2 + ((i * 0.618) % 1));
      if (a < L && b < D) { const q = n + a * (D + 1) + b; index.push(q, q + D + 1, q + 1, q + 1, q + D + 1, q + D + 2); }
    }
  });
  const g = new THREE.BufferGeometry();
  for (const [k, v, size] of [['position', pos, 3], ['normal', nor, 3], ['at', at, 4], ['tint', tint, 4]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), size));
  g.setIndex(index);
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide }), pN = property('vec3', 'mtN'), pC = property('vec3', 'mtC');
  mat.userData.snow = 'paved';
  mat.positionNode = clear(0.002);
  mat.colorNode = Fn(() => {
    const at = attribute('at', 'vec4').toVar(), tint = attribute('tint', 'vec4').toVar(), p = positionWorld, inn = normalize(attribute('normal', 'vec3')).toVar(), bars = step(1, tint.w), w = max(fwidth(at.x), fwidth(at.y)).toVar(), near = smoothstep(0.03, 0.006, w).toVar();
    // truncated domes 60 mm apart, 23 mm broad and flat on top; or four bars along
    const c = fract(at.xy.div(0.06)).sub(0.5).mul(0.06), b = fract(at.y.div(0.075)).sub(0.5).mul(0.075), r = mix(length(c), abs(b), bars).toVar(), wide = mix(float(0.0125), float(0.017), bars);
    const top = smoothstep(wide.add(w.mul(0.5)), wide.sub(0.005).sub(w.mul(0.5)), r).toVar(), flank = top.mul(oneMinus(top)).mul(4).mul(near).toVar(), away = mix(c.div(r.max(1e-4)), vec2(0, sign(b)), bars);
    const across = vec3(inn.z.negate(), 0, inn.x);
    pN.assign(normalize(vec3(0, 1, 0).add(across.mul(away.x).add(inn.mul(away.y)).mul(flank.mul(0.9)))));
    const n = texture(noiseTexture(), p.xz.div(1.3)), f = texture(noiseTexture(), p.xz.div(0.21)), rim = smoothstep(0, 0.006, min(min(at.x, at.z.sub(at.x)), min(at.y, at.w.sub(at.y))));
    const tread = n.b.sub(0.5).mul(0.35).add(f.b.sub(0.5).mul(0.25));
    pC.assign(mix(tint.rgb, vec3(0.16, 0.15, 0.13), tread.add(0.30).clamp(0, 0.7)).mul(mix(float(0.86), top.mul(0.22).add(0.86), near)).mul(rim.mul(0.5).add(0.5)).mul(flank.mul(-0.2).add(1)));
    return vec4(pC, 1);
  })();
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = float(0.8);
  mat.emissiveNode = pC.mul(lampLight(positionWorld).add(thrownLight(positionWorld, vec3(0, 1, 0), float(0))));
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  m.matrixAutoUpdate = false;
  return [m];
}
