// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// Cloth that covers the head: headscarves, veils, hoods. Its edge lies on the face, from there it is taut over the head as it
// is, falls from what stands out, and lies on shoulders, chest and back. Each of its points goes with the point of the head
// that it lies on (`anchor`), so that it fits every head.
import * as THREE from 'three/webgpu';
import { HEAD_Z, Part, Set, along, clamp, grid, lerp, pw, round, smooth, type Frame, type Skin } from './person-form';
import { Fold, overShoulder, swell } from './person-figure';
import { NOMINAL, lies } from './person-cloth';
import { HAT_NAMES } from './person-gear';
import { HEAD_TEXELS, theKit } from './person-kit';
import { BONE } from './person-rig';

const { sin, cos, abs, max, min, PI, hypot, sqrt, acos, sign, atan2, floor } = Math;
const V = THREE.Vector3;

interface Veil {
  /** the hole for the face: brow and chin as height and depth, the cheeks as half width, height and depth */
  brow: [number, number]; chin: [number, number]; cheek: [number, number, number];
  off: number; /** room for hair behind */ bun: number; /** how much it falls in under the jaw, at the sides and behind */ sag: [number, number];
  /** where it ends, by angle */
  hem: [front: number, side: number, back: number]; fold: number; who?: Frame; point?: number; /** over nose and mouth */ flat?: boolean; /** hangs open in front, from the temples to the chest */ drop?: boolean; /** stands about the head by itself, its edge clear of the face, and is as wide round the neck as this, metres */ stiff?: number;
}
const veil = (brow: [number, number], chin: [number, number], cheek: [number, number, number], off: number, bun: number, sag: [number, number], hem: [number, number, number], fold: number, more: Partial<Veil> = {}): Veil => ({ brow, chin, cheek, off, bun, sag, hem, fold, ...more });
const VEILS: Record<string, Veil> = {
  hijab: veil([1.700, 0.084], [1.520, 0.066], [0.0725, 1.610, 0.034], 0.007, 0.018, [0.060, 0.030], [1.285, 1.405, 1.300], 0.9),
  shayla: veil([1.707, 0.080], [1.512, 0.052], [0.080, 1.610, 0.028], 0.010, 0.022, [0.045, 0.020], [1.255, 1.395, 1.230], 1.3),
  headscarf: veil([1.712, 0.078], [1.518, 0.064], [0.0775, 1.612, 0.026], 0.007, 0.012, [0.070, 0.030], [1.375, 1.415, 1.330], 0.7),
  niqab: veil([1.655, 0.094], [1.622, 0.104], [0.0560, 1.640, 0.070], 0.007, 0.018, [0.045, 0.020], [1.200, 1.385, 1.220], 0.9, { flat: true }),
  dupatta: veil([1.735, 0.052], [1.420, 0.100], [0.092, 1.610, 0.014], 0.012, 0.026, [0.030, 0.010], [1.230, 1.360, 1.020], 1.4, { drop: true }),
  keffiyeh: veil([1.716, 0.088], [1.360, 0.120], [0.096, 1.600, 0.034], 0.010, 0.008, [0.020, 0.010], [1.210, 1.375, 1.110], 1.6, { drop: true, who: 'm' }),
  hood: veil([1.734, 0.110], [1.500, 0.094], [0.097, 1.622, 0.058], 0.024, 0.022, [0, 0], [1.456, 1.508, 1.474], 0.4, { who: 'm', stiff: 0.092 }), pointed: veil([1.730, 0.098], [1.500, 0.070], [0.096, 1.610, 0.046], 0.022, 0.016, [0.030, 0.010], [1.440, 1.488, 1.420], 0.4, { point: 0.13, who: 'm' }),
  habit: veil([1.704, 0.082], [1.518, 0.062], [0.0735, 1.610, 0.036], 0.010, 0.020, [0.040, 0.010], [1.340, 1.370, 1.090], 1.0), tagelmust: veil([1.668, 0.092], [1.606, 0.108], [0.0600, 1.636, 0.066], 0.010, 0.006, [0.060, 0.030], [1.360, 1.390, 1.380], 1.2, { flat: true, who: 'm' }),
};
const ringed = (v: [number, number, number], a: number): number => { const c = cos(a); return c > 0 ? lerp(v[1], v[0], c * c) : lerp(v[1], v[2], c * c); };

// ------------------------------------------------------------------------------------------------ the head it lies on

