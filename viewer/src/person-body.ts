// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// What people are made of: every part is a grid of points worked out by a function. Heads, hair and hands are here,
// clothes in person-cloth.ts, hats, shoes and bags in person-gear.ts. The shapes a world needs go into one texture and one
// draw can hold a whole crowd; the rest are made when somebody turns up in them. Simpler levels are the same points with most left out.
import * as THREE from 'three/webgpu';
import { ARM_OUT, BONE, FORE, HIP_X, UPPER, shoulder } from './person-rig';
import { ARM_SPREAD, HEAD_Z, Part, SETS, Set, along, bell, clamp, every, grid, grids, headSkin, lerp, noise, one, pw, round, smooth, wristSkin, type At, type Point } from './person-form';
import { BOTTOM_NAMES, DRAPE_NAMES, TOP_NAMES, doneHanging } from './person-cloth';
import { HAT_NAMES, PROPS, SHOES } from './person-gear';

export { Part, Set } from './person-form';

const { sin, cos, abs, max, min, PI, hypot, sign, exp, floor, sqrt } = Math;

// ------------------------------------------------------------------------------------------------ heads

interface Face { w: number; jaw: number; long: number; nose: number; noseW: number; cheek: number; brow: number; lips: number; chin: number; age: number; neck: number; child: number }
const face = (w: number, jaw: number, long: number, nose: number, noseW: number, cheek: number, brow: number, lips: number, chin: number, age: number, neck: number, child = 0): Face => ({ w, jaw, long, nose, noseW, cheek, brow, lips, chin, age, neck, child });
/** Six men, six women, two children: the seventh of each sort below is old. */
export const FACES: Face[] = [
  face(1.00, 1.00, 0, 1.0, 1.0, 0.0, 1.0, 1.0, 1.0, 0.1, 1.0), face(1.03, 1.10, -0.003, 0.95, 1.22, 0.3, 0.9, 1.6, 0.9, 0.1, 1.08), face(0.96, 0.94, 0.005, 1.18, 0.92, -0.4, 1.2, 0.8, 1.2, 0.3, 0.96),
  face(1.05, 1.13, 0, 0.9, 1.1, 1.2, 0.8, 1.0, 0.8, 0.3, 1.2), face(0.99, 0.98, 0.002, 0.82, 1.12, 0.5, 0.6, 1.1, 0.9, 0.0, 1.0), face(0.98, 1.0, 0.003, 1.2, 1.12, -0.6, 1.2, 0.6, 1.0, 1.0, 0.95),
  face(0.955, 0.86, 0, 0.76, 0.86, 0.4, 0.3, 1.3, 0.8, 0.0, 0.84), face(0.97, 0.90, -0.002, 0.74, 1.08, 0.8, 0.3, 1.8, 0.7, 0.0, 0.86), face(0.93, 0.84, 0.004, 0.92, 0.85, -0.1, 0.4, 1.0, 1.0, 0.1, 0.80),
  face(0.99, 0.96, 0, 0.72, 0.95, 1.4, 0.3, 1.2, 0.7, 0.2, 0.98), face(0.955, 0.88, 0.001, 0.68, 1.0, 0.6, 0.2, 1.1, 0.8, 0.0, 0.83), face(0.95, 0.91, 0.002, 0.95, 1.0, -0.2, 0.4, 0.7, 0.9, 1.0, 0.84),
  face(1.00, 0.86, -0.006, 0.52, 0.86, 1.3, 0.1, 1.2, 0.5, 0.0, 0.70, 1), face(0.98, 0.84, -0.005, 0.50, 0.84, 1.1, 0.1, 1.3, 0.5, 0.0, 0.68, 1),
];
// y, half width, front, back (absolute z)
const SKULL: number[][] = [
  [1.750, 0.004, -0.018, -0.030], [1.747, 0.026, 0.014, -0.056], [1.738, 0.0455, 0.042, -0.077], [1.722, 0.0615, 0.066, -0.093], [1.700, 0.0720, 0.082, -0.1025], [1.680, 0.0760, 0.0885, -0.106], [1.660, 0.0772, 0.0902, -0.1065],
  [1.640, 0.0765, 0.0865, -0.104], [1.620, 0.0745, 0.0845, -0.097], [1.600, 0.0722, 0.0852, -0.088], [1.580, 0.0688, 0.0862, -0.078], [1.560, 0.0640, 0.0862, -0.071], [1.545, 0.0596, 0.0850, -0.068], [1.532, 0.0560, 0.0830, -0.067],
  [1.523, 0.0550, 0.0740, -0.067], [1.516, 0.0550, 0.0580, -0.068], [1.508, 0.0550, 0.0470, -0.069], [1.490, 0.0560, 0.0410, -0.071], [1.465, 0.0590, 0.0400, -0.075], [1.440, 0.0620, 0.0400, -0.078],
];

