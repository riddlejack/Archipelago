// Maria am Berg, the Catholic parish church on its terrace above the town, with its bell tower and the chapel of
// St Michael beside it. What each part rests on:
//   plan      the OSM rings in buildings.json (left_for_hand_modelling: ways 128792132, 1360415041, 348584798)
//   heights   the laser surface model in the same entries (dsm_grid, 0.5 m) and the cut's ground (the terrace
//             lies at 24.2 m over the lake). One roof over nave and choir: the two slopes fall 1.33 m a metre and
//             meet over the raster's ridge line (bearing 99 degrees), which the raster flattens to 44.7 m.
//   the east  the stack photograph's top right corner (hallstatt-apr-20250428-001): the flat east wall with two
//             pale lancets and the painted panel between them, the north-east face with its three-light window,
//             the eave's metal band, the lean-to against the north wall, the balustrade on corbels on the wall
//   the helm  the tripod photograph (hallstatt-apr-20250428-002): the clock under an arched eave, the bell-cast
//             roof, the boarded lantern, the cap, the cross; its heights from the tower's raster (58.1 m)
// Nobody photographed the south side, the west end, the south-east face, the lean-tos' walls or the chapel's
// walls: they are plain render, on the ring and to the surveyed heights, and nothing is invented on them.
import * as THREE from 'three/webgpu';
import type { Cut } from './cut';
import type { Env } from './light';
import { Build, townMaterial } from './town-material';

type P2 = [number, number];
type P3 = [number, number, number];
const col = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const BOARDS = 1, ROOF = 2, STONE = 5, PLAIN = 6;
const RENDER = col(0xdedcd3), PINK = col(0xd9c3bb), PALE = col(0xcfccc6), GLASS = col(0x18212a), TRACERY = col(0xcbbdb4);
const SHINGLE = col(0x474c4f), METAL = col(0x5f7684), ASHLAR = col(0xb9bbb3), BALUSTER = col(0xd2d2ca);

class Site {
  constructor(private cut: Cut, public b: Build) {}
  p(e: number, n: number, y: number) {
    const [x, z] = this.cut.fromMap(e, n);
    return new THREE.Vector3(x, y, z);
  }
  /** a flat convex face from map points [east, north, height], turned to face away from `inside` */
  face(pts: P3[], part: number, c: THREE.Color, inside: P3) {
    const v = pts.map(([e, n, y]) => this.p(e, n, y));
    const nrm = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
    const centre = v.reduce((a, q) => a.add(q), new THREE.Vector3()).multiplyScalar(1 / v.length);
    if (nrm.dot(new THREE.Vector3().subVectors(centre, this.p(...inside))) < 0) v.reverse();
    const lowest = v.reduce((a, q) => (q.y < a.y ? q : a), v[0]);
    this.b.face(v, part, c, undefined, lowest);
  }
}

const unit = (a: P2, q: P2): P2 => { const l = Math.hypot(q[0] - a[0], q[1] - a[1]); return [(q[0] - a[0]) / l, (q[1] - a[1]) / l]; };
const along = (a: P2, d: P2, k: number): P2 => [a[0] + d[0] * k, a[1] + d[1] * k];
const at = (p: P2, y: number): P3 => [p[0], p[1], y];
/** the outward normal of the wall a..q, away from `inside` */
function outward(a: P2, q: P2, inside: P3): P2 {
  const u = unit(a, q);
  const n: P2 = [u[1], -u[0]];
  return n[0] * ((a[0] + q[0]) / 2 - inside[0]) + n[1] * ((a[1] + q[1]) / 2 - inside[1]) < 0 ? [-n[0], -n[1]] : n;
}

interface Opening {
  /** metres along the wall to its centre */ at: number;
  w: number; sill: number; /** where the pointed head springs (a panel's top) */ spring: number;
  lights?: number; /** a shallow blind recess with the tracery drawn on it */ blind?: boolean; /** a painted panel in the wall's plane */ panel?: THREE.Color;
}

/** A rendered wall from a to q, `foot` to its top (which may run from top0 to top1), with pointed windows set in
 *  reveals: the wall is built round each opening, the glass stands back in it, the tracery a little before the glass. */
