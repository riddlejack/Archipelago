// The near field's plants, grown in code from a seed: a tapering trunk, limbs to the crown's own masses, and the
// foliage as many small cards cut from the atlas (near-atlas.ts), each fixed in the crown at its own angle (none
// turns with the camera). Each kind is the tree his cover photograph shows at that place; no two share a seed.
// Everything is written in the slab's frame (metres, y up from the lake) into a Sink: one foliage run and one wood
// run for each stretch of shore, so a stretch behind the camera is not drawn.
import { CARDS, cellUv, mulberry } from './near-atlas';

export type V3 = [number, number, number];
export type Kind = 'round' | 'beech' | 'ball' | 'droop' | 'thuja' | 'lilac' | 'blossom' | 'shrub' | 'plum' | 'yew' | 'hazel';
export type Leafage = 'leaf' | 'lilac' | 'white';

export interface Plant {
  kind: Kind;
  /** the foot, on the drawn ground */
  x: number; y: number; z: number;
  /** height and crown radius, metres */
  h: number; r: number;
  seed: number;
  /** 0 the lakefront's trees, 1 the slope's (larger cards, fewer) */
  lod: 0 | 1;
  /** a leaf colour (linear) in place of the kind's own: the forest's (light.ts, leafOf) */
  leaf?: V3;
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const UP: V3 = [0, 1, 0];
/** a colour as linear rgb */
export const lin = (hex: number): V3 => {
  const c = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return [c((hex >> 16) & 255), c((hex >> 8) & 255), c(hex & 255)];
};

class Run {
  a: Float32Array;
  n = 0;
  constructor(cap = 1 << 15) { this.a = new Float32Array(cap); }
  need(k: number) {
    if (this.n + k <= this.a.length) return;
    const b = new Float32Array(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a.subarray(0, this.n));
    this.a = b;
  }
  done() { return this.a.slice(0, this.n); }
}
class Ints {
  a: Uint32Array;
  n = 0;
  constructor(cap = 1 << 15) { this.a = new Uint32Array(cap); }
  need(k: number) {
    if (this.n + k <= this.a.length) return;
    const b = new Uint32Array(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a.subarray(0, this.n));
    this.a = b;
  }
  done() { return this.a.slice(0, this.n); }
}

/** Foliage cards: position, uv, `crown` (xyz the facing of the leaf mass it belongs to, w how open to the sky),
 *  `tint` (the card's own leaf colour, linear); and what the card has in common with the whole crown, which is all
 *  that reads once a card is a few pixels across: `shape` (xyz the crown's own outward facing there, w how open the
 *  crown's outside is at that height) and `base` (the crown's mean leaf colour). */
export class Leaves {
  p = new Run(); u = new Run(); c = new Run(); t = new Run(); s = new Run(); b = new Run(); i = new Ints();
  verts = 0;
  /** A card from `at` along `d` (unit), facing `n` (unit, square to d). `fold` cups its two halves toward n.
   *  `shape`, `baseOpen`, `base`: the crown's at this card (see the class). */
  card(at: V3, d: V3, n: V3, length: number, width: number, cell: number, crown: V3, open: number, tint: V3, fold: number, flip: boolean,
    shape: V3 = crown, baseOpen = open, base: V3 = tint) {
    const w = cross(d, n);
    const [u0, v0, u1, v1] = cellUv(cell);
    const ua = flip ? u1 : u0, ub = flip ? u0 : u1, um = (u0 + u1) / 2;
    const hw = width / 2;
    const cols = fold > 0 ? 3 : 2;
    const k = cols * 2;
    this.p.need(k * 3); this.u.need(k * 2); this.c.need(k * 4); this.t.need(k * 3); this.s.need(k * 4); this.b.need(k * 3); this.i.need(fold > 0 ? 12 : 6);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < cols; col++) {
        const s = cols === 3 ? col - 1 : col * 2 - 1;
        const lift = cols === 3 && col !== 1 ? fold * hw : 0;
        const P = this.p.a, o = this.p.n;
        P[o] = at[0] + w[0] * s * hw + d[0] * row * length + n[0] * lift;
        P[o + 1] = at[1] + w[1] * s * hw + d[1] * row * length + n[1] * lift;
        P[o + 2] = at[2] + w[2] * s * hw + d[2] * row * length + n[2] * lift;
        this.p.n += 3;
        this.u.a[this.u.n++] = s < 0 ? ua : s > 0 ? ub : um;
        this.u.a[this.u.n++] = row ? v1 : v0;
        const C = this.c.a, oc = this.c.n;
        C[oc] = crown[0]; C[oc + 1] = crown[1]; C[oc + 2] = crown[2];
        // the foot of a card is deeper in the crown than its tip
        C[oc + 3] = open * (row ? 1 : 0.78);
        this.c.n += 4;
        const T = this.t.a, ot = this.t.n;
        T[ot] = tint[0]; T[ot + 1] = tint[1]; T[ot + 2] = tint[2];
        this.t.n += 3;
        const Sa = this.s.a, os = this.s.n;
        Sa[os] = shape[0]; Sa[os + 1] = shape[1]; Sa[os + 2] = shape[2]; Sa[os + 3] = baseOpen;
        this.s.n += 4;
        const Ba = this.b.a, ob = this.b.n;
        Ba[ob] = base[0]; Ba[ob + 1] = base[1]; Ba[ob + 2] = base[2];
        this.b.n += 3;
      }
    }
    const b = this.verts, I = this.i.a;
    let o = this.i.n;
    if (cols === 3) {
      I[o++] = b; I[o++] = b + 1; I[o++] = b + 4; I[o++] = b; I[o++] = b + 4; I[o++] = b + 3;
      I[o++] = b + 1; I[o++] = b + 2; I[o++] = b + 5; I[o++] = b + 1; I[o++] = b + 5; I[o++] = b + 4;
    } else {
      I[o++] = b; I[o++] = b + 1; I[o++] = b + 3; I[o++] = b; I[o++] = b + 3; I[o++] = b + 2;
    }
    this.i.n = o;
    this.verts += k;
  }
  get triangles() { return this.i.n / 3; }
}