/** The face without its features: a point at angle a (0 ahead, + to their left) and height y. */
function skull(F: Face, a: number, y: number, o: THREE.Vector3): THREE.Vector3 {
  const r = along(SKULL, y), neck = smooth(1.53, 1.505, y), jawed = smooth(1.60, 1.545, y);
  const w = r[1] * lerp(lerp(F.w, F.jaw, jawed), F.neck, neck) * (1 + F.child * 0.05 * bell(y, 1.68, 0.05)), front = r[2] * lerp(1, F.neck, neck) + F.child * (0.004 * bell(y, 1.68, 0.03) - 0.006 * bell(y, 1.545, 0.03)), back = r[3] * lerp(1, F.neck, neck * 0.7);
  const s = sin(a), c = cos(a), ex = 2 / lerp(2.12, 1.95, jawed), zc = HEAD_Z;
  o.set(pw(s, ex) * w, y, zc + (c >= 0 ? pw(c, ex) * (front - zc) : pw(c, ex) * (zc - back)));
  // the jaw's edge climbs from the chin to under the ear, and the neck is set back beneath it
  const d = abs(a - Math.round(a / (PI * 2)) * PI * 2);
  if (y < 1.58 && y > 1.45 && d < 2.0) {
    const edge = lerp(1.521, 1.556, smooth(0.45, 1.45, d)) - 0.003 * (F.jaw - 0.95) * 10 * smooth(0.6, 1.3, d), in_ = smooth(0.001, 0.021, edge - y) * smooth(2.0, 1.55, d) * smooth(1.45, 1.50, y);
    const R = hypot(o.x, o.z - zc), k = 1 - (in_ * lerp(0.004, 0.0165, smooth(0.25, 0.7, d)) * lerp(1, 0.55, smooth(1.0, 1.6, d))) / R;
    o.x *= k; o.z = zc + (o.z - zc) * k;
    // and the bone itself is a little proud
    o.x *= 1 + 0.03 * bell(y, edge + 0.008, 0.010) * smooth(0.6, 1.1, d) * smooth(1.75, 1.4, d) * F.jaw;
  }
  // full cheeks and jowls
  const side = abs(o.x);
  o.x *= 1 + F.cheek * 0.045 * bell(y, 1.572, 0.026) * smooth(0, 0.05, o.z);
  o.z += F.cheek * 0.0028 * bell(side, 0.04, 0.02) * bell(y, 1.580, 0.022) * smooth(0, 0.04, o.z) + F.age * 0.002 * bell(side, 0.036, 0.012) * bell(y, 1.545, 0.014);
  return o;
}

function facePoint(F: Face, a: number, y: number, o: THREE.Vector3): THREE.Vector3 {
  skull(F, a, y, o);
  if (cos(a) < 0.2) return o;
  const x = abs(o.x), nose = [[1.655, 0.0005], [1.642, 0.0025], [1.632, 0.0065], [1.620, 0.0125], [1.606, 0.0170], [1.596, 0.0202], [1.5895, 0.0208], [1.584, 0.0172], [1.579, 0.0092], [1.574, 0.0024], [1.566, 0]];
  const h = along(nose, y)[1] * F.nose, wide = lerp(0.0072, 0.0100, smooth(1.63, 1.59, y)) * lerp(1, F.noseW, smooth(1.62, 1.59, y));
  let d = h * exp(-((x / wide) ** 2.4));
  d += 0.0018 * bell(x, 0, 0.007) * bell(y, 1.591, 0.006) + 0.0078 * bell(x, 0.0128 * F.noseW, 0.0045) * bell(y, 1.5862, 0.0056) * lerp(0.7, 1, F.nose);
  // eyes: a hollow under the brow, a ball in it
  d += -0.0115 * bell(x, 0.030, 0.0165) * bell(y, 1.6345, 0.0105) + 0.0072 * bell(x, 0.0318, 0.0118) * bell(y, 1.6325, 0.0072);
  d += (0.0022 + 0.0026 * F.brow) * bell(x, 0.024, 0.022) * bell(y, 1.6510, 0.0062);
  d += 0.0040 * bell(x, 0.046, 0.015) * bell(y, 1.606, 0.013);
  // mouth
  const lip = 0.0024 * F.lips;
  d += (0.0018 + lip) * bell(x, 0, 0.0195) * bell(y, 1.5615, 0.0042) + (0.0022 + lip) * bell(x, 0, 0.0170) * bell(y, 1.5505, 0.0045) - 0.0042 * bell(x, 0, 0.0235) * bell(y, 1.5562, 0.0019);
  d += 0.0030 * bell(x, 0, 0.026) * bell(y, 1.557, 0.014) - 0.0012 * bell(x, 0, 0.0035) * bell(y, 1.569, 0.005) - 0.0022 * bell(x, 0.0262, 0.005) * bell(y, 1.556, 0.005);
  d += -0.0030 * bell(x, 0, 0.018) * bell(y, 1.5415, 0.0045) + 0.0060 * F.chin * bell(x, 0, 0.016) * bell(y, 1.5300, 0.0085);
  // the fold from nose to mouth, and what years add
  const fold = abs(x - lerp(0.0185, 0.029, clamp((1.583 - y) / 0.03)));
  d -= (0.0006 + 0.0016 * F.age) * exp(-((fold / 0.003) ** 2)) * smooth(1.592, 1.58, y) * smooth(1.548, 1.556, y);
  d -= F.age * 0.0022 * bell(x, 0.032, 0.012) * bell(y, 1.617, 0.004);
  o.z += d;
  o.y += F.long * smooth(1.63, 1.54, y) * -1 * smooth(1.50, 1.53, y);
  return o;
}

// ------------------------------------------------------------------------------------------------ hair and hats

