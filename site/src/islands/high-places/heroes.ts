// The two churches, by hand: the buildings a visitor checks. Plans from the OSM rings, heights from the laser
// survey's surface model (the tower of the Evangelical church stands 44 m over the lake in it; its nave's ridge at
// 22 m), proportions and openings from the stack photograph. Dimensions in the island's map: metres east and north
// of the origin, heights above the lake.
import * as THREE from 'three/webgpu';
import type { Cut } from './cut';
import type { Env } from './light';
import { Build, townMaterial } from './town-material';

const col = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const STONE = 5, PLAIN = 6, ROOF = 2;

class Site {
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

function evangelical(s: Site) {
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
  // the tower at the north-west corner: 6.1 m square in the photograph, stone to 23.2 m, a gablet with a clock to
  // each face, the spire to 45 m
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
  s.spire(oct, top, [tc[0], tc[1], 45.0], ROOF, slate);
  // the ball and the cross
  const cr = col(0xc9b46a);
  s.prism(rect(tc[0], tc[1], b, 0.07, 0.07), 44.6, 47.2, PLAIN, cr);
  s.prism(rect(tc[0], tc[1], b + 90, 0.5, 0.07), 46.3, 46.45, PLAIN, cr);
  s.prism(rect(tc[0], tc[1], b, 0.2, 0.2), 45.1, 45.5, PLAIN, cr);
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

/** The ferry "Hallstatt" at the quay under the church, still: where the survey shows an 18 m hull moored (its place
 *  and heading are the surface model's; its decks are the photograph's). It is the stack's content, not a toy. */
function ferry(s: Site) {
  const white = col(0xeeeeea), glass = col(0x1c2a33), red = col(0xb23a2e), deck = col(0xcfd3d2);
  // Of the three hulls the survey shows along the quay, the one that stands just left of the tower from the tripod,
  // as the ferry does in the photograph; bow to the north-north-west.
  const c: [number, number] = [25.9, 116.3];
  const b = 333;
  const a = [Math.sin(THREE.MathUtils.degToRad(b)), Math.cos(THREE.MathUtils.degToRad(b))];
  const at = (along: number): [number, number] => [c[0] + a[0] * along, c[1] + a[1] * along];
  const box = (along: number, hl: number, hw: number, y0: number, y1: number, k: THREE.Color) => {
    const r = rect(...at(along), b, hl, hw);
    s.prism(r, y0, y1, PLAIN, k);
    s.face(r.map(([e, n]) => [e, n, y1] as [number, number, number]), PLAIN, k, [...at(along), y0]);
  };
  // the hull: a waterline stripe, white topsides drawn in to the bow
  const hull = (y0: number, y1: number, k: THREE.Color, grow: number) => {
    const n = [Math.cos(THREE.MathUtils.degToRad(b)), -Math.sin(THREE.MathUtils.degToRad(b))];
    const pt = (al: number, w: number): [number, number] => [c[0] + a[0] * al + n[0] * w, c[1] + a[1] * al + n[1] * w];
    const ring: [number, number][] = [pt(-10.2, -2.5 - grow), pt(5.5, -2.7 - grow), pt(9.2, -1.5), pt(10.6, 0), pt(9.2, 1.5), pt(5.5, 2.7 + grow), pt(-10.2, 2.5 + grow)];
    s.prism(ring, y0, y1, PLAIN, k);
    s.face(ring.map(([e, nn]) => [e, nn, y1] as [number, number, number]), PLAIN, deck, [c[0], c[1], y0]);
  };
  hull(-0.3, 0.22, red, -0.05);
  hull(0.22, 1.35, white, 0);
  // the saloon with its band of windows, the upper deck over it, the wheelhouse forward, a mast and the flag aft
  box(-1.2, 7.6, 2.3, 1.35, 3.2, white);
  box(-1.2, 7.3, 2.34, 2.0, 2.85, glass);
  box(-1.2, 8.2, 2.6, 3.2, 3.32, white);
  box(3.6, 1.7, 1.7, 3.32, 5.2, white);
  box(3.6, 1.55, 1.74, 4.1, 4.9, glass);
  box(3.6, 2.1, 1.95, 5.2, 5.32, white);
  box(-4.6, 4.2, 2.45, 3.32, 4.35, col(0xd9dcda));
  box(-4.6, 4.3, 2.5, 4.35, 4.42, white);
  box(4.2, 0.05, 0.05, 5.32, 7.4, white);
  box(-9.6, 0.04, 0.04, 1.35, 4.2, white);
  const n = [Math.cos(THREE.MathUtils.degToRad(b)), -Math.sin(THREE.MathUtils.degToRad(b))];
  const fl = (y0: number, y1: number, k: THREE.Color) => {
    const p0 = at(-9.64), p1 = at(-11.0);
    s.face([[p0[0] + n[0] * 0.01, p0[1] + n[1] * 0.01, y0], [p1[0], p1[1], y0 - 0.25], [p1[0], p1[1], y1 - 0.25], [p0[0] + n[0] * 0.01, p0[1] + n[1] * 0.01, y1]], PLAIN, k, [c[0] + n[0] * 30, c[1] + n[1] * 30, y0]);
  };
  fl(3.9, 4.2, red); fl(3.6, 3.9, white); fl(3.3, 3.6, red);
}

export function createHeroes(cut: Cut, env: Env): { object: THREE.Object3D } | null {
  const [cx, cz] = cut.fromMap(20, 56);
  if (Math.abs(cx) > cut.W / 2 - 40 || Math.abs(cz) > cut.D / 2 - 40) return null;
  const s = new Site(cut, new Build());
  evangelical(s);
  mariaAmBerg(s);
  ferry(s);
  const mesh = new THREE.Mesh(s.b.geometry(), townMaterial(env));
  mesh.name = 'churches';
  return { object: mesh };
}
