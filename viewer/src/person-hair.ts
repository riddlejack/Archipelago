// Hair: a cap that stands off the skull, and over it, for those who are near, some hundreds of locks, each a bent strip of
// hairs that runs the way this hair is combed: a quarter of them along the hairline, short and thin, the rest from under one another. What a head of hair is like is a row of HAIRS; every one is cut round the same
// plain head as the hats are, which is why all heads are that shape above the brow.
import * as THREE from 'three/webgpu';
import { BONE } from './person-rig';
import { HEAD_Z, Part, Set, bell, clamp, grid, hash, lerp, mesh, noise, one, pw, round, scalp, smooth } from './person-form';
import { hairline } from './person-kit';

const { sin, cos, abs, max, min, PI, hypot, sqrt, sign, atan2, floor } = Math;

/** Which way locks run: forward over the brow, to either side of a parting, back off it, down from the crown, to where they are tied, or every way. */
type Comb = 'fore' | 'part' | 'back' | 'down' | 'tied' | 'curl';
/** The locks drawn in people.bin: from thick to thin straight ones, two waves, curls, coils, a plait. */
const enum Lock { THICK, STRAIGHT, THIN, WAVE, WAVES, CURL, COIL, PLAIT }
interface Hair {
  /** thickness on top, at the sides and at the edge */
  top: number; side: number; rough: number;
  /** how far the hairline has gone back; how far hair hangs below it, and how full it hangs */
  back?: number; hang?: number; full?: number;
  /** hair gathered behind: centre y, z and size, and how long its tail is */
  knot?: [y: number, z: number, size: number, tail: number]; part?: number;
  /** that hair in plaits instead of a tail: how many, how far aside each begins, how long and how thick they are */
  plaits?: [count: 1 | 2, x: number, long: number, thick: number];
  /** the locks: how they are combed, how long, how wide, how far they lift, which ones */
  comb?: Comb; len?: number; wide?: number; lift?: number; locks?: readonly Lock[];
  /** shaved from here down, as a share of the way from the crown to the edge; hair over the brow, this long */
  shorn?: number; fringe?: number;
  /** how many locks there are, when it is not all of them */
  many?: number;
}
const S = [Lock.THICK, Lock.THICK, Lock.STRAIGHT], W = [Lock.WAVE, Lock.WAVES, Lock.WAVE], C = [Lock.CURL], O = [Lock.COIL], P = [Lock.PLAIT];
export const HAIRS: Record<string, Hair> = {
  none: { top: 0, side: 0, rough: 0 }, buzz: { top: 0, side: 0, rough: 0 },
  crop: { top: 0.012, side: 0.005, rough: 0.0025, comb: 'fore', len: 0.042, wide: 0.013, lift: 0.005, locks: S },
  sidePart: { top: 0.018, side: 0.007, rough: 0.002, part: 0.028, comb: 'part', len: 0.078, wide: 0.014, lift: 0.005, locks: S },
  curly: { top: 0.022, side: 0.012, rough: 0.0065, comb: 'curl', len: 0.036, wide: 0.017, lift: 0.011, locks: C },
  thin: { top: 0.0045, side: 0.0045, rough: 0.0015, back: 0.034, comb: 'back', len: 0.030, wide: 0.011, lift: 0.0018, locks: [Lock.THIN, Lock.STRAIGHT] },
  wavyMan: { top: 0.020, side: 0.014, rough: 0.005, comb: 'back', len: 0.085, wide: 0.016, lift: 0.008, locks: W },
  bob: { top: 0.015, side: 0.012, rough: 0.002, hang: 0.105, full: 1.0, part: 0.02, comb: 'down', wide: 0.017, lift: 0.005, locks: S },
  long: { top: 0.013, side: 0.010, rough: 0.002, hang: 0.27, full: 0.9, part: 0.0, comb: 'down', wide: 0.019, lift: 0.005, locks: S },
  wavy: { top: 0.018, side: 0.016, rough: 0.005, hang: 0.22, full: 1.35, part: -0.022, comb: 'down', wide: 0.021, lift: 0.009, locks: W },
  pony: { top: 0.008, side: 0.006, rough: 0.001, knot: [1.655, -0.135, 0.026, 0.23], comb: 'tied', wide: 0.014, lift: 0.002, locks: S },
  bun: { top: 0.008, side: 0.006, rough: 0.001, knot: [1.695, -0.125, 0.036, 0], comb: 'tied', wide: 0.014, lift: 0.002, locks: S },
  afro: { top: 0.046, side: 0.040, rough: 0.008, comb: 'curl', len: 0.030, wide: 0.020, lift: 0.012, locks: O },
  lowBun: { top: 0.010, side: 0.008, rough: 0.0015, knot: [1.590, -0.118, 0.034, 0], part: 0.0, comb: 'tied', wide: 0.014, lift: 0.002, locks: S },
  child: { top: 0.015, side: 0.010, rough: 0.004, comb: 'fore', len: 0.055, wide: 0.014, lift: 0.006, locks: S, fringe: 0.020 },
  fade: { top: 0.014, side: 0.002, rough: 0.003, shorn: 0.56, comb: 'fore', len: 0.036, wide: 0.013, lift: 0.007, locks: S },
  quiff: { top: 0.024, side: 0.004, rough: 0.003, shorn: 0.62, comb: 'back', len: 0.070, wide: 0.014, lift: 0.009, locks: S },
  coils: { top: 0.017, side: 0.004, rough: 0.005, shorn: 0.64, comb: 'curl', len: 0.022, wide: 0.015, lift: 0.009, locks: O },
  fringe: { top: 0.015, side: 0.012, rough: 0.002, hang: 0.17, full: 0.95, comb: 'down', wide: 0.017, lift: 0.005, locks: S, fringe: 0.045 },
  curls: { top: 0.028, side: 0.028, rough: 0.008, hang: 0.16, full: 1.6, comb: 'curl', len: 0.050, wide: 0.021, lift: 0.014, locks: C },
  cornrows: { top: 0.007, side: 0.006, rough: 0 },
  braids: { top: 0.009, side: 0.009, rough: 0.001, hang: 0.25, full: 0.7, comb: 'down', wide: 0.0105, lift: 0.005, locks: P, many: 190 },
  locs: { top: 0.013, side: 0.012, rough: 0.003, hang: 0.10, full: 0.9, comb: 'down', wide: 0.0125, lift: 0.009, locks: [Lock.PLAIT, Lock.COIL], many: 200 },
  plait: { top: 0.010, side: 0.008, rough: 0.0015, knot: [1.600, -0.105, 0.016, 0], plaits: [1, 0, 0.42, 0.0165], comb: 'tied', wide: 0.014, lift: 0.002, locks: S },
  plaits: { top: 0.010, side: 0.008, rough: 0.0015, knot: [1.598, -0.078, 0.014, 0], plaits: [2, 0.052, 0.40, 0.0125], part: 0.0, comb: 'tied', wide: 0.014, lift: 0.002, locks: S },
  puff: { top: 0.007, side: 0.006, rough: 0.001, knot: [1.715, -0.105, 0.060, 0], comb: 'curl', len: 0.030, wide: 0.018, lift: 0.010, locks: O },
  // what shows of a man's hair below a hat: over the ears and in the neck
  under: { top: 0.001, side: 0.0065, rough: 0.002, comb: 'back', len: 0.040, wide: 0.012, lift: 0.003, locks: S },
};
export const HAIR_NAMES = Object.keys(HAIRS);
const hairs = Object.values(HAIRS);