interface Hair {
  /** thickness on top, at the sides and at the edge */
  top: number; side: number; rough: number;
  /** how far the hairline has gone back; how far hair hangs below it, and how full it hangs */
  back?: number; hang?: number; full?: number;
  /** hair gathered behind: centre y, z and size, and how long its tail is */
  knot?: [y: number, z: number, size: number, tail: number]; part?: number;
}
export const HAIRS: Record<string, Hair> = {
  none: { top: 0, side: 0, rough: 0 },
  buzz: { top: 0.0035, side: 0.003, rough: 0.0 },
  crop: { top: 0.013, side: 0.006, rough: 0.0035 },
  sidePart: { top: 0.022, side: 0.009, rough: 0.003, part: 0.028 },
  curly: { top: 0.026, side: 0.015, rough: 0.0085 },
  thin: { top: 0.007, side: 0.007, rough: 0.002, back: 0.034 },
  wavyMan: { top: 0.025, side: 0.019, rough: 0.0065 },
  bob: { top: 0.018, side: 0.014, rough: 0.0025, hang: 0.105, full: 1.0, part: 0.02 },
  long: { top: 0.016, side: 0.012, rough: 0.0025, hang: 0.27, full: 0.9, part: 0.0 },
  wavy: { top: 0.022, side: 0.020, rough: 0.006, hang: 0.22, full: 1.35, part: -0.022 },
  pony: { top: 0.009, side: 0.007, rough: 0.0015, knot: [1.655, -0.135, 0.026, 0.23] },
  bun: { top: 0.009, side: 0.007, rough: 0.0015, knot: [1.695, -0.125, 0.036, 0] },
  afro: { top: 0.046, side: 0.040, rough: 0.012 },
  lowBun: { top: 0.011, side: 0.009, rough: 0.002, knot: [1.590, -0.118, 0.034, 0], part: 0.0 },
  child: { top: 0.016, side: 0.011, rough: 0.005 },
};
export const HAIR_NAMES = Object.keys(HAIRS);

/** Where hair begins, all round the head. */
const hairline = (a: number, back: number) => {
  const d = (abs(a) * 180) / PI;
  return along([[0, 1.708], [-22, 1.7075], [-40, 1.700], [-54, 1.688], [-64, 1.668], [-73, 1.640], [-80, 1.613], [-86, 1.612], [-92, 1.640], [-100, 1.648], [-114, 1.632], [-130, 1.585], [-150, 1.553], [-180, 1.548]], -d)[1] + back * smooth(75, 30, d);
};

const _g = new THREE.Vector3(), _h = new THREE.Vector3();

// --------------------------------------------- head

const HEAD_A = [0, 4, 8, 12, 16.5, 21, 25.5, 30, 35, 41, 48, 56, 66, 78, 92, 108, 126, 145, 163, 180];
const HEAD_COLS = (HEAD_A.length - 1) * 2;
const headA = (c: number, n = HEAD_A.length - 1) => ((c <= n ? HEAD_A[c] : 360 - HEAD_A[2 * n - c]) * PI) / 180;
const HEAD_Y = [1.750, 1.746, 1.736, 1.720, 1.700, 1.680, 1.664, 1.656, 1.6505, 1.645, 1.640, 1.636, 1.632, 1.628, 1.6235, 1.618, 1.611, 1.603, 1.596, 1.590, 1.5855, 1.581, 1.5765, 1.571, 1.566, 1.5615, 1.558, 1.5555, 1.553, 1.549, 1.545, 1.540, 1.534, 1.528, 1.522, 1.516, 1.509, 1.495, 1.475, 1.450];
grid(Part.HEAD, Set.HEAD, HEAD_COLS, HEAD_Y.length - 1, (m, _w, c, r, _s, o) => {
  const a = headA(c), y = HEAD_Y[r];
  facePoint(FACES[m], a, y, o.p);
  const x = abs(o.p.x), front = smooth(0.02, 0.05, o.p.z);
  o.ao = (1 - 0.40 * bell(x, 0.031, 0.017) * bell(y, 1.638, 0.010) * front) * (1 - 0.30 * bell(x, 0.004, 0.012) * bell(y, 1.5765, 0.0036) * front) * (1 - 0.20 * bell(x, 0, 0.018) * bell(y, 1.5425, 0.004) * front)
    * (1 - 0.55 * smooth(1.522, 1.505, y) * smooth(1.42, 1.49, y)) * (1 - 0.16 * bell(x, 0.0185, 0.005) * bell(y, 1.588, 0.012) * front);
  // features are painted where they belong on this face, so u and v say where that is on the plain one
  o.u = o.p.x; o.v = y; o.crease = y - hairline(a > PI ? a - PI * 2 : a, 0);
  o.s = headSkin(y);
  return true;
}, { cols: [0, 4, 9, 14, 19, 24, 29, 34, 38], rows: [0, 3, 6, 11, 19, 27, 33, 38] }, { cols: [0, 10, 19, 28, 38], rows: [0, 19, 38] });

grid(Part.EAR, Set.HEAD, 12, 4, (m, _w, c, r, _s, o) => {
  const F = FACES[m], a = (c / 12) * PI * 2, t = [0, 0.45, 0.80, 1, 1.02][r], x0 = skull(F, 1.62, 1.610, _h).x;
  // an oval leaning back and standing off the head at its rear edge; the last ring goes back to the skull
  const h = cos(a) * 0.0295 * t * (1 + F.age * 0.08), l = -sin(a) * (cos(a) > 0 ? 0.0185 : 0.0150) * t, rim = r === 2 ? 0.0065 : r === 3 ? 0.0045 : r === 1 ? -0.001 : -0.002;
  const lean = 0.18, z = -0.016 + l - h * lean, y = 1.610 + h - l * lean * 0.5, off = 0.003 + (-l + 0.012) * 0.36;
  o.p.set(r === 4 ? x0 - 0.012 : x0 + off + rim, y, z + (r === 4 ? 0.004 : 0));
  o.ao = [0.45, 0.6, 0.95, 1, 0.5][r]; o.u = l; o.v = h; o.crease = 0;
  o.s = one(BONE.HEAD);
  return true;
}, undefined, undefined, { mirror: true });

// --------------------------------------------- hair

