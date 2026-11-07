// The two churches, by hand: the buildings a visitor checks. Plans from the OSM rings, heights from the laser
// survey's surface model (the tower of the Evangelical church stands 44 m over the lake in it; its nave's ridge at
// 22 m), proportions and openings from the stack photograph. Dimensions in the island's map: metres east and north
// of the origin, heights above the lake.
import * as THREE from 'three/webgpu';
import type { Cut } from './cut';
import type { Env } from './light';
import { TRIPOD } from './descent';
import { Build, townMaterial } from './town-material';

const col = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const STONE = 5, PLAIN = 6, ROOF = 2;

export class Site {
  constructor(private cut: Cut, public b: Build) {}
  /** map metres and a height to the slab */
  p(e: number, n: number, y: number) {
    const [x, z] = this.cut.fromMap(e, n);
    return new THREE.Vector3(x, y, z);
  }
  /** a face from map points [e, n, y]; flipped if it faces away from `out` (a map point it must face away from is inside) */
  face(pts: [number, number, number][], part: number, c: THREE.Color, inside: [number, number, number]) {
    const v = pts.map(([e, n, y]) => this.p(e, n, y));
    const nrm = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
    const centre = v.reduce((a, q) => a.add(q), new THREE.Vector3()).multiplyScalar(1 / v.length);
    if (nrm.dot(new THREE.Vector3().subVectors(centre, this.p(...inside))) < 0) v.reverse();
    const lowest = v.reduce((a, q) => (q.y < a.y ? q : a), v[0]);
    this.b.face(v, part, c, undefined, lowest);
  }
  /** walls of a ring from `foot` up to `top`, and (optionally) a flat lid */
  prism(ring: [number, number][], foot: number, top: number, part: number, c: THREE.Color) {
    const cx = ring.reduce((a, q) => a + q[0], 0) / ring.length, cy = ring.reduce((a, q) => a + q[1], 0) / ring.length;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], q = ring[(i + 1) % ring.length];
      this.face([[a[0], a[1], foot], [q[0], q[1], foot], [q[0], q[1], top], [a[0], a[1], top]], part, c, [cx, cy, (foot + top) / 2]);
    }
  }
  /** The same site, sharing its builder, with every point above `y0` moved `k` metres per metre of height along the
   *  map direction `dir` (east, north; a unit vector): a lean, the foot of it at `y0`. */
  leaning(y0: number, dir: [number, number], k: number): Site {
    const plumb = this;
    const leaned = new Site(this.cut, this.b);
    leaned.p = (e: number, n: number, y: number) => plumb.p(e + dir[0] * (y - y0) * k, n + dir[1] * (y - y0) * k, y);
    return leaned;
  }
  /** a pyramid or spire from a ring at `y0` to an apex */
  spire(ring: [number, number][], y0: number, apex: [number, number, number], part: number, c: THREE.Color) {
    const inside: [number, number, number] = [apex[0], apex[1], y0];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], q = ring[(i + 1) % ring.length];
      this.face([[a[0], a[1], y0], [q[0], q[1], y0], apex], part, c, inside);
    }
  }
}

/** A rectangle in the map: centre, the bearing of its long axis, half length, half width: its four corners. */
function rect(cx: number, cy: number, bearing: number, hl: number, hw: number): [number, number][] {
  const b = THREE.MathUtils.degToRad(bearing);
  const a = [Math.sin(b), Math.cos(b)], n = [Math.cos(b), -Math.sin(b)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [cx + a[0] * hl * s + n[0] * hw * t, cy + a[1] * hl * s + n[1] * hw * t] as [number, number]);
}

