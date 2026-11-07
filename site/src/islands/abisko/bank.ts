// The shore's snowbank: the land's snowpack ending in a bank over the snow on the lake's ice. Jack, on the first island, asked for a clear gap between the ice's edge and the bank of snow. The ground splits
// the land's snow from the lake's ice at the shoreline (ground.ts); this is the bank that stands over that seam.
//
// It is its own geometry: a profile swept along the shoreline (shore.ts shoreline(), smoothed, land on its left),
// a section every 5 cm along the shore and every 2 to 7 cm across it. From its inner edge to the lip it is the
// ground lifted: its heights are the ground mesh's own triangles plus a bump that comes to nothing at the inner
// edge, and it wears the ground's own material (ground.ts groundMaterial, the land's snow, everything in it read
// at the same place), its normal tilted by the bump's slope; so it meets the ground with no line, and whatever the
// land's snow becomes, the bank's top becomes too. It rises to a rounded crest about 0.6 m over the ice and ends
// at a lip, always on the land's side of the raster's shoreline. Below the lip, across the crease, the face is the
// bank's own: a wind-cut wall to a toe and an apron that runs down under the lake's snow, crossing it a little
// lakeward of the raster's shoreline, so the ground's hard split between land and lake is always under the bank.
//
// The face is steeper where the record's wind (from 278 degrees) runs along it or into it, and on the lee, where
// the wind blows off the land onto the lake, the lip is a small cornice with an undercut beneath. Along the shore
// it is never the same twice: the crest's height, the lip's line, the face's angle, the apron, and here and there
// a bite where a piece of the lip has broken away; the pieces lie at the foot (broken crust slabs, instanced).
// Where the shoreline meets the slab's cut faces, the bank's section is drawn on the face: its snow in wind-slab
// layers under a bright rim, lying on the old surface (the face's own rim line, now buried).
//
// Draws: the bank (one mesh, two index sets: full, and a coarse one from the orbit; two groups: the top in the
// ground's material, the face in its own), the sections, the crust slabs, and a shadow body (layer 1, the coarse
// set pushed 4 cm inside, so the bank shades the ice under its face and never itself).
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, clamp, dFdx, dFdy, exp, exp2, float, floor, fract, length, log2, max, min, mix, mx_noise_float,
  normalLocal, normalWorldGeometry, normalize, positionLocal, positionWorld, select, smoothstep, step, texture, uint, vec2, vec3, vec4,
} from 'three/tsl';
import type { Env } from './env';
import { LAKE_TINT, SNOW_TINT, grazeTint, groundMaterial, type SnowDetail } from './ground';
import { FaceLight, LOOKS, TopLight, type TopSurface } from './ground-light';
import { noise } from './ground-tex';
import detailDoc from './data/snow-detail.json';
import type { IceSurface } from './ice';
import { shown, v3 } from './ice';
import { shoreline } from './shore';
import { farCamera, windToward, type Terrain } from './terrain';
import { pineAt } from './tree-trace';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface Bank {
  object: THREE.Object3D;
  update(dt: number, t: number): void;
  dispose(): void;
  /** for the checks: what was built, and points on the crest, the lip and the foot every two metres */
  stats(): { sections: number; vertices: number; triangles: number; farTriangles: number; slabs: number; marks: number[][] };
}

// ---- the face's snow: the land's look, as ground.ts gives it, on a wall ----
/** the close snow's scan (data/snow-detail.json): its tile, its slopes' and its albedo's kept spans */
const DETAIL = detailDoc as { tile_m: number; span: number[] };
/** (ground.ts LAND_GRAIN, GRAIN_GAIN: the land's grain, its albedo's grain; the snow's colour over the light's is
 *  ground.ts SNOW_TINT, and a crust slab lying on the lake is the lake's snow, LAKE_TINT) */
const LAND_GRAIN = 0.35;
const GRAIN_GAIN = 3.2;

/** four numbers 0..1 for a cell of a grid, the same for that cell for good (ground.ts cellRand) */
const cellRand = Fn(([id, salt]: N[]) => {
  const x = id.x.add(65536).toUint();
  const y = id.y.add(65536).toUint();
  const st = x.mul(uint(0x9e3779b1)).bitXor(y.mul(uint(0x85ebca6b))).add(salt.toUint().mul(uint(0xc2b2ae35)));
  const s2 = st.mul(uint(747796405)).add(uint(2891336453));
  const word = s2.shiftRight(s2.shiftRight(uint(28)).add(uint(4))).bitXor(s2).mul(uint(277803737));
  const r = word.shiftRight(uint(22)).bitXor(word);
  return vec4(
    r.bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(8)).bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(16)).bitAnd(uint(255)).toFloat(),
    r.shiftRight(uint(24)).toFloat(),
  ).div(255);
});

/** the scan at a uv (tiles), histogram-preserving stochastic tiling (ground.ts stochasticDetail): slope x, y and the albedo's log grain */
function stochasticDetail(D: SnowDetail, uv: N, gx: N, gy: N, salt: number): N {
  const st = uv.mul(3.4641016).toVar();
  const sk = vec2(st.x.sub(st.y.mul(0.57735027)), st.y.mul(1.15470054)).toVar();
  const base = floor(sk).toVar();
  const f = fract(sk).toVar();
  const fz = float(1).sub(f.x).sub(f.y).toVar();
  const up = fz.lessThan(0);
  const w = select(up, vec3(fz.negate(), float(1).sub(f.y), float(1).sub(f.x)), vec3(fz, f.y, f.x)).toVar();
  const v1 = select(up, base.add(vec2(1, 1)), base);
  const v2 = select(up, base.add(vec2(1, 0)), base.add(vec2(0, 1)));
  const v3c = select(up, base.add(vec2(0, 1)), base.add(vec2(1, 0)));
  const tap = (v: N) => texture(D.tex, uv.add(cellRand(v, float(salt)).xy)).grad(gx, gy).xyz;
  const g = tap(v1).sub(0.5).mul(w.x).add(tap(v2).sub(0.5).mul(w.y)).add(tap(v3c).sub(0.5).mul(w.z))
    .div(length(w)).add(0.5).toVar();
  const lx = texture(D.lut, vec2(g.x, 0.5)).x;
  const ly = texture(D.lut, vec2(g.y, 0.5)).y;
  const la = texture(D.lut, vec2(g.z, 0.5)).z;
  return vec3(lx.sub(0.5).mul(2 * DETAIL.span[0]), ly.sub(0.5).mul(2 * DETAIL.span[1]).negate(), la.sub(0.5).mul(2 * DETAIL.span[2]));
}

/** the bank lies wholly on snow: it hands the light no ice */
const NO_ICE: IceSurface = {
  nIce: vec3(0, 1, 0),
  ice: vec3(0),
  direct: () => ({ diffuse: vec3(0), specular: vec3(0) }),
  indirect: () => ({ diffuse: vec3(0), specular: vec3(0) }),
};

// ---- the bank's form ----
/** metres along the shore between sections, and the coarse set's stride */
const DS = 0.05;
const FAR_STRIDE = 4;
/** the bank's inner edge, metres inland of the shoreline, and over how much of it the bank lifts off the ground */
const T_IN = 2.2;
const LIFT = 0.9;
/** points across a section: the top (on the ground, lifted), the shoulder (crest to lip), the face (lip to toe), the apron */
const NA = 30;
const NS = 8;
const NF = 28;
/** of the face's points, those on the wall (the rest are the fillet at its foot) */
const NW = 14;
const NT = 9;
const K = NA + NS + NF + NT;
/** the first point of the face (the lip itself is the shoulder's last, shared) */
const J_LIP = NA + NS - 1;
/** the face's last point (the toe); the apron's first stands on it, a vertex of its own, so the crease is the mesh's */
const J_TOE = NA + NS + NF - 1;
/** the shore distance (the raster's, metres) the lip keeps inland of, and the apron's crossing lakeward of */
const SD_LIP = 0.06;
const SD_FOOT = -0.1;
/** where the apron comes down onto the lake's own ground: past the band in which the lake's heights are blended
 *  into the shore's (shore.ts shapeLake, the last 0.6 m), whose steps follow the raster's 25 cm steps of distance */
