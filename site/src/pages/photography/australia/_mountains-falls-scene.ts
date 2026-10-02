// The exposure band's scene, as geometry (used by _mountains-falls.ts): a stepped, fractured sandstone cliff in metres,
// seen from in front and a little below, and the water's paths over it, solved from the rock.
//
// Coordinates: x to the right, y up, z toward the camera. The cliff is four tiers stepping down toward the camera
// (the top tier farthest and highest), a back wall above them, a gully cut back on the right, two big boulders in
// the foreground, a leaning slab under the right of the second-lowest tier, and the pool at y = 0.
//
// A tier is the set { y < top(x, z), z < front(x, y) }: its lip line has notches (worn low points) and blocky steps;
// its front face is built of bedding rows split by slanted joints into blocks, each a tilted plane with bevelled
// edges; under each lip the face leans out (an overhang) and the lip's edge is rounded.
//
// The water: sources arrive on the top tier; on any tier top the water runs along the lip line downhill to the
// notches (each arrival is split by where its width drains), leaves each notch with the critical-flow speed of its
// discharge, outward along the lip's normal plus whatever sideways speed it brought, and falls ballistically until it
// strikes rock or the pool. Where it strikes a tier top it arrives there again; on the slab it runs down the dip as a
// chute and leaves the slab's lower edge as a new fall. Every landing gets a boil; pool landings get mist.
//
// Every function here has a GLSL twin in GLSL_SCENE below, written line for line from the same formulas and the same
// constants, so the paths solved here are the paths drawn there. Node runs this file for the assertions
// (scratchpad falls/check.ts).

export type V3 = [number, number, number];

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const sst = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const fract = (x: number) => x - Math.floor(x);
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));

export const G = 9.81;

/** The camera: eye, target, vertical field of view (degrees). The band is 2.35:1. */
export const CAM = { o: [0.2, 2.6, 14.5] as V3, at: [-0.2, 2.95, 0] as V3, vfov: 31 };
export function camBasis(aspect: number) {
  const f = norm(sub(CAM.at, CAM.o));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const th = Math.tan((CAM.vfov * Math.PI) / 360);
  return { o: CAM.o, f, r, u, th, aspect };
}
export type Basis = ReturnType<typeof camBasis>;
/** The ray through a point of the band (ndc -1..1, y up). */
export function rayDir(B: Basis, nx: number, ny: number): V3 {
  return norm(add(B.f, add(mul(B.r, nx * B.th * B.aspect), mul(B.u, ny * B.th))));
}
/** Where a world point falls on the band (ndc), and its distance along the view axis. */
export function project(B: Basis, p: V3) {
  const q = sub(p, B.o);
  const z = dot(q, B.f);
  return { x: dot(q, B.r) / (z * B.th * B.aspect), y: dot(q, B.u) / (z * B.th), z };
}

// --- the rock --------------------------------------------------------------------------------------------------
export interface Notch {
  x: number;
  /** depth below the lip line (m) and half-width (m) */
  d: number;
  w: number;
}
export interface Tier {
  name: string;
  /** lip height and front-face z at x = 0 (before flanks and notches) */
  y: number;
  z: number;
  /** how far the face leans out under the lip, over what height */
  ov: number;
  uh: number;
  /** bedding-row height and joint spacing (m), the lip line's tilt, how deep the gully cuts it */
  rowH: number;
  jw: number;
  tilt: number;
  cut: number;
  seed: number;
  /** the tier stops (drops away under the pool) beyond this x */
  right: number;
  /** the lip's plan: z += pa sin(pf x + ph), so lips run obliquely and the water leaves them at angles */
  pa: number;
  pf: number;
  ph: number;
  notches: Notch[];
}
export const NOTCH_MAX = 4;
export const TIERS: Tier[] = [
  {
    name: 'wall', y: 11.6, z: -9.2, ov: 0.9, uh: 2.0, rowH: 0.95, jw: 1.9, tilt: 0, cut: 0.9, seed: 1, right: 99, pa: 0.5, pf: 0.31, ph: 0.4,
    notches: [{ x: -1.0, d: 0.6, w: 3.4 }, { x: 3.0, d: 0.45, w: 1.4 }, { x: 5.3, d: 0.5, w: 0.6 }, { x: -6.0, d: 0.4, w: 1.0 }],
  },
  {
    name: 'T0', y: 7.7, z: -6.3, ov: 0.6, uh: 1.5, rowH: 0.8, jw: 1.7, tilt: 0.012, cut: 1.9, seed: 2, right: 99, pa: 0.75, pf: 0.42, ph: 2.1,
    notches: [{ x: -3.0, d: 0.55, w: 2.2 }, { x: 0.3, d: 0.5, w: 1.7 }, { x: 3.2, d: 0.4, w: 0.9 }, { x: -6.4, d: 0.3, w: 0.8 }],
  },
  {
    name: 'T1', y: 5.3, z: -3.6, ov: 0.5, uh: 1.2, rowH: 0.72, jw: 1.45, tilt: 0.02, cut: 3.3, seed: 3, right: 99, pa: 0.8, pf: 0.37, ph: 4.0,
    notches: [{ x: -1.6, d: 0.55, w: 2.4 }, { x: 1.9, d: 0.45, w: 1.1 }, { x: -5.0, d: 0.4, w: 1.1 }, { x: 3.25, d: 0.45, w: 0.6 }],
  },
  {
    name: 'T2', y: 3.1, z: -0.95, ov: 0.45, uh: 1.0, rowH: 0.62, jw: 1.3, tilt: 0.015, cut: 5.3, seed: 4, right: 99, pa: 0.7, pf: 0.45, ph: 0.9,
    notches: [{ x: -2.6, d: 0.5, w: 2.0 }, { x: 1.2, d: 0.5, w: 1.5 }, { x: 3.4, d: 0.35, w: 0.5 }, { x: -5.7, d: 0.3, w: 0.8 }],
  },
  {
    name: 'T3', y: 1.35, z: 1.7, ov: 0.32, uh: 0.7, rowH: 0.5, jw: 1.1, tilt: -0.02, cut: 0, seed: 5, right: -0.1, pa: 0.5, pf: 0.5, ph: 3.0,
    notches: [{ x: -2.4, d: 0.38, w: 1.6 }, { x: -5.1, d: 0.3, w: 0.9 }],
  },
];
export const GULLY = { x: 5.3, w: 1.35 };
export const POOL_Y = 0;