/** Trunks, limbs and twigs: position, normal, uv (metres round, metres along), `tint` (rgb bark, a open-ness). */
export class Wood {
  p = new Run(); n = new Run(); u = new Run(); t = new Run(); i = new Ints();
  verts = 0;
  /** A tube along `pts` with a radius at each; `seg` sides. */
  tube(pts: V3[], rad: number[], seg: number, tint: V3, open0: number, open1: number) {
    const m = pts.length;
    if (m < 2) return;
    this.p.need(m * (seg + 1) * 3); this.n.need(m * (seg + 1) * 3); this.u.need(m * (seg + 1) * 2); this.t.need(m * (seg + 1) * 4);
    this.i.need((m - 1) * seg * 6);
    let tan = norm(sub(pts[1], pts[0]));
    let nx = norm(cross(tan, Math.abs(tan[1]) > 0.9 ? [1, 0, 0] : UP));
    let run = 0;
    for (let k = 0; k < m; k++) {
      if (k > 0) run += len(sub(pts[k], pts[k - 1]));
      tan = norm(sub(pts[Math.min(m - 1, k + 1)], pts[Math.max(0, k - 1)]));
      nx = norm(sub(nx, mul(tan, dot(nx, tan))));
      const bx = cross(tan, nx);
      const open = lerp(open0, open1, k / (m - 1));
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const dx = nx[0] * ca + bx[0] * sa, dy = nx[1] * ca + bx[1] * sa, dz = nx[2] * ca + bx[2] * sa;
        const P = this.p.a, o = this.p.n;
        P[o] = pts[k][0] + dx * rad[k]; P[o + 1] = pts[k][1] + dy * rad[k]; P[o + 2] = pts[k][2] + dz * rad[k];
        this.p.n += 3;
        const N = this.n.a, on = this.n.n;
        N[on] = dx; N[on + 1] = dy; N[on + 2] = dz;
        this.n.n += 3;
        this.u.a[this.u.n++] = (s / seg) * Math.PI * 2 * Math.max(rad[0], 0.05);
        this.u.a[this.u.n++] = run;
        const T = this.t.a, ot = this.t.n;
        T[ot] = tint[0]; T[ot + 1] = tint[1]; T[ot + 2] = tint[2]; T[ot + 3] = open;
        this.t.n += 4;
      }
    }
    const b = this.verts, I = this.i.a;
    let o = this.i.n;
    for (let k = 0; k < m - 1; k++) {
      for (let s = 0; s < seg; s++) {
        const a = b + k * (seg + 1) + s, c = a + seg + 1;
        I[o++] = a; I[o++] = c; I[o++] = a + 1; I[o++] = a + 1; I[o++] = c; I[o++] = c + 1;
      }
    }
    this.i.n = o;
    this.verts += m * (seg + 1);
  }
  get triangles() { return this.i.n / 3; }
}