const V = THREE.Vector3, _g = new V(), _d = new V(), _h = new V(), _n = new V(), _p = new V(), _q = new V(), _t = new V(), _a = new V();
const MID = 1.645, CROWN = 1.750;
const HAIR_COLS = 34, SHELL = 9, HANG = 7, F = [0, 0.06, 0.18, 0.34, 0.5, 0.66, 0.80, 0.91, 1];

/** How bare the top of a balding head is there, 0 to 1: a broad way back from the brow with a round end behind the crown. (Told by the way round from
 *  the crown instead, it came to a point there, and the hair looked like a wig split open.) */
const bald = (x: number, y: number, z: number): number => (1 - smooth(0.82, 1.14, hypot(x / 0.053, max(0, HEAD_Z + 0.006 - z) / 0.056))) * smooth(1.67, 1.70, y);

/** Hair stands off a scalp point by this much. f runs from the crown (0) to the hairline (1), and on below it. */
function shellAt(H: Hair, a: number, f: number, o: THREE.Vector3): void {
  const y = CROWN + (hairline(a, H.back ?? 0) - CROWN) * f, C = cos(a);
  scalp(a, y, o);
  const s0 = o.x, side = smooth(1.735, 1.66, y);
  let t = lerp(H.top, H.side, side) * (1 - 0.92 * smooth(C > 0 ? 0.52 : 0.72, 1, f) ** 1.3);
  if (H.top > 0.02 && C > 0) t += (H.hang || H.knot || H.rough > 0.006 ? 0 : 0.005) * bell(f, 0.45, 0.28) * C; // lifted off the forehead
  if (H.side > 0.035) t = max(0, 0.134 - hypot(o.x, (y - 1.668) * 1.02, o.z - HEAD_Z)) * sqrt(max(0, 1 - f ** 2.2)); // a ball of it
  if (H.shorn) t = lerp(t, 0.0006, smooth(H.shorn - 0.10, H.shorn + 0.08, f + (C > 0 ? -0.22 * C : 0)));
  t -= 0.0045 * smooth(0.72, 0.98, f) * bell(abs(a), 1.02, 0.42); // the temples are a little hollow
  t += H.rough * (0.7 * noise((a / PI) * 7, y * 60, 14, 3) + 0.5 * noise((a / PI) * 13, y * 110, 26, 6)) * smooth(1, 0.8, f) * smooth(0, 0.3, f);
  if (H.top > 0.01) t += 0.007 * smooth(0.40, 0.05, f); // round on top, not flat
  if (H.part !== undefined) t -= 0.006 * bell(s0, H.part, 0.006) * smooth(-0.07, -0.02, o.z) * smooth(0.02, 0.1, f);
  if (H.back) { const gone = bald(o.x, o.y, o.z); t = t * (1 - 0.98 * gone) - 0.004 * gone; } // bare skin above
  const dx = o.x, dy = o.y - MID, dz = o.z - HEAD_Z, L = hypot(dx, dy, dz) || 1, k = 1 + max(t, -0.002) / L;
  o.set(dx * k, MID + dy * k, HEAD_Z + dz * k);
}

/** The same for hair that hangs: behind, it does not follow the skull in to the nape but falls from where that is widest. */
function held(H: Hair, a: number, f: number, o: THREE.Vector3): void {
  shellAt(H, a, f, o);
  const k = H.hang ? smooth(0.25, -0.35, cos(a)) : 0, line = hairline(a, H.back ?? 0);
  if (!k || o.y > 1.662 || line > 1.655) return;
  const y = o.y, x = o.x, z = o.z; shellAt(H, a, (CROWN - 1.662) / (CROWN - line), o);
  o.set(lerp(x, o.x, k), y, lerp(z, o.z, k));
}