const HAIR_COLS = 34, SHELL = 9, HANG = 7, hairs = Object.values(HAIRS);
/** Hair stands off a scalp point by this much. f runs from the crown (0) to the hairline (1). */
function shellAt(H: Hair, a: number, f: number, o: THREE.Vector3): void {
  const line = hairline(a, H.back ?? 0), crown = 1.750, y = crown + (line - crown) * f, C = cos(a), S = abs(sin(a));
  skull(FACES[4], a, y, o);
  const s0 = o.x, side = smooth(1.735, 1.66, y);
  let t = lerp(H.top, H.side, side) * (1 - 0.92 * smooth(C > 0 ? 0.52 : 0.72, 1, f) ** 1.3);
  if (H.top > 0.02 && C > 0) t += (H.hang || H.knot || H.rough > 0.007 ? 0 : 0.005) * bell(f, 0.45, 0.28) * C; // lifted off the forehead
  if (H.side > 0.03) t = max(0, 0.134 - hypot(o.x, (y - 1.668) * 1.02, o.z - HEAD_Z)) * sqrt(max(0, 1 - f ** 2.2)); // a ball of it
  t += H.rough * (0.7 * noise((a / PI) * 7, y * 60, 14, 3) + 0.5 * noise((a / PI) * 13, y * 110, 26, 6)) * smooth(1, 0.8, f) * smooth(0, 0.3, f);
  t -= 0.003 * smooth(0.06, 0, f); // no point at the crown
  if (H.part !== undefined) t -= 0.006 * bell(s0, H.part, 0.006) * smooth(-0.07, -0.02, o.z) * smooth(0.02, 0.1, f);
  if (H.back) t *= lerp(1, smooth(0.45, 0.8, S + max(0, -C)), smooth(1.67, 1.70, y)) * 0.98 + 0.02;
  const cy = 1.645, dx = o.x, dy = o.y - cy, dz = o.z - HEAD_Z, L = hypot(dx, dy, dz) || 1, k = 1 + max(t, -0.002) / L;
  o.set(dx * k, cy + dy * k, HEAD_Z + dz * k);
}
grid(Part.HAIR, Set.HAIR, HAIR_COLS, SHELL + HANG, (m, _w, c, r, _s, o) => {
  const H = hairs[m], a = round(c, HAIR_COLS);
  if (!H.top) return false;
  const f = [0, 0.06, 0.18, 0.34, 0.5, 0.66, 0.80, 0.91, 1, 1][min(r, SHELL)];
  shellAt(H, a, f, o.p);
  o.ao = lerp(0.95, 0.75, smooth(0.6, 1, f)); o.u = (a * 0.09) + 3; o.v = f * 0.16; o.crease = smooth(0.80, 1, f) * (H.side > 0.03 ? 0.4 : 1);
  o.s = one(BONE.HEAD);
  if (r === SHELL || (!H.hang && r > SHELL)) { o.p.z = lerp(o.p.z, HEAD_Z, 0.06); o.p.x *= 0.94; o.ao = 0.5; } // tucked in at the edge
  if (H.hang && r > SHELL - 3) {
    // from the temples back it goes on down, over the ears, to the shoulders or beyond
    const ad = abs(a), open = H.hang < 0.06 ? smooth(1.75, 2.2, ad) : smooth(0.95, 1.35, ad), t = (r - SHELL + 3) / (HANG + 3), s = sin(a), co = cos(a), full = H.full ?? 1;
    if (open <= 0) return true;
    shellAt(H, a, 0.66, _g);
    const line = hairline(a, 0), start = _g.y, end = lerp(line - 0.01, line - H.hang * lerp(0.86, 1, smooth(1.4, 2.4, ad)), open), y = lerp(start, end, t), e = 2 / 2.15;
    const swell = 0.013 * sin(PI * clamp(t * 1.05 + 0.1)) * full * (1 + 0.5 * noise((a / PI) * 6, y * 22, 12, 7) * (H.rough > 0.004 ? 1.6 : 0.5)), away = smooth(0, 0.35, t);
    let x = pw(s, e) * (0.0785 + H.side + swell - 0.020 * smooth(1.60, 1.52, y) * (H.hang < 0.15 ? 1 : 0.4)), z = HEAD_Z + pw(co, e) * (co > 0 ? 0.045 : 0.096 + H.side + swell - 0.026 * smooth(1.63, 1.54, y));
    // long hair rests on the shoulders and the back
    const rest = smooth(1.56, 1.47, y);
    if (rest > 0) { z = lerp(z, HEAD_Z + min(co, 0) * 0.122 - 0.012 + (co > 0 ? 0.03 * co : 0), rest); x = lerp(x, s * (0.100 + 0.01 * full), rest); }
    if (y > 1.572 && H.hang > 0.06) x = sign(x) * max(abs(x), 0.0995 * smooth(0.95, 1.5, ad) * smooth(PI, 1.9, ad)); // clear of the ears
    if (ad < 1.2) { x = sign(s) * 0.058; z = HEAD_Z + 0.030; } // the front of the fall turns in toward the neck
    if (r === SHELL + HANG) { x *= 0.84; z = lerp(z, HEAD_Z, 0.16); }
    o.p.set(lerp(_g.x + s * 0.012 * full * t, x, away), y, lerp(_g.z, z, away));
    o.v = 0.106 + (start - y); o.crease = 0.9 * smooth(0.80, 1, t);
    o.ao = lerp(0.95, 0.70, t) * (co > -0.2 ? 0.88 : 1);
    o.s = { a: BONE.HEAD, b: BONE.CHEST, c: BONE.HEAD, wb: 0.85 * smooth(1.55, 1.44, y), wc: 0 };
  }
  return true;
}, { cols: [0, 4, 8, 13, 17, 21, 26, 30, 34], rows: [0, 3, 8, 12, 16] }, { cols: [0, 9, 17, 25, 34], rows: [2, 16] });

