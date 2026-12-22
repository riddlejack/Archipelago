// The joinery the water's edge is put together from: faces, boxes, posts and roofs in the island's map (metres
// east and north of the origin, heights above the lake), written into one mesh builder.
import * as THREE from 'three/webgpu';
import type { Cut } from './cut';
import { PART } from './boathouses-material';
import { Build } from './town-material';

export type M2 = [number, number];
export type M3 = [number, number, number];
export const col = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);

/** A frame on the map: `a` the way it points (a bearing), `n` to its right. */
export function frame(c: M2, bearing: number) {
  const b = THREE.MathUtils.degToRad(bearing);
  const a: M2 = [Math.sin(b), Math.cos(b)], n: M2 = [Math.cos(b), -Math.sin(b)];
  const at = (along: number, across = 0): M2 => [c[0] + a[0] * along + n[0] * across, c[1] + a[1] * along + n[1] * across];
  return { c, a, n, at, bearing };
}
export type Frame = ReturnType<typeof frame>;

export class Kit {
  b = new Build();
  /** what the next faces carry: how silvered, the eave's height over the wall's foot, the piece's seed */
  habit: M3 = [0.5, 99, 0.5];
  constructor(public cut: Cut) {}

  p(e: number, n: number, y: number) {
    const [x, z] = this.cut.fromMap(e, n);
    return new THREE.Vector3(x, y, z);
  }
  private mark(from: number) {
    const h = this.b.habit;
    for (let i = from; i < h.length; i += 3) { h[i] = this.habit[0]; h[i + 1] = this.habit[1]; h[i + 2] = this.habit[2]; }
  }
  get triangles() { return this.b.pos.length / 9; }

  /** A flat face from map points, turned to face away from `inside`. uv in metres: u level (or along the map
   *  direction `along`), v up the face, from its lowest point. `two`: a board seen from either side (the edge is
   *  drawn one-sided), so the face again, back to back, turned toward `inside`. */
  face(pts: M3[], part: number, c: THREE.Color, inside: M3, along?: M2, two = false) {
    const v = pts.map((q) => this.p(q[0], q[1], q[2]));
    const nrm = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
    const centre = v.reduce((s, q) => s.add(q), new THREE.Vector3()).multiplyScalar(1 / v.length);
    if (nrm.dot(centre.sub(this.p(inside[0], inside[1], inside[2]))) < 0) v.reverse();
    const lowest = v.reduce((s, q) => (q.y < s.y - 1e-4 ? q : s), v[0]);
    const u = along ? this.p(along[0], along[1], 0).sub(this.p(0, 0, 0)) : undefined;
    const from = this.b.habit.length;
    this.b.face(v, part, c, u, lowest);
    if (two) this.b.face([...v].reverse(), part, c, u, lowest);
    this.mark(from);
  }