/** Hair at an angle and a row, which need not be whole: over the skull, and from the temples back on down, over the ears, to the shoulders or beyond. Returns how open the fall is there. */
function surface(H: Hair, a: number, r: number, o: THREE.Vector3): number {
  const i = min(floor(r), SHELL - 2), f = r >= SHELL - 1 ? 1 : lerp(F[i], F[i + 1], r - i);
  held(H, a, f, o);
  if (!H.hang || r <= SHELL - 3) return 0;
  const ad = abs(a), open = H.hang < 0.06 ? smooth(1.75, 2.2, ad) : smooth(0.95, 1.35, ad), t = (r - SHELL + 3) / (HANG + 3), s = sin(a), co = cos(a), full = H.full ?? 1;
  if (open <= 0) return 0;
  held(H, a, F[SHELL - 3], _g);
  const line = hairline(a), start = _g.y, end = lerp(line - 0.01, line - H.hang * (lerp(0.86, 1, smooth(1.4, 2.4, ad)) + (H.hang > 0.15 ? 0.11 * noise((a / PI) * 9, 3, 18, 5) - 0.10 * smooth(2.7, PI, ad) : 0)), open), y = lerp(start, end, t), e = 2 / 2.15;
  const swell = 0.013 * sin(PI * clamp(t * 1.05 + 0.1)) * full * (1 + 0.5 * noise((a / PI) * 6, y * 22, 12, 7) * (H.rough > 0.004 ? 1.6 : 0.5)), away = smooth(0, 0.35, t);
  let x = pw(s, e) * (0.0785 + H.side + swell - 0.020 * smooth(1.60, 1.52, y) * (H.hang < 0.15 ? 1 : 0.4)), z = HEAD_Z + pw(co, e) * (co > 0 ? 0.045 : 0.096 + H.side + swell - 0.026 * smooth(1.63, 1.54, y));
  // long hair rests on the shoulders and the back
  const rest = smooth(1.56, 1.47, y);
  if (rest > 0) { z = lerp(z, HEAD_Z + min(co, 0) * 0.122 - 0.012 + (co > 0 ? 0.03 * co : 0), rest); x = lerp(x, s * (0.100 + 0.01 * full), rest); }
  // it draws together toward its end, and hangs in thick strands, not as one sheet
  if (H.hang > 0.15) { const low = smooth(0.35, 1, t), lump = 0.0075 * cos(ad * 8.5 + 1.7 * sin(ad * 3 + (s > 0 ? 1 : 0))) * smooth(0.25, 0.7, t); x *= 1 - 0.30 * low; x += s * lump; z += co * lump; }
  if (H.hang > 0.06) x = sign(x) * max(abs(x), 0.0915 * smooth(1.52, 1.60, y) * smooth(0.95, 1.5, ad) * smooth(PI, 1.9, ad)); // clear of the ears
  if (ad < 1.2) { x = sign(s) * 0.058; z = HEAD_Z + 0.030; } // the front of the fall turns in toward the neck
  o.set(lerp(_g.x + s * 0.012 * full * t, x, away), y, lerp(_g.z, z, away));
  return open;
}
const hung = (y: number) => 0.85 * smooth(1.55, 1.44, y);

grid(Part.HAIR, Set.HAIR, HAIR_COLS, SHELL + HANG, (m, _w, c, r, _s, o) => {
  const H = hairs[m], a = round(c, HAIR_COLS);
  o.x.set(0, 1, 0);
  if (!H.top) return false;
  const f = F[min(r, SHELL - 1)], open = surface(H, a, r > SHELL - 1 && !H.hang ? SHELL - 1 : r >= SHELL && r < SHELL + HANG ? r : min(r, SHELL + HANG), o.p), t = (r - SHELL + 3) / (HANG + 3);
  o.u = (a * 0.09) + 3; o.v = f * 0.16; o.s = one(BONE.HEAD);
  o.ao = lerp(0.95, 0.75, smooth(0.6, 1, f)); o.crease = smooth(lerp(0.80, 0.90, smooth(0.7, 1.1, abs(a))), 1.02, f) * (H.side > 0.035 ? 0.4 : 1);
  if (H.back) o.crease = max(o.crease, 1.2 * bald(o.p.x, o.p.y, o.p.z));
  if (H.shorn) o.crease = max(o.crease, smooth(H.shorn - 0.04, H.shorn + 0.10, f + (cos(a) > 0 ? -0.22 * cos(a) : 0)));
  // its edge goes in under the skin, which at some people's temples lies deeper than on the plain head
  if (!open && f > 0.8) { const k = 1 - ((H.comb === 'curl' ? 0.06 : 0.10) * smooth(0.80, 1, f) * smooth(0.45, 0.9, abs(a)) + 0.02 * smooth(0.88, 1, f)); o.p.x *= k; o.p.z = HEAD_Z + (o.p.z - HEAD_Z) * k; }
  if (!open && r >= SHELL) { o.p.z = lerp(o.p.z, HEAD_Z, 0.15); o.p.x *= 0.86; o.ao = 0.5; } // tucked in at the edge
  if (open > 0) {
    if (r === SHELL + HANG) { o.p.x *= 0.84; o.p.z = lerp(o.p.z, HEAD_Z, 0.16); }
    o.v = 0.106 + t * (H.hang! + 0.05); o.crease = abs(a) < 1.4 ? 0 : 0.9 * smooth(0.80, 1, t);
    o.ao = lerp(0.92, 0.66, t) * (cos(a) > -0.2 ? 0.88 : 1);
    o.s = { a: BONE.HEAD, b: BONE.CHEST, c: BONE.HEAD, wb: hung(o.p.y), wc: 0 };
  }
  // under the locks it is in their shade
  if (H.comb && H.comb !== 'tied') o.ao *= 0.80;
  // the way hairs run here, for the light along them
  if (r < SHELL + HANG) { surface(H, a, min(r + 0.5, H.hang ? 15.9 : SHELL - 1), _t); surface(H, a, max(min(r, H.hang ? 15.9 : SHELL - 1) - 0.4, 0), _q); _t.sub(_q); if (_t.lengthSq() > 1e-8) o.x.copy(_t.normalize()); }
  return true;
}, { cols: [0, 3, 6, 9, 12, 15, 17, 19, 22, 25, 28, 31, 34], rows: [0, 2, 4, 6, 8, 12, 16] }, { cols: [0, 4, 8, 13, 17, 21, 26, 30, 34], rows: [0, 2, 4, 6, 8, 16] });