/** Boulders in the foreground: centre, half-extents, yaw (rad), rounding (m), one facet plane (normal, offset). */
export const BOULDERS = [
  { c: [-7.7, 0.7, 5.9] as V3, h: [2.0, 1.8, 1.5] as V3, yaw: 0.42, r: 0.55, fn: norm([0.35, 0.8, 0.5]), fo: 1.45 },
  { c: [6.6, 0.5, 4.6] as V3, h: [1.9, 2.2, 1.4] as V3, yaw: -0.36, r: 0.45, fn: norm([-0.3, 0.75, 0.6]), fo: 1.6 },
];

/** The leaning slab under T2's right notch: it dips down to the right and toward the camera. */
function slabFrame() {
  const az = norm([1, 0, 0.38]);
  const a = (34 * Math.PI) / 180;
  const u = norm([az[0] * Math.cos(a), -Math.sin(a), az[2] * Math.cos(a)]); // down the dip
  const v = norm(cross([0, 1, 0], u)); // along the strike (horizontal)
  const n = norm(cross(u, v)); // the top's normal
  const fixedN = n[1] < 0 ? mul(n, -1) : n;
  const fixedV = n[1] < 0 ? mul(v, -1) : v;
  return { c: [4.2, 1.3, 0.6] as V3, u, v: fixedV, n: fixedN, h: [2.25, 0.85, 0.45] as V3, r: 0.1 };
}
export const SLAB = slabFrame();