const SD_OUT = -0.68;
/** the coarse set's points across, by index: every third on the top, every other on the face, the apron's ends */
const FAR_K = (() => {
  const k: number[] = [];
  for (let j = 0; j < NA - 1; j += 3) k.push(j);
  k.push(NA - 1);
  for (const j of [3, 6, NS - 1]) k.push(NA + j);
  for (let j = 1; j < NF; j += 2) k.push(NA + NS + j);
  k.push(NA + NS + NF - 1);
  for (const j of [0, 2, 4, 6, NT - 1]) k.push(NA + NS + NF + j);
  return [...new Set(k)].sort((a, b) => a - b);
})();

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** a soft max(x, 0): 0 for x <= 0, rising with no kink, x - k far above it (the bump only ever lifts) */
const softPos = (x: number, k = 0.015): number => (x > 0 ? (x * x) / (x + k) : 0);
const softMax = (a: number, b: number, k = 0.03): number => b + softPos(a - b, k);

/** the ground mesh's own height at x, z: its triangles as terrain.ts lays them (a, a + n, a + 1 / a + 1, a + n, a + n + 1) */
export function triHeight(t: Terrain): (x: number, z: number) => number {
  const { n, size, heights } = t;
  const half = size / 2;
  const cell = size / (n - 1);
  return (x, z) => {
    const fc = Math.min(n - 1 - 1e-6, Math.max(0, (x + half) / cell));
    const fr = Math.min(n - 1 - 1e-6, Math.max(0, (z + half) / cell));
    const c = Math.floor(fc);
    const r = Math.floor(fr);
    const u = fc - c;
    const v = fr - r;
    const i = r * n + c;
    const h00 = heights[i];
    const h01 = heights[i + 1];
    const h10 = heights[i + n];
    const h11 = heights[i + n + 1];
    return u + v <= 1 ? h00 + u * (h01 - h00) + v * (h10 - h00) : h11 + (1 - u) * (h10 - h11) + (1 - v) * (h01 - h11);
  };
}

/** a 1D field along the shore, about -1..1, a wavelength `w` metres */
const along = (s: number, w: number, seed: number): number => noise(s / w, 0.37 + seed * 3.1, 900 + seed) * 1.4;

/** a Gaussian smoothing of a sequence over `sig` samples (the ends' window shrinks) */
function smoothSeq(a: Float64Array, sig: number): Float64Array {
  const out = new Float64Array(a.length);
  const rad = Math.ceil(sig * 2.5);
  for (let i = 0; i < a.length; i++) {
    let sw = 0;
    let sv = 0;
    for (let k = -rad; k <= rad; k++) {
      const j = i + k;
      if (j < 0 || j >= a.length) continue;
      const w = Math.exp(-(k * k) / (2 * sig * sig));
      sw += w;
      sv += a[j] * w;
    }
    out[i] = sv / sw;
  }
  return out;
}
/** the largest over a window either side (so a smoothing after it never undershoots a peak) */
function maxSeq(a: Float64Array, rad: number, sign = 1): Float64Array {
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let m = -Infinity;
    for (let k = Math.max(0, i - rad); k <= Math.min(a.length - 1, i + rad); k++) m = Math.max(m, a[k] * sign);
    out[i] = m * sign;
  }
  return out;
}

interface Built {
  /** the top (inner edge to lip) and the face (lip to apron), each in its full and its coarse set; one set of vertices */
  top: THREE.BufferGeometry;
  topFar: THREE.BufferGeometry;
  face: THREE.BufferGeometry;
  faceFar: THREE.BufferGeometry;
  /** the sections where the shore meets a cut face: [u along the face, y] points of the profile, and the face */
  ends: { axis: 'x' | 'z'; value: number; pts: number[][] }[];
  /** crust slabs: x, y, z, size, turn, tilt about x, tilt about z, flat */
  slabs: number[][];
  sections: number;
  marks: number[][];
}