/** Down the middle of a plait: from where it is tied over the shoulder blades, and straight down from there. */
function plaitAt(H: Hair, side: number, t: number, o: THREE.Vector3): THREE.Vector3 {
  const [y0, z0] = H.knot!, [, x, long] = H.plaits!, y = y0 - long * t;
  return o.set(side * lerp(x, x * 0.92, smooth(0, 0.3, t)), y, lerp(z0, HEAD_Z - 0.136, smooth(y0, 1.485, y)));
}
/** How thick it is there: tied off a little above its end. */
const plaitThick = (H: Hair, t: number): number => H.plaits![3] * lerp(1.08, 0.72, t) * (1 - 0.35 * bell(t, 0.93, 0.02));

// what is gathered behind, one half of it at a time: half a bun or a tail, or the whole of one plait
grid(Part.HAIR, Set.HAIR, 6, 9, (m, _w, c, r, side, o) => {
  const H = hairs[m];
  if (!H.knot) return false;
  const [y0, z0, size, tail] = H.knot, u = side > 0 ? c / 6 : 1 - c / 6, t = r / 9;
  if (H.plaits) {
    // what is seen between the strands
    const b = u * PI * 2, R = plaitThick(H, t) * 0.60 * (r === 9 ? 0.1 : 1);
    plaitAt(H, 1, t, o.p); o.p.x += sin(b) * R; o.p.z += cos(b) * R;
    o.n = _h.set(sin(b), 0, cos(b));
    o.ao = 0.62; o.u = b * 0.05 + 1; o.v = t * 0.4; o.x.set(0, 1, 0); o.crease = 0;
    o.s = { a: BONE.HEAD, b: BONE.CHEST, c: BONE.HEAD, wb: hung(o.p.y), wc: 0 };
    return true;
  }
  const a = u * PI, w = PI * t;
  const y = tail ? y0 + size * 0.7 - (tail + size) * t : y0 + size * cos(w), R = tail ? size * (0.35 + 0.75 * sin(PI * t ** 0.55)) * (1 - 0.35 * t) * (r === 9 ? 0.25 : r === 0 ? 0.3 : 1) : size * sin(w);
  const z = tail ? z0 + 0.014 * bell(t, 0, 0.2) - 0.022 * sin(PI * t * 0.8) + 0.018 * t : z0, b = 1 + 0.08 * noise((a / PI) * 3, t * 6, 6, 5);
  o.p.set(sin(a) * R * b, y, z + cos(a) * R * b * 0.85);
  o.n = tail ? _h.set(sin(a), r === 0 ? 0.7 : 0, cos(a)).normalize() : _h.set(sin(a) * sin(w), cos(w), cos(a) * sin(w));
  o.ao = 0.9 - 0.25 * max(0, cos(a)); o.u = side * a * 0.13 + 1; o.v = t * (tail || 0.09); o.crease = tail ? smooth(0.7, 1, t) : 0;
  o.s = one(BONE.HEAD);
  if (tail) o.x.set(0, 1, 0); else o.x.set(cos(a), 0.35 * side, -sin(a)).normalize(); // a bun is wound round itself
  return true;
}, { cols: [0, 2, 4, 6], rows: [0, 3, 9] }, undefined, { mirror: true });

// ------------------------------------------------------------------------------------------------ locks