export function hash11(n: number) {
  let p = fract(n * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
export function hash12(a: number, b: number) {
  let x = fract(a * 0.1031);
  let y = fract(b * 0.1031);
  let z = fract(a * 0.1031);
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d;
  y += d;
  z += d;
  return fract((x + y) * z);
}

export const flankZ = (x: number) => 3.2 * sst(7.0, 12.0, Math.abs(x));
export const flankY = (x: number) => 2.6 * sst(6.8, 11.0, Math.abs(x));
export const gully = (x: number) => Math.exp(-(((x - GULLY.x) / GULLY.w) ** 4));
/** the notches' summed depth at x, and the strongest notch's mask (0..1) */
export function notchAt(i: number, x: number) {
  let sum = 0;
  let mask = 0;
  for (const n of TIERS[i].notches) {
    const q = ((x - n.x) / n.w) ** 2;
    const g = Math.exp(-q * q * q);
    sum += n.d * g;
    mask = Math.max(mask, g);
  }
  return { sum, mask };
}
/** the smooth lip line: the routing surface */
export function lipS(i: number, x: number, ns = notchAt(i, x).sum) {
  const T = TIERS[i];
  return T.y + flankY(x) + T.tilt * x - ns - 9 * sst(T.right - 0.4, T.right + 0.8, x);
}
export const zfb = (i: number, x: number) => TIERS[i].z + flankZ(x) - TIERS[i].cut * gully(x) + TIERS[i].pa * Math.sin(TIERS[i].pf * x + TIERS[i].ph);
function topBlk(i: number, x: number, mask: number) {
  const s = TIERS[i].seed;
  const c = x / 1.15 + s * 0.37;
  const b = Math.floor(c);
  const f = c - b;
  const h0 = hash11(b + s * 7.13) - 0.5;
  const h1 = hash11(b + 1 + s * 7.13) - 0.5;
  return (h0 + (h1 - h0) * sst(0.82, 1.0, f)) * 0.16 * (1 - mask);
}
export function top(i: number, x: number, z: number) {
  const n = notchAt(i, x);
  return lipS(i, x, n.sum) + topBlk(i, x, n.mask) + 0.04 * Math.max(0, zfb(i, x) - z);
}
/** the face's blocks: the offset (m, toward the camera) of the block at (x, y) */
export function face(i: number, x: number, y: number) {
  const T = TIERS[i];
  // bedding rows of uneven height (the warp keeps rc increasing with y), dipping a little and wavering
  const yy = y + 0.07 * x + 0.12 * Math.sin(0.6 * x + T.seed);
  const rc = yy / T.rowH + 0.32 * Math.sin((yy * 1.3) / T.rowH + T.seed) + T.seed * 0.31;
  const r = Math.floor(rc);
  const fy = rc - r;
  // joints at uneven spacing, slanted and wavering
  const jc = x / T.jw + 0.3 * Math.sin((x * 1.1) / T.jw + r * 2.3) + hash11(r * 1.37 + T.seed * 5.1) * 2.0 + 0.35 * Math.sin(y * 0.8 + r);
  const j = Math.floor(jc);
  const fx = jc - j;
  const ha = hash12(j, r + T.seed * 13.0);
  const hb = hash12(j + 7.0, r + T.seed * 3.0);
  const hc = hash12(j + 3.0, r + T.seed * 29.0);
  let pl = (ha - 0.5) * 0.34 + (hb - 0.5) * 0.32 * (fx - 0.5) * T.jw + (hc - 0.5) * 0.28 * (fy - 0.5) * T.rowH;
  const e = Math.min(Math.min(fx, 1 - fx) * T.jw, Math.min(fy, 1 - fy) * T.rowH);
  const bv = 0.07;
  const k = bv - Math.min(e, bv);
  pl -= bv - Math.sqrt(Math.max(0, bv * bv - k * k));
  return pl;
}
export function front(i: number, x: number, y: number) {
  const T = TIERS[i];
  const n = notchAt(i, x);
  const L = lipS(i, x, n.sum);
  let z = zfb(i, x) + face(i, x, y) * (1 - 0.6 * n.mask) + T.ov * sst(L - T.uh, L - 0.08, y);
  const r = 0.14;
  if (y > L - r) {
    const dy = y - (L - r);
    z -= r - Math.sqrt(Math.max(0, r * r - dy * dy));
  }
  return z;
}
export const dTier = (i: number, p: V3) => Math.max(p[1] - top(i, p[0], p[2]), p[2] - front(i, p[0], p[1]));
/** a cheap outer bound of tier i (never inside where the tier is not) */
export function boundTier(i: number, p: V3) {
  const T = TIERS[i];
  const x = p[0];
  const yb = T.y + flankY(x) + T.tilt * x + 0.12 + 0.04 * Math.max(0, T.z + flankZ(x) + T.pa - p[2]);
  const zb = T.z + flankZ(x) + T.pa + T.ov + 0.42;
  return Math.max(p[1] - yb, p[2] - zb);
}
function rbox(q: V3, h: V3, r: number) {
  const a: V3 = [Math.abs(q[0]) - h[0] + r, Math.abs(q[1]) - h[1] + r, Math.abs(q[2]) - h[2] + r];
  const o = Math.hypot(Math.max(a[0], 0), Math.max(a[1], 0), Math.max(a[2], 0));
  return o + Math.min(Math.max(a[0], Math.max(a[1], a[2])), 0) - r;
}
export function dBoulder(k: number, p: V3) {
  const B = BOULDERS[k];
  const q0 = sub(p, B.c);
  const c = Math.cos(B.yaw);
  const s = Math.sin(B.yaw);
  const q: V3 = [c * q0[0] - s * q0[2], q0[1], s * q0[0] + c * q0[2]];
  return Math.max(rbox(q, B.h, B.r), dot(q, B.fn) - B.fo);
}
export function dSlab(p: V3) {
  const q0 = sub(p, SLAB.c);
  return rbox([dot(q0, SLAB.u), dot(q0, SLAB.v), dot(q0, SLAB.n)], SLAB.h, SLAB.r);
}
/** The rock's field: negative inside. `which` names the nearest part: tier index, 10+k a boulder, 20 the slab. */
export function scene(p: V3) {
  let d = 1e9;
  let which = -1;
  for (let i = 0; i < TIERS.length; i++) {
    if (boundTier(i, p) > 0.06) continue;
    const di = dTier(i, p);
    if (di < d) {
      d = di;
      which = i;
    }
  }
  for (let k = 0; k < BOULDERS.length; k++) {
    const db = dBoulder(k, p);
    if (db < d) {
      d = db;
      which = 10 + k;
    }
  }
  const ds = dSlab(p);
  if (ds < d) {
    d = ds;
    which = 20;
  }
  return { d, which };
}
export const inRock = (p: V3) => scene(p).d < 0;

// --- the water's paths ------------------------------------------------------------------------------------------
/**
 * A stream: a sheet swept from a launch line. Point at lateral coordinate sigma (-1..1 across the launch width) and
 * time of flight tau:  P = L + e * (sigma * w0 * (1 + k tau) + ve tau + ae tau^2 / 2) + Vp tau + Ap tau^2 / 2,
 * with Vp and Ap perpendicular to e. A free fall has Ap = gravity; a chute runs on the slab with Ap down its dip.
 */
export interface Stream {
  id: number;
  kind: 'fall' | 'chute';
  from: string;
  L: V3;
  e: V3;
  Vp: V3;
  Ap: V3;
  ve: number;
  ae: number;
  w0: number;
  k: number;
  tEnd: number;
  /** discharge (m^3/s), launch speed (m/s), sheet thickness at the launch (m) */
  Q: number;
  v0: number;
  h0: number;
  seed: number;
  land: { p: V3; on: string; w: number; v: number };
}
export interface Film {
  tier: number;
  a: V3;
  b: V3;
  wa: number;
  wb: number;
  Q: number;
}
export interface Boil {
  p: V3;
  w: number;
  Q: number;
  v: number;
  on: string;
  /** an upright churn (radii) and whether mist rises from it */
  r: V3;
  mist: number;
}

export function streamPoint(s: Stream, sigma: number, tau: number): V3 {
  const lat = sigma * s.w0 * (1 + s.k * tau) + s.ve * tau + 0.5 * s.ae * tau * tau;
  return add(add(s.L, mul(s.e, lat)), add(mul(s.Vp, tau), mul(s.Ap, 0.5 * tau * tau)));
}
export function streamVel(s: Stream, sigma: number, tau: number): V3 {
  return add(mul(s.e, sigma * s.w0 * s.k + s.ve + s.ae * tau), add(s.Vp, mul(s.Ap, tau)));
}
/**
 * The ray O + D t against a stream's sheet: up to two hits {t, tau, sigma}. Eliminating t with n2 = e x D leaves a
 * quadratic in tau; t comes from the plane perpendicular to e, sigma from the e component. (GLSL twin: hitStream.)
 */
export function hitStream(s: Stream, O: V3, D: V3) {
  const Q = sub(O, s.L);
  const n2 = cross(s.e, D);
  const a = 0.5 * dot(s.Ap, n2);
  const b = dot(s.Vp, n2);
  const c = -dot(Q, n2);
  const roots: number[] = [];
  if (Math.abs(a) < 1e-6) {
    if (Math.abs(b) > 1e-6) roots.push(-c / b);
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const q = -0.5 * (b + (b >= 0 ? 1 : -1) * Math.sqrt(disc));
      roots.push(q / a);
      if (Math.abs(q) > 1e-9) roots.push(c / q);
    }
  }
  const De = dot(D, s.e);
  const Dp = sub(D, mul(s.e, De));
  const dd = Math.max(1e-9, dot(Dp, Dp));
  const Qe = dot(Q, s.e);
  const Qp = sub(Q, mul(s.e, Qe));
  const out: { t: number; tau: number; sigma: number }[] = [];
  for (const tau of roots) {
    if (!(tau >= 0 && tau <= s.tEnd)) continue;
    const P0 = add(mul(s.Vp, tau), mul(s.Ap, 0.5 * tau * tau));
    const t = dot(Dp, sub(P0, Qp)) / dd;
    if (t <= 0) continue;
    const sl = (Qe + De * t - s.ve * tau - 0.5 * s.ae * tau * tau) / (1 + s.k * tau);
    out.push({ t, tau, sigma: sl / s.w0 });
  }
  return out.sort((p, q) => p.t - q.t);
}

/** The water arriving on the top tier: (x, half-width, discharge m^3/s). The main river is left of centre. */
export const SOURCES = [
  { x: -1.0, w: 3.2, Q: 12.0 },
  { x: 3.0, w: 1.3, Q: 3.0 },
  { x: 5.3, w: 0.45, Q: 1.3 },
  { x: -6.0, w: 0.8, Q: 0.9 },
]

/** Walk downhill along a tier's lip line from x to the low point it drains to. */
export function drainTo(i: number, x: number) {
  const h = 0.01;
  for (let it = 0; it < 3000; it++) {
    const y0 = lipS(i, x);
    const yl = lipS(i, x - h);
    const yr = lipS(i, x + h);
    if (yl >= y0 && yr >= y0) break;
    x += yl < yr ? -h : h;
  }
  return x;
}

/** How deep (m) the sheet's edges and middle run into rock before it lands (0: clear). */
export function clipDepth(st: Stream) {
  let worst = 0;
  for (let tau = 0.06; tau < st.tEnd - 0.02; tau += 0.01) {
    const late = tau > st.tEnd - 0.12;
    for (const sg of [-1, -0.5, 0, 0.5, 1]) {
      if (late && Math.abs(sg) > 0.4) continue;
      const p = streamPoint(st, sg, tau);
      if (p[1] <= POOL_Y) continue;
      worst = Math.max(worst, -scene(p).d);
    }
  }
  return worst;
}

/** The first rock or pool along a path P(tau), by stepping then bisection. */
function landOf(f: (tau: number) => V3, t0: number, tMax: number) {
  const hit = (p: V3) => p[1] <= POOL_Y || inRock(p);
  let a = t0;
  for (let t = t0; t <= tMax; t += 0.004) {
    if (hit(f(t))) {
      let lo = a;
      let hi = t;
      for (let k = 0; k < 30; k++) {
        const m = 0.5 * (lo + hi);
        if (hit(f(m))) hi = m;
        else lo = m;
      }
      return hi;
    }
    a = t;
  }
  return tMax;
}
function whatIsAt(p: V3) {
  if (p[1] <= POOL_Y + 1e-3) return { on: 'pool', i: -1 };
  const s = scene(p);
  if (s.which === 20) return { on: 'slab', i: 20 };
  if (s.which >= 10) return { on: `boulder${s.which - 10}`, i: s.which };
  if (s.which < 0) return { on: 'air', i: -1 };
  const i = s.which;
  // a top if the top is the nearer boundary of the tier
  // on the top, or on the rounded lip just below its edge (it spills over with the rest)
  const dt = top(i, p[0], p[2]) - p[1];
  const df = front(i, p[0], p[1]) - p[2];
  return { on: dt <= df || dt < 0.3 ? `top:${TIERS[i].name}` : `face:${TIERS[i].name}`, i };
}

export interface Solved {
  streams: Stream[];
  films: Film[];
  boils: Boil[];
}
/** Route the sources down the cliff. Deterministic: the same scene gives the same water. */
export function solve(): Solved {
  const streams: Stream[] = [];
  const films: Film[] = [];
  const boils: Boil[] = [];
  type Arrival = { x: number; z: number; w: number; Q: number };
  const arrivals: Arrival[][] = TIERS.map(() => []);
  for (const s of SOURCES) arrivals[0].push({ x: s.x, z: zfb(0, s.x) - 1.2, w: s.w, Q: s.Q });
  let seed = 1;

  const pushFall = (from: string, L: V3, Vp: V3, ve: number, e: V3, w0: number, Q: number, v0: number, h0: number, k: number) => {
    const st: Stream = { id: streams.length, kind: 'fall', from, L, e, Vp, Ap: [0, -G, 0], ve, ae: 0, w0, k, tEnd: 4, Q, v0, h0, seed: (seed++ * 1.618) % 7, land: { p: L, on: 'air', w: w0, v: v0 } };
    st.tEnd = landOf((t) => streamPoint(st, 0, t), 0.04, 4);
    // a sheet whose edges would cut through rock before it lands is narrowed (to no less than 0.42 of its width)
    for (let n = 0; n < 12 && clipDepth(st) > 0.04; n++) st.w0 *= 0.93;
    const p = streamPoint(st, 0, st.tEnd);
    const at = whatIsAt(p);
    st.land = { p, on: at.on, w: st.w0 * (1 + st.k * st.tEnd), v: len(streamVel(st, 0, st.tEnd)) };
    streams.push(st);
    return { st, at };
  };

  const landed = (st: Stream, at: { on: string; i: number }) => {
    const p = st.land.p;
    const pool = at.on === 'pool';
    const energy = st.Q * st.land.v;
    boils.push({
      p,
      w: st.land.w,
      Q: st.Q,
      v: st.land.v,
      on: at.on,
      r: [st.land.w * 1.05 + 0.18, 0.22 + 0.11 * Math.sqrt(energy), 0.3 + 0.25 * st.land.w],
      mist: pool || energy > 12 ? Math.min(1, energy / 40) : 0,
    });
    if (at.on.startsWith('top:')) arrivals[at.i].push({ x: p[0], z: p[2], w: st.land.w, Q: st.Q });
    else if (at.on === 'slab') chute(st);
  };

  const chute = (st: Stream) => {
    // the water lands on the slab and runs down its dip, slowed by the rock; it leaves the slab's lower edge
    const p = st.land.p;
    const q0 = sub(p, SLAB.c);
    const along = dot(q0, SLAB.u);
    const across = dot(q0, SLAB.v);
    const onTop: V3 = add(add(SLAB.c, add(mul(SLAB.u, along), mul(SLAB.v, across))), mul(SLAB.n, SLAB.h[2] + 0.03));
    const vin = streamVel(st, 0, st.tEnd);
    const v0 = Math.max(0.6, 0.45 * Math.abs(dot(vin, SLAB.u)));
    const gEff = 0.55 * G * -SLAB.u[1];
    const dist = SLAB.h[0] - along - 0.06;
    const tEnd = (-v0 + Math.sqrt(v0 * v0 + 2 * gEff * dist)) / gEff;
    const w0 = Math.min(st.land.w * 0.75, SLAB.h[1] * 0.8);
    const ch: Stream = { id: streams.length, kind: 'chute', from: 'slab', L: onTop, e: SLAB.v, Vp: mul(SLAB.u, v0), Ap: mul(SLAB.u, gEff), ve: 0, ae: 0, w0, k: 0.12, tEnd, Q: st.Q, v0, h0: st.Q / (2 * w0 * v0), seed: (seed++ * 1.618) % 7, land: { p: onTop, on: 'air', w: w0, v: v0 } };
    const end = streamPoint(ch, 0, tEnd);
    const vEnd = streamVel(ch, 0, tEnd);
    ch.land = { p: end, on: 'slab-edge', w: w0 * (1 + ch.k * tEnd), v: len(vEnd) };
    streams.push(ch);
    // off the slab's lower edge: a free fall with the chute's velocity
    const hz: V3 = norm([vEnd[0], 0, vEnd[2]]);
    const e = norm(cross([0, 1, 0], hz));
    const r = pushFall('slab-edge', add(end, mul(SLAB.u, 0.04)), vEnd, 0, e, ch.land.w, st.Q, len(vEnd), st.Q / (2 * ch.land.w * len(vEnd)), 0.35);
    landed(r.st, r.at);
  };

  for (let i = 0; i < TIERS.length; i++) {
    // where each arrival drains: nine strips across its width, each walked downhill along the lip line
    const out = new Map<number, { Q: number; mx: number; from: Arrival[] }>();
    for (const a of arrivals[i]) {
      for (let k = 0; k < 9; k++) {
        const x = a.x + a.w * ((k / 8) * 2 - 1) * 0.9;
        // water on a notch's floor leaves by the notch: snap to its centre; outlets closer than 0.3 m are one
        const xd0 = drainTo(i, x);
        const nn = TIERS[i].notches.filter((n) => Math.abs(n.x - xd0) < n.w).sort((p, q) => Math.abs(p.x - xd0) / p.w - Math.abs(q.x - xd0) / q.w)[0];
        const xd = nn ? nn.x : xd0;
        const xm = [...out.keys()].find((q) => Math.abs(q - xd) < 0.3) ?? xd;
        const o = out.get(xm) ?? { Q: 0, mx: 0, from: [] };
        o.Q += a.Q / 9;
        o.mx += (a.Q / 9) * (xm - a.x);
        if (!o.from.includes(a)) o.from.push(a);
        out.set(xm, o);
      }
    }
    for (const [xm, o] of [...out.entries()].sort((p, q) => p[0] - q[0])) {
      if (o.Q < 0.02) continue;
      const T = TIERS[i];
      // the notch it leaves by, and the lip there
      const nt = T.notches.find((n) => n.x === xm) ?? { x: xm, d: 0, w: 0.3 };
      const w0 = Math.max(0.1, nt.w * 0.8 * (0.6 + 0.4 * Math.min(1, o.Q / 2.5)));
      // the sheet's launch line clears the notch's rim at its edges
      const rim = Math.max(lipS(i, xm - w0), lipS(i, xm + w0)) - lipS(i, xm);
      const yLip = top(i, xm, zfb(i, xm) - 0.3) + Math.max(0, rim);
      const zLip = front(i, xm, yLip - 0.02);
      const dz = (zfb(i, xm + 0.05) - zfb(i, xm - 0.05)) / 0.1;
      const e = norm([1, 0, dz]);
      const f = norm([-dz, 0, 1]);
      const q = o.Q / (2 * w0);
      const v0 = Math.cbrt(G * q);
      // sideways speed brought from where it landed, toward the notch
      const ve = clamp((0.4 * o.mx) / o.Q, -0.85, 0.85);
      const L: V3 = [xm, yLip + 0.03, zLip + 0.04];
      const h0 = o.Q / (2 * w0 * v0);
      const k = 0.28 + 0.4 / (1 + o.Q);
      for (const a of o.from) films.push({ tier: i, a: [a.x, top(i, a.x, a.z), a.z], b: L, wa: Math.max(0.15, a.w * 0.8), wb: w0, Q: o.Q });
      const r = pushFall(T.name, L, mul(f, v0), ve, e, w0, o.Q, v0, h0, k);
      landed(r.st, r.at);
    }
  }
  return { streams, films, boils };
}

/** Pack the solved water for the shaders (vec4 rows). */
export function packStreams(S: Solved) {
  const st = S.streams;
  const a: number[] = [];
  for (const s of st) {
    a.push(...s.L, s.w0, ...s.e, s.k, ...s.Vp, s.ve, ...s.Ap, s.ae, s.tEnd, s.h0, s.seed, s.kind === 'chute' ? 1 : 0);
  }
  const f: number[] = [];
  for (const m of S.films) f.push(...m.a, m.wa, ...m.b, m.wb, m.Q, 0, 0, 0);
  const b: number[] = [];
  for (const o of S.boils) b.push(...o.p, o.w, ...o.r, o.mist + (o.on === 'pool' ? 2 : 0));
  return { streams: new Float32Array(a), nS: st.length, films: new Float32Array(f), nF: S.films.length, boils: new Float32Array(b), nB: S.boils.length };
}

// --- GLSL twins -----------------------------------------------------------------------------------------------
const f = (x: number) => {
  const s = (Math.round(x * 1e5) / 1e5).toString();
  return s.includes('.') || s.includes('e') ? s : `${s}.0`;
};
const v3 = (a: V3) => `vec3(${f(a[0])}, ${f(a[1])}, ${f(a[2])})`;
const tierRows = TIERS.map((T) => `vec4(${f(T.y)}, ${f(T.z)}, ${f(T.ov)}, ${f(T.uh)})`).join(', ');
const tierRows2 = TIERS.map((T) => `vec4(${f(T.rowH)}, ${f(T.jw)}, ${f(T.tilt)}, ${f(T.cut)})`).join(', ');
const tierRows3 = TIERS.map((T) => `vec4(${f(T.seed)}, ${f(T.right)}, ${f(T.pa)}, ${f(T.pf)})`).join(', ');
const tierPh = TIERS.map((T) => f(T.ph)).join(', ');
const notchRows = TIERS.flatMap((T) => Array.from({ length: NOTCH_MAX }, (_, k) => {
  const n = T.notches[k];
  return n ? `vec4(${f(n.x)}, ${f(n.d)}, ${f(n.w)}, 1.0)` : 'vec4(0.0, 0.0, 1.0, 0.0)';
})).join(', ');
export const NT = TIERS.length;

/** The scene in GLSL: hashes, tiers, boulders, slab, scene(), bound(). */
export const GLSL_SCENE = `
const int NT = ${NT};
const vec4 TA[${NT}] = vec4[${NT}](${tierRows});
const vec4 TB[${NT}] = vec4[${NT}](${tierRows2});
const vec4 TC[${NT}] = vec4[${NT}](${tierRows3});
const float TD[${NT}] = float[${NT}](${tierPh});
const vec4 NOTCH[${NT * NOTCH_MAX}] = vec4[${NT * NOTCH_MAX}](${notchRows});
const float GX = ${f(GULLY.x)}, GW = ${f(GULLY.w)};
float sst(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float hash11(float n){ float p = fract(n * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(float a, float b){ vec3 p3 = fract(vec3(a, b, a) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float flankZ(float x){ return 3.2 * sst(7.0, 12.0, abs(x)); }
float flankY(float x){ return 2.6 * sst(6.8, 11.0, abs(x)); }
float gully(float x){ float d = (x - GX) / GW; d *= d; return exp(-d * d); }
vec2 notchAt(int i, float x){
  float s = 0.0, m = 0.0;
  for (int k = 0; k < ${NOTCH_MAX}; k++){
    vec4 n = NOTCH[i * ${NOTCH_MAX} + k];
    float d = (x - n.x) / n.z; float q = d * d;
    float g = exp(-q * q * q) * n.w;
    s += n.y * g; m = max(m, g);
  }
  return vec2(s, m);
}
float lipS(int i, float x, float ns){ vec4 A = TA[i]; return A.x + flankY(x) + TB[i].z * x - ns - 9.0 * sst(TC[i].y - 0.4, TC[i].y + 0.8, x); }
float zfb(int i, float x){ return TA[i].y + flankZ(x) - TB[i].w * gully(x) + TC[i].z * sin(TC[i].w * x + TD[i]); }
float topBlk(int i, float x, float mask){
  float s = TC[i].x;
  float c = x / 1.15 + s * 0.37;
  float b = floor(c); float fr = c - b;
  float h0 = hash11(b + s * 7.13) - 0.5, h1 = hash11(b + 1.0 + s * 7.13) - 0.5;
  return (h0 + (h1 - h0) * sst(0.82, 1.0, fr)) * 0.16 * (1.0 - mask);
}
// the block under (x, y) on tier i's face: .x the offset, .y the distance to its edge (m), .z the block's own hash
vec3 faceB(int i, float x, float y){
  float rowH = TB[i].x, jw = TB[i].y, s = TC[i].x;
  float yy = y + 0.07 * x + 0.12 * sin(0.6 * x + s);
  float rc = yy / rowH + 0.32 * sin(yy * 1.3 / rowH + s) + s * 0.31;
  float r = floor(rc); float fy = rc - r;
  float jc = x / jw + 0.3 * sin(x * 1.1 / jw + r * 2.3) + hash11(r * 1.37 + s * 5.1) * 2.0 + 0.35 * sin(y * 0.8 + r);
  float j = floor(jc); float fx = jc - j;
  float ha = hash12(j, r + s * 13.0), hb = hash12(j + 7.0, r + s * 3.0), hc = hash12(j + 3.0, r + s * 29.0);
  float pl = (ha - 0.5) * 0.34 + (hb - 0.5) * 0.32 * (fx - 0.5) * jw + (hc - 0.5) * 0.28 * (fy - 0.5) * rowH;
  float e = min(min(fx, 1.0 - fx) * jw, min(fy, 1.0 - fy) * rowH);
  float bv = 0.07; float k = bv - min(e, bv);
  pl -= bv - sqrt(max(0.0, bv * bv - k * k));
  return vec3(pl, e, ha);
}
float dTier(int i, vec3 p){
  vec2 n = notchAt(i, p.x);
  float L = lipS(i, p.x, n.x);
  float zb = zfb(i, p.x);
  float tp = L + topBlk(i, p.x, n.y) + 0.04 * max(0.0, zb - p.z);
  float z = zb + faceB(i, p.x, p.y).x * (1.0 - 0.6 * n.y) + TA[i].z * sst(L - TA[i].w, L - 0.08, p.y);
  float r = 0.14;
  if (p.y > L - r){ float dy = p.y - (L - r); z -= r - sqrt(max(0.0, r * r - dy * dy)); }
  return max(p.y - tp, p.z - z);
}
float boundTier(int i, vec3 p){
  vec4 A = TA[i];
  float yb = A.x + flankY(p.x) + TB[i].z * p.x + 0.12 + 0.04 * max(0.0, A.y + flankZ(p.x) + TC[i].z - p.z);
  float zb = A.y + flankZ(p.x) + TC[i].z + A.z + 0.42;
  return max(p.y - yb, p.z - zb);
}
float rbox(vec3 q, vec3 h, float r){ vec3 a = abs(q) - h + r; return length(max(a, 0.0)) + min(max(a.x, max(a.y, a.z)), 0.0) - r; }
${BOULDERS.map((B, k) => `float dBoulder${k}(vec3 p){ vec3 q0 = p - ${v3(B.c)}; float c = ${f(Math.cos(B.yaw))}, s = ${f(Math.sin(B.yaw))};
  vec3 q = vec3(c * q0.x - s * q0.z, q0.y, s * q0.x + c * q0.z); return max(rbox(q, ${v3(B.h)}, ${f(B.r)}), dot(q, ${v3(B.fn)}) - ${f(B.fo)}); }`).join('\n')}
float dSlab(vec3 p){ vec3 q0 = p - ${v3(SLAB.c)}; return rbox(vec3(dot(q0, ${v3(SLAB.u)}), dot(q0, ${v3(SLAB.v)}), dot(q0, ${v3(SLAB.n)})), ${v3(SLAB.h)}, ${f(SLAB.r)}); }
// the rock's field; which: tier index, 10 + k a boulder, 20 the slab
float sceneW(vec3 p, out int which){
  float d = 1e9; which = -1;
  for (int i = 0; i < NT; i++){
    if (boundTier(i, p) > 0.06) continue;
    float di = dTier(i, p);
    if (di < d){ d = di; which = i; }
  }
  float b0 = dBoulder0(p); if (b0 < d){ d = b0; which = 10; }
  float b1 = dBoulder1(p); if (b1 < d){ d = b1; which = 11; }
  float sl = dSlab(p); if (sl < d){ d = sl; which = 20; }
  return d;
}
float sceneD(vec3 p){ int w; return sceneW(p, w); }
// a cheap outer bound of all the rock, for long steps through the air
float bound(vec3 p){
  float d = 1e9;
  for (int i = 0; i < NT; i++) d = min(d, boundTier(i, p));
  return min(d, min(min(dBoulder0(p), dBoulder1(p)), dSlab(p)));
}
`;

/** The stream sheet intersection in GLSL (the twin of hitStream); S0..S3 are the stream's packed rows. */
export const GLSL_STREAM = `
// returns the number of hits; h0, h1: (t, tau, sigma)
int hitStream(vec4 S0, vec4 S1, vec4 S2, vec4 S3, float tEnd, vec3 O, vec3 D, out vec3 h0, out vec3 h1){
  vec3 L = S0.xyz, e = S1.xyz, Vp = S2.xyz, Ap = S3.xyz;
  float w0 = S0.w, k = S1.w, ve = S2.w, ae = S3.w;
  vec3 Q = O - L;
  vec3 n2 = cross(e, D);
  float a = 0.5 * dot(Ap, n2), b = dot(Vp, n2), c = -dot(Q, n2);
  float r0 = -1.0, r1 = -1.0;
  if (abs(a) < 1e-6){ if (abs(b) > 1e-6) r0 = -c / b; }
  else {
    float disc = b * b - 4.0 * a * c;
    if (disc < 0.0) return 0;
    float q = -0.5 * (b + (b >= 0.0 ? 1.0 : -1.0) * sqrt(disc));
    r0 = q / a;
    r1 = abs(q) > 1e-9 ? c / q : -1.0;
  }
  float De = dot(D, e);
  vec3 Dp = D - e * De;
  float dd = max(1e-9, dot(Dp, Dp));
  float Qe = dot(Q, e);
  vec3 Qp = Q - e * Qe;
  int n = 0;
  for (int j = 0; j < 2; j++){
    float tau = j == 0 ? r0 : r1;
    if (tau < 0.0 || tau > tEnd) continue;
    vec3 P0 = Vp * tau + Ap * (0.5 * tau * tau);
    float t = dot(Dp, P0 - Qp) / dd;
    if (t <= 0.0) continue;
    float sl = (Qe + De * t - ve * tau - 0.5 * ae * tau * tau) / (1.0 + k * tau);
    vec3 h = vec3(t, tau, sl / w0);
    if (n == 0) h0 = h; else h1 = h;
    n++;
  }
  if (n == 2 && h1.x < h0.x){ vec3 s = h0; h0 = h1; h1 = s; }
  return n;
}
`;
