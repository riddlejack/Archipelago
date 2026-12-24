// The lakefront's drawing tools: a wall's own frame (u along it to the right seen from outside, z up, d out of
// it), polygons and boxes emitted in that frame into a `Build`, convex clipping in the wall's plane, and rays
// against the fitted town (is there open air in front of this window; where is the soffit over this post).
import * as THREE from 'three/webgpu';
import type { Cut } from './cut';
import { Build } from './town-material';

export type V3 = [number, number, number]; // u, z, d
export type P2 = [number, number]; // u, z
/** a wall's plane in the island's map: a point of it, the unit vector along it, its outward normal */
export interface Frame { ox: number; oy: number; ux: number; uy: number; nx: number; ny: number }

export const WALL = 0, BOARDS = 1, ROOF = 2, PLAIN = 6;

const cache = new Map<string, THREE.Color>();
/** a linear colour from an sRGB hex, scaled */
export const C = (hex: number, k = 1) => {
  const key = `${hex}:${k.toFixed(3)}`;
  let c = cache.get(key);
  if (!c) cache.set(key, (c = new THREE.Color(hex).multiplyScalar(k)));
  return c;
};

export class Out {
  b = new Build();
  triangles = 0;
  private m: [number, number, number, number, number, number];
  constructor(cut: Cut) {
    const [ox, oz] = cut.fromMap(0, 0), [ex, ez] = cut.fromMap(1, 0), [nx, nz] = cut.fromMap(0, 1);
    this.m = [ox, oz, ex - ox, ez - oz, nx - ox, nz - oz];
  }
  private put(e: number, n: number, h: number, ne: number, nn: number, nh: number, u: number, v: number, part: number, c: THREE.Color) {
    const [ox, oz, ex, ez, nx, nz] = this.m, b = this.b;
    b.pos.push(ox + e * ex + n * nx, h, oz + e * ez + n * nz);
    b.nor.push(ne * ex + nn * nx, nh, ne * ez + nn * nz);
    b.uvs.push(u, v);
    b.part.push(part);
    b.tint.push(c.r, c.g, c.b);
    b.habit.push(0, 0, 0.5);
  }
  /** a convex polygon in a wall's frame; `uv` defaults to metres along the wall and up it. It is wound to face
   *  where `n` points (the frame (u, z, d) is right-handed), so the row can be drawn one-sided. */
  poly(f: Frame, pts: V3[], n: V3, part: number, col: THREE.Color | THREE.Color[], uv?: (p: V3) => P2) {
    if (pts.length < 3) return;
    const ne = f.ux * n[0] + f.nx * n[2], nn = f.uy * n[0] + f.ny * n[2];
    // the polygon's own normal (Newell's), against the one it is given
    let wu = 0, wz = 0, wd = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      wu += (a[1] - b[1]) * (a[2] + b[2]);
      wz += (a[2] - b[2]) * (a[0] + b[0]);
      wd += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const flip = wu * n[0] + wz * n[1] + wd * n[2] < 0;
    const one = (k: number) => {
      const i = flip ? (pts.length - k) % pts.length : k;
      const p = pts[i];
      const t = uv ? uv(p) : [p[0], p[1]];
      this.put(f.ox + f.ux * p[0] + f.nx * p[2], f.oy + f.uy * p[0] + f.ny * p[2], p[1], ne, nn, n[1], t[0], t[1], part, Array.isArray(col) ? col[i] : col);
    };
    for (let i = 1; i < pts.length - 1; i++) { one(0); one(i); one(i + 1); this.triangles++; }
  }
  /** a thin board seen from either side (a baluster, a bracket, a bargeboard, a dormer's roof): the polygon twice,
   *  back to back, each wound to its own side, so the row can be drawn one-sided */
  sheet(f: Frame, pts: V3[], n: V3, part: number, col: THREE.Color | THREE.Color[], uv?: (p: V3) => P2) {
    this.poly(f, pts, n, part, col, uv);
    this.poly(f, pts, [-n[0], -n[1], -n[2]], part, col, uv);
  }
  /** a triangle straight in the map (x east, y north, z up), wound to face where `n` points */
  mapTri(p: number[][], n: number[], uv: number[][], part: number, c: THREE.Color) {
    const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const s = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
    for (const i of s < 0 ? [0, 2, 1] : [0, 1, 2]) this.put(p[i][0], p[i][1], p[i][2], n[0], n[1], n[2], uv[i][0], uv[i][1], part, c);
    this.triangles++;
  }
  /** a box in a wall's frame. `no`: faces left out, of f(ront) k(back) l(eft) r(ight) t(op) b(ottom).
   *  `across`: boards run along the wall, not up it. `under`: how dark the underside is. */
  box(f: Frame, u0: number, u1: number, z0: number, z1: number, d0: number, d1: number, part: number, col: THREE.Color, o: { no?: string; across?: boolean; under?: number } = {}) {
    const no = o.no ?? 'k';
    const uvA = o.across ? (p: V3): P2 => [p[1], p[0]] : (p: V3): P2 => [p[0], p[1]];
    const uvS = o.across ? (p: V3): P2 => [p[1], p[2]] : (p: V3): P2 => [p[2], p[1]];
    const uvT = o.across ? (p: V3): P2 => [p[2], p[0]] : (p: V3): P2 => [p[0], p[2]];
    if (!no.includes('f')) this.poly(f, [[u0, z0, d1], [u1, z0, d1], [u1, z1, d1], [u0, z1, d1]], [0, 0, 1], part, col, uvA);
    if (!no.includes('k')) this.poly(f, [[u1, z0, d0], [u0, z0, d0], [u0, z1, d0], [u1, z1, d0]], [0, 0, -1], part, col, uvA);
    if (!no.includes('l')) this.poly(f, [[u0, z0, d0], [u0, z0, d1], [u0, z1, d1], [u0, z1, d0]], [-1, 0, 0], part, col, uvS);
    if (!no.includes('r')) this.poly(f, [[u1, z0, d1], [u1, z0, d0], [u1, z1, d0], [u1, z1, d1]], [1, 0, 0], part, col, uvS);
    if (!no.includes('t')) this.poly(f, [[u0, z1, d1], [u1, z1, d1], [u1, z1, d0], [u0, z1, d0]], [0, 1, 0], part, col, uvT);
    if (!no.includes('b')) this.poly(f, [[u0, z0, d0], [u1, z0, d0], [u1, z0, d1], [u0, z0, d1]], [0, -1, 0], part, o.under === undefined ? col : col.clone().multiplyScalar(o.under), uvT);
  }
  /** a square beam between two points of a wall's frame (its sides and underside; ends open) */
  beam(f: Frame, a: V3, b: V3, w: number, h: number, part: number, col: THREE.Color) {
    // the beam lies in a plane of constant u: offset its section sideways (u) and down across its run
    const dz = b[1] - a[1], dd = b[2] - a[2];
    const L = Math.hypot(dz, dd) || 1;
    const dn: [number, number] = [-dd / L, dz / L]; // (z, d) of the unit vector across the run, pointing down
    const q = (p: V3, s: number, t: number): V3 => [p[0] + s * (w / 2), p[1] + dn[0] * t * h, p[2] + dn[1] * t * h];
    this.poly(f, [q(a, -1, 0), q(b, -1, 0), q(b, -1, 1), q(a, -1, 1)], [-1, 0, 0], part, col);
    this.poly(f, [q(a, 1, 0), q(a, 1, 1), q(b, 1, 1), q(b, 1, 0)], [1, 0, 0], part, col);
    this.poly(f, [q(a, -1, 1), q(b, -1, 1), q(b, 1, 1), q(a, 1, 1)], [0, dn[0], dn[1]], part, col.clone().multiplyScalar(0.7));
    this.poly(f, [q(a, -1, 0), q(a, 1, 0), q(b, 1, 0), q(b, -1, 0)], [0, -dn[0], -dn[1]], part, col);
  }
}