export const HC0 = new V(0, 1.628, HEAD_Z);
let skull: Float32Array | null = null, half = 0;
/** The points of the middle head, both halves, as their texture has them. */
function points(): Float32Array {
  if (skull) return skull;
  const k = theKit()!, d = k.heads.image.data as unknown as Uint32Array, n = k.eye;
  half = k.half;
  skull = new Float32Array(n * 6);
  for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) { const q = (s * half + i) * HEAD_TEXELS * 4, o = (s * n + i) * 3; skull[o] = ((d[q] & 65535) / 65535 - 0.5) * 0.4; skull[o + 1] = (d[q] >>> 16) / 65535 * 0.4 + 1.4; skull[o + 2] = ((d[q + 1] & 65535) / 65535 - 0.5) * 0.4; }
  return skull;
}
/** The number of the point of a head that is nearest, for the shader: 0 is none. */
export function anchor(p: THREE.Vector3): number {
  const P = points(), n = P.length / 6;
  let best = 0, d = 1e9;
  for (let i = 0; i < n * 2; i++) { const x = P[i * 3] - p.x, y = P[i * 3 + 1] - p.y, z = P[i * 3 + 2] - p.z, q = x * x + y * y + z * z; if (q < d) { d = q; best = i; } }
  return (best >= n ? best - n + half : best) + 1;
}
/** How far the skin is from the middle of the head, that way. */
export function skin(d: THREE.Vector3): number {
  const P = points();
  let sum = 0, all = 0, near = -1, last = 0;
  for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1] - HC0.y, z = P[i + 2] - HC0.z, l = hypot(x, y, z), c = (x * d.x + y * d.y + z * d.z) / l; if (c > near) { near = c; last = l; } if (c < 0.985) continue; const w = Math.exp((c - 1) * 900); sum += w * l; all += w; }
  return all > 0.02 ? sum / all : last;
}
const WAYS_ = 300, ways: number[] = [];
for (let i = 0; i < WAYS_; i++) { const y = 1 - (2 * i + 1) / WAYS_, r = sqrt(1 - y * y), a = i * 2.39996323; ways.push(cos(a) * r, y, sin(a) * r); }
/** What is taut over all of the head that the cloth covers: for each way, how far it reaches. */
function reach(E: Veil): Float32Array {
  const P = points(), h = new Float32Array(WAYS_), mid = (E.brow[0] + E.chin[0]) / 2, tall = (E.brow[0] - E.chin[0]) / 2;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    if (y < 1.505 || (z > 0.01 && (x / E.cheek[0]) ** 2 + ((y - mid) / tall) ** 2 < 1)) continue;
    for (let k = 0; k < WAYS_; k++) { const q = x * ways[k * 3] + (y - HC0.y) * ways[k * 3 + 1] + (z - HC0.z) * ways[k * 3 + 2]; if (q > h[k]) h[k] = q; }
  }
  return h;
}
function over(h: Float32Array, d: THREE.Vector3): number {
  let r = 0.2;
  for (let k = 0; k < WAYS_; k++) { const c = d.x * ways[k * 3] + d.y * ways[k * 3 + 1] + d.z * ways[k * 3 + 2]; if (c > 0.3) { const q = h[k] / c; if (q < r) r = q; } }
  return r;
}

// ------------------------------------------------------------------------------------------------ the shoulders it lies on

const BA = 48, BY = 36, bodies = new Map<string, Float32Array>(), _p = new V();
/** How far out clothes are at angle a and height y, sleeves with them. */
function under(f: Frame, heavy: number, a: number, y: number): number {
  let T = bodies.get(f + heavy);
  if (!T) {
    bodies.set(f + heavy, (T = new Float32Array((BA + 1) * BY)));
    for (let i = 0; i < BY; i++) for (let j = 0; j <= BA; j++) { lies(NOMINAL[f], heavy, (j * PI) / BA, 1.55 - i * 0.016, _p); overShoulder(f, heavy, 0.014, _p); T[i * (BA + 1) + j] = hypot(_p.x, _p.z); }
    // over the dip between arm and chest
    for (let pass = 0; pass < 3; pass++) { const Q = T.slice(); for (let i = 1; i < BY - 1; i++) for (let j = 0; j <= BA; j++) { const o = i * (BA + 1) + j, w = o - j; T[o] = max(Q[o] - 0.002, (Q[w + abs(j - 1)] + Q[w + BA - abs(BA - j - 1)] + Q[o - BA - 1] + Q[o + BA + 1]) / 4); } }
  }
  let q = abs(a) % (2 * PI); if (q > PI) q = 2 * PI - q;
  const c = min((q / PI) * BA, BA - 1e-4), r = clamp((1.55 - y) / 0.016, 0, BY - 1.001), i = floor(r), j = floor(c), u = c - j, v = r - i, o = i * (BA + 1) + j;
  return (T[o] * (1 - u) + T[o + 1] * u) * (1 - v) + (T[o + BA + 1] * (1 - u) + T[o + BA + 2] * u) * v;
}