function wall(s: Site, a: P2, q: P2, foot: number, top0: number, top1: number, c: THREE.Color, inside: P3, open: Opening[] = [], part = PLAIN) {
  const u = unit(a, q), L = Math.hypot(q[0] - a[0], q[1] - a[1]), n = outward(a, q, inside);
  const P = (du: number, y: number, d = 0): P3 => [a[0] + u[0] * du - n[0] * d, a[1] + u[1] * du - n[1] * d, y];
  const top = (du: number) => top0 + ((top1 - top0) * du) / L;
  const f = (pts: P3[], k = c, pt = part) => s.face(pts, pt, k, inside);
  const N = 7, m = 0.2;
  let u0 = 0;
  for (const o of [...open].sort((x, y) => x.at - y.at)) {
    const l = o.at - o.w / 2, r = o.at + o.w / 2;
    if (o.panel) {
      const e = 0.1;
      f([P(u0, foot), P(l, foot), P(l, top(l)), P(u0, top(u0))]);
      f([P(l, foot), P(r, foot), P(r, o.sill), P(l, o.sill)]);
      f([P(l, o.spring), P(r, o.spring), P(r, top(r)), P(l, top(l))]);
      f([P(l, o.sill), P(r, o.sill), P(r, o.sill + e), P(l, o.sill + e)], PINK);
      f([P(l, o.spring - e), P(r, o.spring - e), P(r, o.spring), P(l, o.spring)], PINK);
      f([P(l, o.sill + e), P(l + e, o.sill + e), P(l + e, o.spring - e), P(l, o.spring - e)], PINK);
      f([P(r - e, o.sill + e), P(r, o.sill + e), P(r, o.spring - e), P(r - e, o.spring - e)], PINK);
      f([P(l + e, o.sill + e), P(r - e, o.sill + e), P(r - e, o.spring - e), P(l + e, o.spring - e)], o.panel, PLAIN);
      u0 = r;
      continue;
    }
    const L0 = l - m, R0 = r + m, d = o.blind ? 0.12 : 0.36, lights = o.lights ?? 2;
    f([P(u0, foot), P(L0, foot), P(L0, top(L0)), P(u0, top(u0))]);
    f([P(L0, foot), P(R0, foot), P(R0, o.sill), P(L0, o.sill)]);
    // the painted surround, as the photograph has it: a band beside the jambs and round the head
    f([P(L0, o.sill), P(l, o.sill), P(l, o.spring), P(L0, o.spring)], PINK, PLAIN);
    f([P(r, o.sill), P(R0, o.sill), P(R0, o.spring), P(r, o.spring)], PINK, PLAIN);
    const ti = Math.PI / 3, to = Math.acos(o.w / 2 / (o.w + m));
    const arc = (sgn: number, R: number, t: number, dd = 0) => P(o.at - (sgn * o.w) / 2 + sgn * R * Math.cos(t), o.spring + R * Math.sin(t), dd);
    for (const sgn of [-1, 1]) {
      const edge = sgn < 0 ? L0 : R0, corner = P(edge, top(edge));
      for (let k = 0; k < N; k++) {
        const t0 = k / N, t1 = (k + 1) / N;
        f([arc(sgn, o.w, ti * t0), arc(sgn, o.w, ti * t1), arc(sgn, o.w + m, to * t1), arc(sgn, o.w + m, to * t0)], PINK, PLAIN);
        f([corner, arc(sgn, o.w + m, to * t0), arc(sgn, o.w + m, to * t1)]);
        // the reveal under the arch
        s.face([arc(sgn, o.w, ti * t0), arc(sgn, o.w, ti * t1), arc(sgn, o.w, ti * t1, d), arc(sgn, o.w, ti * t0, d)], PLAIN, PINK, P(o.at + sgn * 2 * o.w, o.spring + 2 * o.w, d / 2));
      }
      f([corner, arc(sgn, o.w + m, to), P(o.at, top(o.at))]);
      const x = sgn < 0 ? l : r;
      s.face([P(x, o.sill), P(x, o.spring), P(x, o.spring, d), P(x, o.sill, d)], PLAIN, PINK, P(x + sgn * 2, (o.sill + o.spring) / 2, d / 2));
    }
    s.face([P(l, o.sill), P(r, o.sill), P(r, o.sill, d), P(l, o.sill, d)], PLAIN, PALE, P(o.at, o.sill - 2, d / 2));
    const pane: P3[] = [P(l, o.sill, d), P(r, o.sill, d)];
    for (let k = 0; k <= N; k++) pane.push(arc(1, o.w, (ti * k) / N, d));
    for (let k = N - 1; k >= 0; k--) pane.push(arc(-1, o.w, (ti * k) / N, d));
    f(pane, o.blind ? PALE : GLASS, PLAIN);
    // the tracery, suggested: mullions, each light's own pointed head, a ring in the head
    const dt = d - 0.07, tc = o.blind ? PINK : TRACERY;
    const bar = (u1: number, y1: number, u2: number, y2: number, wd: number) => {
      const dx = u2 - u1, dy = y2 - y1, ll = Math.hypot(dx, dy), nx = ((-dy / ll) * wd) / 2, ny = ((dx / ll) * wd) / 2;
      f([P(u1 - nx, y1 - ny, dt), P(u2 - nx, y2 - ny, dt), P(u2 + nx, y2 + ny, dt), P(u1 + nx, y1 + ny, dt)], tc, PLAIN);
    };
    const lw = o.w / lights, rr = o.w * (lights >= 3 ? 0.2 : 0.14), cy = o.spring + 0.8 * lw + rr;
    for (let i = 1; i < lights; i++) bar(l + lw * i, o.sill, l + lw * i, o.spring + 0.05, 0.09);
    for (let i = 0; i < lights; i++) {
      const c0 = l + lw * (i + 0.5);
      bar(c0 - lw / 2, o.spring, c0, o.spring + lw * 0.8, 0.07);
      bar(c0 + lw / 2, o.spring, c0, o.spring + lw * 0.8, 0.07);
    }
    for (let k = 0; k < 12; k++) {
      const a0 = (k / 12) * Math.PI * 2, a1 = ((k + 1) / 12) * Math.PI * 2;
      bar(o.at + Math.cos(a0) * rr, cy + Math.sin(a0) * rr, o.at + Math.cos(a1) * rr, cy + Math.sin(a1) * rr, 0.07);
    }
    u0 = R0;
  }
  f([P(u0, foot), P(L, foot), P(L, top1), P(u0, top(u0))]);
}