grid(Part.HAIR, Set.HAIR, 10, 9, (m, _w, c, r, _s, o) => {
  const H = hairs[m];
  if (!H.knot) return false;
  const [y0, z0, size, tail] = H.knot, a = (c / 10) * PI * 2, t = r / 9, w = PI * t;
  const y = tail ? y0 + size * 0.7 - (tail + size) * t : y0 + size * cos(w), R = tail ? size * (0.35 + 0.75 * sin(PI * t ** 0.55)) * (1 - 0.35 * t) * (r === 9 ? 0.25 : r === 0 ? 0.3 : 1) : size * sin(w);
  const z = tail ? z0 + 0.014 * bell(t, 0, 0.2) - 0.022 * sin(PI * t * 0.8) + 0.018 * t : z0, b = 1 + 0.08 * noise((a / PI) * 3, t * 6, 6, 5);
  o.p.set(sin(a) * R * b, y, z + cos(a) * R * b * 0.85);
  o.ao = 0.9 - 0.25 * max(0, cos(a)); o.u = a * 0.05 + 1; o.v = t * (tail || 0.09); o.crease = tail ? smooth(0.7, 1, t) : 0;
  o.s = one(BONE.HEAD);
  return true;
}, { cols: [0, 3, 7, 10], rows: [0, 3, 9] });

// --------------------------------------------- hands

export const HANDS = ['easy', 'phone', 'fist'] as const;

/** From the hand's own directions (down the fingers, toward the thumb, out of the back) to the modelled pose. */
function handPoint(woman: boolean, d: number, f: number, s: number, o: THREE.Vector3): void {
  const [sx, sy, sz] = shoulder(woman), k = woman ? 0.90 : 1, n = cos(ARM_OUT), t = sin(ARM_OUT), D = UPPER + FORE + d * k;
  o.set(sx + t * D + n * s * k, sy - n * D + t * s * k, sz + f * k);
}
const handBone = (side: number) => one(side > 0 ? BONE.HAND_L : BONE.HAND_R);
const handAt = (fn: (pose: number, woman: boolean, c: number, r: number, o: Point) => boolean, down?: (r: number) => number): At => (m, heavy, c, r, side, o) => {
  o.ao = 1; o.u = 0; o.v = 0; o.crease = 0;
  if (!fn(m % 3, m > 2, c, r, o)) return false;
  o.p.x += heavy * ARM_SPREAD;
  o.s = down ? wristSkin(down(r), side) : handBone(side);
  return true;
};
const PALM = [[-0.006, 0.0275, 0.0195], [0.018, 0.029, 0.0175], [0.040, 0.035, 0.0165], [0.062, 0.040, 0.0155], [0.082, 0.0415, 0.0135], [0.097, 0.0400, 0.0115], [0.107, 0.034, 0.003]];
grid(Part.HAND, Set.HAND_L, 12, 6, handAt((pose, w, c, r, o) => {
  const a = (c / 12) * PI * 2, [d, wide, thick] = PALM[r], S = sin(a), C = cos(a), under = smooth(0, -0.6, S), cup = pose ? 0.006 : 0.003;
  const f = pw(C, 0.8) * wide + 0.002, s = pw(S, 0.8) * thick - cup * (r / 6) * (1 - (f / 0.045) ** 2) * lerp(1, 0.2, under) - under * 0.004 * bell(d, 0.03, 0.02) * smooth(0, 0.03, f);
  handPoint(w, d, f, s, o.p);
  o.ao = 1 - 0.25 * under; o.u = f; o.v = d;
  return true;
}, (r) => UPPER + FORE + PALM[r][0]), undefined, undefined, { mirror: true, setR: Set.HAND_R });
const FINGERS = [[0.0305, 0.070, 0.0088], [0.0105, 0.079, 0.0090], [-0.0098, 0.073, 0.0085], [-0.0285, 0.057, 0.0074]];
FINGERS.forEach(([f0, len, rad], i) => grid(Part.HAND, Set.HAND_L, 6, 6, handAt((pose, w, c, r, o) => {
  const a = (c / 6) * PI * 2, t = [0, 0.22, 0.44, 0.60, 0.80, 0.95, 1][r];
  // three joints curling toward the palm
  const curl = [[0.30 + i * 0.09, 0.45 + i * 0.07, 0.25], [0.42 + i * 0.12, 0.70, 0.45], [1.25, 1.55, 0.8]][pose], seg = [0.44, 0.31, 0.25];
  let d = 0.094 - abs(i - 1) * 0.004, s = -0.001, ang = 0, left = t;
  for (let k = 0; k < 3; k++) {
    ang += curl[k];
    const go = min(left, seg[k]);
    d += cos(ang) * go * len; s -= sin(ang) * go * len;
    left -= go;
    if (left <= 1e-6) break;
  }
  const R = rad * (r === 6 ? 0.25 : r === 5 ? 0.78 : 1 - 0.22 * t) * (1 + 0.07 * bell(t, 0.44, 0.08)), nd = sin(ang), ns = cos(ang), S = sin(a), C = cos(a);
  handPoint(w, d + nd * S * R, f0 * (1 + (pose === 0 ? 0.1 * t : -0.05 * t)) + C * R, s + ns * S * R, o.p);
  o.ao = (S < 0 ? 0.7 : 1) * (1 - 0.35 * abs(C) * (1 - t)); o.u = 0.1 + i; o.v = t;
  return true;
}), undefined, undefined, { mirror: true, setR: Set.HAND_R }));
grid(Part.HAND, Set.HAND_L, 6, 5, handAt((pose, w, c, r, o) => {
  const a = (c / 6) * PI * 2, t = [0, 0.3, 0.58, 0.88, 1][min(r, 4)], S = sin(a), C = cos(a);
  const path = [[[0.014, 0.018, -0.004], [0.050, 0.043, -0.013], [0.072, 0.047, -0.020], [0.098, 0.044, -0.026]], [[0.014, 0.018, -0.006], [0.048, 0.046, -0.022], [0.068, 0.042, -0.040], [0.088, 0.026, -0.044]], [[0.014, 0.018, -0.006], [0.050, 0.036, -0.026], [0.072, 0.024, -0.044], [0.082, 0.002, -0.048]]][pose];
  const u = t * 3, i = min(floor(u), 2), k = u - i, P = path[i].map((v, q) => lerp(v, path[i + 1][q], k)), R = 0.0115 * (1 - 0.18 * t) * (r === 5 ? 0.3 : r === 4 ? 0.7 : 1);
  handPoint(w, P[0] + (r === 5 ? 0.004 : 0), P[1] + C * R, P[2] + S * R, o.p);
  o.ao = 0.9; o.u = 5; o.v = t;
  return true;
}), undefined, undefined, { mirror: true, setR: Set.HAND_R });
// from a distance a hand is one shape
grid(Part.HAND, Set.HAND_L, 4, 3, handAt((pose, w, c, r, o) => {
  const a = (c / 4) * PI * 2, d = [-0.006, 0.05, pose === 2 ? 0.10 : 0.125, pose === 2 ? 0.115 : 0.172][r], R = [0.026, 0.040, 0.040, 0.016][r];
  handPoint(w, d, cos(a) * R, sin(a) * R * 0.45 - [0, 0.004, 0.018, 0.038][r], o.p);
  return true;
}), { cols: [0, 1, 2, 3, 4], rows: [0, 2, 3] }, undefined, { mirror: true, setR: Set.HAND_R, near: false });
grid(Part.PHONE, Set.HAND_L, 8, 5, handAt((pose, w, c, r, o) => {
  if (pose !== 1) return false;
  // a slab lying along the fingers
  const X0 = [-1, -0.8, 0.8, 1, 1, 0.8, -0.8, -1, -1][c], S0 = [-1, -1, -1, -1, 1, 1, 1, 1, -1][c], t = [0, 0, 0.03, 0.97, 1, 1][r], in_ = r === 0 || r === 5 ? 0 : r === 1 || r === 4 ? 0.93 : 1;
  handPoint(w, 0.036 + 0.148 * t, 0.004 + X0 * 0.036 * in_, -0.036 + S0 * 0.0042 * in_, o.p);
  o.u = X0; o.v = t; o.ao = S0 > 0 ? 0.6 : 1;
  return true;
}), undefined, undefined, { mirror: true, setR: Set.HAND_R });

