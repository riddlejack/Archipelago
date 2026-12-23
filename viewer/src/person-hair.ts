// Hair: a cap that stands off the skull, and over it, for those who are near, a hundred and more locks, each a bent strip of
// hairs that runs the way this hair is combed. What a head of hair is like is a row of HAIRS; every one is cut round the same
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
  /** the locks: how they are combed, how long, how wide, how far they lift, which ones */
  comb?: Comb; len?: number; wide?: number; lift?: number; locks?: readonly Lock[];
  /** shaved from here down, as a share of the way from the crown to the edge; hair over the brow, this long */
  shorn?: number; fringe?: number;
}
const S = [Lock.THICK, Lock.THICK, Lock.STRAIGHT, Lock.THIN], W = [Lock.WAVE, Lock.WAVES, Lock.WAVE, Lock.STRAIGHT], C = [Lock.CURL], O = [Lock.COIL], P = [Lock.PLAIT];
export const HAIRS: Record<string, Hair> = {
  none: { top: 0, side: 0, rough: 0 }, buzz: { top: 0, side: 0, rough: 0 },
  crop: { top: 0.012, side: 0.005, rough: 0.0025, comb: 'fore', len: 0.040, wide: 0.024, lift: 0.006, locks: S },
  sidePart: { top: 0.020, side: 0.007, rough: 0.002, part: 0.028, comb: 'part', len: 0.075, wide: 0.026, lift: 0.005, locks: S },
  curly: { top: 0.024, side: 0.013, rough: 0.0065, comb: 'curl', len: 0.040, wide: 0.030, lift: 0.014, locks: C },
  thin: { top: 0.006, side: 0.006, rough: 0.0015, back: 0.034, comb: 'back', len: 0.045, wide: 0.022, lift: 0.002, locks: [Lock.THIN, Lock.STRAIGHT] },
  wavyMan: { top: 0.022, side: 0.016, rough: 0.005, comb: 'back', len: 0.085, wide: 0.028, lift: 0.008, locks: W },
  bob: { top: 0.016, side: 0.012, rough: 0.002, hang: 0.105, full: 1.0, part: 0.02, comb: 'down', wide: 0.030, lift: 0.004, locks: S },
  long: { top: 0.014, side: 0.010, rough: 0.002, hang: 0.27, full: 0.9, part: 0.0, comb: 'down', wide: 0.032, lift: 0.004, locks: S },
  wavy: { top: 0.019, side: 0.017, rough: 0.005, hang: 0.22, full: 1.35, part: -0.022, comb: 'down', wide: 0.034, lift: 0.008, locks: W },
  pony: { top: 0.008, side: 0.006, rough: 0.001, knot: [1.655, -0.135, 0.026, 0.23], comb: 'tied', wide: 0.026, lift: 0.0015, locks: S },
  bun: { top: 0.008, side: 0.006, rough: 0.001, knot: [1.695, -0.125, 0.036, 0], comb: 'tied', wide: 0.026, lift: 0.0015, locks: S },
  afro: { top: 0.046, side: 0.040, rough: 0.008, comb: 'curl', len: 0.034, wide: 0.036, lift: 0.012, locks: O },
  lowBun: { top: 0.010, side: 0.008, rough: 0.0015, knot: [1.590, -0.118, 0.034, 0], part: 0.0, comb: 'tied', wide: 0.026, lift: 0.0015, locks: S },
  child: { top: 0.015, side: 0.010, rough: 0.004, comb: 'fore', len: 0.055, wide: 0.024, lift: 0.006, locks: S, fringe: 0.020 },
  fade: { top: 0.015, side: 0.002, rough: 0.003, shorn: 0.56, comb: 'fore', len: 0.036, wide: 0.024, lift: 0.008, locks: S },
  quiff: { top: 0.026, side: 0.004, rough: 0.003, shorn: 0.62, comb: 'back', len: 0.070, wide: 0.026, lift: 0.010, locks: S },
  coils: { top: 0.017, side: 0.004, rough: 0.005, shorn: 0.64, comb: 'curl', len: 0.022, wide: 0.026, lift: 0.010, locks: O },
  fringe: { top: 0.016, side: 0.012, rough: 0.002, hang: 0.17, full: 0.95, comb: 'down', wide: 0.030, lift: 0.004, locks: S, fringe: 0.045 },
  curls: { top: 0.030, side: 0.030, rough: 0.008, hang: 0.16, full: 1.7, comb: 'curl', len: 0.060, wide: 0.036, lift: 0.014, locks: C },
  cornrows: { top: 0.007, side: 0.006, rough: 0 },
  braids: { top: 0.009, side: 0.009, rough: 0.001, hang: 0.25, full: 0.7, comb: 'down', wide: 0.0115, lift: 0.004, locks: P },
  locs: { top: 0.014, side: 0.013, rough: 0.003, hang: 0.10, full: 0.9, comb: 'down', wide: 0.014, lift: 0.008, locks: [Lock.PLAIT, Lock.COIL] },
  puff: { top: 0.007, side: 0.006, rough: 0.001, knot: [1.715, -0.105, 0.060, 0], comb: 'curl', len: 0.032, wide: 0.034, lift: 0.010, locks: O },
};
export const HAIR_NAMES = Object.keys(HAIRS);
const hairs = Object.values(HAIRS);