/** A box on a centre line a..q: half width, from y0 to y1, with its lid. */
function box(s: Site, a: P2, q: P2, hw: number, y0: number, y1: number, part: number, c: THREE.Color) {
  const u = unit(a, q), n: P2 = [u[1], -u[0]];
  const r: P2[] = [along(a, n, hw), along(q, n, hw), along(q, n, -hw), along(a, n, -hw)];
  const mid: P3 = [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2, (y0 + y1) / 2];
  for (let i = 0; i < 4; i++) s.face([at(r[i], y0), at(r[(i + 1) % 4], y0), at(r[(i + 1) % 4], y1), at(r[i], y1)], part, c, mid);
  s.face(r.map((p) => at(p, y1)), part, c, mid);
}

/** A regular ring of `sides` round a centre: half width across the flats, turned to the bearing of `u`. */
function ringOf(c: P2, u: P2, r: number, sides: number): P2[] {
  const n: P2 = [u[1], -u[0]], R = r / Math.cos(Math.PI / sides);
  return Array.from({ length: sides }, (_, i) => {
    const t = ((i + 0.5) / sides) * Math.PI * 2;
    return [c[0] + (u[0] * Math.cos(t) + n[0] * Math.sin(t)) * R, c[1] + (u[1] * Math.cos(t) + n[1] * Math.sin(t)) * R] as P2;
  });
}