export interface Sink { wood: Wood; leaf: Leaves; lilac: Leaves; white: Leaves }
export const makeSink = (): Sink => ({ wood: new Wood(), leaf: new Leaves(), lilac: new Leaves(), white: new Leaves() });

const bezier = (a: V3, c: V3, b: V3, t: number): V3 => {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1], u * u * a[2] + 2 * u * t * c[2] + t * t * b[2]];
};
const rand3 = (r: () => number): V3 => {
  const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), z, s * Math.sin(a)];
};
/** `v` with what lies along `d` taken out, unit; a fallback if nothing is left */
const square = (v: V3, d: V3): V3 => {
  const o = sub(v, mul(d, dot(v, d)));
  return len(o) > 1e-4 ? norm(o) : norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : UP));
};

export interface Spec {
  /** where the crown begins, a share of the height */
  cb: [number, number];
  /** the crown's radius at a share of its own height (0 its foot, 1 its top), 0..1 */
  profile: (t: number) => number;
  radius: (h: number, r: number) => number;
  /** leaf masses that stand out of the crown, and how far */
  bumps: number; amp: number;
  cells: readonly number[];
  /** a card's length, metres, and its width as a share of that */
  size: [number, number]; aspect: number;
  /** cards to a square metre of the crown's outside, and the share of more hanging inside */
  per: number; inner: number;
  /** 1 hanging, 0 held out, -1 held up */
  droop: number;
  /** how far the cards lie level */
  flat: number;
  /** how far the cards are scattered from the crown's facing (a clipped crown: little) */
  wild: number;
  leafA: number; leafB: number; deep: number; bark: number;
  habit: 'tree' | 'stems' | 'leader';
  mat: Leafage;
  fold: number;
}