// ------------------------------------------------------------------------------------------------ into a texture

const both = (l: readonly string[]): string[] => [...l, ...l.map((n) => `${n} w`)];
/** The names of everything there is to choose from, by what is chosen. Shoes and hands come for a man and then for a woman or child. */
export const NAMES: Record<Set, readonly string[]> = {
  [Set.TOP]: TOP_NAMES, [Set.HEAD]: FACES.map((_, i) => `face ${i}`), [Set.HAIR]: HAIR_NAMES, [Set.HAT]: HAT_NAMES, [Set.SHOE]: both(SHOES), [Set.PROP]: PROPS,
  [Set.HAND_L]: both(HANDS), [Set.HAND_R]: both(HANDS), [Set.BOTTOM]: BOTTOM_NAMES, [Set.DRAPE]: DRAPE_NAMES,
};
/** Room kept for shapes that nobody was expected to need. */
const SPARE: Partial<Record<Set, number>> = { [Set.TOP]: 10, [Set.BOTTOM]: 6, [Set.DRAPE]: 3, [Set.HAT]: 5, [Set.SHOE]: 5, [Set.PROP]: 2 };
export const TEX_W = 2048;
/** Texels a point takes in the shape texture. */
export const TEXELS = 4;

/** All shapes that are in use, in one texture: made at the start for what `wanted` lists, and later one by one. */
/** Parts that a heavy body does not change, and those it only holds a little further out. */
const SAME = new globalThis.Set<number>([Part.HEAD, Part.EAR, Part.HAIR, Part.HAT, Part.SHOE]), HELD = new globalThis.Set<number>([Part.HAND, Part.PHONE]);

export class Shapes {
  readonly texture: THREE.DataTexture;
  /** near, middle, far. Attribute `at`: first texel of the point, texels from one shape to the next, which set, which part. */
  readonly levels: THREE.BufferGeometry[];
  private readonly data: Float32Array;
  private readonly count: number[] = new Array(SETS).fill(0);
  private readonly first: number[];
  private readonly base: number[] = [];
  private readonly room: number[] = [];
  private readonly slots: Map<number, number>[] = Array.from({ length: SETS }, () => new Map());
  private readonly flips: (boolean | undefined)[] = [];

  /** Shapes that are likely to be needed and are not made yet; and whether one has been made that the texture on the card has not got. */
  private readonly queue: [Set, number][] = [];
  private stale = false;