function church(s: Site) {
  // the ring of way 128792132, by its corners
  const p: P2[] = [[-51.1, 145.85], [-53.78, 130.93], [-44.47, 129.27], [-41.97, 128.76], [-43.03, 123.16], [-35.53, 121.74], [-35.13, 123.86], [-30.39, 123.0],
    [-29.63, 127.24], [-24.31, 126.29], [-21.45, 128.68], [-20.25, 137.44], [-22.4, 140.3], [-21.35, 146.18], [-38.76, 149.28], [-39.74, 143.82]];
  const foot = 23.2, TERRACE = 24.2;
  const inside: P3 = [-36.5, 136.0, 30];
  // the ridge: the raster's line of greatest height, and the two slopes' fall
  const RIDGE = 45.3, PITCH = 1.33;
  const ru: P2 = [0.9871, -0.1599], r0: P2 = [-38.8, 135.75];
  const ridgeAt = (k: number): P2 => along(r0, ru, k);
  const fromRidge = (q: P2) => Math.abs((q[0] - r0[0]) * -ru[1] + (q[1] - r0[1]) * ru[0]);
  const eave = (q: P2) => RIDGE - PITCH * fromRidge(q);
  const Rw = ridgeAt(-13.85), Re = ridgeAt(14.3);
  const hE = 35.9; // the choir's eave, the two side eaves' height where they reach it

  // walls: the south side, the choir's three faces, the north side over its lean-to, the west gable
  wall(s, p[1], p[3], foot, eave(p[1]), eave(p[3]), RENDER, inside);
  wall(s, p[3], p[8], foot, eave(p[3]), eave(p[8]), RENDER, inside);
  wall(s, p[8], p[9], foot, eave(p[8]), hE, RENDER, inside);
  wall(s, p[9], p[10], foot, hE, hE, RENDER, inside); // the south-east face: not photographed, plain
  const eastL = Math.hypot(p[11][0] - p[10][0], p[11][1] - p[10][1]);
  wall(s, p[10], p[11], foot, hE, hE, RENDER, inside, [
    { at: eastL * 0.2, w: 1.0, sill: 27.4, spring: 32.7, blind: true },
    { at: eastL * 0.49, w: 2.7, sill: 27.9, spring: 34.6, panel: col(0xd9c8b6) },
    { at: eastL * 0.81, w: 1.0, sill: 27.4, spring: 32.7, blind: true },
  ]);
  const neL = Math.hypot(p[12][0] - p[11][0], p[12][1] - p[11][1]);
  wall(s, p[11], p[12], foot, hE, hE, RENDER, inside, [{ at: neL / 2, w: 1.4, sill: 27.2, spring: 32.35, lights: 3 }]);
  wall(s, p[12], p[15], foot, hE, eave(p[15]), RENDER, inside);
  wall(s, p[15], p[0], foot, eave(p[15]), eave(p[0]), RENDER, inside);
  wall(s, p[0], p[1], foot, eave(p[0]), eave(p[1]), RENDER, inside);
  s.face([at(p[0], eave(p[0])), at(p[1], eave(p[1])), at(Rw, RIDGE)], PLAIN, RENDER, inside);

  // the roof: two planes to the ridge, three hips over the choir; at the eave the metal band, kicked out
  const below: P3 = [inside[0], inside[1], 20];
  s.face([at(p[1], eave(p[1])), at(p[9], hE), at(Re, RIDGE), at(Rw, RIDGE)], ROOF, SHINGLE, below);
  s.face([at(p[0], eave(p[0])), at(p[12], hE), at(Re, RIDGE), at(Rw, RIDGE)], ROOF, SHINGLE, below);
  for (const i of [9, 10, 11]) s.face([at(p[i], hE), at(p[i + 1], hE), at(Re, RIDGE)], ROOF, SHINGLE, below);
  const eaves: [P2, P2][] = [[p[1], p[9]], [p[9], p[10]], [p[10], p[11]], [p[11], p[12]], [p[12], p[0]]];
  const OVER = 0.5, DROP = 0.22;
  const lip = eaves.map(([a, q]) => { const n = outward(a, q, inside); return [along(a, n, OVER), along(q, n, OVER)] as [P2, P2]; });
  const hOf = (q: P2) => (q === p[1] || q === p[0] ? eave(q) : hE);
  eaves.forEach(([a, q], i) => {
    s.face([at(a, hOf(a)), at(q, hOf(q)), at(lip[i][1], hOf(q) - DROP), at(lip[i][0], hOf(a) - DROP)], PLAIN, METAL, below);
    if (i < eaves.length - 1) s.face([at(q, hE), at(lip[i][1], hE - DROP), at(lip[i + 1][0], hE - DROP)], PLAIN, METAL, below);
  });

  // the lean-to against the north wall (the photograph: its roof starts just under the eave, hipped at its east end)
  const nTop = (q: P2) => eave(q) - 0.5, nEave = 31.3;
  const hip = along(p[12], unit(p[12], p[15]), 5.55);
  wall(s, p[12], p[13], foot, nEave, nEave, RENDER, [-30, 144.5, 28]);
  wall(s, p[13], p[14], foot, nEave, nEave, RENDER, [-30, 144.5, 28]);
  wall(s, p[14], p[15], foot, nEave, nTop(p[15]), RENDER, [-30, 144.5, 28]);
  s.face([at(p[12], nEave), at(p[13], nEave), at(hip, nTop(hip))], ROOF, SHINGLE, [-30, 144.5, 26]);
  s.face([at(hip, nTop(hip)), at(p[15], nTop(p[15])), at(p[14], nEave), at(p[13], nEave)], ROOF, SHINGLE, [-30, 144.5, 26]);
  // the lean-to east of the tower on the south side (the raster: 35 m at the wall falling to 31 m): plain
  const t2: P2 = [-34.47, 127.35], sTop = eave(p[8]) - 0.5, sEave = 31.0;
  wall(s, p[6], p[7], foot, sEave, sEave, RENDER, [-32.4, 125.4, 28]);
  wall(s, p[7], p[8], foot, sEave, sTop, RENDER, [-32.4, 125.4, 28]);
  s.face([at(t2, sTop), at(p[8], sTop), at(p[7], sEave), at(p[6], sEave)], ROOF, SHINGLE, [-32.4, 125.4, 26]);

  tower(s, p[4], p[5]);
  terrace(s, p, TERRACE);
}