  /** A quad with its corners' own normals and uv (for a surface that runs on along a line): slab-frame points.
   *  `two`: seen from either side, as `face`. */
  quad(P: THREE.Vector3[], N: THREE.Vector3[], UV: M2[], part: number, c: THREE.Color, two = false) {
    if (two) this.quad(P, N.map((q) => q.clone().negate()), UV, part, c);
    const g = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[2], P[0]));
    const order = g.dot(N[0]) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    const b = this.b;
    for (const k of order) {
      b.pos.push(P[k].x, P[k].y, P[k].z);
      b.nor.push(N[k].x, N[k].y, N[k].z);
      b.uvs.push(UV[k][0], UV[k][1]);
      b.part.push(part);
      b.tint.push(c.r, c.g, c.b);
      b.habit.push(this.habit[0], this.habit[1], this.habit[2]);
    }
  }

  /** walls of a ring from y0 to y1, with a lid and a floor if asked */
  prism(ring: M2[], y0: number, y1: number, part: number, c: THREE.Color, lid?: [number, THREE.Color] | null, floor = false, along?: M2) {
    const cx = ring.reduce((s, q) => s + q[0], 0) / ring.length, cy = ring.reduce((s, q) => s + q[1], 0) / ring.length;
    const mid: M3 = [cx, cy, (y0 + y1) / 2];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], q = ring[(i + 1) % ring.length];
      this.face([[a[0], a[1], y0], [q[0], q[1], y0], [q[0], q[1], y1], [a[0], a[1], y1]], part, c, mid);
    }
    if (lid) this.face(ring.map(([e, n]) => [e, n, y1] as M3), lid[0], lid[1], mid, along);
    if (floor) this.face(ring.map(([e, n]) => [e, n, y0] as M3), part, c, mid, along);
  }

  /** a box in a frame: centred at (along, across), half length and half width, y0 to y1; closed */
  box(f: Frame, along: number, across: number, hl: number, hw: number, y0: number, y1: number, part: number, c: THREE.Color, lid?: [number, THREE.Color]) {
    const r: M2[] = [f.at(along - hl, across - hw), f.at(along + hl, across - hw), f.at(along + hl, across + hw), f.at(along - hl, across + hw)];
    this.prism(r, y0, y1, part, c, lid ?? [part, c], true, f.a);
  }

  /** a beam between two points (map, with heights): square in section, `t` thick */
  beam(a: M3, q: M3, t: number, part: number, c: THREE.Color) {
    const d = [q[0] - a[0], q[1] - a[1]];
    const L = Math.hypot(d[0], d[1]) || 1e-6;
    const s: M2 = [(-d[1] / L) * t * 0.5, (d[0] / L) * t * 0.5];
    const mid: M3 = [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2, (a[2] + q[2]) / 2];
    const h = t * 0.5;
    const A = (k: number, up: number): M3 => [a[0] + s[0] * k, a[1] + s[1] * k, a[2] + up * h];
    const Q = (k: number, up: number): M3 => [q[0] + s[0] * k, q[1] + s[1] * k, q[2] + up * h];
    const al: M2 = [d[0] / L, d[1] / L];
    for (const [k, up, k2, up2] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]] as const) {
      this.face([A(k, up), Q(k, up), Q(k2, up2), A(k2, up2)], part, c, mid, al);
    }
    this.face([A(-1, -1), A(1, -1), A(1, 1), A(-1, 1)], part, c, mid);
    this.face([Q(-1, -1), Q(1, -1), Q(1, 1), Q(-1, 1)], part, c, mid);
  }

  /** a round post: eight sides, a little thinner at its head, its head cut on the slant and paler */
  post(e: number, n: number, y0: number, y1: number, r: number, c: THREE.Color, o: { sides?: number; part?: number; head?: THREE.Color; turn?: number } = {}) {
    const sides = o.sides ?? 8, part = o.part ?? PART.PILE;
    const ring = (rad: number): M2[] => Array.from({ length: sides }, (_, k) => {
      const t = ((k + (o.turn ?? 0)) / sides) * Math.PI * 2;
      return [e + Math.cos(t) * rad, n + Math.sin(t) * rad] as M2;
    });
    const lo = ring(r), hi = ring(r * 0.86);
    const mid: M3 = [e, n, (y0 + y1) / 2];
    const tilt = (q: M2) => y1 + (q[0] - e) * 0.22;
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.face([[lo[i][0], lo[i][1], y0], [lo[j][0], lo[j][1], y0], [hi[j][0], hi[j][1], tilt(hi[j])], [hi[i][0], hi[i][1], tilt(hi[i])]], part, c, mid);
    }
    this.face(hi.map((q) => [q[0], q[1], tilt(q)] as M3), PART.PLAIN, o.head ?? c.clone().lerp(new THREE.Color(0.55, 0.55, 0.5), 0.5), mid);
  }

  /** A roof plane as a slab: from the line a..q (map points with heights, the higher edge) down to a2..q2, 0.11
   *  thick, its top in `part`, underside and edges dark. `inside` is any point under it. */
  slab(a: M3, q: M3, q2: M3, a2: M3, part: number, c: THREE.Color, edge: THREE.Color, inside: M3) {
    const T = 0.11;
    const dn = (v: M3): M3 => [v[0], v[1], v[2] - T];
    this.face([a, q, q2, a2], part, c, inside);
    const above: M3 = [inside[0], inside[1], inside[2] + 50];
    this.face([dn(a), dn(q), dn(q2), dn(a2)], PART.PLAIN, edge, above);
    const centre: M3 = [(a[0] + q[0] + q2[0] + a2[0]) / 4, (a[1] + q[1] + q2[1] + a2[1]) / 4, (a[2] + q[2] + q2[2] + a2[2]) / 4 - T / 2];
    const rim = [a, q, q2, a2];
    for (let i = 0; i < 4; i++) {
      const s = rim[i], t = rim[(i + 1) % 4];
      // the fascia: a board deeper than the slab
      const d = i === 2 ? 0.2 : 0.16;
      this.face([s, t, [t[0], t[1], t[2] - d], [s[0], s[1], s[2] - d]], PART.PLAIN, edge, centre);
    }
  }

  /** a panel standing `proud` of the wall a..q (map points), `at` metres along it, from `sill` up `h`, `w` wide;
   *  `deep`: with its four sides back to the wall */
  panel(a: M2, q: M2, inside: M2, at: number, sill: number, w: number, h: number, proud: number, part: number, c: THREE.Color, deep = false) {
    const d = [q[0] - a[0], q[1] - a[1]];
    const L = Math.hypot(d[0], d[1]);
    const u = [d[0] / L, d[1] / L];
    let n = [-u[1], u[0]];
    if (n[0] * ((a[0] + q[0]) / 2 - inside[0]) + n[1] * ((a[1] + q[1]) / 2 - inside[1]) < 0) n = [-n[0], -n[1]];
    const P = (du: number, y: number, pr = proud): M3 => [a[0] + u[0] * (at + du) + n[0] * pr, a[1] + u[1] * (at + du) + n[1] * pr, y];
    const back: M3 = [a[0] + u[0] * at - n[0] * 0.5, a[1] + u[1] * at - n[1] * 0.5, sill + h / 2];
    this.face([P(-w / 2, sill), P(w / 2, sill), P(w / 2, sill + h), P(-w / 2, sill + h)], part, c, back);
    if (deep) {
      const mid: M3 = P(0, sill + h / 2, proud / 2);
      const rim: [number, number][] = [[-w / 2, sill], [w / 2, sill], [w / 2, sill + h], [-w / 2, sill + h]];
      for (let i = 0; i < 4; i++) {
        const s = rim[i], t = rim[(i + 1) % 4];
        this.face([P(s[0], s[1]), P(t[0], t[1]), P(t[0], t[1], 0), P(s[0], s[1], 0)], part, c, mid);
      }
    }
    return { P, u, n };
  }

  /** a frame of battens round a panel (see `panel`): two jambs and a head, `t` wide, standing `proud` */
  surround(a: M2, q: M2, inside: M2, at: number, sill: number, w: number, h: number, proud: number, t: number, c: THREE.Color, part: number = PART.PLAIN, cill = false) {
    this.panel(a, q, inside, at - w / 2 - t / 2, sill, t, h + t, proud, part, c, true);
    this.panel(a, q, inside, at + w / 2 + t / 2, sill, t, h + t, proud, part, c, true);
    this.panel(a, q, inside, at, sill + h, w, t, proud, part, c, true);
    if (cill) this.panel(a, q, inside, at, sill - t, w + 2 * t, t, proud * 1.4, part, c, true);
  }
}