  /** `wanted` holds, by set, the numbers of the names in NAMES, those needed most first: they are made as long as `ms` lasts, and the rest
   *  a few at a time by `more`, or when somebody needs them. A set it leaves out is made whole. */
  constructor(wanted: Partial<Record<Set, Iterable<number>>> = {}, ms = 70) {
    this.first = grids.map((g) => { const v = this.count[g.set]; this.count[g.set] += (g.cols + 1) * (g.rows + 1); return v; });
    const lists: number[][] = [];
    let total = 0;
    for (let s = 0; s < SETS; s++) {
      const all = NAMES[s as Set].length, w = wanted[s as Set];
      lists[s] = w ? [...new globalThis.Set(w)] : Array.from({ length: all }, (_, i) => i);
      this.room[s] = min(all, lists[s].length + (SPARE[s as Set] ?? 0));
      this.base[s] = total;
      total += this.count[s] * this.room[s] * TEXELS;
    }
    this.data = new Float32Array(TEX_W * Math.ceil(total / TEX_W) * 4);
    this.texture = new THREE.DataTexture(this.data, TEX_W, this.data.length / TEX_W / 4, THREE.RGBAFormat, THREE.FloatType);
    const t0 = performance.now();
    lists.forEach((l, s) => { if (!wanted[s as Set]) l.forEach((m) => this.slot(s, m)); });
    for (let i = 0, on = true; on; i++) { on = false; lists.forEach((l, s) => { if (wanted[s as Set] && i < l.length) { on = true; if (i < 1 || performance.now() - t0 < ms) this.slot(s, l[i]); else this.queue.push([s, l[i]]); } }); }
    grids.forEach((_, gi) => { for (let m = 0; this.flips[gi] === undefined && m < NAMES[grids[gi].set].length; m++) this.make(gi, m, -1); });
    this.texture.needsUpdate = true;
    this.levels = [0, 1, 2].map((l) => this.level(l));
    this.stale = false;
    doneHanging();
  }

  /** Makes what is still likely to be needed, for about `ms`. The texture goes to the card once, at the end. */
  more(ms = 3): void {
    if (!this.queue.length) return;
    for (const t0 = performance.now(); this.queue.length && performance.now() - t0 < ms; ) { const [s, m] = this.queue.shift()!; if (!this.slots[s].has(m) && this.slots[s].size < this.room[s]) this.put(s, m); }
    if (!this.queue.length) { if (this.stale) this.texture.needsUpdate = true; this.stale = false; doneHanging(); }
  }

  /** Where in the texture a shape is, made now if it has not been. When there is no room left the nearest thing that is there does. */
  slot(set: Set, model: number): number {
    const l = this.slots[set], at = l.get(model);
    if (at !== undefined) { if (this.stale) { this.texture.needsUpdate = true; this.stale = false; } return at; }
    if (l.size >= this.room[set]) { let best = 0, d = 1e9; for (const [m, k] of l) if (abs(m - model) < d) { d = abs(m - model); best = k; } return best; }
    const k = this.put(set, model);
    this.texture.needsUpdate = true;
    this.stale = false;
    return k;
  }

  private put(set: Set, model: number): number {
    const l = this.slots[set], k = l.size;
    l.set(model, k);
    grids.forEach((g, gi) => { if (g.set === set) this.make(gi, model, k); });
    this.stale = true;
    return k;
  }