/** The bell tower: 7.6 m square on the ring's south edge, rendered to the clock, then the helm of the tripod photograph. */
function tower(s: Site, s0: P2, s1: P2) {
  const u = unit(s0, s1), n: P2 = [-u[1], u[0]]; // n: north, into the church
  const side = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]), half = side / 2;
  const c = along(along(s0, u, half), n, half);
  const sq = (r: number): P2[] => [along(along(c, u, -r), n, -r), along(along(c, u, r), n, -r), along(along(c, u, r), n, r), along(along(c, u, -r), n, r)];
  const TOP = 48.3, mid: P3 = [c[0], c[1], 40];
  const shaft = sq(half);
  const dark = col(0x2a2d30), dial = col(0xe6e3d8), gilt = col(0x8f7a3c);
  for (let i = 0; i < 4; i++) {
    const a = shaft[i], q = shaft[(i + 1) % 4];
    wall(s, a, q, 23.2, TOP, TOP, RENDER, mid);
    const w = unit(a, q), o = outward(a, q, mid);
    const P = (du: number, y: number, d = 0): P3 => [a[0] + w[0] * (half + du) + o[0] * d, a[1] + w[1] * (half + du) + o[1] * d, y];
    // the eave rises in an arch over the clock: the wall under it, and the roof carried out over it
    const rise = 1.0, chord = 2.3, arch: P3[] = [], hood: P3[] = [];
    for (let k = 0; k <= 8; k++) {
      const t = -1 + k / 4, y = TOP + rise * (1 - t * t);
      arch.push(P(t * chord, y));
      hood.push(P(t * chord, y, 0.45));
    }
    s.face(arch, PLAIN, RENDER, mid);
    for (let k = 0; k < 8; k++) {
      s.face([hood[k], hood[k + 1], P((-1 + (k + 1) / 4) * chord, hood[k + 1][2], -1.7), P((-1 + k / 4) * chord, hood[k][2], -1.7)], ROOF, SHINGLE, [c[0], c[1], TOP - 2]);
    }
    // the clock (the photograph shows it to the north and the east; the other two by the helm's symmetry)
    const cy = 46.55, right = -o[1] * w[0] + o[0] * w[1] > 0 ? 1 : -1;
    const disc = (r: number, d: number, k: THREE.Color) => s.face(Array.from({ length: 20 }, (_, j) => P(Math.cos((j / 20) * Math.PI * 2) * r, cy + Math.sin((j / 20) * Math.PI * 2) * r, d)), PLAIN, k, mid);
    disc(1.02, 0.05, dark);
    disc(0.86, 0.08, dial);
    const hand = (deg: number, len: number, wd: number) => {
      const t = THREE.MathUtils.degToRad(deg), hx = Math.sin(t) * right, hy = Math.cos(t);
      s.face([P(-hy * wd, cy + hx * wd, 0.11), P(hy * wd, cy - hx * wd, 0.11), P(hx * len + hy * wd, cy + hy * len - hx * wd, 0.11), P(hx * len - hy * wd, cy + hy * len + hx * wd, 0.11)], PLAIN, dark, mid);
    };
    hand(211.5, 0.5, 0.045); // 07:03, the stack's minute
    hand(18, 0.76, 0.03);
  }
  // the helm: a square bell-cast roof, an eight-sided boarded lantern, the cap, the cross
  const lower: [number, number][] = [[half + 0.45, TOP], [3.5, 49.3], [2.9, 50.4], [2.4, 51.5], [2.1, 52.2]];
  for (let k = 0; k < lower.length - 1; k++) {
    const A = sq(lower[k][0]), B = sq(lower[k + 1][0]);
    for (let i = 0; i < 4; i++) s.face([at(A[i], lower[k][1]), at(A[(i + 1) % 4], lower[k][1]), at(B[(i + 1) % 4], lower[k + 1][1]), at(B[i], lower[k + 1][1])], ROOF, SHINGLE, [c[0], c[1], lower[k][1] - 1]);
  }
  s.face(sq(2.1).map((q) => at(q, 52.2)), ROOF, SHINGLE, [c[0], c[1], 50]);
  const lan = ringOf(c, u, 1.6, 8);
  for (let i = 0; i < 8; i++) s.face([at(lan[i], 52.2), at(lan[(i + 1) % 8], 52.2), at(lan[(i + 1) % 8], 54.2), at(lan[i], 54.2)], BOARDS, col(0x7d6450), [c[0], c[1], 53]);
  const cap: [number, number][] = [[2.05, 54.2], [1.4, 54.9], [0.85, 55.9], [0.5, 56.9], [0.2, 57.7]];
  s.face(ringOf(c, u, 2.05, 8).map((q) => at(q, 54.2)), ROOF, SHINGLE, [c[0], c[1], 56]);
  for (let k = 0; k < cap.length - 1; k++) {
    const A = ringOf(c, u, cap[k][0], 8), B = ringOf(c, u, cap[k + 1][0], 8);
    for (let i = 0; i < 8; i++) s.face([at(A[i], cap[k][1]), at(A[(i + 1) % 8], cap[k][1]), at(B[(i + 1) % 8], cap[k + 1][1]), at(B[i], cap[k + 1][1])], ROOF, SHINGLE, [c[0], c[1], cap[k][1] - 1]);
  }
  const tip = ringOf(c, u, 0.2, 8);
  for (let i = 0; i < 8; i++) s.face([at(tip[i], 57.7), at(tip[(i + 1) % 8], 57.7), [c[0], c[1], 58.1]], ROOF, SHINGLE, [c[0], c[1], 57]);
  // above the surveyed 58.1 m only what the photograph shows and a 1 m raster cannot: the rod, the ball, the cross
  box(s, along(c, u, -0.04), along(c, u, 0.04), 0.04, 58.0, 60.0, PLAIN, dark);
  box(s, along(c, u, -0.17), along(c, u, 0.17), 0.17, 58.5, 58.84, PLAIN, gilt);
  box(s, along(c, u, -0.45), along(c, u, 0.45), 0.04, 59.5, 59.58, PLAIN, dark);
}