/** A gabled hall on a rectangle: walls to the eave, two roof planes with eaves, gable ends in `endPart`. */
function hall(s: Site, r: [number, number][], foot: number, eave: number, ridge: number, wallPart: number, wallC: THREE.Color, roofC: THREE.Color, over = 0.5) {
  // r: [start-left, end-left, end-right, start-right] along the long axis
  const mid = (a: [number, number], q: [number, number]): [number, number] => [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2];
  const c: [number, number, number] = [(r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2, (foot + eave) / 2];
  const r0 = mid(r[0], r[3]), r1 = mid(r[1], r[2]);
  s.prism(r, foot, eave, wallPart, wallC);
  s.face([[...r[0], eave], [...r[3], eave], [...r0, ridge]], wallPart, wallC, c);
  s.face([[...r[1], eave], [...r[2], eave], [...r1, ridge]], wallPart, wallC, c);
  // the roof: each plane runs past the wall by `over`, down its own slope, and past the gables along the ridge
  const ax = [r[1][0] - r[0][0], r[1][1] - r[0][1]];
  const al = Math.hypot(ax[0], ax[1]);
  const u = [ax[0] / al, ax[1] / al];
  const half = Math.hypot(r[3][0] - r[0][0], r[3][1] - r[0][1]) / 2;
  const slope = (ridge - eave) / half;
  for (const side of [0, 1]) {
    const e0 = side ? r[3] : r[0], e1 = side ? r[2] : r[1];
    const out = [(e0[0] - r0[0]) / half, (e0[1] - r0[1]) / half];
    const lo = eave - slope * over;
    const A: [number, number, number] = [e0[0] + out[0] * over - u[0] * over, e0[1] + out[1] * over - u[1] * over, lo];
    const B: [number, number, number] = [e1[0] + out[0] * over + u[0] * over, e1[1] + out[1] * over + u[1] * over, lo];
    const C: [number, number, number] = [r1[0] + u[0] * over, r1[1] + u[1] * over, ridge];
    const D: [number, number, number] = [r0[0] - u[0] * over, r0[1] - u[1] * over, ridge];
    s.face([A, B, C, D], ROOF, roofC, [c[0], c[1], foot]);
  }
}

/** A pointed window as a dark pane set just proud of a wall: at `at` on the wall line a..q, sill and height. */
function lancet(s: Site, a: [number, number], q: [number, number], at: number, sill: number, w: number, h: number, inside: [number, number, number]) {
  const d = [q[0] - a[0], q[1] - a[1]];
  const L = Math.hypot(d[0], d[1]);
  const u = [d[0] / L, d[1] / L];
  const m = [(a[0] + q[0]) / 2 - inside[0], (a[1] + q[1]) / 2 - inside[1]];
  let n = [-u[1], u[0]];
  if (n[0] * m[0] + n[1] * m[1] < 0) n = [-n[0], -n[1]];
  const o = [a[0] + u[0] * at + n[0] * 0.06, a[1] + u[1] * at + n[1] * 0.06];
  const P = (du: number, y: number): [number, number, number] => [o[0] + u[0] * du, o[1] + u[1] * du, y];
  const dark = col(0x1b2630);
  s.face([P(-w / 2, sill), P(w / 2, sill), P(w / 2, sill + h - w * 0.9), P(0, sill + h), P(-w / 2, sill + h - w * 0.9)], PLAIN, dark, inside);
}

function evangelical(s: Site, fit: HeroFit) {
  const stone = col(0xb7c2c0), slate = col(0x45504f), foot = 1.2;
  // the nave: 23 m long on a bearing of 344 degrees, 15.4 m wide at its south gable (the plan narrows north)
  const b = 343.5;
  const nave = rect(19.4, 55.6, b, 11.6, 6.9);
  const inside: [number, number, number] = [19.4, 55.6, 8];
  hall(s, nave, foot, 13.6, 22.8, STONE, stone, slate, 0.45);
  // three lancets a side, a tall pair in the north gable over the door, a round light above them
  for (const side of [0, 1]) {
    const a = side ? nave[3] : nave[0], q = side ? nave[2] : nave[1];
    for (const at of [4.6, 9.6, 14.6, 19.2]) lancet(s, a, q, at, 5.2, 1.5, 6.4, inside);
  }
  lancet(s, nave[1], nave[2], 5.0, 4.6, 1.7, 7.6, inside);
  lancet(s, nave[1], nave[2], 9.0, 4.6, 1.7, 7.6, inside);
  lancet(s, nave[0], nave[3], 6.9, 5.0, 2.2, 8.2, inside);
  // the apse on the east side: five sides of an octagon under a half cone
  const ac: [number, number] = [26.6, 57.8];
  const ar = 3.4;
  const apse: [number, number][] = [];
  for (let i = 0; i <= 5; i++) {
    const t = THREE.MathUtils.degToRad(b + 90 - 100 + i * 40);
    apse.push([ac[0] + Math.sin(t) * ar, ac[1] + Math.cos(t) * ar]);
  }
  for (let i = 0; i < apse.length - 1; i++) {
    s.face([[...apse[i], foot], [...apse[i + 1], foot], [...apse[i + 1], 10.4], [...apse[i], 10.4]], STONE, stone, [ac[0] - 2, ac[1], 5]);
    s.face([[...apse[i], 10.4], [...apse[i + 1], 10.4], [ac[0] - 2.2, ac[1] - 0.6, 14.6]], ROOF, slate, [ac[0] - 2, ac[1], 5]);
  }
  // the tower at the north-west corner, as his photograph has it from the tripod (towerAsPhotographed, below)
  if (fit !== 'old') {
    towerAsPhotographed(fit === 'plumb' ? s : s.leaning(LEAN.from, leanDirection(), LEAN.k), b, stone, slate, foot);
    return;
  }
  // (?hpfit=old) the tower until 21 October 2026, set by eye under round one's camera: 6.1 m square, stone to
  // 23.2 m, a gablet with a clock to each face, the spire to 47 m
  const tc: [number, number] = [10.0, 64.9];
  const tw = rect(tc[0], tc[1], b, 3.05, 3.05);
  const tin: [number, number, number] = [tc[0], tc[1], 14];
  const top = 23.2;
  s.prism(tw, foot, top, STONE, stone);
  for (let i = 0; i < 4; i++) {
    const a = tw[i], q = tw[(i + 1) % 4];
    const mid: [number, number] = [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2];
    s.face([[...a, top], [...q, top], [...mid, top + 4.1]], STONE, stone, [tc[0], tc[1], top + 1]);
    // the belfry's three lights under the clock, which sits in the gablet
    const L = Math.hypot(q[0] - a[0], q[1] - a[1]);
    for (const off of [-0.95, 0, 0.95]) lancet(s, a, q, L / 2 + off, 17.6, 0.62, 2.5, tin);
    const d = [(q[0] - a[0]) / L, (q[1] - a[1]) / L];
    const out = [mid[0] - tc[0], mid[1] - tc[1]];
    const ol = Math.hypot(out[0], out[1]);
    const o = [mid[0] + (out[0] / ol) * 0.08, mid[1] + (out[1] / ol) * 0.08];
    const ring = (r: number, off: number): [number, number, number][] => Array.from({ length: 20 }, (_, k) => {
      const t = (k / 20) * Math.PI * 2;
      return [o[0] + d[0] * Math.cos(t) * r + (out[0] / ol) * off, o[1] + d[1] * Math.cos(t) * r + (out[1] / ol) * off, top + 1.15 + Math.sin(t) * r] as [number, number, number];
    });
    s.face(ring(1.05, 0), PLAIN, col(0x7a4a34), tin);
    s.face(ring(0.86, 0.03), PLAIN, col(0x2f5f86), tin);
    s.face(ring(0.09, 0.06), PLAIN, col(0xd9c27a), tin);
  }
  const oct: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const t = THREE.MathUtils.degToRad(b + 22.5 + i * 45);
    oct.push([tc[0] + Math.sin(t) * 3.3, tc[1] + Math.cos(t) * 3.3]);
  }
  // (the tip: the 1 m survey reads 44 m; from the tripod's distance the stack photograph gives about 47 with the
  // cross to 49: a spire's last metres are thinner than the survey's cell)
  s.spire(oct, top, [tc[0], tc[1], 47.0], ROOF, slate);
  // the ball and the cross
  const cr = col(0xc9b46a);
  s.prism(rect(tc[0], tc[1], b, 0.07, 0.07), 46.6, 49.2, PLAIN, cr);
  s.prism(rect(tc[0], tc[1], b + 90, 0.5, 0.07), 48.3, 48.45, PLAIN, cr);
  s.prism(rect(tc[0], tc[1], b, 0.2, 0.2), 47.1, 47.5, PLAIN, cr);
}