const V = THREE.Vector3, _g = new V(), _d = new V(), _h = new V(), _n = new V(), _p = new V(), _q = new V(), _t = new V(), _a = new V();
const MID = 1.645, CROWN = 1.750;
const HAIR_COLS = 34, SHELL = 9, HANG = 7, F = [0, 0.06, 0.18, 0.34, 0.5, 0.66, 0.80, 0.91, 1];

/** Hair stands off a scalp point by this much. f runs from the crown (0) to the hairline (1), and on below it. */
function shellAt(H: Hair, a: number, f: number, o: THREE.Vector3): void {
  const y = CROWN + (hairline(a, H.back ?? 0) - CROWN) * f, C = cos(a), S = abs(sin(a));
  scalp(a, y, o);
  const s0 = o.x, side = smooth(1.735, 1.66, y);
  let t = lerp(H.top, H.side, side) * (1 - 0.92 * smooth(C > 0 ? 0.52 : 0.72, 1, f) ** 1.3);
  if (H.top > 0.02 && C > 0) t += (H.hang || H.knot || H.rough > 0.006 ? 0 : 0.005) * bell(f, 0.45, 0.28) * C; // lifted off the forehead
  if (H.side > 0.035) t = max(0, 0.134 - hypot(o.x, (y - 1.668) * 1.02, o.z - HEAD_Z)) * sqrt(max(0, 1 - f ** 2.2)); // a ball of it
  if (H.shorn) t = lerp(t, 0.0006, smooth(H.shorn - 0.10, H.shorn + 0.08, f + (C > 0 ? -0.22 * C : 0)));
  t += H.rough * (0.7 * noise((a / PI) * 7, y * 60, 14, 3) + 0.5 * noise((a / PI) * 13, y * 110, 26, 6)) * smooth(1, 0.8, f) * smooth(0, 0.3, f);
  if (H.top > 0.01) t += 0.007 * smooth(0.40, 0.05, f); // round on top, not flat
  if (H.part !== undefined) t -= 0.006 * bell(s0, H.part, 0.006) * smooth(-0.07, -0.02, o.z) * smooth(0.02, 0.1, f);
  if (H.back) t *= lerp(1, smooth(0.45, 0.8, S + max(0, -C)), smooth(1.67, 1.70, y)) * 0.98 + 0.02;
  const dx = o.x, dy = o.y - MID, dz = o.z - HEAD_Z, L = hypot(dx, dy, dz) || 1, k = 1 + max(t, -0.002) / L;
  o.set(dx * k, MID + dy * k, HEAD_Z + dz * k);
}