/** keep the part of a convex polygon on one side of u = v or z = v */
export function clip(poly: P2[], axis: 0 | 1, v: number, above: boolean): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = above ? a[axis] - v : v - a[axis], db = above ? b[axis] - v : v - b[axis];
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}
export const band = (p: P2[], axis: 0 | 1, lo: number, hi: number) => (p.length < 3 ? p : clip(clip(p, axis, lo, true), axis, hi, false));
export function area(p: P2[]) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return Math.abs(a) / 2;
}
/** how much of a rectangle the wall's triangles cover, 0..1 */
export function covered(tris: P2[][], u0: number, u1: number, z0: number, z1: number) {
  let a = 0;
  for (const t of tris) a += area(band(band(t, 0, u0, u1), 1, z0, z1));
  return a / Math.max(1e-6, (u1 - u0) * (z1 - z0));
}
/** the top of the wall at u (-Infinity where there is none) */
export function topAt(tris: P2[][], u: number) {
  let top = -Infinity;
  for (const t of tris) {
    for (let i = 0; i < t.length; i++) {
      const a = t[i], b = t[(i + 1) % t.length];
      if ((a[0] - u) * (b[0] - u) > 0) continue;
      const z = Math.abs(b[0] - a[0]) < 1e-6 ? Math.max(a[1], b[1]) : a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]);
      if (z > top) top = z;
    }
  }
  return top;
}

/** The fitted town near the row, as something to cast rays against (map frame). */
export class Solid {
  private boxes: { lo: number[]; hi: number[]; tris: Float32Array; kind: Uint8Array }[] = [];
  add(tris: Float32Array, kind: Uint8Array) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < tris.length; i++) { const k = i % 3; if (tris[i] < lo[k]) lo[k] = tris[i]; if (tris[i] > hi[k]) hi[k] = tris[i]; }
    this.boxes.push({ lo, hi, tris, kind });
  }
  /** distance to the first surface along a ray, or Infinity. `only`: 2 roof tops, 3 soffits and fascias. */
  ray(o: number[], d: number[], max: number, only?: number): number {
    let best = Infinity;
    const e = [o[0] + d[0] * max, o[1] + d[1] * max, o[2] + d[2] * max];
    for (const b of this.boxes) {
      let out = false;
      for (let k = 0; k < 3; k++) if (Math.max(o[k], e[k]) < b.lo[k] - 0.01 || Math.min(o[k], e[k]) > b.hi[k] + 0.01) out = true;
      if (out) continue;
      const t = b.tris;
      for (let i = 0; i < t.length; i += 9) {
        if (only !== undefined && b.kind[i / 9] !== only) continue;
        const e1x = t[i + 3] - t[i], e1y = t[i + 4] - t[i + 1], e1z = t[i + 5] - t[i + 2];
        const e2x = t[i + 6] - t[i], e2y = t[i + 7] - t[i + 1], e2z = t[i + 8] - t[i + 2];
        const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-9) continue;
        const inv = 1 / det;
        const sx = o[0] - t[i], sy = o[1] - t[i + 1], sz = o[2] - t[i + 2];
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < -1e-5 || u > 1 + 1e-5) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
        if (v < -1e-5 || u + v > 1 + 1e-5) continue;
        const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (dist > 1e-4 && dist < max && dist < best) best = dist;
      }
    }
    return best;
  }
}