/** Which tower: the one his photograph has (the default), the same standing plumb, or the old one (the address's
 *  ?hpfit=plumb, ?hpfit=old). */
export type HeroFit = 'photo' | 'plumb' | 'old';
export function heroFit(q: URLSearchParams = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)): HeroFit {
  const v = q.get('hpfit');
  return v === 'old' || v === 'plumb' ? v : 'photo';
}

/**
 * The tower's lean. From the tripod his photograph has the tower's edges plumb (the left edge at 1092.2 px of the 2200
 * rendition from the shaft's top down to the nave's roof, within half a pixel), while the solved camera (fit A,
 * roll -1.25 degrees, held there by Maria am Berg's corners and the far shore: a fit with the tower's edges added as
 * features keeps -1.21) draws a plumb tower leaning 1.28 degrees to the left at that place in the frame: 12 px at
 * the ball. So the tower leans that much the other way, toward the camera's right, about the height where its corners
 * already sit on the photograph (15 m): 0.022 m per metre, 0.85 m at the ball, invisible from anywhere but the
 * tripod's line (?hpfit=plumb stands it plumb).
 */
const LEAN = { from: 15, k: 0.022 };
/** The camera's right at the tripod, on the map (east, north). */
function leanDirection(): [number, number] {
  const r = THREE.MathUtils.degToRad(TRIPOD.heading + 90);
  return [Math.sin(r), Math.cos(r)];
}