  /** Works out one shape of one grid. Which way round its faces go is found from the shape itself: its normals should leave its middle. */
  private make(gi: number, m: number, slot: number): void {
    const g = grids[gi], nc = g.cols + 1, nr = g.rows + 1, P = new Float32Array(nc * nr * 3), N = new Float32Array(nc * nr * 3), own = new Uint8Array(nc * nr), closed = g.part !== Part.PANTS, D = this.data, at = slot < 0 ? -1 : (this.base[g.set] + (slot * this.count[g.set] + this.first[gi]) * TEXELS) * 4;
    let turned = false;
    for (let pass = 0; pass < 2; pass++) {
      for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
        const i = r * nc + c, k = at + i * TEXELS * 4, cc = turned ? nc - 1 - c : c;
        o.n = null; o.loose = 0;
        if (!g.at(m, 0, cc, r, g.side, o)) return; // left at nought: every triangle folds up to nothing
        P[i * 3] = o.p.x * g.side; P[i * 3 + 1] = o.p.y; P[i * 3 + 2] = o.p.z;
        own[i] = 0;
        if (o.n) { own[i] = 1; const n = o.n as THREE.Vector3; N[i * 3] = n.x * g.side; N[i * 3 + 1] = n.y; N[i * 3 + 2] = n.z; }
        if (at < 0) continue;
        D[k] = P[i * 3]; D[k + 1] = P[i * 3 + 1]; D[k + 2] = P[i * 3 + 2]; D[k + 3] = o.ao;
        D[k + 7] = o.s.a + o.s.b * 32 + o.s.c * 1024;
        D[k + 11] = o.s.wb;
        D[k + 12] = min(o.s.wc, 0.998) + floor(max(o.loose, 0) * 1000); D[k + 13] = o.u; D[k + 14] = o.v; D[k + 15] = o.crease;
        if (SAME.has(g.part)) continue;
        if (HELD.has(g.part)) { D[k + 8] = ARM_SPREAD * g.side; continue; }
        g.at(m, 1, cc, r, g.side, o);
        D[k + 8] = o.p.x * g.side - P[i * 3]; D[k + 9] = o.p.y - P[i * 3 + 1]; D[k + 10] = o.p.z - P[i * 3 + 2];
      }
      this.normals(g, m, P, N, own, closed);
      const f = this.outward(g, P, N, own);
      this.flips[gi] ??= f;
      // cloth that is laid on may run the other way: then its columns are taken from the other end
      if (g.part !== Part.DRAPE || f === this.flips[gi] || turned) break;
      turned = true;
    }
    if (at < 0) return;
    const f = this.flips[gi] ? -1 : 1;
    for (let i = 0; i < nc * nr; i++) for (let q = 0; q < 3; q++) D[at + i * TEXELS * 4 + 4 + q] = N[i * 3 + q] * (own[i] ? 1 : f);
  }

  private normals(g: (typeof grids)[number], m: number, P: Float32Array, N: Float32Array, own: Uint8Array, closed: boolean): void {
    const nc = g.cols + 1, nr = g.rows + 1, pt = (c: number, r: number, out: THREE.Vector3) => out.fromArray(P, (r * nc + c) * 3), past = (c: number, r: number, out: THREE.Vector3) => { g.at(m, 0, c, r, g.side, o); return out.set(o.p.x * g.side, o.p.y, o.p.z); };
    for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
      if (own[r * nc + c]) continue;
      const c0 = c > 0 ? c - 1 : closed ? nc - 2 : 0, c1 = c < nc - 1 ? c + 1 : closed ? 1 : nc - 1, r0 = max(r - 1, 0), r1 = min(r + 1, nr - 1);
      if (!closed && (c === 0 || c === nc - 1)) past(c ? c : 1, r, e1).sub(past(c ? c - 1 : -1, r, nn)), c && e1.add(past(nc, r, e2)).sub(pt(c, r, nn));
      else pt(c1, r, e1).sub(pt(c0, r, nn));
      pt(c, r1, e2).sub(pt(c, r0, nn));
      if (e1.lengthSq() < 1e-10) { const q = r === 0 ? 1 : r === nr - 1 ? nr - 2 : r; pt(c1, q, e1).sub(pt(c0, q, nn)); }
      nn.crossVectors(e2, e1);
      if (nn.lengthSq() < 1e-14) nn.set(0, r === 0 ? 1 : -1, 0); else nn.normalize();
      nn.toArray(N, (r * nc + c) * 3);
    }
    // the points of a ring that has shrunk to nothing share one normal
    for (const r of [0, nr - 1]) {
      let spread = 0;
      for (let c = 1; c < nc; c++) spread = max(spread, pt(c, r, e1).distanceTo(pt(0, r, e2)));
      if (spread > 0.006 || !closed) continue;
      nn.set(0, 0, 0);
      const q = r ? nr - 2 : 1;
      for (let c = 0; c < nc - 1; c++) nn.add(e1.fromArray(N, (q * nc + c) * 3));
      if (nn.lengthSq() > 1e-6) { nn.normalize(); for (let c = 0; c < nc; c++) nn.toArray(N, (r * nc + c) * 3); }
    }
  }

  /** Whether the normals just found point inward. */
  private outward(g: (typeof grids)[number], P: Float32Array, N: Float32Array, own: Uint8Array): boolean {
    const nc = g.cols + 1, nr = g.rows + 1, pt = (c: number, r: number, out: THREE.Vector3) => out.fromArray(P, (r * nc + c) * 3);
    let volume = 0;
    if (g.part === Part.EAR) for (let c = 0; c < nc; c++) volume += N[(2 * nc + c) * 3] * g.side;
    else if (g.part === Part.STRAP) for (let r = 4; r < nr - 4; r++) { pt(0, r, e1).add(pt(1, r, nn)).sub(pt(2, r, nn)).sub(pt(3, r, nn)); for (const c of [0, 1]) volume += e1.dot(nn.fromArray(N, (r * nc + c) * 3)) * 100; }
    else if (own[nc * (nr >> 1) + 1] && g.part === Part.DRAPE) {
      // a sheet says itself which way it faces: see whether its columns and rows agree
      for (let r = 1; r < nr - 1; r++) for (let c = 1; c < nc - 1; c++) { const k = (r * nc + c) * 3; pt(c + 1, r, e1).sub(pt(c - 1, r, nn)); pt(c, r + 1, e2).sub(pt(c, r - 1, nn)); volume += e2.cross(e1).dot(nn.fromArray(N, k)); }
    } else {
      e2.set(0, 0, 0);
      for (let i = 0; i < nc * nr; i++) e2.add(e1.fromArray(P, i * 3));
      e2.divideScalar(nc * nr);
      for (let r = 0; r < nr; r++) {
        let cx = e2.x, cy = e2.y, cz = e2.z;
        const ringed = g.part !== Part.PHONE && g.part !== Part.BAG;
        if (ringed && g.part !== Part.PANTS) {
          cx = cy = cz = 0;
          for (let q = 0; q < nc - 1; q++) { pt(q, r, nn); cx += nn.x; cy += nn.y; cz += nn.z; }
          cx /= nc - 1; cy /= nc - 1; cz /= nc - 1;
        }
        for (let c = 0; c < nc; c++) {
          pt(c, r, e1);
          if (g.part === Part.PANTS) { cx = g.side * HIP_X * (e1.y > 0.832 ? 0.4 : 1); cz = 0; cy = e1.y; }
          if (own[r * nc + c]) continue;
          e1.set(e1.x - cx, e1.y - cy, e1.z - cz);
          volume += e1.dot(nn.fromArray(N, (r * nc + c) * 3)) * 100;
        }
      }
    }
    return volume < 0;
  }

  private level(level: number): THREE.BufferGeometry {
    const at: number[] = [], index: number[] = [];
    grids.forEach((g, gi) => {
      const L = level === 0 ? (g.near ? { cols: every(1, g.cols), rows: every(1, g.rows) } : undefined) : level === 1 ? g.mid : g.far;
      if (!L) return;
      const v0 = at.length / 4, nc = L.cols.length;
      for (const r of L.rows) for (const c of L.cols) at.push(this.base[g.set] + (this.first[gi] + r * (g.cols + 1) + c) * TEXELS, this.count[g.set] * TEXELS, g.set, g.part);
      for (let r = 0; r < L.rows.length - 1; r++) for (let c = 0; c < nc - 1; c++) {
        const a = v0 + r * nc + c, b = a + 1, d = a + nc, e = d + 1;
        // rows go down and columns to the left of the one who wears them
        if (this.flips[gi]) index.push(a, b, d, b, e, d); else index.push(a, d, b, b, d, e);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('at', new THREE.Float32BufferAttribute(at, 4));
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((at.length / 4) * 3), 3));
    geo.setIndex(index);
    return geo;
  }
}
const o: Point = { p: new THREE.Vector3(), ao: 1, u: 0, v: 0, crease: 0, s: one(0), n: null, loose: 0 }, e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