// ------------------------------------------------------------------------------------------------ the cloth

const VC = 32, VR = 22, LAST = VR - 2, WAY = 26;
interface Cloth { p: Float32Array; v: Float32Array; at: Float32Array; /** how far along each column the neck begins */ neck: Float32Array }
const cut = new Map<string, Cloth>(), dE = new V(), dN = new V(), dM = new V(), d = new V(), e = new V(), q0 = new V();
const between = (a: THREE.Vector3, b: THREE.Vector3, k: number, o: THREE.Vector3): THREE.Vector3 => { const w = acos(clamp(a.dot(b), -1, 1)); return (w < 0.01 ? o.copy(a).lerp(b, k) : o.copy(a).multiplyScalar(sin((1 - k) * w) / sin(w)).addScaledVector(b, sin(k * w) / sin(w))).normalize(); };

/** The columns run from the edge round the face over the head and down to the hem, their points equally far apart. */
function lay(name: string, heavy: number): Cloth {
  const had = cut.get(name + heavy);
  if (had) return had;
  const E = VEILS[name], h = reach(E), who = E.who ?? 'f', nc = VC + 1, P = new Float32Array(nc * (LAST + 1) * 3), line = new Float32Array((WAY + 18) * 3), T: Cloth = { p: P, v: new Float32Array(nc * (LAST + 1)), at: new Float32Array(nc * (LAST + 1)), neck: new Float32Array(nc) };
  const clear = (y: number) => 0.010 + (E.hem[2] < 1.2 ? 0.008 : 0.003) * smooth(1.44, 1.34, y);
  const head = (w: THREE.Vector3): number => { let R = over(h, w) + E.off + (E.flat ? 0.006 * smooth(0.2, 0.7, w.z) * smooth(0.1, -0.2, w.y) : 0) + E.bun * max(0, -w.z) ** 2 * smooth(-0.75, -0.1, w.y) * smooth(0.6, 0.1, w.y); if (E.point) R += E.point * max(0, w.z * -0.80 + w.y * 0.60) ** 14; return R; };
  for (let c = 0; c < nc; c++) {
    // one that hangs open in front has nothing there: its columns begin at the opening's two edges
    const i = abs(c - VC / 2), way = E.drop ? max(i - 1, 0) / (VC / 2 - 1) : 0, a = E.drop ? (c < VC / 2 ? -1 : 1) * lerp(0.50, PI, way) : round(c, VC), S = sin(a), C = cos(a), t = (1 - C) / 2, hem = ringed(E.hem, a) + (E.fold > 0.5 ? 0.014 * sin(a + 0.7) + 0.009 * sin(3 * a + 1) : 0);
    let ey = C > 0 ? lerp(E.cheek[1], E.chin[0], C ** 1.4) : lerp(E.cheek[1], E.brow[0], (-C) ** 0.9), ez = lerp(E.cheek[2], C > 0 ? E.chin[1] : E.brow[1], C * C), ex = E.cheek[0] * pw(S, 0.85);
    if (E.drop) { const w = [[0, 0.060, E.hem[0] + 0.004, 0.142], [0.12, 0.076, 1.37, 0.122], [0.24, 0.084, 1.468, 0.076], [0.36, 0.087, 1.545, 0.050], [0.52, 0.0875, 1.620, 0.034], [0.68, 0.082, 1.680, 0.050], [0.84, 0.050, E.brow[0] - 0.002, E.brow[1] - 0.012], [1, 0, E.brow[0], E.brow[1]]], r = along(w.map((q) => [-q[0], q[1], q[2], q[3]]), -way); ex = sign(S || 1) * r[1]; ey = r[2]; ez = r[3]; }
    e.set(ex, ey, ez);
    dE.copy(e).sub(HC0).normalize();
    const low = E.drop && ey < 1.53, near = E.stiff ? max(e.distanceTo(HC0), skin(dE) + 0.006) : E.flat && C > 0 ? head(dE) + 0.004 : skin(dE) + (E.drop ? 0.012 : E.flat ? 0.008 : 0.0035);
    if (!E.drop || ey > 1.63) e.copy(dE).multiplyScalar(near).add(HC0);
    let n = 0, sum = 0;
    const put = (p: THREE.Vector3): void => { if (n) sum += hypot(p.x - line[n * 3 - 3], p.y - line[n * 3 - 2], p.z - line[n * 3 - 1]); p.toArray(line, n++ * 3); };
    put(e);
    if (!low) {
      // over the head to under the jaw or to the nape, never round the front
      const y = E.flat ? lerp(1.545, 1.55, t) : lerp(min(1.535, ey - 0.006), 1.55, smooth(0, 0.5, t));
      dN.set(S * 0.07, y - HC0.y, C * (C > 0 ? 0.07 : 0.085)).normalize();
      dM.copy(dE).add(dN).normalize().lerp(d.set(S * 0.66, 0.70, -0.66), smooth(0, -0.62, C)).normalize();
      const far = acos(clamp(dE.dot(dM), -1, 1)) + acos(clamp(dM.dot(dN), -1, 1)), first = near;
      for (let k = 1; k <= WAY; k++) {
        const u = k / WAY; if (u < 0.5) between(dE, dM, u * 2, d); else between(dM, dN, u * 2 - 1, d);
        const s = u * far * 0.1;
        q0.copy(d).multiplyScalar(lerp(first + s * 0.05, head(d), smooth(0, E.stiff ? 0.09 : E.drop ? 0.05 : 0.028, s))).add(HC0);
        if (E.stiff) q0.lerp(_p.set(S * E.stiff, y, C * E.stiff * 0.94 - 0.004), smooth(0.45, 1, u));
        put(q0);
      }
    } else q0.copy(e);
    T.neck[c] = sum - 0.01;
    // from there to the shoulder it falls a little in, then lies on whatever is worn
    const yq = q0.y, rq = hypot(q0.x, q0.z), aq = atan2(q0.x, q0.z), ys = min(max(1.435, hem), yq - 0.02), rs = under(who, heavy, a, ys) + clear(ys), sag = C > 0 && !E.flat ? lerp(E.sag[0], E.sag[0] * 0.5, C) : lerp(E.sag[0], E.sag[1], abs(C)), turn = ((a - aq + 3 * PI) % (2 * PI)) - PI;
    let was = rq;
    for (let k = 1; k <= 16; k++) {
      const u = k / 16, y = lerp(yq, hem, u), s = clamp((yq - y) / (yq - ys)), w = aq + turn * smooth(0, low ? 0.8 : 0.4, u);
      let r = max(lerp(rq, rs, s * s * (1.6 - 0.6 * s)) - sag * 4 * s * (1 - s) * (1 - 0.5 * s), under(who, heavy, w, y) + clear(y));
      if (E.flat && C > 0) r = max(r, was - 0.35 * C * (yq - hem) / 16);
      r = max(r, was - 0.8 * (yq - hem) / 16); if (E.stiff) r = min(r, E.stiff + 0.014); was = r;
      put(q0.set(sin(w) * r, y, cos(w) * r));
    }
    // and all that shared out
    for (let r = 0, k = 0, s = 0; r <= LAST; r++) {
      const want = (sum * r) / LAST, o = (r * nc + c) * 3;
      for (;;) { const l = hypot(line[k * 3 + 3] - line[k * 3], line[k * 3 + 4] - line[k * 3 + 1], line[k * 3 + 5] - line[k * 3 + 2]); if (k >= n - 2 || s + l >= want) { const u = l > 1e-6 ? clamp((want - s) / l) : 0; for (let q = 0; q < 3; q++) P[o + q] = lerp(line[k * 3 + q], line[k * 3 + 3 + q], u); break; } s += l; k++; }
      T.v[r * nc + c] = want;
    }
  }
  // drawn smooth as cloth draws itself, and kept off what is under it
  const Q = new Float32Array(P.length);
  for (let pass = 0; pass < 5; pass++) {
    Q.set(P);
    for (let r = 2; r < LAST; r++) for (let c = 0; c < nc; c++) {
      if (E.drop && abs(c - VC / 2) < 2) continue;
      const l = c ? c - 1 : VC - 1, m = c < VC ? c + 1 : 1, o = r * nc;
      for (let q = 0; q < 3; q++) P[(o + c) * 3 + q] = Q[(o + c) * 3 + q] * 0.4 + 0.15 * (Q[(o + l) * 3 + q] + Q[(o + m) * 3 + q] + Q[(o + c - nc) * 3 + q] + Q[(o + c + nc) * 3 + q]);
    }
    if (pass % 2 === 0) for (let r = 2; r < LAST; r++) for (let c = 0; c < nc; c++) {
      const o = (r * nc + c) * 3; e.fromArray(P, o);
      if (e.y > 1.545) { d.copy(e).sub(HC0); const l = d.length(), R = head(d.divideScalar(l)) - 0.002, near = T.v[r * nc + c] < 0.03, F = near ? skin(d) + (E.flat ? 0.0085 : 0.004) : R; if (l < (near ? min(F, R) : R)) d.multiplyScalar(near ? min(F, R) : R).add(HC0).toArray(P, o); }
      else if (e.y < 1.50) { const l = hypot(e.x, e.z), R = under(who, heavy, atan2(e.x, e.z), e.y) + clear(e.y) - 0.001; if (l < R) { P[o] *= R / l; P[o + 2] *= R / l; } }
    }
  }
  for (let r = 0; r <= LAST; r++) for (let c = 0; c < nc; c++) { const o = r * nc + c; e.fromArray(P, o * 3); T.at[o] = e.y > 1.50 ? anchor(e) : 0; }
  // folds that hang, few and deep
  for (let r = 3; r <= LAST; r++) for (let c = 0; c < nc; c++) {
    const o = (r * nc + c) * 3, w = (T.v[r * nc + c] - T.neck[c]) / 0.46; if (w <= 0 || E.fold < 0.5) continue;
    const a = round(c, VC);
    const q = 1 + clamp(min(E.fold, 1.2) * swell(Fold.VEIL, a, w) * (1 - 0.8 * sin(a) ** 2) + 0.002, -0.004, 0.018) * smooth(1.50, 1.42, P[o + 1]) / hypot(P[o], P[o + 2]);
    P[o] *= q; P[o + 2] *= q;
  }
  cut.set(name + heavy, T);
  return T;
}