/** Hair at an angle and a row, which need not be whole: over the skull, and from the temples back on down, over the ears, to the shoulders or beyond. Returns how open the fall is there. */
function surface(H: Hair, a: number, r: number, o: THREE.Vector3): number {
  const i = min(floor(r), SHELL - 2), f = r >= SHELL - 1 ? 1 : lerp(F[i], F[i + 1], r - i);
  shellAt(H, a, f, o);
  if (!H.hang || r <= SHELL - 3) return 0;
  const ad = abs(a), open = H.hang < 0.06 ? smooth(1.75, 2.2, ad) : smooth(0.95, 1.35, ad), t = (r - SHELL + 3) / (HANG + 3), s = sin(a), co = cos(a), full = H.full ?? 1;
  if (open <= 0) return 0;
  shellAt(H, a, F[SHELL - 3], _g);
  const line = hairline(a), start = _g.y, end = lerp(line - 0.01, line - H.hang * lerp(0.86, 1, smooth(1.4, 2.4, ad)), open), y = lerp(start, end, t), e = 2 / 2.15;
  const swell = 0.013 * sin(PI * clamp(t * 1.05 + 0.1)) * full * (1 + 0.5 * noise((a / PI) * 6, y * 22, 12, 7) * (H.rough > 0.004 ? 1.6 : 0.5)), away = smooth(0, 0.35, t);
  let x = pw(s, e) * (0.0785 + H.side + swell - 0.020 * smooth(1.60, 1.52, y) * (H.hang < 0.15 ? 1 : 0.4)), z = HEAD_Z + pw(co, e) * (co > 0 ? 0.045 : 0.096 + H.side + swell - 0.026 * smooth(1.63, 1.54, y));
  // long hair rests on the shoulders and the back
  const rest = smooth(1.56, 1.47, y);
  if (rest > 0) { z = lerp(z, HEAD_Z + min(co, 0) * 0.122 - 0.012 + (co > 0 ? 0.03 * co : 0), rest); x = lerp(x, s * (0.100 + 0.01 * full), rest); }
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
  o.ao = lerp(0.95, 0.75, smooth(0.6, 1, f)); o.crease = smooth(0.80, 1, f) * (H.side > 0.035 ? 0.4 : 1);
  if (H.shorn) o.crease = max(o.crease, smooth(H.shorn - 0.04, H.shorn + 0.10, f + (cos(a) > 0 ? -0.22 * cos(a) : 0)));
  if (!open && r >= SHELL) { o.p.z = lerp(o.p.z, HEAD_Z, 0.06); o.p.x *= 0.94; o.ao = 0.5; } // tucked in at the edge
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
}, { cols: [0, 4, 8, 13, 17, 21, 26, 30, 34], rows: [0, 3, 8, 12, 16] }, { cols: [0, 9, 17, 25, 34], rows: [2, 16] });

grid(Part.HAIR, Set.HAIR, 12, 9, (m, _w, c, r, _s, o) => {
  const H = hairs[m];
  if (!H.knot) return false;
  const [y0, z0, size, tail] = H.knot, a = (c / 12) * PI * 2, t = r / 9, w = PI * t;
  const y = tail ? y0 + size * 0.7 - (tail + size) * t : y0 + size * cos(w), R = tail ? size * (0.35 + 0.75 * sin(PI * t ** 0.55)) * (1 - 0.35 * t) * (r === 9 ? 0.25 : r === 0 ? 0.3 : 1) : size * sin(w);
  const z = tail ? z0 + 0.014 * bell(t, 0, 0.2) - 0.022 * sin(PI * t * 0.8) + 0.018 * t : z0, b = 1 + 0.08 * noise((a / PI) * 3, t * 6, 6, 5);
  o.p.set(sin(a) * R * b, y, z + cos(a) * R * b * 0.85);
  o.ao = 0.9 - 0.25 * max(0, cos(a)); o.u = a * 0.13 + 1; o.v = t * (tail || 0.09); o.crease = tail ? smooth(0.7, 1, t) : 0;
  o.s = one(BONE.HEAD);
  if (tail) o.x.set(0, 1, 0); else o.x.set(cos(a), 0.35, -sin(a)).normalize(); // a bun is wound round itself
  return true;
}, { cols: [0, 4, 8, 12], rows: [0, 3, 9] });

// ------------------------------------------------------------------------------------------------ locks