/**
 * The Evangelical tower as his stack photograph has it from the tripod (hp-match, 21 October 2026). Every height is
 * the photograph's pixel taken back through the solved camera (fit A, descent.ts) onto the tower's axis or onto the
 * face it lies on; the old tower (?hpfit=old) had been set by eye under round one's camera, and from the tripod its
 * belfry, clocks, gables and spire sat 5 to 7 m low and its shaft 0.65 m too wide. The survey's surface model agrees
 * with the photograph where it can: 31 to 32 m at the north and east faces' middles (the gables' peaks are 34.1;
 * the old ones stood at 27.3), and its 44 m at the spire is the height at which a thin spire is still a metre across.
 *   the shaft     5.45 m square (its three edges seen from the tripod land within 1 px of his), stone to 28.4 m,
 *                 with a string course at 17.8 and slits at 15 and 20
 *   the belfry    three lights a face, 24.0 to 26.1 m, 0.89 m apart, 0.2 m off the face's middle as his are
 *   the gables    one to a face, its peak at 34.1 m, under a small slate roof that runs back into the spire, a dark
 *                 trim down both rakes, and a slit at 31.3 to 33.2
 *   the clocks    a red plate 2.5 m square on each face's gable foot, centred at 29.2 m, the dial white with a blue
 *                 middle, 2.3 m across
 *   the spire     an octagon (2.12 m to its corners at the gables' peaks) narrowing as his does to 52.4 m (it
 *                 would close at 54.7), broached down between the gables to the shaft's corners at 28.4
 *   the top       a dark collar to 52.7, the stem, the gilt ball 53.7 to 54.4 (0.8 m across), the cross to 56.4,
 *                 its arm at 55.7
 */