/** The bank's geometry along every shoreline of the cut. */
export function buildBank(terrain: Terrain): Built {
  const half = terrain.size / 2;
  const gT = triHeight(terrain);
  const [wx, wz] = windToward(terrain.doc);
  const lines = shoreline(terrain.meta, terrain.n, terrain.size, DS, 0.6, 4);

  const pos: number[] = [];
  const attrA: number[] = []; // bump slope x, bump slope z, metres along the shore, the fillet's share or the drift
  const attrB: number[] = []; // crest y, tangent x, tangent z, metres down the face from the lip
  const idxTop: number[] = [];
  const idxFace: number[] = [];
  const farTop: number[] = [];
  const farFace: number[] = [];
  const ends: Built['ends'] = [];
  const slabs: number[][] = [];
  const marks: number[][] = [];
  let sections = 0;
  let sAll = 0; // metres along all lines so far (the fields along the shore run on)

  for (const line of lines) {
    const M = line.length;
    if (M < 8) continue;
    const base = pos.length / 3;
    // the frame: the tangent over 0.2 m either side, the normal inland (land on the left: (tz, -tx))
    const T: number[][] = [];
    for (let i = 0; i < M; i++) {
      const a = line[Math.max(0, i - 4)];
      const b = line[Math.min(M - 1, i + 4)];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const L = Math.hypot(dx, dz) || 1;
      T.push([dx / L, dz / L]);
    }
    const S = new Float64Array(M);
    for (let i = 1; i < M; i++) S[i] = S[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    const Ltot = S[M - 1];
    let Nv = T.map(([tx, tz]) => [tz, -tx]);
    {
      // (which way is inland, by the raster: should a line run the other way round, its normal turns)
      const i = M >> 1;
      if (terrain.shoreAt(line[i][0] + Nv[i][0], line[i][1] + Nv[i][1]) < terrain.shoreAt(line[i][0] - Nv[i][0], line[i][1] - Nv[i][1])) Nv = Nv.map(([x, z]) => [-x, -z]);
    }
    // at a cut face the sections turn into the face's plane over the last 1.5 m, so the end section lies on it
    const endOn = (p: number[]): { axis: 'x' | 'z'; value: number } | null => {
      if (Math.abs(Math.abs(p[0]) - half) < 1e-3) return { axis: 'x', value: Math.sign(p[0]) * half };
      if (Math.abs(Math.abs(p[1]) - half) < 1e-3) return { axis: 'z', value: Math.sign(p[1]) * half };
      return null;
    };
    const e0 = endOn(line[0]);
    const e1 = endOn(line[M - 1]);
    const toPlane = (nv: number[], e: { axis: 'x' | 'z' }): number[] => (e.axis === 'x' ? [0, Math.sign(nv[1]) || 1] : [Math.sign(nv[0]) || 1, 0]);
    const n0 = e0 ? toPlane(Nv[0], e0) : null;
    const n1 = e1 ? toPlane(Nv[M - 1], e1) : null;
    Nv = Nv.map((nv, i) => {
      let x = nv[0];
      let z = nv[1];
      if (n0) {
        const k = smooth(0, 1.5, S[i]);
        x = n0[0] + (x - n0[0]) * k;
        z = n0[1] + (z - n0[1]) * k;
      }
      if (n1) {
        const k = smooth(0, 1.5, Ltot - S[i]);
        x = n1[0] + (x - n1[0]) * k;
        z = n1[1] + (z - n1[1]) * k;
      }
      const L = Math.hypot(x, z) || 1;
      return [x / L, z / L];
    });
    const at = (i: number, t: number): number[] => [
      Math.min(half, Math.max(-half, line[i][0] + Nv[i][0] * t)),
      Math.min(half, Math.max(-half, line[i][1] + Nv[i][1] * t)),
    ];
    // where along the section the raster's shore distance is v (it rises inland), by bisection
    const tAtSd = (i: number, v: number): number => {
      let lo = -1.5;
      let hi = 1.5;
      for (let k = 0; k < 22; k++) {
        const mid = (lo + hi) / 2;
        const p = at(i, mid);
        if (terrain.shoreAt(p[0], p[1]) > v) hi = mid;
        else lo = mid;
      }
      return (lo + hi) / 2;
    };

    // fields along the shore, measured from the ground and the raster, and smoothed (the lip's limit and the
    // foot's are taken over a window first, so the smoothing keeps both sides of them)
    const lipRaw = new Float64Array(M);
    const footRaw = new Float64Array(M);
    const outRaw = new Float64Array(M);
    const landRaw = new Float64Array(M);
    for (let i = 0; i < M; i++) {
      lipRaw[i] = tAtSd(i, SD_LIP);
      footRaw[i] = tAtSd(i, SD_FOOT);
      outRaw[i] = tAtSd(i, SD_OUT);
      let g = -Infinity;
      for (const t of [0.6, 0.9, 1.2, 1.5, 1.8]) {
        const p = at(i, t);
        g = Math.max(g, gT(p[0], p[1]));
      }
      landRaw[i] = g;
    }
    const win = Math.round(0.3 / DS);
    const lipMin = smoothSeq(maxSeq(lipRaw, win), 0.2 / DS);
    const footMax = smoothSeq(maxSeq(footRaw, win, -1), 0.2 / DS);
    const outMin = smoothSeq(maxSeq(outRaw, win, -1), 0.3 / DS);
    // the ground's highest within a few centimetres of a point of a section (its small steps included)
    const gHighAt = (i: number, t: number): number => {
      const [tx0, tz0] = T[i];
      let m = -Infinity;
      for (const a of [-0.12, -0.06, 0, 0.06, 0.12]) {
        for (const b of [-0.04, 0, 0.04]) {
          const p = at(i, t + b);
          m = Math.max(m, gT(Math.min(half, Math.max(-half, p[0] + tx0 * a)), Math.min(half, Math.max(-half, p[1] + tz0 * a))));
        }
      }
      return m;
    };
    // the apron, worked out after all the sections: per section its toe and outer edge [t] and its heights
    const aprT: number[][] = [];
    const aprY: number[][] = [];
    const land = smoothSeq(landRaw, 1.0 / DS);

    // the bites: a piece of the lip broken away every few metres, each its own width and depth
    const bites: number[][] = [];
    {
      let s = 2.2 + 3 * (0.5 + 0.5 * along(sAll, 0.7, 1));
      let k = 0;
      while (s < Ltot - 1.5) {
        const r1 = 0.5 + 0.5 * noise(k * 1.7 + 0.3, sAll * 0.01 + 5.5, 41) * 1.4;
        const r2 = 0.5 + 0.5 * noise(k * 2.3 + 0.7, 9.1, 42) * 1.4;
        bites.push([s, 0.25 + 0.45 * r1, 0.55 + 0.45 * r2]); // centre, half width, depth 0..1
        s += 3.2 + 5.5 * (0.5 + 0.7 * noise(k * 3.1 + 0.2, 1.7, 43));
        k++;
      }
    }
    const biteAt = (s: number): number => {
      let b = 0;
      for (const [c, w, d] of bites) b = Math.max(b, d * (1 - smooth(w * 0.55, w, Math.abs(s - c))));
      return Math.min(1, b);
    };
    // a number 0..1 for the k-th thing of a list, the same for it for good
    const pick = (k: number, q: number, salt: number): number =>
      Math.min(1, Math.max(0, 0.5 + 0.7 * noise(k * 1.91 + q * 0.37 + 0.13, sAll * 0.013 + q * 1.3 + 0.41, salt + q)));
    // the scallops: bays the wind scooped out of the lip, each an arc a half metre to two and a half across and up to
    // a hand or two deep, run together so that a horn stands between two (the deepest of any two wins); some
    // stretches deeply scalloped, some nearly straight
    const bays: number[][] = [];
    {
      let s = -0.4 * pick(0, 0, 120);
      let k = 0;
      while (s < Ltot + 1) {
        const w = 0.28 + 0.95 * pick(k, 1, 120) ** 1.3;
        const deep = 0.25 + 0.75 * smooth(-0.45, 0.5, along(sAll + s, 6.5, 22));
        const d = (0.02 + 0.12 * pick(k, 2, 120) ** 1.5) * Math.min(1, w / 0.6) * deep;
        bays.push([s + w, w, d]);
        s += 2 * w * (0.72 + 0.22 * pick(k, 3, 120));
        k++;
      }
    }
    // (per section, its horns rounded over a few centimetres)
    const bayArr = smoothSeq(Float64Array.from(S, (s) => {
      let b = 0;
      for (const [c, w, d] of bays) {
        const x = (s - c) / w;
        if (x > -1 && x < 1) b = Math.max(b, d * Math.sqrt(1 - x * x));
      }
      return b;
    }), 0.1 / DS);
    // the drift tails: tongues of snow blown off the bank and laid down on the ice every few metres, broad and low, a
    // fifth of a metre to a metre and a half out from the foot (longer where the wind blows off the land). The fillet
    // swells a little into each; the rest of it is the drift's thin snow over the apron (bankA.w, frayed in the material)
    const lobes: number[][] = [];
    {
      let s = 0.6 * pick(0, 0, 140);
      let k = 0;
      while (s < Ltot + 1) {
        const w = 0.6 + 1.2 * pick(k, 1, 140) ** 1.2;
        lobes.push([s, w, Math.min(1.1 * w, 0.2 + 1.3 * pick(k, 2, 140) ** 1.5)]);
        s += 0.8 * w + 0.4 + 2.6 * pick(k, 3, 140);
        k++;
      }
    }
    const lobeAt = (s: number): number => {
      let b = 0;
      for (const [c, w, L] of lobes) {
        const x = (s - c) / w;
        if (x > -1 && x < 1) b = Math.max(b, L * (1 - x * x) ** 1.5);
      }
      return b;
    };

    const prof: number[][][] = []; // per section, K points [t, y]
    const crests: number[] = [];
    const wAt = new Float64Array(M * K); // bankA.w: the face's share of its fillet, the apron's drift
    // the ground's highest along each section over the band the fillet and its tongues lie on (its small steps
    // included), every 10 cm across and smoothed along the shore: the fillet stands over it, so it swells over a step
    // and never follows it
    const TAU0 = 0.4;
    const DTAU = 0.1;
    const NTAU = 35;
    const hiTau = Array.from({ length: NTAU }, (_, q) => {
      const a = new Float64Array(M);
      for (let i = 0; i < M; i++) a[i] = gHighAt(i, TAU0 - q * DTAU);
      return smoothSeq(maxSeq(a, Math.round(0.25 / DS)), 0.15 / DS);
    });
    // (never rising lakeward, so a step's riser is filled, and eased across)
    for (let i = 0; i < M; i++) {
      const c = new Float64Array(NTAU);
      for (let q = NTAU - 1; q >= 0; q--) c[q] = q < NTAU - 1 ? Math.max(hiTau[q][i], c[q + 1]) : hiTau[q][i];
      for (let pass = 0; pass < 2; pass++) {
        const d = c.slice();
        for (let q = 0; q < NTAU; q++) c[q] = (d[Math.max(0, q - 1)] + 2 * d[q] + d[Math.min(NTAU - 1, q + 1)]) / 4;
      }
      for (let q = 0; q < NTAU; q++) hiTau[q][i] = c[q];
    }
    const hiAt = (i: number, t: number): number => {
      const f = Math.min(NTAU - 1.001, Math.max(0, (TAU0 - t) / DTAU));
      const q = Math.floor(f);
      return hiTau[q][i] + (hiTau[q + 1][i] - hiTau[q][i]) * (f - q);
    };
    for (let i = 0; i < M; i++) {
      const s = S[i];
      const sg = sAll + s;
      const [nx, nz] = Nv[i];
      const g = (t: number): number => {
        const p = at(i, t);
        return gT(p[0], p[1]);
      };
      // the cornice, the bites, the bays and the tails stay off the last metre at a cut face, so the section there is simple
      const endK = (e0 ? smooth(0.4, 1.4, s) : 1) * (e1 ? smooth(0.4, 1.4, Ltot - s) : 1);
      // the wind across this stretch: > 0 blows off the land over the bank onto the lake (the face is the lee)
      const wd = -(wx * nx + wz * nz);
      const lee = smooth(0.1, 0.55, wd) * endK;
      const scour = 1 - smooth(-0.1, 0.6, wd);
      const bite = biteAt(s) * endK;
      const bay = bayArr[i] * endK;
      // a saddle: a stretch where the bank comes down low and runs out onto the ice as a ramp (a third of the shore or so)
      const sad = smooth(0.15, 0.75, -along(sg, 5.3, 23)) * endK;
      // how much of a wall the face is: wind-cut where the wind runs along it or comes off the land over it, a ramp in
      // a saddle, and never the same for long
      const steep = Math.min(1, Math.max(0, 0.5 + 0.45 * along(sg, 3.1, 24) + 0.3 * scour + 0.2 * lee - 0.85 * sad));
      const want = ((26 + 52 * steep + 8 * bite + 3 * along(sg, 1.3, 2)) * Math.PI) / 180;
      // the crest stands over the land's snow behind it; its height wanders, over a metre and over several, and it
      // comes down in the saddles
      const hField = 0.6 * along(sg, 7.5, 3) + 0.3 * along(sg, 2.6, 4) + 0.1 * along(sg, 0.9, 5);
      let crestY = softMax(land[i] + 0.07 - 0.09 * sad, 0.52 + 0.2 * hField * endK - 0.14 * sad, 0.04) + 0.012 * along(sg, 0.35, 13);
      // the lip: a little under the crest, lower where a piece broke off and down in a bay (the wind scooped it)
      let lipY = crestY - 0.025 - 0.08 * bite - 0.55 * bay + 0.018 * along(sg, 0.55, 8) + 0.006 * along(sg, 0.2, 14);
      // the cornice's tip on the lee: in runs, standing out most on the horns between the bays, never in a bay or a bite
      const ov = lee * (0.03 + 0.1 * smooth(-0.3, 0.6, along(sg, 1.7, 10))) * (1 - bite) * (1 - 0.8 * smooth(0, 0.1, bay));
      // the lip's line: on the land's side of the raster's shoreline, in where a piece broke away (and by a bay's
      // depth, which the shoulder and the wall's upper part take: a scoop out of the lip, filled in toward the foot)
      const tipT = lipMin[i] + 0.02 + 0.18 * bite + 0.012 * (0.5 + 0.5 * along(sg, 0.3, 15));
      const lipT = tipT + ov;
      // the face: a wall from the lip, and at its foot a fillet of drifted snow flattening out onto the lake's snow (a
      // fifth to a half of the height, longer on a ramp), here and there a tongue of it out onto the ice, a few
      // centimetres thick and thinning to nothing. The foot is always lakeward of the raster's shoreline, so the ground's
      // split lies under the bank.
      const phi = 0.2 + 0.25 * (1 - steep);
      const reach = endK * lobeAt(s) * (0.55 + 0.45 * lee + 0.3 * sad);
      const tail = 0.2 * reach;
      const toeMax = footMax[i];
      // the snow's floor across this section: over the ground and its steps by a centimetre and a half, never rising
      // lakeward. The fillet, its tongue and the apron lie on it, so two sections side by side stand at one height.
      const floor = (t: number): number => hiAt(i, t) + 0.015;
      let toeT = toeMax;
      let toeY = 0;
      let wallT = lipT;
      let yB = 0;
      for (let k = 0; k < 6; k++) {
        toeY = floor(toeT);
        const minD = 0.22 - 0.1 * sad;
        if (lipY - toeY < minD) {
          crestY += toeY + minD - lipY;
          lipY = toeY + minD;
        }
        // (the wall's foot: the fillet's share of the height up from the toe, and a little over the floor)
        yB = Math.max(toeY + (lipY - toeY) * phi, floor(wallT) + 0.04);
        // (the wall comes down to about the raster's shoreline at least, so its foot and the fillet lie over the lake's
        // ground, below the land's: a steep wall there leans back a little to reach it)
        wallT = Math.min(lipT - (lipY - yB) / Math.tan(want), toeMax + 0.08);
        const run = Math.max((yB - floor(wallT)) / Math.tan(((15 + 10 * steep) * Math.PI) / 180), 0.1);
        toeT = Math.min(wallT - run - tail, toeMax);
      }
      toeY = floor(toeT);
      yB = Math.max(yB, floor(wallT) + 0.04);
      const Dw = lipY - yB;
      const Lf = Math.max(0.05, wallT - toeT);
      // (the fillet proper over its own run, then the tongue: its thickness, a few centimetres, thinning out; both over
      // the floor)
      const hB = yB - floor(wallT);
      const Lf0 = Math.min(Lf, Math.max(hB / Math.tan(((15 + 10 * steep) * Math.PI) / 180), 0.1));
      const ht = Math.min(hB * 0.5, 0.012 + 0.025 * smooth(0.1, 0.8, Lf - Lf0));
      const fillY = (x: number): number => floor(wallT - x) + (hB - ht) * Math.max(0, 1 - x / Lf0) ** 2 + ht * Math.max(0, 1 - x / Lf) ** 1.5;
      const crestT = Math.min(T_IN - LIFT - 0.05, Math.max(lipT + 0.3 + 0.1 * along(sg, 2.1, 9), tipT + 0.15));
      // the face's own belly: bulging or hollowed a few centimetres between lip and foot
      const belly = endK * (0.03 * along(sg, 0.7, 16) + 0.012 * along(sg, 0.3, 17));
      // the wind's carving of the face: scoops and runnels long along the shore and a hand or two high, never in rows
      const carve = (y: number): number =>
        endK * (0.026 * noise(sg / 0.55, y / 0.11, 70) + 0.011 * noise(sg / 0.21, y / 0.045, 71) + 0.004 * noise(sg / 0.09, y / 0.02, 72));
      crests.push(crestY);

      const pts: number[][] = [];
      // the top: the ground, lifted to the crest's crown (never lowered), the lift fading in from the inner edge
      for (let j = 0; j < NA; j++) {
        const t = T_IN + (crestT - T_IN) * (j / (NA - 1));
        const gy = g(t);
        const w = smooth(T_IN, T_IN - LIFT, t);
        const crown = crestY - 0.1 * ((t - crestT) / 0.9) ** 2;
        pts.push([t, gy + w * softPos(crown - gy)]);
      }
      // the shoulder: rounding over from the crest to the lip (out to the cornice's tip on the lee); never under the ground
      for (let j = 1; j <= NS; j++) {
        const u = j / NS;
        const t = crestT + (tipT + bay - crestT) * u;
        pts.push([t, Math.max(crestY + (lipY - crestY) * u * u, g(t) + 0.01)]);
      }
      // the wall, by depth under the lip (finer near it), flaring a little to its foot: the cornice's underside and its
      // undercut, the belly, the carving. Then the fillet, out along the ground (finer near the wall), to the toe.
      for (let j = 1; j <= NF; j++) {
        let t: number;
        let y: number;
        let w = 0;
        if (j <= NW) {
          const f = (j / NW) ** 1.3;
          const d = Dw * f;
          const corn = Math.exp(-((d / 0.05) ** 2)) - 0.3 * Math.exp(-(((d - 0.13) / 0.06) ** 2));
          y = lipY - d;
          t = lipT - (lipT - wallT) * f ** 1.15 - ov * corn * (1 - f) + belly * Math.sin(Math.PI * f) + carve(y) * smooth(0.01, 0.06, d) + bay * (1 - f) ** 1.6;
        } else {
          const e = (j - NW) / (NF - NW);
          const x = Lf * e ** 1.7;
          t = wallT - x;
          y = j < NF ? fillY(x) : toeY;
          t += 0.6 * carve(y) * (1 - e) ** 2;
          w = e;
        }
        // (the wall never into the ground: where it rises under the face, the face stands a little further out)
        for (let k = 0; k < 30 && j <= NW && y < g(t) + 0.01; k++) t -= 0.01;
        wAt[i * K + J_LIP + j] = w;
        pts.push([t, y]);
      }
      // the apron: from the toe out over the lake's snow to its own ground (heights below, once every section is laid
      // out). It wears the ground's material, so it is the lake's snow, smoothed over the blend's steps; the drift's own
      // snow lies over it from the toe out a share of the way (bankA.w), its edge frayed in the material.
      const tToe = pts[pts.length - 1][0];
      // (the drift's snow reaches a fifth of a metre and more past the toe, out over a tongue; the apron is long enough
      // that it ends over the first 55 per cent of it, before the apron settles onto the ground)
      const dDrift = 0.12 + 0.2 * Math.min(1, Math.max(0, 0.5 + 0.7 * along(sg, 0.8, 25))) + 0.75 * reach;
      const tOut = Math.min(outMin[i], tToe - 0.25, tToe - dDrift / 0.55);
      aprT.push([tToe, tOut]);
      const ext = dDrift / (tToe - tOut);
      const ys: number[] = [];
      for (let j = 0; j < NT; j++) {
        const u = j / (NT - 1);
        const t = tToe + (tOut - tToe) * u;
        // (on the floor, from the toe; it settles onto the ground itself over its last stretch, below)
        const ramp = floor(t);
        ys.push(ramp);
        wAt[i * K + J_TOE + 1 + j] = Math.max(0, 1 - u / ext);
        pts.push([t, ramp]);
      }
      aprY.push(ys);
      prof.push(pts);

      for (const [t, y] of pts) {
        const p = at(i, t);
        pos.push(p[0], y, p[1]);
      }
      if (i % 40 === 20) {
        const c = at(i, crestT);
        const l = at(i, tipT);
        const f = at(i, toeT);
        marks.push([c[0], crestY, c[1], l[0], lipY, l[1], f[0], toeY, f[1], wd]);
      }
      // the broken lip's pieces lie on the fillet at the wall's foot below a bite; a few anywhere along the foot
      const h = 0.5 + 0.5 * noise(sg * 7.3, 2.9, 51) * 1.4;
      const take = bite > 0.3 ? 0.12 * bite : 0.01;
      if (i % 2 === 0 && Math.abs(h - 0.5) < take && slabs.length < 44) {
        const r = (k: number) => Math.min(1, Math.max(0, 0.5 + 0.7 * noise(sg * 5.1 + k * 1.37, k * 2.11 + 0.5, 60 + k)));
        const size = (0.08 + 0.26 * r(2) ** 1.5) * (bite > 0.3 ? 1 : 0.7);
        const x = Math.min(Lf * 0.85, 0.04 + size * 0.45 + 0.3 * r(1) ** 1.5);
        const p = at(i, wallT - x);
        slabs.push([p[0], fillY(x), p[1], size, r(3) * Math.PI * 2, (r(4) - 0.5) * 0.7, (r(5) - 0.5) * 0.6, r(6)]);
      }
    }

    // the apron's heights: on the floor, coming down onto the lake's ground at its outer edge
    for (let j = 1; j < NT - 1; j++) {
      const u = j / (NT - 1);
      for (let i = 0; i < M; i++) {
        const [tToe, tOut] = aprT[i];
        const t = tToe + (tOut - tToe) * u;
        const p = at(i, t);
        const y = aprY[i][j];
        // (over the last stretch it settles onto the ground itself, so it meets it with no line)
        const k = smooth(0.62, 1, u);
        pos[(base + i * K + J_TOE + 1 + j) * 3 + 1] = y * (1 - k) + gT(p[0], p[1]) * k;
      }
    }
    for (let i = 0; i < M; i++) prof[i].forEach((q, j) => (q[1] = pos[(base + i * K + j) * 3 + 1]));

    // the bump's slope over the top and the shoulder (least squares over the four neighbours), and the attributes
    const bumpAt = (i: number, j: number): number => {
      const v = (base + i * K + j) * 3;
      return pos[v + 1] - gT(pos[v], pos[v + 2]);
    };
    for (let i = 0; i < M; i++) {
      // (the face's own coordinate down it: metres along its profile from the lip, so its grain is never drawn out)
      let arc = 0;
      for (let j = 0; j < K; j++) {
        if (j > J_LIP && j <= J_TOE) {
          const a = (base + i * K + j - 1) * 3;
          const b = (base + i * K + j) * 3;
          arc += Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]);
        }
        let gx = 0;
        let gz = 0;
        if (j <= J_LIP) {
          const v0 = (base + i * K + j) * 3;
          const b0 = bumpAt(i, j);
          let sxx = 0;
          let sxz = 0;
          let szz = 0;
          let sxb = 0;
          let szb = 0;
          for (const [di, dj] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            const ii = i + di;
            const jj = j + dj;
            if (ii < 0 || ii >= M || jj < 0 || jj > J_LIP) continue;
            const v = (base + ii * K + jj) * 3;
            const dx = pos[v] - pos[v0];
            const dz = pos[v + 2] - pos[v0 + 2];
            const db = bumpAt(ii, jj) - b0;
            sxx += dx * dx;
            sxz += dx * dz;
            szz += dz * dz;
            sxb += dx * db;
            szb += dz * db;
          }
          const det = sxx * szz - sxz * sxz;
          if (Math.abs(det) > 1e-12) {
            gx = (szz * sxb - sxz * szb) / det;
            gz = (sxx * szb - sxz * sxb) / det;
          }
        }
        attrA.push(gx, gz, sAll + S[i], wAt[i * K + j]);
        attrB.push(crests[i], T[i][0], T[i][1], j > J_LIP && j <= J_TOE ? arc : 0);
      }
    }
    // the grid's triangles (two groups: the top to the lip, and the face from it)
    const quad = (i0: number, i1: number, j0: number, j1: number, top: number[], face: number[]): void => {
      const a = base + i0 * K + j0;
      const b = base + i1 * K + j0;
      const c = base + i0 * K + j1;
      const d = base + i1 * K + j1;
      if (j0 === J_TOE) return; // (the toe and the apron's first row are one place: no triangles between them)
      (j0 < J_LIP || j0 > J_TOE ? top : face).push(a, c, b, b, c, d);
    };
    for (let i = 0; i < M - 1; i++) for (let j = 0; j < K - 1; j++) quad(i, i + 1, j, j + 1, idxTop, idxFace);
    const farI: number[] = [];
    for (let i = 0; i < M - 1; i += FAR_STRIDE) farI.push(i);
    farI.push(M - 1);
    for (let a = 0; a < farI.length - 1; a++) for (let b = 0; b < FAR_K.length - 1; b++) quad(farI[a], farI[a + 1], FAR_K[b], FAR_K[b + 1], farTop, farFace);

    // the end sections, for the cut faces
    for (const [e, i] of [[e0, 0], [e1, M - 1]] as const) {
      if (!e) continue;
      const pts = prof[i].map(([t, y]) => {
        const p = at(i, t);
        return [e.axis === 'x' ? p[1] : p[0], y];
      });
      ends.push({ axis: e.axis, value: e.value, pts });
    }
    sections += M;
    sAll += Ltot + 10;
  }

  // the winding: the top faces up (a line traced the other way round would wind the grid the other way)
  const flip = (list: number[]): void => {
    for (let k = 0; k < list.length; k += 3) {
      const t = list[k + 1];
      list[k + 1] = list[k + 2];
      list[k + 2] = t;
    }
  };
  {
    const [a, b, c] = [idxTop[0] * 3, idxTop[1] * 3, idxTop[2] * 3];
    const ny = (pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]) - (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]);
    if (ny < 0) for (const l of [idxTop, idxFace, farTop, farFace]) flip(l);
  }
  // one set of vertices (their normals from the whole grid, so the lip's crease is the mesh's own), four index sets
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  whole.setIndex(new THREE.BufferAttribute(new Uint32Array([...idxTop, ...idxFace]), 1));
  whole.computeVertexNormals();
  whole.computeBoundingBox();
  whole.computeBoundingSphere();
  const attrs = {
    position: whole.getAttribute('position'),
    normal: whole.getAttribute('normal'),
    bankA: new THREE.Float32BufferAttribute(attrA, 4),
    bankB: new THREE.Float32BufferAttribute(attrB, 4),
  };
  const make = (list: number[]): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(attrs)) g.setAttribute(name, a);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(list), 1));
    g.boundingBox = whole.boundingBox!.clone();
    g.boundingSphere = whole.boundingSphere!.clone();
    return g;
  };
  return { top: make(idxTop), topFar: make(farTop), face: make(idxFace), faceFar: make(farFace), ends, slabs, sections, marks };
}