export const LOCKS = 112;
const ACROSS = 3, DOWN = 7;
/** The point of the hair's surface that lies in direction d from the middle of the skull, and how far down from the crown (1 is the hairline). */
function toward(H: Hair, d: THREE.Vector3, o: THREE.Vector3): number {
  const a = atan2(d.x, d.z), e = d.y / max(hypot(d.x, d.z), 1e-4);
  let lo = 1.46, hi = 1.7499;
  for (let i = 0; i < 13; i++) { const y = (lo + hi) / 2; scalp(a, y, o); if ((y - MID) / max(hypot(o.x, o.z - HEAD_Z), 1e-4) < e) lo = y; else hi = y; }
  const f = (CROWN - lo) / max(CROWN - hairline(a, H.back ?? 0), 1e-3);
  shellAt(H, a, f, o);
  return f;
}
/** Which way hair is combed at a place on the head: along the surface, not yet flattened onto it. */
function combed(H: Hair, d: THREE.Vector3, p: THREE.Vector3, o: THREE.Vector3): void {
  const up = smooth(0.30, 0.80, d.y), x = p.x / 0.075;
  if (H.comb === 'tied') { const [ky, kz] = H.knot!; o.set(-p.x, ky - p.y, kz - p.z); return; }
  if (H.comb === 'part') { const s = p.x > (H.part ?? 0) ? 1 : -1; o.set(s * lerp(0.15, 1, up), lerp(-1, -0.1, up), lerp(0.10, 0.28, up)); return; }
  if (H.comb === 'back') { o.set(x * 0.25, lerp(-0.45, 0, up), lerp(d.z > 0 ? -0.8 : -0.35, -1, up)); if (d.z < -0.6) o.set(0, -1, -0.1); return; }
  o.set(x * lerp(0, 0.35, up), lerp(-1, -0.1, up), lerp(d.z < -0.3 ? -0.05 : 0.40, 1, up));
}
const locks = new Map<number, Float32Array>(), STEP = 10;
/** Every lock of a head of hair: for each of its cross-sections the middle, which way it runs, which way it faces, and how far it leans out of the way of its fellows. */
function lay(m: number): Float32Array {
  const known = locks.get(m);
  if (known) return known;
  const H = hairs[m], out = new Float32Array(LOCKS * DOWN * STEP);
  let k = 0;
  const rnd = (i: number, s: number) => hash(i, s, 41 + m);
  const put = (i: number, r: number, p: THREE.Vector3, t: THREE.Vector3, n: THREE.Vector3, w: number) => { const q = (i * DOWN + r) * STEP; p.toArray(out, q); t.toArray(out, q + 3); n.toArray(out, q + 6); out[q + 9] = w; };
  if (H.comb) for (let i = 0, tries = 0; i < LOCKS && tries < 4000; tries++) {
    const j = tries, wide = H.wide! * (0.75 + 0.5 * rnd(j, 1)), off = 0.0015 + H.lift! * (0.25 + 0.75 * rnd(j, 2));
    const tail = H.knot?.[3] ?? 0, isTail = !!H.knot && i >= LOCKS * (tail ? 0.62 : 0.78);
    const pts: THREE.Vector3[] = [], outs: THREE.Vector3[] = [];
    let w = 1;
    if (isTail) {
      // over the tail, or wound round the knot
      const [y0, z0, size] = H.knot!, a0 = rnd(j, 3) * PI * 2;
      if (H.comb === 'curl') {
        const e = rnd(j, 4) * 2 - 1, c = sqrt(1 - e * e);
        _n.set(sin(a0) * c, e, cos(a0) * c); _h.set(rnd(j, 5) - 0.5, rnd(j, 6) - 0.5, rnd(j, 7) - 0.5).cross(_n).normalize();
        for (let r = 0; r < DOWN; r++) { const t = r / (DOWN - 1); pts.push(new V(0, y0, z0).addScaledVector(_n, size * lerp(0.82, 1, t) + off * t).addScaledVector(_h, H.len! * (t - 0.4))); outs.push(_n.clone()); }
      } else for (let r = 0; r < DOWN; r++) {
        const t = r / (DOWN - 1);
        if (tail) {
          const u = lerp(0.02, 0.80 + 0.22 * rnd(j, 4), t), a = a0 + 0.4 * (rnd(j, 5) - 0.5) * t, R = size * (0.35 + 0.75 * sin(PI * u ** 0.55)) * (1 - 0.35 * u) + off * 1.5;
          outs.push(new V(sin(a), 0.1, cos(a)).normalize());
          pts.push(new V(sin(a) * R, y0 + size * 0.7 - (tail + size) * u, z0 + 0.014 * bell(u, 0, 0.2) - 0.022 * sin(PI * u * 0.8) + 0.018 * u + cos(a) * R * 0.85));
        } else {
          const a = a0 + t * 2.4, e = (rnd(j, 4) * 1.7 - 0.85) + 0.35 * (t - 0.5), c = sqrt(max(0, 1 - e * e)), n = new V(sin(a) * c, e, cos(a) * c * 0.85);
          outs.push(n.clone().normalize()); pts.push(new V(0, y0, z0).addScaledVector(n, size + 0.001 + 0.004 * rnd(j, 5) * sin(PI * t)));
        }
      }
      w = tail ? 1 : 0.8;
    } else if (H.hang && (H.comb === 'down' || rnd(j, 8) < 0.6)) {
      // down with the fall; in front of the temples there is none
      const brow = !!H.fringe && i < 20, a0 = brow ? lerp(-0.95, 0.95, (i + rnd(j, 3)) / 20) : (rnd(j, 3) * 2 - 1) * PI, plait = H.locks![0] === Lock.PLAIT;
      if (!brow && abs(a0) < 1.0 && !(H.fringe)) { if (rnd(j, 9) > 0.25) continue; }
      const curls = H.comb === 'curl', r0 = brow ? 2.5 : curls ? 5 + 9 * rnd(j, 4) : lerp(0.6, 5.0, rnd(j, 4) ** 0.8), r1 = brow ? 8 : curls ? min(r0 + 4, 16) : lerp(plait ? 14.5 : 13.6, 16.0, rnd(j, 5)), aside = (rnd(j, 6) - 0.5) * (plait ? 0.10 : 0.28);
      for (let r = 0; r < DOWN; r++) {
        const t = r / (DOWN - 1), a = a0 + aside * t + (H.part !== undefined && !brow ? sign(a0 - H.part * 8 || 1) * 0.55 * smooth(1.3, 0.4, abs(a0)) * t : 0), q = lerp(r0, r1, t), p = new V();
        surface(H, a, min(q, 15.98), p);
        if (brow) { const y = p.y; if (t > 0.45) { const s = (t - 0.45) / 0.55; scalp(a, lerp(1.704, 1.715 - H.fringe! * (0.85 + 0.3 * rnd(j, 7)), s), p); p.z += 0.007 + 0.006 * sin(PI * s) - 0.002 * s; p.x *= 1.05; p.y = min(p.y, y); } }
        const flat = hypot(p.x, p.z - HEAD_Z) || 1, n = q < 6 && !brow ? _n.set(p.x, (p.y - MID) * 1.1, p.z - HEAD_Z).normalize() : _n.set(p.x / flat, 0.12, (p.z - HEAD_Z) / flat).normalize();
        pts.push(p.addScaledVector(n, lerp(-0.004, off, smooth(0, 0.25, t)) + (curls ? 0.012 * sin(PI * t) : 0)).clone()); outs.push(n.clone());
      }
    } else {
      // a root somewhere on the scalp, and so many steps the way it is combed
      const y = 1 - 1.55 * rnd(j, 3), c = sqrt(max(0, 1 - y * y)), a = (rnd(j, 4) * 2 - 1) * PI;
      _d.set(sin(a) * c, y, cos(a) * c);
      const f = toward(H, _d, _p), front = cos(a) > 0 ? cos(a) : 0;
      if (f > (H.fringe ? 0.99 : 0.95) || (H.shorn && f - 0.22 * front > H.shorn - 0.06) || (H.back && _p.y > 1.69)) continue;
      if (H.comb === 'curl') {
        _n.set(_d.x, _d.y, _d.z);
        _h.set(rnd(j, 5) - 0.5, rnd(j, 6) - 0.7, rnd(j, 7) - 0.5).addScaledVector(_n, 0); _h.addScaledVector(_n, -_h.dot(_n)).normalize();
        const L = H.len! * (0.7 + 0.6 * rnd(j, 9)), thin = smooth(1, 0.8, f);
        for (let r = 0; r < DOWN; r++) { const t = r / (DOWN - 1); _q.copy(_d).multiplyScalar(0.11).addScaledVector(_h, L * (t - 0.4)).normalize(); toward(H, _q, _t); outs.push(_q.clone()); pts.push(_t.clone().addScaledVector(_q, lerp(-0.006, off, sin(PI * 0.5 * t) * lerp(0.4, 1, thin)))); }
      } else {
        const L = H.comb === 'tied' ? 9 : H.len! * (0.7 + 0.6 * rnd(j, 5)) * (H.fringe && _d.z > 0.3 && _d.y > 0.4 ? 1.25 : 1), bent = (rnd(j, 6) - 0.5) * 0.5;
        let go = H.comb === 'tied' ? _p.distanceTo(_q.set(0, H.knot![0], H.knot![1])) * 0.82 : L, q = _d.clone();
        // how far it gets before the hair ends; it is cut there
        let far = DOWN - 1;
        if (H.comb !== 'tied') for (let r = 1; r < DOWN; r++) { toward(H, q, _t); combed(H, q, _t, _h); _h.addScaledVector(q, -_h.dot(q)).normalize(); q.multiplyScalar(hypot(_t.x, _t.y - MID, _t.z - HEAD_Z)).addScaledVector(_h, go / (DOWN - 1)).normalize(); if (toward(H, q, _t) > (H.fringe && _d.z > 0.5 ? 1.3 : 1.0)) { far = r - 1; break; } }
        q.copy(_d);
        go *= far / (DOWN - 1);
        if (go < 0.016) continue;
        for (let r = 0; r < DOWN; r++) {
          const t = r / (DOWN - 1), ff = toward(H, q, _p), top = smooth(1.70, 1.73, _p.y);
          outs.push(q.clone());
          // it starts in among the others, rises over them and comes down again
          const stands = H.comb === 'back' && H.shorn ? 0.012 * smooth(0.02, 0.07, _p.z) * sin(PI * clamp(t + 0.2)) : 0;
          pts.push(_p.clone().addScaledVector(q, lerp(-0.002, off, smooth(0, 0.35, t)) * (H.comb === 'fore' ? 1 + 0.35 * top * sin(PI * t) - 0.5 * t : 1) + (ff > 1 ? 0.004 : 0) + stands));
          combed(H, q, _p, _h);
          _h.addScaledVector(_a.set(_h.z, 0, -_h.x), bent); _h.addScaledVector(q, -_h.dot(q)).normalize();
          const R = hypot(_p.x, _p.y - MID, _p.z - HEAD_Z);
          q.multiplyScalar(R).addScaledVector(_h, go / (DOWN - 1)).normalize();
        }
        w = H.comb === 'tied' ? 1 : 1;
      }
    }
    for (let r = 0; r < DOWN; r++) { const a = pts[max(r - 1, 0)], b = pts[min(r + 1, DOWN - 1)]; _t.copy(b).sub(a); if (_t.lengthSq() < 1e-10) _t.set(0, -1, 0); put(i, r, pts[r], _t.normalize(), outs[r], (wide * w) / 2); }
    k = ++i;
  }
  void k;
  locks.set(m, out);
  return out;
}