/** The terrace wall under the choir, as the stack photograph shows it: dressed stone, a walk carried out on
 *  corbels, a balustrade. Built round the east end only, where it was photographed. */
function terrace(s: Site, p: P2[], top: number) {
  const T: P2[] = [[-25.0, 124.5], [-23.2, 124.95], [-19.95, 127.85], [-18.65, 138.0], [-17.9, 147.0], [-21.6, 147.7]];
  const mid: P3 = [-24, 136, 15];
  const cuts: P2[][] = [[T[0], T[1], p[9]], [T[1], T[2], p[10], p[9]], [T[2], T[3], p[11], p[10]], [T[3], p[12], p[11]], [T[3], T[4], p[13], p[12]], [T[4], T[5], p[13]]];
  for (const poly of cuts) s.face(poly.map((q) => at(q, top)), STONE, PALE, [mid[0], mid[1], 0]);
  // the walk's edge set back by d, mitred at the turns
  const norms = T.slice(0, -1).map((a, i) => outward(a, T[i + 1], mid));
  const inset = (d: number): P2[] => T.map((k, i) => {
    const n0 = norms[Math.max(0, i - 1)], n1 = norms[Math.min(norms.length - 1, i)];
    const m = 1 + n0[0] * n1[0] + n0[1] * n1[1];
    return [k[0] - ((n0[0] + n1[0]) / m) * d, k[1] - ((n0[1] + n1[1]) / m) * d] as P2;
  });
  const W = inset(0.6), F = inset(0.3), R = inset(0.14);
  for (let i = 0; i < T.length - 1; i++) {
    const a = T[i], q = T[i + 1], u = unit(a, q), L = Math.hypot(q[0] - a[0], q[1] - a[1]), n = norms[i];
    const back = (k: P2, d: number) => along(k, n, -d);
    // the wall stands 0.6 m behind the walk's edge and goes down into the ground
    s.face([at(W[i], 4), at(W[i + 1], 4), at(W[i + 1], top - 0.2), at(W[i], top - 0.2)], STONE, ASHLAR, mid);
    box(s, F[i], F[i + 1], 0.32, top - 0.22, top, STONE, BALUSTER);
    for (let x = 0.45; x < L - 0.2; x += 0.95) {
      const k = along(a, u, x);
      box(s, back(k, 0.6), back(k, 0.05), 0.16, top - 1.0, top - 0.22, STONE, BALUSTER);
      box(s, back(k, 0.6), back(k, 0.32), 0.16, top - 1.65, top - 1.0, STONE, BALUSTER);
    }
    // the balustrade: a base, turned balusters (square here), the rail; a pier at each turn
    box(s, R[i], R[i + 1], 0.13, top, top + 0.14, STONE, BALUSTER);
    box(s, R[i], R[i + 1], 0.14, top + 0.86, top + 1.0, STONE, BALUSTER);
    for (let x = 0.36; x < L - 0.2; x += 0.34) {
      const k = back(along(a, u, x), 0.14);
      box(s, along(k, u, -0.065), along(k, u, 0.065), 0.065, top + 0.14, top + 0.86, STONE, BALUSTER);
    }
    box(s, back(along(a, u, -0.2), 0.14), back(along(a, u, 0.2), 0.14), 0.2, top, top + 1.1, STONE, BALUSTER);
  }
}