function towerAsPhotographed(s: Site, b: number, stone: THREE.Color, slate: THREE.Color, foot: number) {
  const tc: [number, number] = [10.0, 64.9];
  const half = 2.725, E = 28.4, G = 34.1;
  const tw = rect(tc[0], tc[1], b, half, half);
  const tin: [number, number, number] = [tc[0], tc[1], 14];
  s.prism(tw, foot, E, STONE, stone);
  const trim = col(0x2a3236), course = stone.clone().multiplyScalar(0.8);
  const plate = col(0x8f3b2b), dial = col(0xe6e8e3), blue = col(0x2f5f86), gold = col(0xd9c27a);
  /** the spire's octagon at a height: its corners on bearings b + 22.5 + 45 j, `r` metres from the axis */
  const octAt = (r: number): [number, number][] => Array.from({ length: 8 }, (_, j) => {
    const t = THREE.MathUtils.degToRad(b + 22.5 + j * 45);
    return [tc[0] + Math.sin(t) * r, tc[1] + Math.cos(t) * r] as [number, number];
  });
  const RG = 2.12, CLOSE = 54.66, COLLAR = 52.4;
  const oct = octAt(RG);
  const top = octAt((RG * (CLOSE - COLLAR)) / (CLOSE - G));
  for (let i = 0; i < 4; i++) {
    const a = tw[i], q = tw[(i + 1) % 4];
    const L = Math.hypot(q[0] - a[0], q[1] - a[1]);
    const u = [(q[0] - a[0]) / L, (q[1] - a[1]) / L];
    const mid: [number, number] = [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2];
    const o = [(mid[0] - tc[0]) / half, (mid[1] - tc[1]) / half];
    /** a point on this face: `du` along it from its middle, at height y, `out` metres proud */
    const F = (du: number, y: number, out: number): [number, number, number] => [mid[0] + u[0] * du + o[0] * out, mid[1] + u[1] * du + o[1] * out, y];
    // the string course, a band just proud of the stone
    s.face([F(-half - 0.06, 17.7, 0.06), F(half + 0.06, 17.7, 0.06), F(half + 0.06, 17.9, 0.06), F(-half - 0.06, 17.9, 0.06)], STONE, course, tin);
    // the gable, its roof back into the spire (the spire's face behind it is 1.875 m out at the peak), its trim
    s.face([[...a, E], [...q, E], [...mid, G]], STONE, stone, [tc[0], tc[1], E + 1]);
    const back: [number, number, number] = [tc[0] + o[0] * RG * Math.cos(Math.PI / 8), tc[1] + o[1] * RG * Math.cos(Math.PI / 8), G];
    s.face([[...a, E], [...mid, G], back], ROOF, slate, [tc[0], tc[1], E]);
    s.face([[...mid, G], [...q, E], back], ROOF, slate, [tc[0], tc[1], E]);
    // (0.17 m across the rake: 0.42 down at the peak, 0.19 in at the foot)
    s.face([F(-half, E, 0.07), F(0, G, 0.07), F(0, G - 0.42, 0.07), F(-half + 0.19, E, 0.07)], PLAIN, trim, tin);
    s.face([F(0, G, 0.07), F(half, E, 0.07), F(half - 0.19, E, 0.07), F(0, G - 0.42, 0.07)], PLAIN, trim, tin);
    // the clock on its plate, at the gable's foot
    const cy = 29.2;
    s.face([F(-1.24, cy - 1.24, 0.05), F(1.24, cy - 1.24, 0.05), F(1.24, cy + 1.24, 0.05), F(-1.24, cy + 1.24, 0.05)], PLAIN, plate, tin);
    const disc = (r: number, out: number) => Array.from({ length: 24 }, (_, k) => {
      const t = (k / 24) * Math.PI * 2;
      return F(Math.cos(t) * r, cy + Math.sin(t) * r, out);
    });
    s.face(disc(1.15, 0.08), PLAIN, dial, tin);
    s.face(disc(0.5, 0.1), PLAIN, blue, tin);
    s.face(disc(0.1, 0.12), PLAIN, gold, tin);
    // the slit in the gable, the belfry's three lights, the shaft's two slits
    lancet(s, a, q, L / 2, 31.3, 0.24, 1.9, tin);
    for (const off of [-0.89, 0, 0.89]) lancet(s, a, q, L / 2 + 0.2 + off, 24.0, 0.56, 2.1, tin);
    for (const sill of [15.2, 20.1]) lancet(s, a, q, L / 2, sill, 0.22, 0.9, tin);
  }
  // the spire: from the gables' peaks to the collar, its lid, and the broaches down to the shaft's corners (corner i
  // stands on bearing b + 225 + 90 i, between the octagon's corners 2 i + 4 and 2 i + 5)
  const sin: [number, number, number] = [tc[0], tc[1], G + 2];
  for (let j = 0; j < 8; j++) {
    const k = (j + 1) % 8;
    s.face([[...oct[j], G], [...oct[k], G], [...top[k], COLLAR], [...top[j], COLLAR]], ROOF, slate, sin);
  }
  s.face(top.map(([e, n]) => [e, n, COLLAR] as [number, number, number]), ROOF, slate, [tc[0], tc[1], G]);
  for (let i = 0; i < 4; i++) {
    const c = tw[i], d = tw[(i + 1) % 4];
    const v0 = oct[(2 * i + 4) % 8], v1 = oct[(2 * i + 5) % 8], v2 = oct[(2 * i + 6) % 8];
    s.face([[...c, E], [...v0, G], [...v1, G]], ROOF, slate, sin);
    s.face([[...c, E], [...d, E], [...v2, G], [...v1, G]], ROOF, slate, sin);
  }
  // the collar (a dark disc wider than the spire's top), the stem, the ball and the cross
  const cr = col(0xc9b46a);
  const collar = octAt(0.38);
  s.prism(collar, COLLAR, COLLAR + 0.3, ROOF, slate);
  s.face(collar.map(([e, n]) => [e, n, COLLAR] as [number, number, number]), ROOF, slate, [tc[0], tc[1], COLLAR + 1]);
  s.face(collar.map(([e, n]) => [e, n, COLLAR + 0.3] as [number, number, number]), ROOF, slate, [tc[0], tc[1], COLLAR - 1]);
  s.prism(rect(tc[0], tc[1], b, 0.06, 0.06), COLLAR + 0.3, 53.7, ROOF, slate);
  const ball = rect(tc[0], tc[1], b + 22.5, 0.36, 0.36);
  s.prism(ball, 53.68, 54.42, PLAIN, cr);
  s.face(ball.map(([e, n]) => [e, n, 53.68] as [number, number, number]), PLAIN, cr, [tc[0], tc[1], 54]);
  s.face(ball.map(([e, n]) => [e, n, 54.42] as [number, number, number]), PLAIN, cr, [tc[0], tc[1], 54]);
  s.prism(rect(tc[0], tc[1], b, 0.07, 0.07), 54.42, 56.4, PLAIN, cr);
  // (the arm 1.5 m: 1.3 as seen from the tripod, 30 degrees off square to it)
  s.prism(rect(tc[0], tc[1], b + 90, 0.75, 0.07), 55.62, 55.78, PLAIN, cr);
}