export const LOCKS = 380;
const ACROSS = 2, DOWN = 7;
/** How high the plain skull's surface is, by the angle round it and the angle up from its middle: worked out once. */
const ROUND = 48, UP = 60, LOW = -1.15;
let heights: Float32Array | null = null;
function heightOf(a: number, up: number): number {
  if (!heights) {
    heights = new Float32Array((ROUND + 1) * (UP + 1));
    for (let i = 0; i <= ROUND; i++) for (let j = 0; j <= UP; j++) {
      const e = LOW + ((PI / 2 - LOW) * j) / UP;
      let lo = 1.46, hi = 1.7499;
      for (let k = 0; k < 14; k++) { const y = (lo + hi) / 2; scalp((i / ROUND) * PI, y, _a); if (atan2(y - MID, hypot(_a.x, _a.z - HEAD_Z)) < e) lo = y; else hi = y; }
      heights[i * (UP + 1) + j] = lo;
    }
  }
  const x = (abs(a) / PI) * ROUND, y = clamp((up - LOW) / (PI / 2 - LOW)) * UP, i = min(floor(x), ROUND - 1), j = min(floor(y), UP - 1), u = x - i, v = y - j, k = i * (UP + 1) + j;
  return lerp(lerp(heights[k], heights[k + 1], v), lerp(heights[k + UP + 1], heights[k + UP + 2], v), u);
}
/** The point of the hair's surface that lies in direction d from the middle of the skull, and how far down from the crown (1 is the hairline). */
function toward(H: Hair, d: THREE.Vector3, o: THREE.Vector3): number {
  const a = atan2(d.x, d.z), y = heightOf(a, atan2(d.y, hypot(d.x, d.z))), f = (CROWN - y) / max(CROWN - hairline(a, H.back ?? 0), 1e-3);
  held(H, a, f, o);
  return f;
}
/** Which way hair is combed at a place on the head: along the surface, not yet flattened onto it. */
function combed(H: Hair, d: THREE.Vector3, p: THREE.Vector3, o: THREE.Vector3): void {
  const up = smooth(0.30, 0.80, d.y), x = p.x / 0.075;
  if (H.comb === 'tied') { const [ky, kz] = H.knot!, kx = (H.plaits?.[1] ?? 0) * sign(p.x); o.set(kx - p.x, ky - p.y, kz - p.z); return; }
  if (H.comb === 'part') { const s = p.x > (H.part ?? 0) ? 1 : -1; o.set(s * lerp(0.15, 1, up), lerp(-1, -0.1, up), lerp(-0.15, 0.28, up)); return; }
  if (H.comb === 'back') { o.set(x * 0.25, lerp(-0.45, 0, up), lerp(d.z > 0 ? -0.8 : -0.35, -1, up)); if (d.z < -0.6) o.set(0, -1, -0.1); return; }
  o.set(x * lerp(0, 0.35, up) + 0.22 * up, lerp(-1, -0.1, up), lerp(d.z < -0.3 ? -0.05 : -0.12, 1, up));
}
const locks = new Map<number, Float32Array>(), STEP = 12;
/** Every lock of a head of hair: for each of its cross-sections the middle, which way it runs, which way it faces, how wide it is, which strip is on it, and how much light gets to it. */
function lay(m: number): Float32Array {
  const known = locks.get(m);
  if (known) return known;
  const H = hairs[m], out = new Float32Array(LOCKS * DOWN * STEP), N = H.many ?? LOCKS, lift = H.lift!, curls = H.comb === 'curl', plait = H.locks![0] === Lock.PLAIT;
  const rnd = (i: number, s: number) => hash(i, s, 41 + m), last = DOWN - 1, pts = Array.from({ length: DOWN }, () => new V()), outs = Array.from({ length: DOWN }, () => new V());
  let k = 0, arch = 0;
  /** one more lock, along `pts`; thin ones are what lies at the edge */
  const put = (wide: number, high: number, thin = false): void => {
    if (k >= LOCKS) return;
    const strip = thin && !curls && !plait ? Lock.THIN : H.locks![floor(rnd(k, 31) * H.locks!.length) % H.locks!.length], w = (wide * (0.75 + 0.5 * rnd(k, 32))) / 2;
    for (let r = 0; r < DOWN; r++) {
      const a = pts[max(r - 1, 0)], b = pts[min(r + 1, last)], q = (k * DOWN + r) * STEP, t = r / last;
      _t.copy(b).sub(a); if (_t.lengthSq() < 1e-10) _t.set(0, -1, 0);
      pts[r].toArray(out, q); _t.normalize().toArray(out, q + 3); outs[r].toArray(out, q + 6);
      out[q + 9] = w * (plait ? 1 - 0.25 * t : curls ? 0.8 + 0.4 * sin(PI * t) : 1 - 0.35 * t ** 2); out[q + 10] = strip; out[q + 11] = curls ? 0.35 + 0.3 * high + 0.15 * rnd(k, 33) : clamp(high * 0.7 + 0.45 * rnd(k, 33) - 0.05);
    }
    k++;
  };
  /** a lock that starts at direction d and goes along the head the way it is combed, until it is `L` long or `edge` past the hairline. What has come far lies over what starts there. */
  const run = (j: number, d: THREE.Vector3, L: number, edge: number, wide: number, high: number, thin = false): boolean => {
    const bent = (rnd(j, 6) - 0.5) * (H.comb === 'tied' ? 0 : 0.6), step = (q: THREE.Vector3, p: THREE.Vector3, go: number) => {
      combed(H, q, p, _h); _h.normalize().addScaledVector(_a.set(_h.z, 0, -_h.x), bent); _h.addScaledVector(q, -_h.dot(q)).normalize();
      q.multiplyScalar(hypot(p.x, p.y - MID, p.z - HEAD_Z)).addScaledVector(_h, go).normalize();
    };
    let go = L / last;
    if (H.comb !== 'tied') {
      const q = _q.copy(d);
      let far = last;
      for (let r = 1; r < DOWN; r++) { toward(H, q, _p); step(q, _p, go); if (toward(H, q, _p) > edge) { far = r - 0.6; break; } }
      go *= far / last;
      if (go * last < 0.010) return false;
    }
    const q = _q.copy(d);
    for (let r = 0; r < DOWN; r++) {
      const f = toward(H, q, _p), s = go * r, t = r / last;
      outs[r].copy(q);
      // it starts in among the others, rises over them and comes down again; what is combed back from a high front stands up first
      const stands = H.comb === 'back' && H.shorn ? 0.011 * smooth(0.02, 0.07, _p.z) * sin(PI * clamp(t + 0.2)) : 0;
      pts[r].copy(_p).addScaledVector(q, 0.0006 + lift * high * lerp(0.2, 1, smooth(1.05, 0.75, f)) * (1 - Math.exp(-s / 0.022)) * (H.comb === 'fore' ? 1 - 0.55 * t ** 2 : 1) + (f > 1 ? 0.0015 : 0) + stands + arch * sin(PI * clamp(t * 0.85 + 0.05)));
      step(q, _p, go);
    }
    put(wide, high, thin);
    return true;
  };
  const from = (a: number, f: number, o: THREE.Vector3): THREE.Vector3 => { const y = CROWN + (hairline(a, H.back ?? 0) - CROWN) * f; scalp(a, y, o); return o.set(o.x, y - MID, o.z - HEAD_Z).normalize(); };

  if (H.plaits) {
    // three strands over and under one another, each a round of short flat locks
    const [count, , long] = H.plaits, TURN = 0.074, HALVES = Math.round((long / TURN) * 2);
    for (let s = 0; s < count; s++) for (let n = 0; n < 3; n++) for (let h = 0; h < HALVES; h++) for (let e = 0; e < 3; e++) {
      const side = count === 1 ? 0 : s ? -1 : 1;
      for (let r = 0; r < DOWN; r++) {
        const at = (h + lerp(-0.12, 1.12, r / last)) / HALVES, t = clamp(at), w = at * HALVES * PI + (n * PI * 2) / 3, R = plaitThick(H, t);
        plaitAt(H, side, t, _p); _p.x += sin(w) * R * 0.62; _p.z -= sin(2 * w) * R * 0.42;
        const q = (e / 3) * PI * 2, out = _q.set(sin(q) * 0.8, 0, -cos(q)).normalize();
        outs[r].copy(out); pts[r].copy(_p).addScaledVector(out, R * 0.50);
      }
      put(plaitThick(H, h / HALVES) * 1.25, 0.55 + 0.4 * rnd(k, 5));
    }
  }
  if (H.knot && !H.plaits) {
    const [y0, z0, size, tail] = H.knot, n = N * (curls ? 0.5 : tail ? 0.24 : 0.20);
    for (let j = 0; j < n; j++) {
      const a0 = rnd(j, 3) * PI * 2;
      if (curls) {
        const e = rnd(j, 4) * 2 - 1, c = sqrt(1 - e * e), L = H.len! * (0.7 + 0.6 * rnd(j, 9)), stick = rnd(j, 10) < 0.3 ? 1 : 0;
        _n.set(sin(a0) * c, e, cos(a0) * c); _h.set(rnd(j, 5) - 0.5, rnd(j, 6) - 0.5, rnd(j, 7) - 0.5).cross(_n).normalize();
        for (let r = 0; r < DOWN; r++) { const t = r / last; outs[r].copy(_n); pts[r].set(0, y0, z0).addScaledVector(_n, size * lerp(0.80, 1, t) + lift * lerp(0.3 + rnd(j, 11) * 0.7, 1.4, stick) * t).addScaledVector(_h, L * (t - 0.4) * lerp(1, 0.4, stick)); }
        put(H.wide!, 0.4 + 0.6 * rnd(j, 11));
      } else {
        const high = rnd(j, 5);
        for (let r = 0; r < DOWN; r++) {
          const t = r / last;
          if (tail) {
            const u = lerp(0.02, 0.76 + 0.26 * rnd(j, 4), t), a = a0 + 0.5 * (rnd(j, 6) - 0.5) * t, R = size * (0.35 + 0.75 * sin(PI * u ** 0.55)) * (1 - 0.35 * u) * (0.85 + 0.25 * high) + 0.001;
            outs[r].set(sin(a), 0.1, cos(a)).normalize();
            pts[r].set(sin(a) * R, y0 + size * 0.7 - (tail + size) * u, z0 + 0.014 * bell(u, 0, 0.2) - 0.022 * sin(PI * u * 0.8) + 0.018 * u + cos(a) * R * 0.85);
          } else {
            const a = a0 + t * 2.4, e = (rnd(j, 4) * 1.7 - 0.85) + 0.35 * (t - 0.5), c = sqrt(max(0, 1 - e * e));
            outs[r].set(sin(a) * c, e, cos(a) * c * 0.85); pts[r].set(0, y0, z0).addScaledVector(outs[r], size + 0.0005 + 0.004 * high * sin(PI * t)); outs[r].normalize();
          }
        }
        put(H.wide! * 1.1, high);
      }
    }
  }
  const falls = !!H.hang && (H.comb === 'down' || curls);
  // hair over the brow, from well back on the head
  if (H.fringe && falls) for (let j = 0, n = N * 0.24; j < n; j++) {
    const a = lerp(-0.98, 0.98, (j * 0.618) % 1), high = rnd(j, 4), a1 = a * 0.97 + 0.07 * (rnd(j, 5) - 0.5), end = 1.7150 - H.fringe * (0.90 + 0.22 * rnd(j, 7)) + 0.010 * smooth(0.6, 1, abs(a)), y0 = lerp(1.740, 1.722, rnd(j, 8));
    for (let r = 0; r < DOWN; r++) {
      const t = r / last, y = lerp(y0, end, t), aa = lerp(a * 0.9, a1, t); // out over the hairline, and hanging clear of the skin from there
      const yy = max(y, 1.708); shellAt(H, aa, (CROWN - yy) / (CROWN - hairline(aa)), _p); scalp(aa, 1.704, _t); _d.set(_p.x, (_p.y - MID) * 0.9, _p.z - HEAD_Z).normalize();
      if (y < 1.708) { _p.set(_t.x * 1.02, y, _t.z + 0.004 - 0.05 * (1.708 - y)); _d.set(_p.x, 0.1, _p.z - HEAD_Z).normalize(); } else _p.lerp(_g.set(_t.x * 1.02, y, _t.z + 0.004), smooth(1.722, 1.708, y));
      outs[r].copy(_d); pts[r].copy(_p).addScaledVector(_d, 0.0008 + lift * 0.7 * high * smooth(0, 0.3, t));
    }
    put(H.wide! * 0.85, high);
  }
  // down with the fall: over the side from the parting, or from under those
  if (falls) for (let j = 0, n = (N - k) * (curls ? 0.68 : 0.96); j < n; j++) {
    const s = j & 1 ? 1 : -1, u = ((j >> 1) * 0.618034) % 1, over = !curls && (j >> 1) % 5 < 3, a1 = s * lerp(1.16, 3.1, u ** 1.15), high = over ? 0.55 + 0.45 * rnd(j, 4) : 0.5 * rnd(j, 4), aside = (rnd(j, 6) - 0.5) * (plait ? 0.08 : 0.24);
    let a = a1, r0 = curls ? 4 + 9.5 * rnd(j, 9) : lerp(2.6, 6, rnd(j, 9));
    const r1 = curls ? min(r0 + 4, 16) : lerp(plait ? 14.6 : 13.8, 15.98, 1 - rnd(j, 5) ** 1.6), sweep = over ? 0.5 : 0;
    if (over) {
      // where on the parting it comes from: what falls before the ear starts at the brow, what falls behind at the crown
      const z = lerp(0.066, -0.085, smooth(0, 0.8, u)) + 0.012 * (rnd(j, 10) - 0.5), x = (H.part ?? 0.012 * sin(j)) + s * (0.001 + 0.006 * rnd(j, 11));
      _d.set(x, 0, z - HEAD_Z);
      let y = 0.105; for (let i = 0; i < 6; i++) { const l = hypot(x, z - HEAD_Z); y = heightOf(atan2(x, z - HEAD_Z), atan2(y, l)) - MID; } // onto the skull
      _d.set(x, y, z - HEAD_Z).normalize();
      held(H, a1, F[SHELL - 3], _p); _n.set(_p.x, _p.y - MID, _p.z - HEAD_Z).normalize(); r0 = SHELL - 3;
      if (u < 0.3) { _n.z += 0.30 * (1 - u / 0.3); _n.normalize(); } // it comes forward over the temple first
    }
    let far = 0, low = 1;
    for (let r = 0; r < DOWN; r++) {
      const t = r / last;
      if (t >= sweep) low = 1;
      if (t < sweep) { const w = t / sweep; _h.copy(_d).lerp(_n, w).normalize(); low = lerp(0.3, 1, smooth(1.0, 0.75, toward(H, _h, _p))); outs[r].copy(_h); }
      else { a = a1 + aside * t; a = sign(a) * max(abs(a), 1.24); // in front of that the fall turns in under itself
        surface(H, a, lerp(r0, r1, (t - sweep) / (1 - sweep)), _p); const l = hypot(_p.x, _p.z - HEAD_Z) || 1; outs[r].set(_p.x / l, _p.y > 1.66 ? 0.5 : 0.12, (_p.z - HEAD_Z) / l).normalize(); }
      if (r) far += _p.distanceTo(_q); _q.copy(_p);
      pts[r].copy(_p).addScaledVector(outs[r], lerp(over || curls ? 0.0006 : -0.003, lift * high * low + 0.001, 1 - Math.exp(-far / 0.03)) + (curls ? 0.010 * sin(PI * t) * rnd(j, 12) : 0));
    }
    put(H.wide!, high);
  }
  // what no comb keeps down: a few hairs that stand off the rest, and where it is tied back, some that have come loose at the nape
  if (!curls && !plait && !H.back && H.top >= 0.008) {
    for (let j = 0; j < 16; j++) {
      const a = (((j * 0.618034 + 0.13) % 1) * 2 - 1) * PI, f = lerp(0.08, 0.72, rnd(j, 41));
      if (H.shorn && f > H.shorn - 0.25) continue;
      from(a, f, _d);
      arch = lerp(0.0035, 0.0100, rnd(j, 42) ** 1.5);
      run(j + 7000, _d.clone(), falls || H.comb === 'tied' ? 0.10 : H.len! * 1.1, 1, H.wide! * 0.5, 0.75, true);
    }
    arch = 0;
    if (H.comb === 'tied') for (let j = 0; j < 8; j++) {
      // (before the ears they would go in and out of the cheek, whose shape is each face's own)
      const s = j & 1 ? 1 : -1, a = s * lerp(2.45, 3.0, rnd(j, 43)), L = lerp(0.020, 0.042, rnd(j, 44)), off = lerp(0.005, 0.011, rnd(j, 45)), sway = (rnd(j, 46) - 0.5) * 0.028;
      from(a, 0.93, _d); toward(H, _d, _p); _n.set(_d.x, 0, _d.z).normalize(); _h.set(_n.z, 0, -_n.x);
      for (let r = 0; r < DOWN; r++) {
        const t = r / last;
        outs[r].copy(_n);
        pts[r].copy(_p).addScaledVector(_n, off * sin(PI * 0.6 * t) + 0.0012).addScaledVector(_h, sway * t * t + 0.004 * sin(5 * t + j)); pts[r].y -= L * t;
      }
      put(H.wide! * 0.55, 0.6, true);
    }
  }
  // along the hairline: short, thin, no two alike
  const lone = !falls && !(curls && H.side > 0.035);
  if (lone || plait) for (let j = 0, n = curls ? N * 0.20 : plait ? 0 : N * (H.comb === 'tied' ? 0.34 : 0.24); j < n; j++) {
    const a = (((j * 0.618034) % 1) * 2 - 1) * PI * (H.shorn ? 0.40 : 0.98), way = H.comb === 'back' || H.comb === 'tied', f = way ? lerp(0.90, 1.01, rnd(j, 3)) : curls ? lerp(0.66, 0.92, rnd(j, 3)) : lerp(0.72, 0.97, rnd(j, 3));
    if ((H.back && abs(a) < 1.0) || (H.comb === 'tied' && abs(a) > 1.12 && abs(a) < 1.68) || (curls && abs(a) > 0.55 && abs(a) < 1.45)) continue;
    from(a, f, _d);
    const L = H.comb === 'tied' ? 0.05 + 0.05 * rnd(j, 4) : curls ? 0.018 : (H.len ?? 0.04) * lerp(0.35, 0.8, rnd(j, 4));
    if (curls) { for (let r = 0; r < DOWN; r++) { const t = r / last; _q.copy(_d); _q.y += 0.12 * (t - 0.6); _q.x += 0.10 * (rnd(j, 5) - 0.5) * t; _q.normalize(); toward(H, _q, _p); outs[r].copy(_q); pts[r].copy(_p).addScaledVector(_q, 0.001 + 0.003 * sin(PI * t)); } put(H.wide! * 0.5, 0.4, true); continue; }
    run(j + 5000, _d.clone(), L, 1.02 + (abs(a) < 0.9 ? 0.16 : 0.07) * rnd(j, 5), H.wide! * 0.62, 0.55 * rnd(j, 7), true);
  }
  // and the rest from all over, evenly spread
  if (!falls || curls) {
    const all = N - k, ok: THREE.Vector3[] = [];
    for (let M = all, tries = 0; tries < 4; tries++) {
      ok.length = 0;
      for (let i = 0; i < M; i++) {
        const y = 1 - (1.58 * (i + 0.5)) / M, c = sqrt(max(0, 1 - y * y)), a = i * 2.399963 + rnd(i, 21) * 0.5;
        _d.set(sin(a) * c, y, cos(a) * c);
        const f = toward(H, _d, _p), front = max(0, _d.z / max(hypot(_d.x, _d.z), 1e-4));
        if (f > (H.fringe ? 0.97 : 0.93) || (H.shorn && f - 0.22 * front > H.shorn - 0.04) || (H.back && bald(_p.x, _p.y, _p.z) > 0.25)) continue;
        ok.push(_d.clone());
      }
      if (ok.length >= all || !ok.length) break;
      M = Math.ceil((M * all) / ok.length) + 4;
    }
    ok.forEach((d, j) => {
      const high = rnd(j, 5);
      if (!curls) { run(j, d, H.comb === 'tied' ? toward(H, d, _p) * 0 + _p.distanceTo(_q.set(0, H.knot![0], H.knot![1])) * 0.86 : H.len! * (0.7 + 0.6 * rnd(j, 9)) * (H.fringe && d.z > 0.3 && d.y > 0.4 ? 1.25 : 1), H.fringe && d.z > 0.5 ? 1.18 + 0.16 * rnd(j, 8) : 1.0 + (d.z > 0.4 ? 0.14 : 0.05) * rnd(j, 8), H.wide!, high); return; }
      _n.copy(d); _h.set(rnd(j, 15) - 0.5, rnd(j, 16) - 0.7, rnd(j, 17) - 0.5); _h.addScaledVector(_n, -_h.dot(_n)).normalize();
      const L = H.len! * (0.7 + 0.6 * rnd(j, 9)), f0 = toward(H, d, _p), thin = smooth(1, 0.75, f0), stick = rnd(j, 10) < 0.35 ? thin : 0;
      for (let r = 0; r < DOWN; r++) { const t = r / last; _q.copy(_n).multiplyScalar(0.11).addScaledVector(_h, L * (t - 0.4) * lerp(1, 0.45, stick)).normalize(); toward(H, _q, _t); outs[r].copy(_q); pts[r].copy(_t).addScaledVector(_q, lerp(-0.005, lift * (0.35 + 0.65 * high) * lerp(1, 1.6, stick), stick ? t : sin(PI * 0.5 * t)) * lerp(0.4, 1, thin)); }
      put(H.wide!, 0.3 + 0.7 * high);
    });
  }
  for (let r = k * DOWN * STEP; r < out.length; r++) out[r] = 0;
  locks.set(m, out);
  return out;
}