/**
 * The bank's top (lip to inner edge) and its apron: the ground's own material (ground.ts groundMaterial), read where
 * the bank stands, so the top is the land's snow and the apron the lake's; the top's normal is tilted by the bump's
 * slope (the attribute bankA.xy, nothing at the inner edge; the lake's snow takes the mesh's own normal). The light
 * model it makes (ground-light.ts TopLight) is handed a surface function that calls the ground's and tilts it.
 */
export function liftedGroundMaterial(
  terrain: Terrain, env: Env, look: 'a' | 'b', detail: SnowDetail,
  /** more of his lamp here (irradiance, before the turn toward it), where a piece is lit beyond the ground's spill */
  moreLamp?: () => N,
  /** the bank's apron: bankA.w is the drift's own snow lying over it (1 at the toe), its edge frayed here */
  drift = false,
): THREE.Material {
  const mat = groundMaterial(terrain, env, look, detail) as THREE.MeshBasicNodeMaterial;
  const make = mat.setupLightingModel.bind(mat) as unknown as () => unknown;
  mat.setupLightingModel = (() => {
    const model = make() as { surface: () => TopSurface };
    const ground = model.surface;
    model.surface = () => {
      const s = ground();
      const A = attribute('bankA', 'vec4');
      const n0 = s.nSnow;
      // (the ground's normal as a slope, the bump's slope added: the normal of the ground plus the bump)
      const nSnow = normalize(n0.div(max(n0.y, 0.05)).sub(vec3(A.x, 0, A.y))).toVar();
      // his lamp comes in low: what it gives a lifted slope goes by that slope's own turn toward it (ground.ts
      // weighs the spill by the ground's normal; here the same weight is taken again with the lifted one)
      const turn = (n: N) => clamp(n.dot(s.lampDir).mul(1.1).add(0.02), 0, 1);
      let lamp = s.lamp.mul(turn(nSnow)).div(max(turn(n0), 0.05));
      if (moreLamp) lamp = lamp.add(moreLamp().mul(turn(nSnow)));
      if (!drift) return { ...s, nSnow, lamp };
      // the drift off the bank's foot: the lake's packed snow over the ice, its edge frayed by the wind in tongues and
      // flecks (two octaves, long down the shore), so it thins out onto the black ice and never ends in a line
      const q = positionWorld.xz;
      const fray = mx_noise_float(vec2(A.z.mul(2.2), q.x.add(q.y).mul(1.3))).mul(0.24).add(mx_noise_float(q.mul(9.0)).mul(0.1));
      const dk = smoothstep(0.1, 0.42, A.w.add(fray)).mul(step(0.002, A.w)).toVar();
      return { ...s, nSnow, lamp, cover: max(s.cover, dk), albedo: mix(s.albedo, max(s.albedo, 1.08), dk) };
    };
    return model;
  }) as unknown as typeof mat.setupLightingModel;
  return mat;
}