function mariaAmBerg(s: Site) {
  // on its terrace over the town: a white hall with a steep dark roof, the tower on its south side under a helm
  const white = col(0xd6d2c5), shingle = col(0x4a4f52), foot = 21.0;
  const b = 99;
  const nave = rect(-36.5, 137.4, b, 15.4, 8.4);
  const inside: [number, number, number] = [-36.5, 137.4, 34];
  hall(s, nave, foot, 39.6, 47.6, PLAIN, white, shingle, 0.6);
  for (const side of [0, 1]) {
    const a = side ? nave[3] : nave[0], q = side ? nave[2] : nave[1];
    for (const at of [4.5, 10.5, 16.5, 22.5, 27.5]) lancet(s, a, q, at, 31.4, 1.5, 6.2, inside);
  }
  // the choir, narrower and lower, to the east
  const choir = rect(-19.2, 134.4, b, 3.4, 5.6);
  hall(s, choir, foot, 37.2, 43.4, PLAIN, white, shingle, 0.5);
  const tc: [number, number] = [-38.25, 126.25];
  const tw = rect(tc[0], tc[1], b, 3.3, 3.3);
  s.prism(tw, foot, 49.6, PLAIN, white);
  const tin: [number, number, number] = [tc[0], tc[1], 40];
  for (let i = 0; i < 4; i++) {
    const a = tw[i], q = tw[(i + 1) % 4];
    const L = Math.hypot(q[0] - a[0], q[1] - a[1]);
    lancet(s, a, q, L / 2, 43.4, 1.1, 3.6, tin);
  }
  const oct: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const t = THREE.MathUtils.degToRad(b + 22.5 + i * 45);
    oct.push([tc[0] + Math.sin(t) * 3.6, tc[1] + Math.cos(t) * 3.6]);
  }
  // the helm: a bell-cast foot, then the needle
  const waist = oct.map(([e, n]) => [tc[0] + (e - tc[0]) * 0.42, tc[1] + (n - tc[1]) * 0.42] as [number, number]);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    s.face([[...oct[i], 49.4], [...oct[j], 49.4], [...waist[j], 53.2], [...waist[i], 53.2]], ROOF, shingle, [tc[0], tc[1], 49.4]);
  }
  s.spire(waist, 53.2, [tc[0], tc[1], 60.4], ROOF, shingle);
}