/** St Michael's chapel: the ring of way 348584798, the raster's ridge (42.55 m along north 160.5) and fall. Its
 *  walls were not photographed: plain render. */
function chapel(s: Site) {
  const c: P2[] = [[-43.19, 164.65], [-50.92, 164.65], [-50.9, 155.19], [-43.46, 155.2], [-41.19, 157.23], [-41.19, 162.45]];
  const RIDGE = 42.55, hN = 35.6, hS = 33.65, foot = 25.6;
  const h = [hN, hN, hS, hS, 34.3, 34.95];
  const inside: P3 = [-46.5, 160, 30], below: P3 = [-46.5, 160, 24];
  const Rw: P2 = [-50.91, 160.5], Ra: P2 = [-44.0, 160.5];
  for (let i = 0; i < 6; i++) wall(s, c[i], c[(i + 1) % 6], foot, h[i], h[(i + 1) % 6], RENDER, inside);
  s.face([at(c[1], hN), at(c[2], hS), at(Rw, RIDGE)], PLAIN, RENDER, inside);
  const roof = (pts: P3[]) => s.face(pts, ROOF, SHINGLE, below);
  roof([at(c[0], hN), at(c[1], hN), at(Rw, RIDGE), at(Ra, RIDGE)]);
  roof([at(c[2], hS), at(c[3], hS), at(Ra, RIDGE), at(Rw, RIDGE)]);
  for (const i of [3, 4, 5]) roof([at(c[i], h[i]), at(c[(i + 1) % 6], h[(i + 1) % 6]), at(Ra, RIDGE)]);
}

export function createMaria(cut: Cut, env: Env): { object: THREE.Object3D } | null {
  const [cx, cz] = cut.fromMap(-35, 136);
  if (Math.abs(cx) > cut.W / 2 - 40 || Math.abs(cz) > cut.D / 2 - 40) return null;
  const s = new Site(cut, new Build());
  church(s);
  chapel(s);
  const mesh = new THREE.Mesh(s.b.geometry(), townMaterial(env));
  mesh.name = 'maria am berg';
  mesh.userData.seat = { name: 'Maria am Berg' }; // one structure for the collision check (tools/page-checks/collide.mjs)
  return { object: mesh };
}