const _i = new V(), across = (v: number): number => lerp(0.095, 0.17, smooth(0.1, 0.5, v));
grid(Part.VEIL, Set.HAT, VC, VR, (m, heavy, c, r, _s, o) => {
  const name = HAT_NAMES[m], E = VEILS[name];
  if (!E) return false;
  const T = lay(name, heavy), nc = VC + 1, rr = clamp(r - 1, 0, LAST), k = rr * nc + c, a = round(c, VC);
  o.p.fromArray(T.p, k * 3); o.n = null; o.v = T.v[k]; o.crease = clamp((o.v - T.neck[c]) / 0.46); o.fold = Fold.VEIL; o.deep = 0.95 * min(E.fold, 1); o.u = a * across(o.v); o.loose = T.at[k] ? (T.at[k] + 0.5) / 1000 : 0;
  o.ao = 1 - 0.22 * smooth(1.58, 1.52, o.p.y) * smooth(1.40, 1.48, o.p.y);
  // turned in at the edge round the face, and at the hem
  if (r === 0 && E.stiff) {
    // its lining goes back to the face, for one sees into it
    _i.copy(o.p).sub(HC0).normalize(); _i.z -= 0.42; _i.normalize(); o.p.copy(_i).multiplyScalar(skin(_i) - 0.022).add(HC0); o.ao = 0.3; o.v = -0.03;
  } else if (r === 0) { _i.fromArray(T.p, (nc + c) * 3); const e1 = E.flat && cos(a) > 0 ? 0.004 : 0.016; _i.copy(o.p).sub(HC0).normalize(); o.p.addScaledVector(_i, -e1); o.ao = 0.4; o.v = -0.01; if (E.drop) o.p.z -= 0.004; }
  if (r === VR) { const l = hypot(o.p.x, o.p.z), q = 1 - 0.012 / l; o.p.x *= q; o.p.z *= q; o.p.y += 0.004; o.ao = 0.4; }
  if (E.drop && abs(c - VC / 2) < 1) o.u = 999;
  o.s = worn(o.p);
  return true;
}, { cols: [0, 4, 8, 12, 15, 17, 20, 24, 28, 32], rows: [1, 4, 7, 10, 13, 16, 19, 21] }, { cols: [0, 8, 16, 24, 32], rows: [1, 6, 11, 21] });
/** The head turns in it; what lies on the shoulders goes with them. */
function worn(p: THREE.Vector3): Skin {
  const chest = smooth(1.575, 1.465, p.y), arm = 0.9 * smooth(0.090, 0.206, abs(p.x)) * smooth(1.21, 1.44, p.y) * smooth(1.52, 1.45, p.y);
  return arm > 0.002 && chest > 0.98 ? { a: BONE.CHEST, b: p.x > 0 ? BONE.UPPER_L : BONE.UPPER_R, c: BONE.CHEST, wb: arm, wc: 0 } : { a: BONE.HEAD, b: BONE.CHEST, c: BONE.HEAD, wb: chest, wc: 0 };
}
/** What was only needed to make them. */
export const doneVeiling = (): void => { cut.clear(); };