/** The face, lip to apron: the land's snow on a wall (the mesh's own normal; the scan's grain laid along the shore and up the face). */
function faceMaterial(terrain: Terrain, env: Env, look: 'a' | 'b', detail: SnowDetail): THREE.Material {
  const nearM = (terrain.doc as { near_m?: number | null }).near_m ?? null;
  const surface = (): TopSurface => {
    const xz = positionWorld.xz.toVar();
    const n = terrain.n;
    const uvM = clamp(xz.div(terrain.size).add(0.5), 0, 1).mul((n - 1) / n).add(0.5 / n);
    const meta = texture(terrain.metaTex, uvM);
    const atScale = smoothstep(0.2, 0.8, meta.y.mul(meta.y));
    const near = (nearM === null ? atScale : max(atScale, float(1).sub(smoothstep(nearM, nearM + 6.5, length(xz.sub(vec2(pineAt(terrain.doc.vantage).x, pineAt(terrain.doc.vantage).z))))))).toVar();
    const view = normalize(cameraPosition.sub(positionWorld)).toVar();
    const A = attribute('bankA', 'vec4').toVar();
    const B = attribute('bankB', 'vec4').toVar();
    const ng = normalWorldGeometry.toVar();
    const pixMin = min(length(dFdx(xz)), length(dFdy(xz))).toVar();
    // how much of a wall this is (1 a vertical face): the grain's lie, the layers and the glints go by it
    const wall = smoothstep(0.35, 0.75, float(1).sub(abs(ng.y))).toVar();
    // (the whole face is laid out in its own plane, lip to toe: one mapping, no seam where the slope changes)
    const onFace = float(1);
    const tang = normalize(vec3(B.y, 0, B.z)).toVar();
    const bit = normalize(vec3(0, 1, 0).sub(ng.mul(ng.y))).toVar();
    // the scan, by metres along the shore and down the face's own profile (bankB.w, so the fillet's long run out onto
    // the ice is never drawn out), a little drawn out along the shore (a wind-cut face is laminated, its pits long and low)
    const uv = vec2(A.z, B.w.mul(2.0)).div(DETAIL.tile_m * 1.6).toVar();
    const ux = dFdx(uv).toVar();
    const uy = dFdy(uv).toVar();
    const fine = float(1).sub(smoothstep(0.004, 0.02, pixMin)).toVar();
    const det = stochasticDetail(detail, uv, ux, uy, 31).mul(fine).toVar();
    const side = mix(vec3(1, 0, 0), tang, onFace);
    const upish = mix(vec3(0, 0, 1), bit, onFace);
    const amp = float(LAND_GRAIN * 0.42);
    const nGrain = normalize(ng.sub(side.mul(det.x.mul(amp))).sub(upish.mul(det.y.mul(amp)))).toVar();
    // the light's normal: a wall's turned a little toward the sky. The aurora is a wide source and the snow in front
    // of a wall throws light back into it, so a face turned from the curtain is shaded, never black (the light model's
    // form light is made for slopes a few degrees off level); an underside still faces down.
    const nSnow = normalize(vec3(nGrain.x.mul(0.8), max(nGrain.y.mul(0.6).add(float(1).sub(abs(nGrain.y)).mul(0.85)), 0.12), nGrain.z.mul(0.8))).toVar();

    // the wind slab's layers, laid down parallel to the crest: the pack's grain, a crust or two
    const dC = B.x.sub(positionWorld.y).toVar();
    const lay = mx_noise_float(vec2(A.z.mul(0.9), dC.mul(30)));
    const wob = mx_noise_float(vec2(A.z.mul(0.35), 3.7)).mul(0.04);
    // (thin wind crusts, brighter, each its own strength, each showing only in runs where the wind has cut into it;
    // each storm's slab a little different in its white)
    const runs = smoothstep(-0.15, 0.35, mx_noise_float(vec2(A.z.mul(0.8), dC.mul(3).add(5.1)))).toVar();
    const line = (at: number, w: number, k: number, wb: N) => float(1).sub(smoothstep(w * 0.35, w, abs(dC.sub(at).add(wb)))).mul(k).mul(runs);
    const crust = line(0.07, 0.01, 0.6, wob.mul(0.5)).add(line(0.15, 0.016, 1, wob)).add(line(0.23, 0.01, 0.5, wob.mul(-0.7)))
      .add(line(0.31, 0.014, 0.8, wob.negate())).add(line(0.39, 0.01, 0.45, wob.mul(1.3)));
    const slabTone = mx_noise_float(vec2(A.z.mul(0.12), dC.mul(9).add(wob.mul(20)))).mul(0.05);
    // (and older, greyer pack deeper down the face)
    const old = smoothstep(0.22, 0.34, dC.add(wob.mul(1.5))).mul(0.07);
    const strata = smoothstep(0.1, 0.4, wall);
    // the fillet at the wall's foot is the drift lying on the lake: toward its toe, the lake's packed snow (ground.ts:
    // LAKE_TINT, its albedo 1.1), so the foot meets the apron and the lake's snow with no line
    const onLake = smoothstep(0.05, 0.8, A.w).toVar();
    const albedo = exp(det.z.mul(GRAIN_GAIN * 0.45)).mul(float(1).add(lay.mul(0.05).add(slabTone).add(crust.mul(0.25)).sub(old).mul(strata)))
      .mul(onLake.mul(0.1).add(1)).toVar();
    // a wall sees half the sky but also the lit snow in front of it, which throws light back in; the cornice's
    // underside sees only that
    const vis = clamp(float(0.82).add(ng.y.mul(0.18)), 0.7, 1.0).add(wall.mul(0.35)).add(smoothstep(-0.2, -0.8, ng.y).mul(0.3));

    // glints, as the ground's: facets fixed to the snow, a few pixels each at any distance, on the wall in its plane
    const cell = 0.0042;
    const lod = log2(max(pixMin.mul(2.3 / cell), 1));
    const l0 = floor(lod);
    const lf = lod.sub(l0);
    const sA = exp2(l0).mul(cell);
    const gone = float(1).sub(smoothstep(0.004, 0.016, pixMin)).mul(near).toVar();
    const gc = mix(xz, vec2(A.z, B.w), onFace).toVar();
    const facet = (sz: N, salt: number) => {
      const cuv = gc.div(sz);
      const id = floor(cuv);
      const r = cellRand(id, float(salt)).toVar();
      const tilt = r.xy.sub(0.5).mul(2.2);
      const off = r.zw.sub(0.5).mul(0.4).add(0.5);
      const here = step(0.83, fract(r.x.mul(7.31).add(r.w.mul(3.17))));
      const spot = float(1).sub(smoothstep(0.18, 0.4, length(cuv.sub(id).sub(off)))).mul(here);
      const tv = mix(vec3(tilt.x, 0, tilt.y), tang.mul(tilt.x).add(bit.mul(tilt.y)), onFace);
      return { n: normalize(nGrain.add(tv)).toVar(), k: spot };
    };
    const fa = facet(sA, 1);
    const fb = facet(sA.mul(2), 2);
    return {
      nSnow, albedo, tint: grazeTint(mix(v3(SNOW_TINT), v3(LAKE_TINT), onLake), nSnow, view), cover: float(1), crust: mix(wall.mul(0.12), float(0.3), onLake), ice: NO_ICE, view,
      vis, lamp: float(0), lampDir: vec3(0, 1, 0),
      facetA: fa.n, facetB: fb.n, glintA: fa.k.mul(lf.oneMinus()).mul(gone).toVar(), glintB: fb.k.mul(lf).mul(gone).toVar(),
      dark: float(0), darkColour: float(0.2),
    };
  };
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.lights = true;
  mat.side = THREE.FrontSide;
  mat.setupLightingModel = () => new TopLight(surface, LOOKS[look], env);
  return mat;
}