const cards: number[] = [];
for (let i = 0; i < LOCKS; i++) for (let r = 0; r < DOWN - 1; r++) for (let c = 0; c < ACROSS - 1; c++) { const a = (i * DOWN + r) * ACROSS + c, b = a + 1, d = a + ACROSS, e = d + 1; cards.push(a, b, d, b, e, d); }
mesh(Part.HAIR, Set.HAIR, LOCKS * DOWN * ACROSS, (m, _w, v, _r, _s, o) => {
  const H = hairs[m];
  if (!H.comb) return false;
  const L = lay(m), c = (v % ACROSS) - 1, r = floor(v / ACROSS) % DOWN, i = floor(v / (ACROSS * DOWN)), q = (i * DOWN + r) * STEP, t = r / (DOWN - 1), w = L[q + 9];
  if (!w) return false;
  _t.fromArray(L, q + 3); _n.fromArray(L, q + 6); _n.addScaledVector(_t, -_n.dot(_t)).normalize(); _a.crossVectors(_t, _n); // to its left, seen from without
  o.p.fromArray(L, q).addScaledVector(_a, c * w).addScaledVector(_n, c ? -0.12 * w : 0);
  o.n = _h.copy(_n).addScaledVector(_a, c * (H.locks![0] === Lock.PLAIT ? 0.8 : 0.22)).normalize();
  o.x.copy(_t);
  const lock = H.locks![floor(hash(i, 3, m) * H.locks!.length) % H.locks!.length], flip = hash(i, 5, m) < 0.5 ? -1 : 1, plait = lock === Lock.PLAIT;
  // which lock, across it and down it: into the right half of the picture with the faces' marks
  o.u = 0.5 + ((lock % 4) + 0.5 + c * flip * (plait ? 0.30 : 0.47)) * 0.125; o.v = (lock > 3 ? 0.5 : 0) + lerp(0.01, plait ? 0.49 * min(H.hang! / 0.27, 1) : 0.485, t);
  o.crease = 2 + hash(i, 7, m) * 0.9;
  o.ao = lerp(0.72, 1, smooth(0, 0.4, t)) * (H.hang && o.p.y < 1.56 ? 0.92 : 1);
  o.s = H.hang ? { a: BONE.HEAD, b: BONE.CHEST, c: BONE.HEAD, wb: hung(o.p.y), wc: 0 } : one(BONE.HEAD);
  return true;
}, cards);
/** The locks are in the texture by now; their paths need not be kept. */
export const doneCombing = (): void => locks.clear();