const cards: number[] = [];
for (let i = 0; i < LOCKS; i++) for (let r = 0; r < DOWN - 1; r++) { const a = (i * DOWN + r) * ACROSS, b = a + 1, d = a + ACROSS, e = d + 1; cards.push(a, b, d, b, e, d); }
/** the same with every other bend of a lock: with fewer it sinks into the skull */
const straighter: number[] = [];
for (let i = 0; i < LOCKS; i++) for (let r = 0; r < DOWN - 1; r += 2) { const a = (i * DOWN + r) * ACROSS, b = a + 1, d = a + ACROSS * 2, e = d + 1; straighter.push(a, b, d, b, e, d); }
mesh(Part.HAIR, Set.HAIR, LOCKS * DOWN * ACROSS, (m, _w, v, _r, _s, o) => {
  const H = hairs[m];
  if (!H.comb) return false;
  const L = lay(m), c = (v % ACROSS) * 2 - 1, r = floor(v / ACROSS) % DOWN, i = floor(v / (ACROSS * DOWN)), q = (i * DOWN + r) * STEP, t = r / (DOWN - 1), w = L[q + 9];
  if (!w) return i < LOCKS && (o.p.set(0, 1.62, 0), o.n = _h.set(0, 1, 0), o.ao = 0, o.u = o.v = o.crease = 0, o.s = one(BONE.HEAD), true);
  _t.fromArray(L, q + 3); _n.fromArray(L, q + 6); _n.addScaledVector(_t, -_n.dot(_t)).normalize(); _a.crossVectors(_t, _n); // to its left, seen from without
  o.p.fromArray(L, q).addScaledVector(_a, c * w);
  // flat, but lit as if it were round
  o.n = H.comb === 'curl' ? _h.fromArray(L, q + 6).addScaledVector(_a, c * 0.15).normalize() : _h.copy(_n).addScaledVector(_a, c * (H.locks![0] === Lock.PLAIT ? 0.95 : 0.28)).normalize();
  o.x.copy(_t);
  const lock = L[q + 10], flip = hash(i, 5, m) < 0.5 ? -1 : 1, plait = lock === Lock.PLAIT;
  // which lock, across it and down it: into the right half of the picture with the faces' marks
  o.u = 0.5 + ((lock % 4) + 0.5 + c * flip * (plait ? 0.30 : 0.47)) * 0.125; o.v = (lock > 3 ? 0.5 : 0) + lerp(0.006, plait ? 0.49 * min(H.hang! / 0.27, 1) : 0.485, t);
  o.crease = 2 + L[q + 11] * 0.9;
  o.ao = lerp(0.72, 1, smooth(0, 0.5, t) * 0.4 + 0.6 * L[q + 11]) * (H.hang && o.p.y < 1.56 ? 0.92 : 1);
  o.s = H.hang || H.plaits ? { a: BONE.HEAD, b: BONE.CHEST, c: BONE.HEAD, wb: hung(o.p.y), wc: 0 } : one(BONE.HEAD);
  return true;
}, cards, { second: straighter });
/** The locks are in the texture by now; their paths need not be kept. */
export const doneCombing = (): void => locks.clear();