const dome = (t: number) => Math.sqrt(Math.max(0, 4 * t * (1 - t)));
export const SPECS: Record<Exclude<Kind, 'droop'>, Spec> = {
  // a park tree in its first leaf: lime or maple, a full round head from a short clear stem
  round: {
    cb: [0.2, 0.28], profile: (t) => dome(t ** 0.82) ** 0.8, radius: (h, r) => Math.min(r, h * 0.42),
    bumps: 7, amp: 0.24, cells: CARDS.leaf, size: [0.56, 0.8], aspect: 0.95, per: 11, inner: 0.5, droop: 0.12, flat: 0.15, wild: 0.6,
    leafA: 0x3f8f1e, leafB: 0x86c42e, deep: 0x1f5216, bark: 0x5b5148, habit: 'tree', mat: 'leaf', fold: 0.22,
  },
  // beech on the slope: tall, the crown high in the stand, the new leaf the brightest thing in the valley
  beech: {
    cb: [0.34, 0.46], profile: (t) => dome(t ** 0.9) ** 0.72, radius: (h, r) => Math.min(r * 1.05, h * 0.3),
    bumps: 8, amp: 0.26, cells: CARDS.beech, size: [0.85, 1.15], aspect: 1.0, per: 6.2, inner: 0.25, droop: 0.2, flat: 0.45, wild: 0.6,
    leafA: 0x74b428, leafB: 0xb4d83e, deep: 0x3f7a20, bark: 0x8a8f88, habit: 'tree', mat: 'leaf', fold: 0.2,
  },
  // the clipped tree by the church: a tight ball on a clean stem
  ball: {
    cb: [0.4, 0.44], profile: dome, radius: (h, r) => Math.min(r, h * 0.3),
    bumps: 0, amp: 0, cells: [...CARDS.small, ...CARDS.leaf], size: [0.42, 0.56], aspect: 1.0, per: 20, inner: 0.22, droop: 0, flat: 0, wild: 0.28,
    leafA: 0x3f8a20, leafB: 0x6fb42a, deep: 0x245a18, bark: 0x4f463e, habit: 'tree', mat: 'leaf', fold: 0.2,
  },
  // thuja: a close column of flattened sprays held upright
  thuja: {
    cb: [0.03, 0.05], profile: (t) => Math.sqrt(sstep(0, 0.12, t)) * (1 - 0.93 * sstep(0.5, 1, t) ** 1.5), radius: (h) => Math.min(1.15, 0.42 + h * 0.07),
    bumps: 5, amp: 0.12, cells: CARDS.thuja, size: [0.5, 0.72], aspect: 0.7, per: 26, inner: 0.3, droop: -0.75, flat: 0, wild: 0.35,
    leafA: 0x2c6420, leafB: 0x5c9a2a, deep: 0x163a16, bark: 0x4a382c, habit: 'leader', mat: 'leaf', fold: 0.16,
  },
  // lilac in flower: many stems, a wide loose head
  lilac: {
    cb: [0.16, 0.24], profile: (t) => Math.sqrt(Math.max(0, 1 - t * t)) * sstep(0, 0.2, t) ** 0.35, radius: (h, r) => Math.min(r * 1.15, h * 0.66),
    bumps: 6, amp: 0.25, cells: CARDS.lilac, size: [0.55, 0.78], aspect: 1.0, per: 10, inner: 0.22, droop: -0.2, flat: 0.1, wild: 0.6,
    leafA: 0x4a8a2a, leafB: 0x6fae34, deep: 0x2c5c1e, bark: 0x4c443c, habit: 'stems', mat: 'lilac', fold: 0.2,
  },
  // a shrub or a small fruit tree in white blossom
  blossom: {
    cb: [0.18, 0.3], profile: (t) => dome(t ** 0.75) ** 0.8, radius: (h, r) => Math.min(r * 1.1, h * 0.6),
    bumps: 6, amp: 0.3, cells: CARDS.blossom, size: [0.5, 0.74], aspect: 1.0, per: 10, inner: 0.2, droop: 0.25, flat: 0.1, wild: 0.65,
    leafA: 0x4f8f2a, leafB: 0x7ab238, deep: 0x2c5c1e, bark: 0x43382e, habit: 'stems', mat: 'white', fold: 0.2,
  },
  // garden shrubs in new leaf
  shrub: {
    cb: [0.1, 0.2], profile: (t) => dome(t ** 0.7) ** 0.7, radius: (h, r) => Math.min(r, h * 0.62),
    bumps: 5, amp: 0.28, cells: [...CARDS.small, ...CARDS.leaf], size: [0.46, 0.66], aspect: 1.0, per: 11, inner: 0.25, droop: 0.1, flat: 0.1, wild: 0.6,
    leafA: 0x3f8a22, leafB: 0x7cba30, deep: 0x265a1a, bark: 0x40372e, habit: 'stems', mat: 'leaf', fold: 0.2,
  },
  // the purple-leaved plum beside the thujas
  plum: {
    cb: [0.22, 0.3], profile: (t) => dome(t ** 0.8) ** 0.75, radius: (h, r) => Math.min(r * 1.1, h * 0.5),
    bumps: 6, amp: 0.3, cells: CARDS.leaf, size: [0.5, 0.74], aspect: 0.95, per: 8, inner: 0.2, droop: 0.1, flat: 0.1, wild: 0.65,
    leafA: 0x5a2836, leafB: 0x8a3c4a, deep: 0x33161f, bark: 0x33292a, habit: 'tree', mat: 'leaf', fold: 0.2,
  },
  // yew: a dark close cone
  yew: {
    cb: [0.04, 0.08], profile: (t) => Math.sqrt(sstep(0, 0.2, t)) * (1 - t) ** 0.7, radius: (h, r) => Math.min(r * 0.8, h * 0.36),
    bumps: 5, amp: 0.16, cells: CARDS.spruce, size: [0.5, 0.75], aspect: 0.8, per: 20, inner: 0.3, droop: 0.15, flat: 0.3, wild: 0.5,
    leafA: 0x1c4424, leafB: 0x2f6a30, deep: 0x0f2616, bark: 0x4a372c, habit: 'leader', mat: 'leaf', fold: 0.18,
  },
  // hazel and young maple under the slope's trees: many stems, open
  hazel: {
    cb: [0.14, 0.24], profile: (t) => dome(t ** 0.72) ** 0.7, radius: (h, r) => Math.min(r * 1.05, h * 0.6),
    bumps: 6, amp: 0.3, cells: [...CARDS.leaf, ...CARDS.beech], size: [0.6, 0.85], aspect: 1.0, per: 7.5, inner: 0.2, droop: 0.15, flat: 0.25, wild: 0.65,
    leafA: 0x62a826, leafB: 0xa2d038, deep: 0x356e1e, bark: 0x4c443a, habit: 'stems', mat: 'leaf', fold: 0.2,
  },
};