// The section on a cut face: the colours as they should show (ground.ts SEC, the faces' own light: FaceLight)
const SEC = { snow: shown(176, 200, 210), snowDeep: shown(126, 156, 172), rim: shown(226, 244, 248), crust: shown(204, 222, 230) };

/** The bank's section where the shore meets a cut face: its snow, over the old surface (the face's own rim, buried). */
function sectionMesh(terrain: Terrain, end: Built['ends'][number]): THREE.BufferGeometry | null {
  // the ground's edge along the face (the engine's skirt follows it, linear between the border's vertices)
  const edge = (u: number): number => (end.axis === 'x' ? terrain.heightAt(end.value, u) : terrain.heightAt(u, end.value));
  const EPS = 0.006;
  // the profile, from the inner edge, while it stands over the ground
  const top: number[][] = [];
  for (let k = 0; k < end.pts.length; k++) {
    const [u, y] = end.pts[k];
    const gy = edge(u);
    if (y >= gy - 0.003) {
      top.push([u, Math.max(y, gy)]);
      continue;
    }
    if (k > 0) {
      const [u0, y0] = end.pts[k - 1];
      const g0 = edge(u0);
      const f = (y0 - g0) / (y0 - g0 - (y - gy));
      const uc = u0 + (u - u0) * f;
      top.push([uc, edge(uc)]);
    }
    break;
  }
  if (top.length < 3) return null;
  // a point's distance to the outline (the bank's surface), metres: the rim and the layers go by it
  const dist = (u: number, y: number): number => {
    let best = Infinity;
    for (let k = 0; k < top.length - 1; k++) {
      const [ax, ay] = top[k];
      const [bx, by] = top[k + 1];
      const dx = bx - ax;
      const dy = by - ay;
      const L2 = dx * dx + dy * dy || 1e-12;
      const t = Math.min(1, Math.max(0, ((u - ax) * dx + (y - ay) * dy) / L2));
      best = Math.min(best, Math.hypot(u - ax - dx * t, y - ay - dy * t));
    }
    return best;
  };
  // a column under each outline point, down to just under the ground's edge, cut finely near the top for the rim
  const L = 14;
  const DEPTHS = [0, 0.012, 0.025, 0.04, 0.06, 0.09, 0.13, 0.19, 0.27, 0.37, 0.5, 0.65];
  const pos: number[] = [];
  const dd: number[] = [];
  const idx: number[] = [];
  const out = end.axis === 'x' ? [Math.sign(end.value), 0, 0] : [0, 0, Math.sign(end.value)];
  const put = (u: number, y: number): void => {
    // (2 mm out of the face, and drawn over the skirt's rim line where it covers it)
    if (end.axis === 'x') pos.push(end.value + out[0] * 0.002, y, u);
    else pos.push(u, y, end.value + out[2] * 0.002);
    dd.push(dist(u, y));
  };
  for (const [u, y] of top) {
    const bottom = edge(u) - EPS;
    const H = Math.max(y - bottom, 1e-4);
    const ys = DEPTHS.filter((d) => d < H - 0.004).map((d) => y - d);
    const last = ys[ys.length - 1];
    const rest = L - 1 - ys.length;
    for (let r = 1; r <= rest; r++) ys.push(last + (bottom - last) * (r / (rest + 1)));
    ys.push(bottom);
    for (const yy of ys) put(u, yy);
  }
  for (let c = 0; c < top.length - 1; c++) {
    for (let r = 0; r < L - 1; r++) {
      const a = c * L + r;
      const b = (c + 1) * L + r;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  // wound to face out of the slab
  const p = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const fn = p(idx[1]).sub(p(idx[0])).cross(p(idx[2]).sub(p(idx[0])));
  if (fn.x * out[0] + fn.z * out[2] < 0) {
    for (let k = 0; k < idx.length; k += 3) {
      const t = idx[k + 1];
      idx[k + 1] = idx[k + 2];
      idx[k + 2] = t;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(out).flat(), 3));
  g.setAttribute('rim', new THREE.Float32BufferAttribute(dd, 1));
  g.setIndex(idx);
  return g;
}

function sectionMaterial(terrain: Terrain): THREE.Material {
  const half = terrain.size / 2;
  const surface = () => {
    const p = positionWorld;
    const nf = normalWorldGeometry;
    const d = attribute('rim', 'float').toVar();
    // metres along the faces, as the cut faces count them (so its noise is theirs)
    const q = select(nf.z.lessThan(-0.5), p.x.add(half), select(nf.x.greaterThan(0.5), p.z.add(half + terrain.size), select(nf.z.greaterThan(0.5), float(half + 2 * terrain.size).sub(p.x), float(half + 3 * terrain.size).sub(p.z)))).toVar();
    const w2 = mx_noise_float(p.xz.mul(1.25).add(17.0));
    const lay = mx_noise_float(vec2(q.mul(0.9), d.mul(34).add(w2.mul(1.5))));
    // the wind slab's laminae, parallel to its surface, and a crust in it
    const lam = mx_noise_float(vec2(q.mul(0.25), d.mul(90))).mul(0.5).add(0.5);
    const crustK = float(1).sub(smoothstep(0.004, 0.01, abs(d.sub(0.15).add(mx_noise_float(vec2(q.mul(0.4), 1.3)).mul(0.03)))));
    let snow: N = mix(v3(SEC.snow), v3(SEC.snowDeep), clamp(d.div(0.7).mul(0.8).add(lay.mul(0.22)), 0, 1));
    snow = snow.mul(lam.mul(0.06).add(0.97));
    snow = mix(snow, v3(SEC.crust), crustK.mul(0.5));
    const rimK = float(1).sub(smoothstep(0.02, 0.05, d));
    return { colour: mix(snow, v3(SEC.rim), rimK).toVar(), normal: nf };
  };
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.lights = true;
  mat.side = THREE.FrontSide;
  mat.polygonOffset = true;
  mat.polygonOffsetUnits = 2;
  mat.polygonOffsetFactor = 1;
  mat.setupLightingModel = () => new FaceLight(surface);
  return mat;
}

/** a broken piece of wind crust: a plate, its outline broken in a few straight runs, its top a little domed; faceted */
function slabGeometry(seed: number): THREE.BufferGeometry {
  const A = 5 + (seed % 3);
  const corner: number[][] = [];
  for (let k = 0; k < A; k++) {
    const a = ((k + 0.35 * noise(k * 1.3 + seed * 3.7, 0.5, 82) * 1.4) / A) * Math.PI * 2;
    const r = 0.5 * (0.6 + 0.4 * Math.min(1, Math.max(0, 0.5 + 0.9 * noise(k * 0.9 + seed * 7.1, seed * 1.3 + 0.4, 80))));
    corner.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const pos: number[] = [];
  const tri = (a: number[], b: number[], c: number[]): void => {
    pos.push(...a, ...b, ...c);
  };
  // (the top's centre stands a little proud and off centre; the underside is flat, the sides lean in a little)
  const apex = [0.06 * Math.sin(seed * 2.1), 0.62, 0.06 * Math.cos(seed * 1.7)];
  const under = [0, -0.5, 0];
  for (let k = 0; k < A; k++) {
    const [x0, z0] = corner[k];
    const [x1, z1] = corner[(k + 1) % A];
    const t0 = [x0, 0.5, z0];
    const t1 = [x1, 0.5, z1];
    const b0 = [x0 * 0.9, -0.5, z0 * 0.9];
    const b1 = [x1 * 0.9, -0.5, z1 * 0.9];
    tri(apex, t1, t0);
    tri(t0, t1, b1);
    tri(t0, b1, b0);
    tri(under, b0, b1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // (wound outward: the first top triangle's normal should point up)
  if (g.getAttribute('normal').getY(0) < 0) {
    for (let i = 0; i < pos.length; i += 9) for (let c = 0; c < 3; c++) [pos[i + 3 + c], pos[i + 6 + c]] = [pos[i + 6 + c], pos[i + 3 + c]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
  }
  // the top is one softly domed surface, not facets; the broken sides keep theirs
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < A; k++) {
    for (let v = 0; v < 3; v++) {
      const i = k * 12 + v;
      const d = new THREE.Vector3(p.getX(i) * 0.5, 1, p.getZ(i) * 0.5).normalize();
      n.setXYZ(i, d.x, d.y, d.z);
    }
  }
  return g;
}

function slabMaterial(env: Env, look: 'a' | 'b'): THREE.Material {
  const surface = (): TopSurface => {
    const ng = normalWorldGeometry.toVar();
    // (its sides lit as the bank's face is: turned a little toward the sky, as the snow round them throws light in)
    const nSnow = normalize(vec3(ng.x.mul(0.8), max(ng.y.mul(0.6).add(float(1).sub(abs(ng.y)).mul(0.85)), 0.12), ng.z.mul(0.8))).toVar();
    const view = normalize(cameraPosition.sub(positionWorld)).toVar();
    // a broken edge is fresh, finer and brighter than the weathered top
    const albedo = mix(float(1.0), float(1.18), smoothstep(0.3, 0.9, float(1).sub(abs(ng.y))));
    return {
      nSnow, albedo, tint: grazeTint(v3(LAKE_TINT), nSnow, view), cover: float(1), crust: float(0.45), ice: NO_ICE, view,
      vis: clamp(float(0.85).add(ng.y.mul(0.15)), 0.7, 1.0).add(smoothstep(0.3, 0.9, float(1).sub(abs(ng.y))).mul(0.6)), lamp: float(0), lampDir: vec3(0, 1, 0),
      facetA: nSnow, facetB: nSnow, glintA: float(0), glintB: float(0), dark: float(0), darkColour: float(0.2),
    };
  };
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.lights = true;
  mat.side = THREE.FrontSide;
  mat.setupLightingModel = () => new TopLight(surface, LOOKS[look], env);
  return mat;
}

export function createBank(terrain: Terrain, env: Env, look: 'a' | 'b', detail: SnowDetail): Bank {
  const object = new THREE.Group();
  object.name = 'abisko bank';
  const built = buildBank(terrain);
  const owned: { dispose(): void }[] = [];

  // the top and the face: each its full set close, its coarse one from the orbit (terrain.ts farCamera, as the ground)
  // MAX DETAIL (detail.ts): the full set from every camera
  if (env.max) env.lifted('abisko bank: the full sets of the top and the face from every camera (was the coarse ones from the orbit)');
  const lod = (name: string, full: THREE.BufferGeometry, far: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => {
    const m = new THREE.Mesh(env.max ? full : far, mat);
    m.name = name;
    m.receiveShadow = true;
    m.castShadow = false;
    if (!env.max) m.onBeforeRender = (r, _scene, camera) => {
      // THE DETAIL RUNGS (governor.ts): at rung 2 the full set from every camera too (was the coarse from the orbit:
      // the shore's lip there in 20 cm steps, not 5)
      const want = env.detail < 2 && farCamera(terrain, r as unknown as THREE.WebGPURenderer, camera, m.geometry === far) ? far : full;
      if (m.geometry !== want) m.geometry = want;
    };
    owned.push(full, far, mat);
    object.add(m);
    return m;
  };
  lod('abisko bank top', built.top, built.topFar, liftedGroundMaterial(terrain, env, look, detail, undefined, true));
  lod('abisko bank face', built.face, built.faceFar, faceMaterial(terrain, env, look, detail));

  // its shadow: the coarse set pushed 4 cm inside, drawn into the shadow map only, front faces (it lies under the
  // bank's own surface, so the bank never shades itself; it shades the ice under its face and its cornice)
  const shadowMat = new THREE.MeshBasicNodeMaterial();
  shadowMat.positionNode = positionLocal.sub(normalLocal.mul(0.04));
  shadowMat.shadowSide = THREE.FrontSide;
  owned.push(shadowMat);
  const shadowGeo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) shadowGeo.setAttribute(name, built.topFar.getAttribute(name));
  shadowGeo.setIndex(new THREE.BufferAttribute(new Uint32Array([...(built.topFar.index!.array as Uint32Array), ...(built.faceFar.index!.array as Uint32Array)]), 1));
  shadowGeo.boundingSphere = built.topFar.boundingSphere!.clone();
  owned.push(shadowGeo);
  const body = new THREE.Mesh(shadowGeo, shadowMat);
  body.name = 'abisko bank shadow';
  body.layers.set(1);
  body.castShadow = true;
  object.add(body);

  // the sections on the cut faces
  const secMat = sectionMaterial(terrain);
  owned.push(secMat);
  for (const end of built.ends) {
    const g = sectionMesh(terrain, end);
    if (!g) continue;
    owned.push(g);
    const m = new THREE.Mesh(g, secMat);
    m.name = 'abisko bank section';
    object.add(m);
  }

  // the broken crust at the foot
  let slabCount = 0;
  if (built.slabs.length) {
    const sm = slabMaterial(env, look);
    owned.push(sm);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    // three shapes of piece, the slabs dealt among them
    for (let v = 0; v < 3; v++) {
      const mine = built.slabs.filter((_, i) => i % 3 === v);
      if (!mine.length) continue;
      const sg = slabGeometry(v + 1);
      owned.push(sg);
      const inst = new THREE.InstancedMesh(sg, sm, mine.length);
      inst.name = 'abisko bank crust';
      mine.forEach(([x, y, z, s, turn, tx, tz, flat], i) => {
        e.set(tx, turn, tz, 'YXZ');
        q.setFromEuler(e);
        // (a crust is a few centimetres thick whatever its size; most of it is sunk in the drift, a tilted piece deeper)
        const th = 0.022 + 0.03 * flat;
        m4.compose(new THREE.Vector3(x, y - th * 0.15 - Math.abs(tx) * s * 0.08, z), q, new THREE.Vector3(s, th, s * (0.6 + 0.4 * Math.abs(Math.sin(turn * 3.1)))));
        inst.setMatrixAt(i, m4);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = true;
      inst.receiveShadow = true;
      object.add(inst);
    }
    slabCount = built.slabs.length;
  }

  const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count / 3 : 0);
  const api: Bank = {
    object,
    update() {},
    stats: () => ({ sections: built.sections, vertices: built.top.getAttribute('position').count, triangles: tris(built.top) + tris(built.face), farTriangles: tris(built.topFar) + tris(built.faceFar), slabs: slabCount, marks: built.marks }),
    dispose() {
      for (const o of owned) o.dispose();
    },
  };
  // (the checks reach it through the world: __island.handle.ctx.world.getObjectByName('abisko bank').userData.bank)
  object.userData.bank = api;
  return api;
}