/** The ferry "Hallstatt" at the quay under the church, still: where the survey shows an 18 m hull moored (its
 *  place and the line it lies on are the surface model's). Built from the stack photograph: twenty metres, a white
 *  hull with a red line at the water and another at the deck, a saloon glazed all round, an open upper deck under
 *  an awning with the wheelhouse forward, a mast, the flag at the stern. It is the photograph's content, not a toy. */
function ferry(s: Site) {
  // (the saloon's panes are pale in his frame: they give back the bright lake; the wheelhouse's are dark)
  const white = col(0xf2f2ee), offWhite = col(0xdfe2e0), glass = col(0x1f2f3a), pane = col(0x7f969b), red = col(0xb5332a), deck = col(0xc9cdcb);
  const c: [number, number] = [25.9, 116.3];
  const b = 153; // the bow lies to the south-east: to the left, seen from the tripod
  const rad = THREE.MathUtils.degToRad(b);
  const a = [Math.sin(rad), Math.cos(rad)], n = [Math.cos(rad), -Math.sin(rad)];
  const at = (along: number, across = 0): [number, number] => [c[0] + a[0] * along + n[0] * across, c[1] + a[1] * along + n[1] * across];
  /** a box: centred `along` and `across` the keel, half length and half width, from y0 to y1, with its lid */
  const box = (along: number, across: number, hl: number, hw: number, y0: number, y1: number, k: THREE.Color, lid = k) => {
    const r = rect(...at(along, across), b, hl, hw);
    s.prism(r, y0, y1, PLAIN, k);
    s.face(r.map(([e, nn]) => [e, nn, y1] as [number, number, number]), PLAIN, lid, [...at(along, across), y0]);
    s.face(r.map(([e, nn]) => [e, nn, y0] as [number, number, number]), PLAIN, k, [...at(along, across), y1]);
  };
  // the hull: a fine bow, a square stern; the red at the waterline, white topsides, the red line at the deck
  const hull = (y0: number, y1: number, k: THREE.Color, grow: number, lid?: THREE.Color) => {
    const ring: [number, number][] = [
      at(-10, -2.45 - grow), at(4.6, -2.6 - grow), at(7.6, -1.9 - grow), at(9.4, -0.9 - grow * 0.5), at(10.2 + grow, 0),
      at(9.4, 0.9 + grow * 0.5), at(7.6, 1.9 + grow), at(4.6, 2.6 + grow), at(-10, 2.45 + grow),
    ];
    s.prism(ring, y0, y1, PLAIN, k);
    if (lid) s.face(ring.map(([e, nn]) => [e, nn, y1] as [number, number, number]), PLAIN, lid, [c[0], c[1], y0]);
  };
  hull(-0.4, 0.2, red, 0.0);
  hull(0.2, 1.42, white, 0.02);
  hull(1.42, 1.52, red, 0.05);
  hull(1.52, 1.62, white, 0.03, deck);
  // the saloon, glazed: a pane to each bay between white posts, and across its forward end
  const S0 = -7.4, S1 = 5.2, SW = 2.3;
  box((S0 + S1) / 2, 0, (S1 - S0) / 2, SW, 1.62, 3.5, white);
  const bays = 10, bay = (S1 - S0 - 0.5) / bays;
  for (let i = 0; i < bays; i++) box(S0 + 0.25 + bay * (i + 0.5), 0, bay / 2 - 0.06, SW + 0.03, 1.98, 3.24, pane);
  for (const off of [-1.15, 0, 1.15]) box(S1, off, 0.03, 0.5, 1.98, 3.24, pane);
  // the upper deck: its floor stands out over the saloon; rails on thin stanchions down both sides and round the stern
  box(-1.75, 0, 7.6, 2.62, 3.5, 3.6, white, deck);
  const rail = (a0: number, a1: number, across: number) => {
    for (const y of [4.02, 4.52]) box((a0 + a1) / 2, across, (a1 - a0) / 2, 0.02, y, y + 0.04, white);
    for (let x = a0; x <= a1 + 1e-3; x += 1.1) box(x, across, 0.02, 0.02, 3.6, 4.56, white);
  };
  rail(-9.3, 2.2, -2.56);
  rail(-9.3, 2.2, 2.56);
  for (const y of [4.02, 4.52]) box(-9.3, 0, 0.02, 2.56, y, y + 0.04, white);
  // the wheelhouse forward, glazed on three sides, under its own roof; the awning aft of it on posts
  box(3.7, 0, 1.5, 1.55, 3.6, 5.5, white);
  for (const x of [2.75, 3.7, 4.65]) box(x, 0, 0.4, 1.58, 4.35, 5.2, glass);
  for (const off of [-0.95, 0, 0.95]) box(5.2, off, 0.03, 0.42, 4.35, 5.2, glass);
  box(3.7, 0, 1.85, 1.85, 5.5, 5.6, white);
  box(-3.6, 0, 5.4, 2.5, 5.42, 5.5, offWhite);
  for (const x of [-8.8, -6.2, -3.6, -1.0, 1.6]) for (const off of [-2.42, 2.42]) box(x, off, 0.03, 0.03, 3.6, 5.42, white);
  // the mast with its yard, a low rail round the foredeck and the stern, the staff and the flag (red, white, red)
  box(3.2, 0, 0.04, 0.04, 5.6, 7.9, white);
  box(3.2, 0, 0.03, 0.7, 6.7, 6.76, white);
  for (const off of [-2.3, 2.3]) box(-8.7, off, 1.25, 0.02, 2.5, 2.54, white);
  box(-9.95, 0, 0.02, 2.3, 2.5, 2.54, white);
  for (const x of [-9.95, -8.7, -7.5]) for (const off of [-2.3, 2.3]) box(x, off, 0.02, 0.02, 1.62, 2.54, white);
  box(-10.0, 0, 0.03, 0.03, 1.62, 4.3, white);
  const stripe = (y0: number, y1: number, k: THREE.Color) => {
    const p0 = at(-10.04), p1 = at(-11.4);
    s.face([[...p0, y0], [...p1, y0 - 0.3], [...p1, y1 - 0.3], [...p0, y1]], PLAIN, k, [...at(-10.7, 30), y0]);
    s.face([[...p0, y0], [...p1, y0 - 0.3], [...p1, y1 - 0.3], [...p0, y1]], PLAIN, k, [...at(-10.7, -30), y0]);
  };
  stripe(3.98, 4.26, red); stripe(3.7, 3.98, white); stripe(3.42, 3.7, red);
}

export function createHeroes(cut: Cut, env: Env, o: { maria?: boolean; fit?: HeroFit } = {}): { object: THREE.Object3D } | null {
  const [cx, cz] = cut.fromMap(20, 56);
  if (Math.abs(cx) > cut.W / 2 - 40 || Math.abs(cz) > cut.D / 2 - 40) return null;
  const s = new Site(cut, new Build());
  // (the collision check's pieces: vertex ranges of this one mesh, tools/page-checks/collide.mjs; the ferry floats)
  const pieces: { id: string; name: string; start: number; count: number }[] = [];
  const piece = (id: string, name: string, fn: () => void) => { const a = s.b.pos.length / 3; fn(); pieces.push({ id, name, start: a, count: s.b.pos.length / 3 - a }); };
  piece('evangelical', 'the Evangelical church', () => evangelical(s, o.fit ?? heroFit()));
  if (o.maria !== false) piece('maria-hall', 'Maria am Berg (the plain hall)', () => mariaAmBerg(s)); // the plain hall, until maria.ts builds the church
  ferry(s);
  const mesh = new THREE.Mesh(s.b.geometry(), townMaterial(env));
  mesh.geometry.userData.pieces = pieces;
  mesh.name = 'churches';
  return { object: mesh };
}