/** A plant with a crown that can be drawn as an envelope: the broadleaves, the shrubs, thuja, yew. */
export function crowned(out: Sink, P: Plant, S: Spec) {
  const r = mulberry(Math.floor(P.seed * 1e6) + 17);
  const far = P.lod === 1;
  const H = P.h, R = S.radius(P.h, P.r) * (0.94 + 0.12 * r());
  const cb = lerp(S.cb[0], S.cb[1], r()) * H, cl = H - cb, yb = P.y + cb;
  const lean: V3 = [(r() - 0.5) * 0.07 * H, 0, (r() - 0.5) * 0.07 * H];
  // the stem's line: where the tree's middle is at a height (a lean that grows, and a slow wander)
  const wa = r() * 6.28, wb = r() * 6.28, wk = 0.012 * H;
  const axis = (y: number): V3 => {
    const s = Math.max(0, (y - P.y) / H);
    return [P.x + lean[0] * s * s + Math.sin(s * 5.1 + wa) * wk * s, y, P.z + lean[2] * s * s + Math.sin(s * 4.3 + wb) * wk * s];
  };
  // leaf masses: where a limb carries its leaves out past the rest
  const bumps: { d: V3; az: number; t: number; amp: number; sig: number; tone: number }[] = [];
  const dirAt = (az: number, t: number): V3 => {
    const ph = (1 - t) * Math.PI;
    return [Math.cos(az) * Math.sin(ph), Math.cos(ph), Math.sin(az) * Math.sin(ph)];
  };
  const a0 = r() * 6.28;
  for (let k = 0; k < S.bumps; k++) {
    const az = a0 + (k / S.bumps) * Math.PI * 2 + (r() - 0.5) * 0.9, t = k === 0 ? 0.9 : 0.24 + 0.6 * r();
    bumps.push({ d: dirAt(az, t), az, t, amp: S.amp * (0.6 + 0.7 * r()), sig: 0.2 + 0.14 * r(), tone: 0.88 + 0.24 * r() });
  }
  const primary = bumps.length;
  for (let k = 0; k < S.bumps * 2; k++) {
    const az = r() * 6.28, t = 0.12 + 0.8 * r();
    bumps.push({ d: dirAt(az, t), az, t, amp: S.amp * (0.3 + 0.4 * r()), sig: 0.05 + 0.05 * r(), tone: 0.9 + 0.2 * r() });
  }
  const swell = (az: number, t: number): [number, number] => {
    const d = dirAt(az, t);
    let s = 0, tone = 0, wsum = 0;
    for (const b of bumps) {
      const dd = (d[0] - b.d[0]) ** 2 + (d[1] - b.d[1]) ** 2 + (d[2] - b.d[2]) ** 2;
      const g = Math.exp(-dd / b.sig);
      s += b.amp * g;
      tone += b.tone * g; wsum += g;
    }
    return [1 - S.amp * 0.5 + s, wsum > 0.05 ? tone / wsum : 1];
  };
  const radius = (az: number, t: number) => R * S.profile(t) * swell(az, t)[0];
  const onCrown = (az: number, t: number, f: number): V3 => {
    const a = axis(yb + t * cl), q = radius(az, t) * f;
    return [a[0] + Math.cos(az) * q, a[1], a[2] + Math.sin(az) * q];
  };

  // --- wood ---
  const bark = lin(S.bark);
  const r0 = Math.max(0.035, 0.0105 * H ** 1.18) * (S.habit === 'stems' ? 0.5 : 1);
  const segT = far ? 5 : 7;
  if (S.habit === 'tree') {
    const fork = yb + cl * (S.bumps ? 0.26 : 0.42);
    const pts: V3[] = [], rad: number[] = [];
    const n = 6;
    for (let k = 0; k <= n; k++) {
      const y = lerp(P.y - 0.9, fork, k / n);
      pts.push(axis(y));
      rad.push(r0 * (k === 0 ? 1.5 : k === 1 ? 1.12 : lerp(1, 0.7, k / n)));
    }
    out.wood.tube(pts, rad, segT, bark, 0.85, 0.5);
    // the leader, on to the top
    const lp: V3[] = [], lr: number[] = [];
    for (let k = 0; k <= 4; k++) {
      const y = lerp(fork, yb + cl * 0.9, k / 4);
      lp.push(axis(y));
      lr.push(lerp(r0 * 0.62, 0.015, k / 4));
    }
    out.wood.tube(lp, lr, far ? 4 : 5, bark, 0.5, 0.4);
    // a limb to each leaf mass, rising from the stem and bowing out; then branches to the smaller masses
    const limbs: { a: V3; c: V3; b: V3; rad: number }[] = [];
    for (let k = 0; k < primary; k++) {
      const b = bumps[k];
      const from = axis(lerp(yb - cl * 0.04, fork, k === 0 ? 1 : r()));
      const to = onCrown(b.az, b.t, 0.8);
      const span = len(sub(to, from));
      const ctl = add(mix3(from, to, 0.42), [0, span * 0.2, 0]);
      const lrad = r0 * lerp(0.34, 0.5, r());
      limbs.push({ a: from, c: ctl, b: to, rad: lrad });
      const lp2: V3[] = [], lr2: number[] = [];
      const m = far ? 3 : 5;
      for (let q = 0; q <= m; q++) { lp2.push(bezier(from, ctl, to, q / m)); lr2.push(lerp(lrad, 0.014, (q / m) ** 0.8)); }
      out.wood.tube(lp2, lr2, far ? 4 : 5, bark, 0.5, 0.42);
    }
    if (!far && limbs.length) {
      for (let k = primary; k < bumps.length; k++) {
        const b = bumps[k];
        const to = onCrown(b.az, b.t, 0.9);
        let best = limbs[0], bd = 1e9;
        for (const l of limbs) { const dd = len(sub(l.b, to)); if (dd < bd) { bd = dd; best = l; } }
        const u = 0.4 + 0.35 * r();
        const from = bezier(best.a, best.c, best.b, u);
        const ctl = add(mix3(from, to, 0.5), [0, len(sub(to, from)) * 0.12, 0]);
        const brad = best.rad * lerp(0.5, 0.3, u);
        out.wood.tube([from, bezier(from, ctl, to, 0.5), to], [brad, brad * 0.6, 0.01], 4, bark, 0.45, 0.5);
      }
    }
  } else if (S.habit === 'stems') {
    const stems = 3 + Math.floor(r() * 3);
    for (let k = 0; k < stems; k++) {
      const az = a0 + (k / stems) * 6.28 + (r() - 0.5) * 0.8, t = 0.5 + 0.4 * r();
      const from: V3 = [P.x + Math.cos(az) * r0 * 1.6, P.y - 0.5, P.z + Math.sin(az) * r0 * 1.6];
      const to = onCrown(az, t, 0.72);
      const ctl: V3 = [lerp(from[0], to[0], 0.2), lerp(from[1], to[1], 0.72), lerp(from[2], to[2], 0.2)];
      const pts: V3[] = [], rad: number[] = [];
      const m = far ? 3 : 5;
      for (let q = 0; q <= m; q++) { pts.push(bezier(from, ctl, to, q / m)); rad.push(lerp(r0 * (0.75 + 0.5 * r()), 0.012, (q / m) ** 0.85)); }
      out.wood.tube(pts, rad, far ? 4 : 5, bark, 0.8, 0.4);
    }
  } else {
    const pts: V3[] = [], rad: number[] = [];
    for (let k = 0; k <= 4; k++) { pts.push(axis(lerp(P.y - 0.6, P.y + H * 0.8, k / 4))); rad.push(lerp(r0 * 1.2, 0.02, k / 4)); }
    out.wood.tube(pts, rad, 5, bark, 0.7, 0.3);
  }

  // --- foliage ---
  const leaves = out[S.mat];
  const steps = 48;
  const cdf = new Float32Array(steps + 1);
  let area = 0;
  for (let k = 0; k < steps; k++) {
    const t = (k + 0.5) / steps;
    area += (S.profile(t) + 0.06) * R * 2 * Math.PI * (cl / steps) * 1.12;
    cdf[k + 1] = area;
  }
  const grow = far ? 1.42 : 1;
  const outer = Math.round(area * S.per * (far ? 0.52 : 1));
  const count = Math.round(outer * (1 + S.inner));
  // (the forest's leaf, where given: its spread from crown to crown is the forest's, and inside the crown darker)
  const A = P.leaf ? mul(P.leaf, 0.9) : lin(S.leafA), B = P.leaf ? mul(P.leaf, 1.1) : lin(S.leafB), D = P.leaf ? mul(P.leaf, 0.45) : lin(S.deep);
  // the crown's mean leaf colour, which is what a card a few pixels across shows (near-field.ts)
  const base = mix3(A, B, 0.53);
  const cy = yb + cl * 0.5;
  for (let i = 0; i < count; i++) {
    const inside = i >= outer;
    const want = ((i % outer) + r()) / outer * area;
    let k = 0;
    while (k < steps - 1 && cdf[k + 1] < want) k++;
    const t = Math.min(0.995, (k + (want - cdf[k]) / Math.max(1e-6, cdf[k + 1] - cdf[k])) / steps);
    const az = i * 2.39996 + r() * 0.9;
    const f = inside ? 0.36 + 0.46 * r() : 0.9 + 0.13 * r();
    const [sw, tone] = swell(az, t);
    const p = onCrown(az, t, f);
    p[1] += (r() - 0.5) * 0.3;
    const ax = axis(p[1]);
    // which way the crown faces here
    const o = norm([(p[0] - ax[0]) / (R * R), (p[1] - cy) / ((cl / 2) * (cl / 2)), (p[2] - ax[2]) / (R * R)]);
    const j = rand3(r);
    const d = norm([
      o[0] * (1 - Math.abs(S.droop) * 0.6) + j[0] * S.wild,
      o[1] * (1 - Math.abs(S.droop) * 0.6) - S.droop + j[1] * S.wild * 0.8,
      o[2] * (1 - Math.abs(S.droop) * 0.6) + j[2] * S.wild,
    ]);
    const k2 = rand3(r);
    const face = square([o[0] * 0.6 + k2[0] * (1 - S.flat * 0.7) * S.wild * 1.5, o[1] * 0.6 + 0.3 + S.flat + k2[1] * S.wild, o[2] * 0.6 + k2[2] * (1 - S.flat * 0.7) * S.wild * 1.5], d);
    const length = lerp(S.size[0], S.size[1], r()) * grow * (inside ? 1.12 : 1);
    const hgt = sstep(0, 1, t);
    let tint = mix3(A, B, Math.min(1, r() * 0.75 + hgt * 0.3));
    if (inside) tint = mix3(tint, D, 0.6);
    tint = mul(tint, tone * (0.9 + 0.2 * r()));
    // open to the sky: the top and the standing masses most, the hollows between them and the crown's foot least
    const stand = S.amp > 0 ? sstep(1 - S.amp * 0.45, 1 + S.amp * 0.5, sw) : 1;
    const open = inside ? 0.16 + 0.3 * f : (0.5 + 0.5 * stand) * lerp(0.58, 1, hgt ** 0.7);
    const crown = norm([o[0] * 0.8 + face[0] * 0.38, o[1] * 0.8 + face[1] * 0.38 + 0.12, o[2] * 0.8 + face[2] * 0.38]);
    const at = S.droop > 0.6 ? p : sub(p, mul(d, length * 0.4));
    // and the crown's own: its outward facing here, how open its outside (or its inside) is at this height, and its
    // mean colour there (darker inside, as the cards there are)
    const outside = inside ? 0.16 + 0.3 * 0.6 : 0.75 * lerp(0.58, 1, hgt ** 0.7);
    leaves.card(at, d, face, length, length * S.aspect, S.cells[Math.floor(r() * S.cells.length)], crown, open, tint, far ? 0 : S.fold, r() > 0.5, o, outside, inside ? mix3(base, D, 0.6) : base);
  }
}

/** The tall dark conifer by the church's gable: a straight stem, whorls of boughs that leave it nearly level and
 *  fall away, the foliage hanging from them in long sprays; full below, thin enough near the top that the stem
 *  shows through. */
function drooping(out: Sink, P: Plant) {
  const r = mulberry(Math.floor(P.seed * 1e6) + 5);
  const far = P.lod === 1;
  const H = P.h, R = Math.min(P.r * 0.8, H * 0.23);
  const bark = lin(0x4a3a2e);
  const r0 = Math.max(0.05, 0.012 * H ** 1.15);
  const lean: V3 = [(r() - 0.5) * 0.04 * H, 0, (r() - 0.5) * 0.04 * H];
  const axis = (y: number): V3 => { const s = Math.max(0, (y - P.y) / H); return [P.x + lean[0] * s * s, y, P.z + lean[2] * s * s]; };
  const pts: V3[] = [], rad: number[] = [];
  for (let k = 0; k <= 8; k++) { pts.push(axis(lerp(P.y - 0.9, P.y + H * 0.985, k / 8))); rad.push(k === 0 ? r0 * 1.45 : lerp(r0, 0.02, (k / 8) ** 0.9)); }
  out.wood.tube(pts, rad, far ? 5 : 7, bark, 0.8, 0.55);
  const cb = H * 0.13, cl = H - cb;
  const whorls = Math.round(cl / (far ? 0.9 : 0.5));
  const A = lin(0x1c4424), B = lin(0x34702a), T = lin(0x5c9a32);
  const base = mix3(A, B, 0.5);
  for (let w = 0; w < whorls; w++) {
    const t = (w + 0.5 * r()) / whorls;
    const y = P.y + cb + t * cl * 0.97;
    const reach = ((1 - t) ** 0.62 * 0.9 + 0.1) * (0.6 + 0.6 * r());
    const nb = t > 0.9 ? 2 : 4 + Math.floor(r() * 2);
    let shape: V3 = UP;
    for (let b = 0; b < nb; b++) {
      if (r() < 0.1) continue; // a bough lost: the crown is not a cone
      const az = w * 2.4 + (b / nb) * Math.PI * 2 + (r() - 0.5) * 0.9;
      const L = Math.max(0.45, R * reach * (0.75 + 0.45 * r()));
      const out3: V3 = [Math.cos(az), 0, Math.sin(az)];
      shape = norm([out3[0], 0.5, out3[2]]);
      const from = axis(y);
      const fall = L * (0.32 + 0.42 * r()) * (0.5 + 0.7 * (1 - t));
      const to: V3 = [from[0] + out3[0] * L, from[1] - fall, from[2] + out3[2] * L];
      const ctl: V3 = [from[0] + out3[0] * L * 0.5, from[1] + L * 0.2, from[2] + out3[2] * L * 0.5];
      const brad = Math.max(0.016, r0 * (1 - t) * 0.3);
      const bp: V3[] = [], br: number[] = [];
      for (let q = 0; q <= 3; q++) { bp.push(bezier(from, ctl, to, q / 3)); br.push(lerp(brad, 0.008, q / 3)); }
      out.wood.tube(bp, br, 3, bark, 0.4, 0.7);
      const sprays = Math.max(2, Math.round(L / (far ? 0.5 : 0.27)));
      for (let s = 0; s < sprays; s++) {
        const u = 0.16 + 0.84 * ((s + r() * 0.7) / sprays);
        const at = bezier(from, ctl, to, u);
        const turn = r() * 6.28;
        const pair = !far && r() < 0.62 ? 2 : 1;
        const length = (0.95 + 0.85 * r()) * (0.68 + 0.42 * u) * (far ? 1.25 : 1) * (0.75 + 0.45 * (1 - t));
        for (let c = 0; c < pair; c++) {
          const j = rand3(r);
          const d = norm([out3[0] * 0.2 + j[0] * 0.26, -1, out3[2] * 0.2 + j[2] * 0.26]);
          const fa = turn + c * (1.2 + 0.8 * r());
          const face = square([Math.cos(fa), 0.12, Math.sin(fa)], d);
          const tint = mul(mix3(mix3(A, B, r()), T, u * u * 0.5 * r()), 0.86 + 0.26 * r());
          const open = lerp(0.36, 1, u) * lerp(0.6, 1, t);
          const crown = norm([out3[0] * 0.8 + face[0] * 0.25, 0.4, out3[2] * 0.8 + face[2] * 0.25]);
          out.leaf.card(at, d, face, length, length * 0.7, CARDS.droop[Math.floor(r() * 2)], crown, open, tint, far ? 0 : 0.18, r() > 0.5, shape, lerp(0.68, 1, u) * lerp(0.6, 1, t), base);
        }
      }
      // and the bough's own end, in leaf along its length
      const e0 = bezier(from, ctl, to, 0.5);
      const de = norm(sub(to, e0));
      out.leaf.card(e0, de, square([0, 1, 0], de), len(sub(to, e0)) * 1.3, 0.62, CARDS.spruce[0], norm([out3[0] * 0.6, 0.8, out3[2] * 0.6]), lerp(0.7, 1, t), mul(mix3(A, B, r()), 0.95), 0, r() > 0.5);
    }
  }
}

/** Grow one plant into the sink. */
export function grow(out: Sink, P: Plant) {
  if (P.kind === 'droop') drooping(out, P);
  else crowned(out, P, SPECS[P.kind]);
}
